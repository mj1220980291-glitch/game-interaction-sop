/**
 * 多部件渲染 —— 按 key 导入 4 个部件，detach 后拼成一份文档。
 *
 * 与旧路径的区别只有组装方式：旧路径整份克隆 `1:14` 再按名字填；这里拿的是
 * 我们库里归一化过的独立部件（顶部 / 章节 / 簇 / 结尾），槽位名统一，所以
 * 填充逻辑可以复用 `fillCluster` 等既有实现。
 *
 * 三件旧路径没有的事：
 *   1. 部件带着编译当时那份原稿 → 填充前先清空
 *   2. 4 块没有共同父级 → 自建文档根帧，两遍布局（填充后高度会变）
 *   3. 标号母版在容器里 → 按网格克隆摆位
 *
 * Spec: openspec/changes/engine-multi-part-template-render (D3 / D4 / D5 / D6 / D7)
 */

import type { FigmaBackend, NodeInfo } from '../../figma-client.js';
import type { DocIR, InterfaceSection, SemanticCluster, SoftWarning } from '../../ir.js';
import { SOFT_WARNING_CODES } from '../../ir.js';
import type { TemplatePack } from '../../template/schema.js';
import {
  CHAPTER_SLOTS,
  CLUSTER_SLOTS,
  OVERVIEW_TEXT_SLOTS,
  TOP_SLOTS,
  isRoleFrame
} from '../../template-slots.js';
import {
  applyAsset,
  figureSlotGeometryProblems,
  fillCluster,
  figureSlotsFromIr,
  indexCloneByName,
  makeFigureState,
  makeImageSeed,
  toAssetList,
  type AssetMap,
  type AssetSpec,
  type BubbleRecord,
  type FigureSlotRecord,
  type FigureState
} from '../../render.js';
import { retryTransient } from '../../../server/retry.js';
import { findRoleBlockBody, parseRoleBullet, roleOfVariantName, type RoleBlockRuntime } from '../../role-block.js';
import { isFigureSlotBullet, stripImageBulletPrefix } from '../../reconcile/stamp.js';
import { withInlineRoleSuffix } from '../../role-suffix.js';
import { paintRoleTokens } from '../../role-paint.js';
import {
  clusterItems,
  type PartsClusterLayout,
  type PartsDocLayout,
  type PartsItemLayout,
  type PartsSectionLayout
} from './stamp-parts.js';
import { placeBadges, refreshChapterGeometry } from './geometry.js';
import type { TemplateGeometry } from '../../template/schema.js';
import { pickAnchors, type BadgeAnchorMap } from '../../badge-anchor.js';
import { ruleFor, ruleOf, type RenderRule } from '../../capability-contract.js';
import type { LayoutDecl } from '../../template/layout-schema.js';
import { generateLayout } from '../../template/default-layout.js';
import { buildLayoutPlan, type ChapterPlan, type ClusterPlan, type TopPlan } from '../blocks/plan.js';
import { pushText, flushTexts, type TextUpdate } from '../blocks/text.js';
import { rolesRenderMode } from '../blocks/roles.js';
import { badgeRenderMode, writeInstanceBadge } from '../blocks/badge.js';
import { clusterNumber } from '../blocks/repeat.js';
import { fillListRows } from '../blocks/list.js';
import { fillTableRows } from '../blocks/table.js';

export const PARTS_RENDER_CODES = {
  LAYOUT_UNSUPPORTED: 'V2_RENDER_LAYOUT_UNSUPPORTED',
  PART_SLOT_MISSING: 'V2_RENDER_PART_SLOT_MISSING',
  BADGE_MASTER_MISSING: 'V2_RENDER_BADGE_MASTER_MISSING',
  OVERVIEW_UNSUPPORTED: 'V2_RENDER_OVERVIEW_UNSUPPORTED',
  SUBGROUP_UNSUPPORTED: 'V2_RENDER_SUBGROUP_UNSUPPORTED'
} as const;

export interface PartsRenderInput {
  ir: DocIR;
  pack: TemplatePack;
  assetMap?: AssetMap;
  /** 标号锚点：`"NN/C"` → 主图归一化坐标。缺省按模板网格摆。 */
  badgeAnchors?: BadgeAnchorMap;
  /** 入口解析好的角色运行时。缺省 = 本次不需要 `@职能` 组件。 */
  roleBlocks?: RoleBlockRuntime;
  pageId?: string;
  /** 根帧落点（页面坐标）。缺省 `(0,0)`。 */
  origin?: { x: number; y: number };
  /**
   * 结构声明。缺省 = 用默认生成器按能力表生成等价声明（老 pack 零迁移）。
   * 渲染只读这份声明，不再按写死槽位名查找。
   */
  layout?: LayoutDecl;
  backend: FigmaBackend;
  /** 根帧一建好就回报，失败时外层才能删干净。 */
  onRootCreated?: (id: string) => void;
}

export interface PartsRenderResult {
  rootId: string;
  /** 打标用的节点清单：章节 / 簇 / 条目，都是渲染期就知道的 id。 */
  layout: PartsDocLayout;
  warnings: SoftWarning[];
  /** 逐章气泡清单：章节 → 簇序号 + 标号节点 id。对账用（E5）。 */
  bubbles: BubbleRecord[];
  /** 配图槽清单：占位 ↔ 源画板人工映射的底表（E7）。 */
  figureSlots: FigureSlotRecord[];
  /**
   * 阶段耗时（毫秒）。渲染撞宿主 60s 时，靠它定位是哪一段吃掉了时间——
   * 不要靠猜：簇数、职能标签数、配图数都可能是主因。
   */
  timings?: { totalMs: number; stages: Array<{ name: string; ms: number }> };
  summary: {
    sectionCount: number;
    clusterCount: number;
    bubbleCount: number;
    imagesPlaced: number;
    placeholdersUsed: number;
    /** 真正贴上图的配图槽数。 */
    figuresPlaced: number;
    /** md 声明了配图但没有资产 / 资产不可用的槽数（占位灰板）。 */
    figuresPlaceholder: number;
    /**
     * 收尾几何归一实际处理并通过校验的配图槽数。
     * 这个数是「归一代码真的跑了」的凭据：真机验收时若为 0 而文档里明明有配图，
     * 说明跑的仍是旧进程 / 旧 build。
     */
    figureSlotsNormalized?: number;
    /** 归一后仍不合格（或找不到矩形）的配图槽数：验收时应为 0。 */
    figureSlotsUnhealthy?: number;
    /** 收尾时把章节根与栏目接回 HUG 的章节数。 */
    chapterImagesPlaced?: number;
    chaptersNormalized?: number;
  };
}

export type PartsSummary = PartsRenderResult['summary'];

function fail(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

/**
 * 阶段耗时收集点。渲染是「一次调用跑完整篇」，撞宿主 60s 时没有分段可看，
 * 只能靠这张表定位（真机 2026-11-26：燕云满稿超时，猜了三轮都不准）。
 *
 * 只记录当前这次渲染——调用进来时由 `renderFromParts` 装上，结束即清空。
 */
let activeTrace: Array<{ name: string; ms: number }> | undefined;

/** 给每一步加上阶段前缀：真机出错时能直接看出是哪一步。 */
async function stage<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  try {
    return await fn();
  } catch (e) {
    const err = e as Error & { code?: string };
    throw Object.assign(new Error(`[${name}] ${err.message}`), {
      ...(err.code ? { code: err.code } : {})
    });
  } finally {
    activeTrace?.push({ name, ms: Date.now() - startedAt });
  }
}

/** 文档根帧的间距：部件自带留白，这里不再加。 */
const PARTS_GAP = 0;

/**
 * 只重试**只读**调用。
 *
 * 真机：簇这个 key 冷启动 import 之后，第一次进子树（scan）要在插件里等库数据
 * 落地，超过 Bridge 的 10s 上限就整轮渲染白跑。写操作不重试（克隆重放会多出
 * 一份）；删除那点超时在 `resetHiddenPool` 里单独兜底——删不掉只留隐藏节点。
 */
const RETRY_SAFE_METHODS = new Set(['getNodeInfo', 'getNodesInfo', 'scanSubtree']);

function retriedReads(backend: FigmaBackend): FigmaBackend {
  return new Proxy(backend, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (typeof value !== 'function') return value;
      if (!RETRY_SAFE_METHODS.has(String(prop))) return value.bind(target);
      return async (...args: unknown[]) => {
        try {
          return await retryTransient(
            () => (value as (...a: unknown[]) => Promise<unknown>).apply(target, args),
            {
              attempts: 3,
              delayMs: 3000,
              log: (message) => process.stderr.write(`[render] ${message}\n`)
            }
          );
        } catch (e) {
          throw new Error(`${String(prop)}: ${(e as Error).message}`);
        }
      };
    }
  }) as FigmaBackend;
}

/**
 * 一次渲染 = 一次调用。失败时把本轮已建出来的节点收拾干净再抛。
 *
 * 宿主超时 / 连接抖动会触发整轮重试（`renderWithRetry`），不清理就会在页上叠出
 * 第二份完整文档（真机 2026-11-26：连续两次超时各留一份）。
 */
export async function renderFromParts(input: PartsRenderInput): Promise<PartsRenderResult> {
  const trace: Array<{ name: string; ms: number }> = [];
  const created: string[] = [];
  const startedAt = Date.now();
  activeTrace = trace;
  try {
    const result = await renderFromPartsInner(input, created);
    return { ...result, timings: { totalMs: Date.now() - startedAt, stages: trace } };
  } catch (e) {
    await discardCreated(input.backend, created);
    throw e;
  } finally {
    activeTrace = undefined;
  }
}

/** 倒序删本轮创建的节点；删不掉只是留下半成品，不能盖住原始错误。 */
async function discardCreated(backend: FigmaBackend, created: string[]): Promise<void> {
  if (created.length === 0 || typeof backend.deleteNodes !== 'function') return;
  for (const id of [...created].reverse()) {
    try {
      await backend.deleteNodes([id]);
    } catch {
      /* 已随父节点一起删掉 / 桥抖动：忽略 */
    }
  }
}

async function renderFromPartsInner(
  input: PartsRenderInput,
  created: string[]
): Promise<PartsRenderResult> {
  const { ir, pack } = input;
  const backend = retriedReads(input.backend);
  if (!pack.components.top || !pack.components.chapter || !pack.components.cluster) {
    throw fail(PARTS_RENDER_CODES.PART_SLOT_MISSING, '模板包缺少 top / chapter / cluster 三个 key');
  }
  for (const method of ['createFrame', 'resizeNode', 'reparentNode', 'instantiateByKey'] as const) {
    if (typeof backend[method] !== 'function') {
      throw fail(
        PARTS_RENDER_CODES.LAYOUT_UNSUPPORTED,
        `当前 Figma 后端不支持 ${method}——多部件渲染需要新建根帧与重排，不能靠挪坐标凑`
      );
    }
  }

  const caps = pack.capabilities;
  // 声明是唯一运行时路径：pack 有显式声明就用，没有则由生成器补一份等价声明。
  const plan = buildLayoutPlan(input.layout ?? generateLayout(pack.capabilities, pack.roleBlock));
  // 间距是模板身份之一（部件自带留白 vs 靠间距拼），编译期实测写进 geometry。
  const gap = pack.geometry?.rootGap ?? PARTS_GAP;
  // 文档根帧的内边距与结尾前留白：原稿有、部件里没有的那两处底色/空隙。
  const docPadding = pack.geometry?.docPadding ?? {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0
  };
  const footerGap = pack.geometry?.footerGap ?? 0;
  const docBackground = pack.docBackground ?? pack.geometry?.docBackground;
  const figures = makeFigureState(input.assetMap);
  const warnings: SoftWarning[] = [];

  assertCapabilityConflicts(ir, plan.top, pack, warnings);

  let imagesPlaced = 0;
  let chapterImagesPlaced = 0;
  let placeholdersUsed = 0;

  const top = await stage('instantiate.top', async () => {
    const node = await instantiate(backend, pack.components.top!, ir.header.title, input.pageId);
    created.push(node.id);
    return node;
  });
  const chapters: NodeInfo[] = [];
  for (let i = 0; i < ir.sections.length; i += 1) {
    chapters.push(
      await stage(`instantiate.chapter${i + 1}`, async () => {
        const node = await instantiate(backend, pack.components.chapter!, `界面说明${i + 1}`, input.pageId);
        created.push(node.id);
        return node;
      })
    );
  }
  const footer = pack.components.footer
    ? await stage('instantiate.footer', async () => {
        const node = await instantiate(backend, pack.components.footer!, '结尾', input.pageId);
        created.push(node.id);
        return node;
      })
    : undefined;

  const topInfo = await backend.getNodeInfo(top.id);
  // 根帧宽度取「最宽的部件」。必须在建帧时定好：根帧一旦 resize，Figma 会把
  // HUG 高度翻成 FIXED，根帧高度就变成写死的 1。
  let width = topInfo.absoluteBoundingBox?.width ?? 1920;
  for (const part of [top, ...chapters, ...(footer ? [footer] : [])]) {
    const info = part.id === top.id ? topInfo : await backend.getNodeInfo(part.id);
    width = Math.max(width, info.absoluteBoundingBox?.width ?? 0);
  }
  const contentWidth = width;
  width += docPadding.left + docPadding.right;
  // 根帧也接上自适应：部件 append 进来就自动纵向排、根帧高度跟着长，
  // 不用再手工累加 y 然后一次性设总高（那个数一错就整篇错位）。
  const autoLayout = typeof backend.setAutoLayout === 'function';
  const root = await stage('root.create', async () => {
    const frame = await backend.createFrame!({
      ...(input.pageId ? { parentId: input.pageId } : {}),
      name: ir.header.title,
      ...(input.origin ? { x: input.origin.x, y: input.origin.y } : {}),
      width,
      height: 1
    });
    if (autoLayout) {
      await backend.setAutoLayout!({
        nodeId: frame.id,
        mode: 'VERTICAL',
        itemSpacing: gap,
        padding: docPadding,
        hugHeight: true,
        counterAlign: 'CENTER'
      });
    }
    // 文档底色：模板自带深色底（蛋仔 #232429）时不能刷白，否则整篇文字看不清。
    if (backend.setNodePaint) {
      await backend.setNodePaint({ nodeId: frame.id, fill: docBackground ?? '#FFFFFF' });
    }
    created.push(frame.id);
    return frame;
  });

  // 章节外面的「壳」链（外 → 内）：模板的黑色边距和章节卡片底色都在这几层上，
  // 编译只产出了最里层的章节，这里按采集到的层数一层层套回去。没有采集值就
  // 保持原样（老包 / 本来就不留边距的模板）。
  const sectionShell = pack.geometry?.sectionShell ?? [];
  const parts: NodeInfo[] = [top];
  if (autoLayout && sectionShell.length > 0) {
    await stage('section.wrap', async () => {
      for (const chapter of chapters) {
        let outer: NodeInfo | undefined;
        let inner: NodeInfo | undefined;
        let containerWidth = width;
        const chapterInfo = await backend.getNodeInfo(chapter.id);
        const chapterWidth = chapterInfo.absoluteBoundingBox?.width ?? containerWidth;
        for (let li = 0; li < sectionShell.length; li += 1) {
          const layer = sectionShell[li]!;
          const isHost = li === sectionShell.length - 1;
          const frame = await backend.createFrame!({
            ...(input.pageId ? { parentId: input.pageId } : {}),
            name: '章节外框',
            width: containerWidth,
            height: 1
          });
          created.push(frame.id);
          if (inner) await backend.reparentNode({ nodeId: frame.id, newParentId: inner.id });
          await backend.setAutoLayout!({
            nodeId: frame.id,
            mode: 'VERTICAL',
            itemSpacing: 0,
            padding: layer.padding,
            hugHeight: true,
            // 顶部比章节宽时（燕云 5400 vs 4694），章节在壳里要居中，否则正文整体偏左。
            counterAlign: isHost && chapterWidth < containerWidth - 1 ? 'CENTER' : 'MIN'
          });
          if (layer.fill && backend.setNodePaint) {
            await backend.setNodePaint({ nodeId: frame.id, fill: layer.fill });
          }
          outer ??= frame;
          inner = frame;
          containerWidth -= layer.padding.left + layer.padding.right;
        }
        if (inner) await backend.reparentNode({ nodeId: chapter.id, newParentId: inner.id });
        if (outer) parts.push(outer);
      }
    });
  } else {
    parts.push(...chapters);
  }
  if (footer) {
    // 结尾前的留白：原稿是一块空的 FRAME，不是间距——根帧只有一种 itemSpacing，
    // 表达不了「只有这一处大」。宽度跟随内容宽，视觉上不可见。
    if (footerGap > 0) {
      const spacer = await stage('root.footerGap', async () => {
        const frame = await backend.createFrame!({
          ...(input.pageId ? { parentId: input.pageId } : {}),
          name: '底部留白',
          width: contentWidth,
          height: footerGap
        });
        created.push(frame.id);
        if (backend.clearFills) await backend.clearFills([frame.id]);
        return frame;
      });
      parts.push(spacer);
    }
    parts.push(footer);
  }

  input.onRootCreated?.(root.id);
  await stage('reparent', async () => {
    for (const part of parts) {
      await backend.reparentNode({ nodeId: part.id, newParentId: root.id });
    }
  });
  await stage('fill.top', () => fillTop(backend, top, ir, plan.top, warnings));

  const sections: PartsSectionLayout[] = [];
  const bubbles: BubbleRecord[] = [];
  let figuresPlaceholder = 0;
  let clustersBefore = 0;
  for (let i = 0; i < ir.sections.length; i += 1) {
    const section = ir.sections[i];
    const chapter = chapters[i];
    if (!section || !chapter) continue;
    const placed = await stage(`fill.chapter${i + 1}`, () =>
      fillChapter(backend, chapter, section, {
        assets: toAssetList(input.assetMap?.[section.index]),
        caps,
        plan: { chapter: plan.chapter, cluster: plan.cluster },
        clustersBefore,
        clusterKey: pack.components.cluster!,
        figures,
        warnings,
        ...(input.roleBlocks ? { roleBlocks: input.roleBlocks } : {}),
        ...(docBackground ? { docBackground } : {}),
        ...(pack.geometry ? { geometry: pack.geometry } : {}),
        ...(input.badgeAnchors ? { badgeAnchors: input.badgeAnchors } : {}),
        ...(input.pageId ? { pageId: input.pageId } : {})
      })
    );
    clustersBefore += section.clusters.length;
    chapterImagesPlaced += placed.images;
    if (placed.image) imagesPlaced += 1;
    else placeholdersUsed += 1;
    figuresPlaceholder += placed.figuresPlaceholder;
    bubbles.push(...placed.bubbles);
    sections.push({ nodeId: chapters[i]!.id, name: section.name, clusters: placed.clusters });
  }

  await stage('layout', () => layout(root, parts, backend, autoLayout, gap));

  // 收尾几何归一：克隆期归一只能管到「克隆那一刻」。填图、文案拉宽、外层
  // auto-layout 拉伸都可能再把槽弄坏（真机：贴了图的槽被压成 5px，缺资产的槽
  // 整组撑到 2500px）。这里对**全部**配图槽再跑一遍，并把结果计入 summary，
  // 作为「归一代码确实执行」的凭据。
  const figureGeometry = await stage('figures.geometry', () =>
    normalizeFigureGeometry(backend, sections, warnings)
  );
  // 章节高度自愈：横向章节里高的一栏会把另一栏拉成整章高（真机左列 1920×10873，
  // 主图下面几千 px 空白），同步会把这个固定高当成既成事实越滚越大。
  const chaptersNormalized = await stage('chapters.geometry', () =>
    normalizeChapterHeights(backend, chapters)
  );

  const layoutInfo: PartsDocLayout = {
    rootId: root.id,
    topNodeId: top.id,
    ...(footer ? { footerNodeId: footer.id } : {}),
    blocks: { chapter: plan.chapter.blockId, cluster: plan.cluster.blockId },
    sections
  };

  return {
    rootId: root.id,
    layout: layoutInfo,
    warnings,
    bubbles,
    figureSlots: figureSlotsFromLayout(ir, sections),
    summary: {
      sectionCount: ir.sections.length,
      clusterCount: ir.sections.reduce((n, s) => n + s.clusters.length, 0),
      bubbleCount: badgeRenderMode(plan.cluster.badge) === 'container' ? ir.sections.reduce((n, s) => n + s.clusters.length, 0) : 0,
      imagesPlaced,
      chapterImagesPlaced,
      placeholdersUsed,
      figuresPlaced: figures.placed,
      figuresPlaceholder,
      figureSlotsNormalized: figureGeometry.ok,
      figureSlotsUnhealthy: figureGeometry.unhealthy,
      chaptersNormalized
    }
  };
}

/** 配图槽的最小可读矩形高：真机上被压到 5~7px 的槽按这个下限救回来。 */
const FIGURE_MIN_RECT_HEIGHT = 100;

/**
 * 对整篇的配图槽做最后一次几何归一，逐槽校验不变式。
 *
 * 归一是批量的一次插件调用：槽数等于 `配图：` 条数（真机 39 个），逐个 RPC
 * 会直接把 10s 连接上限顶穿。
 */
async function normalizeFigureGeometry(
  backend: FigmaBackend,
  sections: PartsSectionLayout[],
  warnings: SoftWarning[]
): Promise<{ ok: number; unhealthy: number }> {
  if (!backend.normalizeFigureSlots) return { ok: 0, unhealthy: 0 };
  const slots: Array<{ groupId: string; path: string }> = [];
  for (const s of sections) {
    for (const c of s.clusters) {
      c.items.forEach((it, i) => {
        if (it.t === 'figure') slots.push({ groupId: it.nodeId, path: `${c.title}#${i + 1}` });
      });
    }
  }
  if (slots.length === 0) return { ok: 0, unhealthy: 0 };

  const results = await backend.normalizeFigureSlots({
    groups: slots.map((s) => ({ groupId: s.groupId })),
    minRectHeight: FIGURE_MIN_RECT_HEIGHT
  });
  const byId = new Map(results.map((r) => [r.groupId, r]));
  let ok = 0;
  let unhealthy = 0;
  for (const slot of slots) {
    const g = byId.get(slot.groupId);
    if (!g || g.missing) {
      unhealthy += 1;
      warnings.push({
        code: SOFT_WARNING_CODES.W_FIGURE_SLOT_GEOMETRY,
        message: `配图槽 ${slot.path}（${slot.groupId}）归一失败：找不到「配图占位」矩形`,
        context: slot.path
      });
      continue;
    }
    const problems = figureSlotGeometryProblems(g);
    if (problems.length > 0) {
      unhealthy += 1;
      warnings.push({
        code: SOFT_WARNING_CODES.W_FIGURE_SLOT_GEOMETRY,
        message: `配图槽 ${slot.path}（${slot.groupId}）几何异常：${problems.join('；')}`,
        context: slot.path
      });
    } else {
      ok += 1;
    }
  }
  return { ok, unhealthy };
}

/**
 * 舞台被绝对定位的说明栏盖住一部分时，把无图占位文案挪进没被盖住的那条带里。
 *
 * 燕云模板：舞台 2400 宽、说明栏从 x=625 盖上来，占位文案在舞台居中（x≈740）正好
 * 落在被盖住的区域，画出来像压在簇正文上。只动文案，不动占位板。
 */
async function fitHintIntoVisibleBand(
  backend: FigmaBackend,
  stageId: string,
  hintId: string,
  columnId: string
): Promise<void> {
  if (typeof backend.resizeNode !== 'function' || typeof backend.moveNode !== 'function') return;
  const [stage, column, hint] = await backend.getNodesInfo([stageId, columnId, hintId]);
  const sb = stage?.absoluteBoundingBox;
  const cb = column?.absoluteBoundingBox;
  const hb = hint?.absoluteBoundingBox;
  if (!sb || !cb || !hb) return;
  const stageRight = sb.x + sb.width;
  const band = Math.min(stageRight, cb.x) - sb.x;
  // 说明栏没压到舞台，或本来就只剩一条无效带宽：保持模板原样。
  if (cb.x <= sb.x || cb.x >= stageRight || band <= 0) return;
  if (hb.x + hb.width <= sb.x + band) return;
  const width = Math.round(Math.max(band - 48, 120));
  await backend.resizeNode(hintId, width, hb.height);
  const after = await backend.getNodeInfo(hintId);
  const ab = after.absoluteBoundingBox;
  if (!ab) return;
  const parentBox = after.parentId
    ? (await backend.getNodeInfo(after.parentId)).absoluteBoundingBox
    : undefined;
  const absX = sb.x + (band - ab.width) / 2;
  const absY = sb.y + (sb.height - ab.height) / 2;
  await backend.moveNode(
    hintId,
    Math.round(absX - (parentBox?.x ?? 0)),
    Math.round(absY - (parentBox?.y ?? 0))
  );
}

/** 章节根与栏目接回 HUG：横向章节不该把矮的一栏拉成整章高。 */async function normalizeChapterHeights(
  backend: FigmaBackend,
  chapters: NodeInfo[]
): Promise<number> {
  if (!backend.normalizeChapterLayout) return 0;
  let done = 0;
  for (const chapter of chapters) {
    try {
      const r = await backend.normalizeChapterLayout({ chapterId: chapter.id });
      if (r.ok) done += 1;
    } catch {
      /* 高度自愈失败只影响版面高度，不阻断交付 */
    }
  }
  return done;
}

async function instantiate(
  backend: FigmaBackend,
  key: string,
  name: string,
  pageId: string | undefined
): Promise<NodeInfo> {
  let node = await backend.instantiateByKey!({
    componentKey: key,
    ...(pageId ? { parentId: pageId } : {}),
    name
  });
  if (backend.detachInstance) node = await backend.detachInstance(node.id);
  // 隐藏母版编译出来的部件，克隆后仍然隐藏（已知坑）。
  if (backend.setNodeVisible) await backend.setNodeVisible(node.id, true);
  return node;
}

async function layout(
  root: NodeInfo,
  parts: NodeInfo[],
  backend: FigmaBackend,
  autoLayout: boolean,
  gap: number
): Promise<void> {
  // 自动布局路径下什么都不用做：位置与根帧高度都是算出来的，宽度在建帧时已定。
  if (autoLayout) return;
  let y = 0;
  let width = 0;
  for (const part of parts) {
    const info = await backend.getNodeInfo(part.id);
    const h = info.absoluteBoundingBox?.height ?? 0;
    width = Math.max(width, info.absoluteBoundingBox?.width ?? 0);
    await backend.moveNode(part.id, 0, y);
    y += h + gap;
  }
  await backend.resizeNode!(root.id, width, Math.max(y, 1));
}

// --- capability conflicts ------------------------------------------------

function assertCapabilityConflicts(
  ir: DocIR,
  top: TopPlan,
  pack: TemplatePack,
  warnings: SoftWarning[]
): void {
  const caps = pack.capabilities;
  const hasOverview =
    ir.overview.background.trim() !== '' || ir.overview.coreInteraction.trim() !== '';
  // 总览有无以声明为准（不再按能力取值判断）。
  if (!top.overview.background && !top.overview.coreInteraction && hasOverview) {
    // md 语法强制要求写总览（parser 会拦），模板又没总览区：省略并告警，
    // 不能因为这条把整份文档拒掉。
    warnings.push({
      code: SOFT_WARNING_CODES.W_OVERVIEW_SLOTS_MISSING,
      message: '这份模板没有总览区（声明里没有 overview 槽位），md 的总览内容未写入画布'
    });
  }
  // `inline-subtitle` 与 `reject` 在声明里都表现为「没有 group 槽位」：
  // 前者把分组写进条目句首、后者拒绝 `####`，这个差异只能由能力表表达。
  if (ruleOf(caps, 'clusterGroups').render?.subgroup === 'reject') {
    for (const section of ir.sections) {
      for (const cluster of section.clusters) {
        if (cluster.groups.some((g) => g.title !== null)) {
          throw fail(
            PARTS_RENDER_CODES.SUBGROUP_UNSUPPORTED,
            `这份模板不支持簇内分级（clusterGroups = none），但第 ${section.index} 章的「${cluster.title}」用了 ####`
          );
        }
      }
    }
  }
}

// --- top -----------------------------------------------------------------

/**
 * 配图槽清单的 `nodeId` 只有渲染期才知道（部件里的槽是克隆出来的新 id）；
 * 描述与路径直接来自 IR，两者按 path 合并。E7 的人工映射底表就是这么来的。
 */
function figureSlotsFromLayout(
  ir: DocIR,
  sections: PartsSectionLayout[]
): FigureSlotRecord[] {
  const nodeIdByPath = new Map<string, string>();
  sections.forEach((s, si) => {
    const section = ir.sections[si];
    s.clusters.forEach((c, ci) => {
      let k = 0;
      for (const item of c.items) {
        if (item.t !== 'figure') continue;
        k += 1;
        if (section) nodeIdByPath.set(`${section.index}/${ci + 1}/${k}`, item.nodeId);
      }
    });
  });
  return figureSlotsFromIr(ir).map((slot) => {
    const nodeId = nodeIdByPath.get(slot.path);
    return nodeId ? { ...slot, nodeId } : slot;
  });
}

async function fillTop(
  backend: FigmaBackend,
  top: NodeInfo,
  ir: DocIR,
  plan: TopPlan,
  warnings: SoftWarning[]
): Promise<void> {
  const names = new Set<string>();
  for (const slot of Object.values(plan.header)) if (slot?.name) names.add(slot.name);
  for (const slot of [plan.overview.background, plan.overview.coreInteraction]) {
    if (slot?.name) names.add(slot.name);
  }
  // 单块总览的模板里还留着「核心交互」框：没被声明就不该显示（旧 `one` 行为）。
  names.add(TOP_SLOTS.overviewCore);

  const named = await indexCloneByName(backend, top.id, [...names]);

  const updates: TextUpdate[] = [];
  // 槽位缺失不能静默：顶部整块旧文案会原样留在产物里（蛋仔真机踩过）。
  const missing: string[] = [];
  const headerValues: Array<{ key: keyof typeof plan.header; text: string }> = [
    { key: 'title', text: ir.header.title },
    { key: 'owner', text: ir.header.owner },
    { key: 'group', text: ir.header.group },
    { key: 'ticketLink', text: ir.header.ticketLink },
    { key: 'lastUpdate', text: ir.header.lastUpdate }
  ];
  for (const { key, text } of headerValues) {
    const slot = plan.header[key];
    // 未声明的字段 = 模板没有这个槽位，不写也不告警（蛋仔没有「需求组」）。
    if (!slot?.name) continue;
    pushText(updates, missing, slot.name, named[slot.name], text);
  }
  await flushTexts(backend, updates);
  if (missing.length > 0) {
    warnings.push({
      code: SOFT_WARNING_CODES.W_TEMPLATE_LAYOUT_SLOT_MISSING,
      message: `顶部部件缺槽位：${missing.join(' / ')}——这些字段未写入，重编该项目的模板可补齐`,
      context: 'top-header'
    });
  }

  const backgroundSlot = plan.overview.background;
  const coreSlot = plan.overview.coreInteraction;
  if (!backgroundSlot && !coreSlot) {
    if (ir.overview.background.trim() || ir.overview.coreInteraction.trim()) {
      warnings.push({
        code: SOFT_WARNING_CODES.W_TEMPLATE_LAYOUT_BLOCK_HIDDEN,
        message: 'md 有「设计总览」内容，但结构声明里没有对应槽位，总览未写入',
        context: 'top-overview'
      });
    }
  } else {

  const background = backgroundSlot?.name ? named[backgroundSlot.name] : undefined;
  const core = coreSlot?.name ? named[coreSlot.name] : undefined;
  if (!background && !core) {
    warnings.push({
      code: SOFT_WARNING_CODES.W_OVERVIEW_SLOTS_MISSING,
      message: '顶部部件里没有总览槽位（功能背景 / 核心交互），总览内容未写入'
    });
  } else {
    if (background) await fillBlockText(backend, background, ir.overview.background);
    if (!coreSlot) {
      const residue = named[TOP_SLOTS.overviewCore];
      if (residue && backend.setNodeVisible) await backend.setNodeVisible(residue.id, false);
    } else if (core) {
      await fillBlockText(backend, core, ir.overview.coreInteraction);
    }
  }
  }

  await fillExtraTopBlocks(backend, top, ir, plan, warnings);

  // 块里写进比模板更多的行时顶部会溢出（模板高固定），后面的章节照旧按旧高度摆，
  // 正文被压住（真机 253:77114：「验收标准」被章节盖掉）。写完全部块再撑一次顶部。
  if (backend.growToFitChildren) {
    try {
      await backend.growToFitChildren({ nodeId: top.id });
    } catch {
      /* 撑不开只影响是否压字，不阻断整篇 */
    }
  }
}

/**
 * 顶部新增块：修订记录（table）/ 需求概述（list）/ 审核情况（review.* 槽位）。
 *
 * 数据缺失时零写入（D9），模板原文保留。
 */
async function fillExtraTopBlocks(
  backend: FigmaBackend,
  top: NodeInfo,
  ir: DocIR,
  plan: TopPlan,
  warnings: SoftWarning[]
): Promise<void> {
  for (const block of plan.extra) {
    if (block.table) {
      await fillTableRows(
        backend,
        top.id,
        block.id,
        block.table,
        ir.revisions.map((r) => ({
          修订日期: r.date,
          修订人: r.person,
          修订内容: r.content,
          修订原因: r.reason
        })),
        warnings
      );
    }
    if (block.list) {
      const rows =
        block.list.source === 'overview'
          ? ir.overviewNotes.map((n) => ({ title: n.title, body: n.body || n.title }))
          : [];
      await fillListRows(backend, top.id, block.id, block.list, rows, warnings);
    }
    const reviewSlots = Object.entries(block.slots ?? {}).filter(
      ([, slot]) => slot.source.startsWith('review.') || slot.source.startsWith('owner.')
    );
    if (reviewSlots.length === 0) continue;
    const names = reviewSlots
      .map(([, slot]) => slot.name)
      .filter((n): n is string => typeof n === 'string');
    const named = await indexCloneByName(backend, top.id, [...new Set(names)]);
    const updates: TextUpdate[] = [];
    const missing: string[] = [];
    for (const [slotId, slot] of reviewSlots) {
      const [prefix, ...rest] = slot.source.split('.');
      const key = rest.join('.');
      const entries = prefix === 'owner' ? ir.owners : ir.review;
      const entry = entries.find((r) => r.key === key);
      // 没有数据就不写：该槽位保留模板占位（D9）。
      if (!entry) continue;
      pushText(updates, missing, slot.name ?? slotId, slot.name ? named[slot.name] : undefined, entry.value);
    }
    await flushTexts(backend, updates);
    if (missing.length > 0) {
      warnings.push({
        code: SOFT_WARNING_CODES.W_TEMPLATE_LAYOUT_SLOT_MISSING,
        message: `块「${block.id}」缺槽位：${missing.join(' / ')}`,
        context: block.id
      });
    }
  }
}

async function fillBlockText(
  backend: FigmaBackend,
  frame: NodeInfo,
  text: string
): Promise<void> {
  if (!text.trim()) return;
  const info = await backend.getNodeInfo(frame.id);
  if (!info.childIds || info.childIds.length === 0) return;
  const children = await backend.getNodesInfo(info.childIds);
  const target =
    children.find((c) => c.type === 'TEXT' && c.name === OVERVIEW_TEXT_SLOTS.body) ??
    children.filter((c) => c.type === 'TEXT').pop();
  if (target) {
    // 模板正文块自带「·」这类排版符号，md 的 `- ` 再写进去就成了「· - 文本」。
    await backend.setTextContent(target.id, text.replace(/^\s*[-·•*]+\s*/, '').trim());
  }
}

// --- chapter -------------------------------------------------------------

interface FillChapterCtx {
  /** 章级主图（0..N 张，已按 `maxStack` 截断前不裁剪，由 fillChapter 决定）。 */
  assets: AssetSpec[];
  caps: TemplatePack['capabilities'];
  /** 该章用到的声明：章节槽位 + 簇槽位 / 形态。 */
  plan: { chapter: ChapterPlan; cluster: ClusterPlan };
  /** 本章之前累计的簇数（`numbering: global` 用）。 */
  clustersBefore: number;
  clusterKey: string;
  figures: FigureState;
  warnings: SoftWarning[];
  pageId?: string;
  /** 文档底色，决定占位块的灰阶（深色稿上用白块等于贴了张白纸）。 */
  docBackground?: string;
  /** 模板实测几何（章节宽度兜底、标号网格、占位色）。 */
  geometry?: TemplateGeometry;
  /** 标号锚点表（`"NN/C"` → 主图归一化坐标）。缺省按模板网格摆。 */
  badgeAnchors?: BadgeAnchorMap;
  /** 入口解析好的角色运行时；`@职能` 条目靠它生成组件实例。 */
  roleBlocks?: RoleBlockRuntime;
}

/**
 * 占位块的填充与描边。
 *
 * 白底文档上 `#F5F5F5` 读作「这里将来放图」；同一块白放在深色稿（蛋仔
 * `#232429`）里像贴了张白纸，比不留占位还刺眼。所以按文档底色的亮度取灰阶：
 * 深底往白里混一点当面板，浅底往黑里混一点当阴影。
 */
export function placeholderPaint(
  docBackground?: string,
  override?: { fill: string; stroke: string }
): { fill: string; stroke: string } {
  // 模板自带的占位色就是标准答案；采到了就不猜。
  if (override) return override;
  const base = parseHex(docBackground);
  if (!base) return { fill: '#F5F5F5', stroke: '#BFBFBF' };
  const luma = (0.299 * base.r + 0.587 * base.g + 0.114 * base.b) / 255;
  return luma < 0.5
    ? { fill: mixHex(base, 255, 0.1), stroke: mixHex(base, 255, 0.3) }
    : { fill: mixHex(base, 0, 0.04), stroke: mixHex(base, 0, 0.25) };
}

/**
 * 占位文案的颜色：跟着灰板亮度走。
 *
 * 模板里这块文案是固定色——官方给 `#A8A8A8`（配 `#454545` 板），蛋仔给纯黑，
 * 黑字压在 `#454545` 上等于没写。板是我们刷的，字就得跟着板算。
 */
export function placeholderHintPaint(plateFill?: string): string | undefined {
  const plate = parseHex(plateFill);
  if (!plate) return undefined;
  const luma = (0.299 * plate.r + 0.587 * plate.g + 0.114 * plate.b) / 255;
  return luma < 0.5 ? mixHex(plate, 255, 0.55) : mixHex(plate, 0, 0.55);
}

function parseHex(hex?: string): { r: number; g: number; b: number } | undefined {
  if (!hex) return undefined;
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return undefined;
  const n = Number.parseInt(m[1]!, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function mixHex(base: { r: number; g: number; b: number }, toward: 0 | 255, t: number): string {
  const ch = (v: number): string =>
    Math.round(v + (toward - v) * t)
      .toString(16)
      .padStart(2, '0');
  return `#${ch(base.r)}${ch(base.g)}${ch(base.b)}`.toUpperCase();
}

/**
 * 章级多图：把「单张界面」原型（主图槽的父级，例如燕云的 `舞台`）克隆 N 份挂进左列容器。
 *
 * 克隆体里要清掉标号容器与占位文案——标号只属于第一张，文案同理；否则每张图各带
 * 一个标号容器，同步与视觉都会乱。模板没有竖向容器（旧模板）时退回「只落第一张」
 * 并报 `W_CHAPTER_IMAGE_CLIPPED`，不静默丢图。
 */
async function stackChapterImages(
  backend: FigmaBackend,
  board: NodeInfo,
  assets: AssetSpec[],
  ctx: FillChapterCtx,
  sectionIndex: string
): Promise<number> {
  if (typeof backend.batchCloneNodes !== 'function') return 0;
  const prototype = board.parentId ? await backend.getNodeInfo(board.parentId) : undefined;
  const column = prototype?.parentId ? await backend.getNodeInfo(prototype.parentId) : undefined;
  if (!prototype || !column || column.layoutMode !== 'VERTICAL') {
    ctx.warnings.push({
      code: SOFT_WARNING_CODES.W_CHAPTER_IMAGE_CLIPPED,
      message: `第 ${sectionIndex} 章：主图槽外面没有竖向容器（旧模板），只落第 1 张，其余 ${assets.length} 张未写入`
    });
    return 0;
  }
  const clones = await backend.batchCloneNodes({
    sourceId: prototype.id,
    parentId: column.id,
    count: assets.length
  });
  const badgeName = CHAPTER_SLOTS.badgeContainer;
  const hintName = ctx.plan.chapter.mainImageHint?.name ?? CHAPTER_SLOTS.mainImageHint;
  let placed = 0;
  for (let i = 0; i < clones.length; i += 1) {
    const clone = clones[i]!;
    const { nodes } = await backend.scanSubtree(clone.id, 5000);
    const doomed = nodes
      .filter((n) => n.id !== clone.id && (n.name === badgeName || n.name === hintName))
      .map((n) => n.id);
    if (doomed.length > 0) await backend.deleteNodes(doomed);
    const slot = nodes.find((n) => n.name === board.name);
    if (!slot) continue;
    // 克隆体继承的是原型当前的 IMAGE 填充（第一张的图）：先清掉再落本张，
    // 落图失败时留下的就是一块干净占位，不会「看起来有图、其实是上一张」。
    if (backend.clearFills) await backend.clearFills([slot.id]);
    try {
      if (await applyAsset(backend, slot, assets[i]!)) placed += 1;
    } catch (e) {
      ctx.warnings.push({
        code: SOFT_WARNING_CODES.W_MAIN_SLOT_MISSING,
        message: `第 ${sectionIndex} 章第 ${i + 2} 张主图未落图：${(e as Error).message}`
      });
    }
  }
  return placed;
}

async function fillChapter(
  backend: FigmaBackend,
  chapter: NodeInfo,
  section: InterfaceSection,
  ctx: FillChapterCtx
): Promise<{
  image: boolean;
  /** 本章实际落上去的章级图张数（含竖叠的第 2..N 张）。 */
  images: number;
  clusters: PartsClusterLayout[];
  figuresPlaceholder: number;
  bubbles: BubbleRecord[];
}> {
  const chapterPlan = ctx.plan.chapter;
  const clusterPlan = ctx.plan.cluster;
  const slotNames = [
    chapterPlan.sectionTitle?.name,
    chapterPlan.mainImage?.name,
    chapterPlan.mainImageHint?.name,
    chapterPlan.clusters?.name,
    clusterPlan.badge?.container
  ].filter((n): n is string => typeof n === 'string');
  const named = await indexCloneByName(backend, chapter.id, [...new Set(slotNames)]);

  const hostName = chapterPlan.clusters?.name;
  const host = hostName ? named[hostName] : undefined;
  if (!host) {
    throw fail(
      PARTS_RENDER_CODES.PART_SLOT_MISSING,
      `章节部件缺少簇容器「${hostName ?? '（声明未给 clusters 槽位）'}」——重编该项目的模板`
    );
  }

  const b = tracedDeletes(tracedBackend(backend));
  // 原稿清空：簇容器里带着上一份文档的簇，先全删（样式载体在别处，不受影响）。
  // 分批删：一次删几百个节点的子树会让插件长时间占住主线程，连接层直接判超时。
  await stage('chapter.reset', async () => {
    const hostInfo = await backend.getNodeInfo(host.id);
    const ids = hostInfo.childIds ?? [];
    for (let i = 0; i < ids.length; i += 2) {
      await b.deleteNodes(ids.slice(i, i + 2));
    }
  });

  const titleNode = chapterPlan.sectionTitle?.name
    ? named[chapterPlan.sectionTitle.name]
    : undefined;
  if (titleNode) {
    await backend.setTextContent(titleNode.id, stripIndexPrefix(section.name));
  }

  // 章节标题下的 `状态说明：…`：模板有同名槽位就写，没写 md 就把模板占位留着（D9）。
  if (section.statusNote) {
    const { nodes: sectionNodes } = await backend.scanSubtree(chapter.id, 20000);
    const note = sectionNodes.find((n) => n.type === 'TEXT' && n.name === CHAPTER_SLOTS.statusNote);
    if (note) await backend.setTextContent(note.id, section.statusNote);
    else {
      ctx.warnings.push({
        code: SOFT_WARNING_CODES.W_CHAPTER_STATUS_SLOT_MISSING,
        message: `第 ${section.index} 章写了「状态说明：${section.statusNote}」，但模板章节里没有「${CHAPTER_SLOTS.statusNote}」槽位，未写入`
      });
    }
  }

  const mainImage = chapterPlan.mainImage?.name ? named[chapterPlan.mainImage.name] : undefined;
  const mainImageName = chapterPlan.mainImage?.name ?? '主图槽';
  const mainImageHint = chapterPlan.mainImageHint?.name
    ? named[chapterPlan.mainImageHint.name]
    : undefined;
  let image = false;
  let images = 0;
  const wanted = ctx.assets.filter((a) => a.type !== 'skip');
  const maxStack = ctx.geometry?.mainImage?.maxStack ?? 6;
  const stack = wanted.slice(0, maxStack);
  if (wanted.length > stack.length) {
    ctx.warnings.push({
      code: SOFT_WARNING_CODES.W_CHAPTER_IMAGE_CLIPPED,
      message: `第 ${section.index} 章「${section.name}」给了 ${wanted.length} 张主图，超过上限 ${maxStack}，只落前 ${maxStack} 张`
    });
  }
  if (mainImage) {
    if (stack.length > 0) {
      image = await applyAsset(backend, mainImage, stack[0]!);
      if (image) images += 1;
      // 模板的 `主图占位` 是虚线框：只换 fill 会留一圈虚线压在截图上。
      if (backend.clearStrokes) await backend.clearStrokes([mainImage.id]);
      if (mainImageHint) await backend.deleteNodes([mainImageHint.id]);
      if (stack.length > 1) {
        const extra = await stackChapterImages(backend, mainImage, stack.slice(1), ctx, section.index);
        images += extra;
        if (extra > 0) image = true;
      }
    } else {
      if (backend.clearFills) await backend.clearFills([mainImage.id]);
      // 原稿截图清掉之后不能留个空洞：一层中性色 + 虚线，一眼看出这是占位。
      // 灰阶跟着文档底色走：深色稿（蛋仔 #232429）上刷白块比留空还扎眼。
      if (backend.setNodePaint) {
        const paint = placeholderPaint(ctx.docBackground, ctx.geometry?.placeholder);
        await backend.setNodePaint({
          nodeId: mainImage.id,
          fill: paint.fill,
          stroke: paint.stroke,
          strokeWeight: 2,
          dash: true
        });
        // 板是这里面刷的，文案色也得跟着板走，否则黑字压深板。
        const hintFill = placeholderHintPaint(paint.fill);
        if (mainImageHint && hintFill) await backend.setNodePaint({ nodeId: mainImageHint.id, fill: hintFill });
      }
    }
  } else if (stack.length > 0) {
    // 槽位名对不上时，资产根本落不到画布；只靠打标阶段的「缺槽位」告警
    // 会让人以为图画上去了（真机反馈 #2 的 imagesPlaced:0 就是这么来的）。
    ctx.warnings.push({
      code: SOFT_WARNING_CODES.W_MAIN_SLOT_MISSING,
      message: `第 ${section.index} 章「${section.name}」找不到主图槽「${mainImageName}」，主图资产未落图`,
      context: section.name
    });
  }

  // 说明栏是绝对定位压在舞台上的模板（燕云：舞台 2400 宽，说明栏从 x=625 盖上来）时，
  // 占位文案在舞台里居中就会正好落在被盖住的区域，看起来像压在簇正文上。
  // 只把文案挤进「舞台没被盖住的那条」，占位板本身不动。
  if (mainImage && mainImageHint && !image) {
    await fitHintIntoVisibleBand(backend, mainImage.id, mainImageHint.id, host.id);
  }

  const clusters: PartsClusterLayout[] = [];
  let figuresPlaceholder = 0;
  for (let i = 0; i < section.clusters.length; i += 1) {
    const cluster = section.clusters[i];
    if (!cluster) continue;
    if (!clusterPlan.figure && cluster.bullets.some(isFigureSlotBullet)) {
      ctx.warnings.push({
        code: SOFT_WARNING_CODES.W_FIGURE_DROPPED,
        message: `第 ${section.index} 章：模板没有配图槽（声明未给 figure），「${cluster.title}」的配图被丢弃`
      });
    }
    await stage(`chapter.cluster${i + 1}`, async () => {
      const roleBlocks = rolesRenderMode(clusterPlan.roles);
      const node = await instantiate(b, ctx.clusterKey, cluster.title, ctx.pageId);
      await b.reparentNode({ nodeId: node.id, newParentId: host.id });
      await resetHiddenPool(
        backend,
        node,
        clusterPlan.hiddenPool === 'keep' ? 'reuse' : 'ignore',
        ctx.warnings
      );
      // 职能/编号的写法差异：不是组件变体 / 不显示编号时，簇里的载体没有意义，
      // 留着只会把原稿角色一起带进产物。
      if (roleBlocks === 'insert') {
        // 组件变体：职能由「职能标记」实例承载，簇里的编辑器残留要先按 md 取舍，
        // 否则母版预置的三行会全部显示（真机 2026-11-16：燕云每簇多两行、同步 9 条 conflicts）。
        await syncRoleCarriers(backend, node, cluster, ctx.roleBlocks, ctx.warnings);
        await ensureRoleTags(backend, node, cluster, ctx.roleBlocks);
      } else {
        await deleteMatching(b, node.id, (n) => isRoleFrameNode(n));
      }
      // 声明里没有编号槽 = 模板不显示编号；残留载体留着会把原稿编号带进产物。
      if (!clusterPlan.number) {
        await deleteMatching(
          b,
          node.id,
          (n) => n.name === (clusterPlan.number?.name ?? CLUSTER_SLOTS.number)
        );
      }
      // `inline-suffix`：职能拼在正文句尾（蛋仔这类模板没有职能位），拼装与同步
      // 共用 `withInlineRoleSuffix`，否则每次同步都会以为条目被改过。
      const inline = inlineSubtitles(
        roleBlocks === 'suffix' ? withInlineRoleSuffix(cluster) : cluster,
        ruleOf(ctx.caps, 'clusterGroups').render?.subgroup
      );
      // 模板没有配图槽时，`配图：` 条目已在上面告警丢弃；这里从条目里摘掉，
      // 否则填充链路会以为要插图（多宿主模板会因此被判结构冲突）。
      const effective = !clusterPlan.figure ? stripFigureBullets(inline) : inline;
      const figureName = clusterPlan.figure?.name ?? CLUSTER_SLOTS.figure;
      const seedId = await findNamed(backend, node.id, figureName);
      const nestedSeed = seedId !== undefined && (await backend.getNodeInfo(seedId)).parentId !== node.id;
      const imageSeed = makeImageSeed(seedId);
      await fillCluster(
        tracedDeletes(b),
        node,
        effective,
        undefined,
        i + 1,
        imageSeed,
        section.index,
        i,
        ctx.figures,
        ctx.roleBlocks
      );
      // 种子槽在簇内被删过一次就说明它只是克隆源，用完必须清掉：
      // 以前 parts 路径从不 flush，于是每簇都多留一个模板原生的空 `配图` 框。
      // md 没写 `配图：` 时不删——那个槽要留着被隐藏（`loose` 三态里的 hidden）。
      // 嵌套宿主采用顺序重建，无图也应清除已标记的原生种子；扁平 loose 语义不变。
      if (nestedSeed || effective.bullets.some(isFigureSlotBullet)) await imageSeed.flush(b);
      // 同一棵簇子树要扫两遍：一遍算版面清单，一遍补灰板和占位文案。
      // 合成一次——4000 节点的簇一次扫描就是 1.7s 级，翻倍直接顶到超时线。
      const { nodes: clusterNodes } = await backend.scanSubtree(node.id, 20000);
      // 句尾职能上色：旧单件路径一直有，声明化路径漏了，蛋仔稿的 `@GUI` 会写成黑字。
      // 复用这次版面扫描的结果，不额外扫一遍。
      if (roleBlocks === 'suffix') await paintRoleTokens(backend, node.id, clusterNodes);
      const layout = await collectClusterLayout(backend, node, effective, clusterNodes, ctx.roleBlocks);
      clusters.push(layout);
      // `instance` 形态：序号实例在每个说明块（簇）的标题行，按 numbering 写簇序号。
      if (badgeRenderMode(clusterPlan.badge) === 'instance') {
        await writeInstanceBadge(
          backend,
          node.id,
          clusterPlan.blockId,
          clusterPlan.badge!,
          clusterNumber(clusterPlan.numbering, i, ctx.clustersBefore),
          ctx.warnings
        );
      }
      // md 声明了配图却没有资产——以前是**完全静默**的：图位空着，warnings 里一个字
      // 都没有。逐条报出来，别让人对着一张缺图文档猜。
      const imageBullets = cluster.bullets.filter(isFigureSlotBullet);
      const prefix = `${section.index}/${i + 1}`;
      for (let k = 0; k < imageBullets.length; k += 1) {
        const desc = stripImageBulletPrefix(imageBullets[k]!);
        const asset = ctx.figures.lookup(prefix, k + 1, desc);
        if (asset?.type === 'figma_node' || asset?.type === 'skip') continue;
        figuresPlaceholder += 1;
        ctx.warnings.push({
          code: SOFT_WARNING_CODES.W_FIGURE_ASSET_MISSING,
          message:
            `第 ${section.index} 章「${cluster.title}」第 ${k + 1} 张配图没有资产` +
            `（assetMap["${prefix}/${k + 1}"] 缺失），已留占位灰板`,
          context: `${prefix}/${k + 1}`
        });
      }
      // md 没写 `配图：` 时，模板常驻的配图槽不该在版面上占一块空灰板。
      // `loose` 已经是「没被任何 `配图：` 认领」的槽，直接藏整组——组里还有
      // 占位文案，只藏矩形会把「配图占位：待手动替换」留在图上（真机踩过）。
      const loose = layout.looseNodes ?? [];
      if (loose.length > 0 && backend.setNodeVisible) {
        for (const id of loose) await backend.setNodeVisible(id, false);
      }
      if (backend.setNodePaint) {
        // 没放图的配图槽要自己补上占位灰板：编译期把图清空了，GROUP 本身又没有
        // 填充，只靠模板原样会是一块全透明的洞。判据是矩形有没有 IMAGE 填充。
        const paint = placeholderPaint(ctx.docBackground, ctx.geometry?.placeholder);
        const hintFill = placeholderHintPaint(paint.fill);
        const inCluster = clusterNodes;
        const figureRectName = clusterPlan.figureRect?.name ?? CLUSTER_SLOTS.figureRect;
        const figureHintName = clusterPlan.figureHint?.name ?? CLUSTER_SLOTS.figureHint;
        const empty = inCluster.filter(
          (n) => n.name === figureRectName && n.hasImageFill !== true
        );
        for (const rect of empty) {
          await backend.setNodePaint({
            nodeId: rect.id,
            fill: paint.fill,
            stroke: paint.stroke,
            strokeWeight: 2,
            dash: true
          });
          const hint = inCluster.find(
            (n) => n.name === figureHintName && n.parentId === rect.parentId
          );
          if (hintFill && hint) await backend.setNodePaint({ nodeId: hint.id, fill: hintFill });
          // 几何统一交给归一：以前这里用 centerHint 把文案压在灰板正中，但克隆
          // 出来的槽本来就畸形，居中只会把畸形坐实（真机第 2 张起文案飞出框外）。
          if (backend.normalizeFigureSlot && rect.parentId) {
            try {
              await backend.normalizeFigureSlot({ groupId: rect.parentId });
            } catch {
              /* 归一失败只影响这一块灰板的观感，不该中断整篇 */
            }
          }
        }
      }
    });
  }

  // 标号形态由声明决定：container 克隆母版，instance 已逐簇改数字，none 不生成。
  const badgeMode = badgeRenderMode(clusterPlan.badge);
  if (badgeMode === 'none' && section.clusters.length > 0) {
    // 与旧 placeBadges 的判定一致：模板不生成图上标号时给出提示，不同时发两条。
    ctx.warnings.push({
      code: SOFT_WARNING_CODES.W_BADGE_UNPLACED,
      message: `第 ${section.index} 章：模板不生成图上标号（声明 badge.mode = none），标号未摆放`
    });
  }
  const bubbles =
    badgeMode === 'container'
      ? await stage('chapter.badges', () =>
          placeBadges(
            backend,
            chapter.id,
            section.clusters.length,
            section.index,
            ctx.warnings,
            'container',
            [],
            ctx.geometry,
            ctx.badgeAnchors
              ? pickAnchors(ctx.badgeAnchors, section.index, section.clusters.length)
              : undefined,
            true,
            clusterPlan.numbering === 'global' ? ctx.clustersBefore : 0
          )
        )
      : [];
  bubbles.forEach((bubble, i) => {
    const entry = clusters[i];
    if (entry) entry.bubbleId = bubble.id;
  });

  // 章节高度贴合内容 + 左列与说明栏等高（同步改完簇集合也要跑这一步）。
  await stage('chapter.fit', () => refreshChapterGeometry(backend, chapter.id, ctx.geometry));

  return {
    image,
    images,
    clusters,
    figuresPlaceholder,
    bubbles: bubbles.map((bubble, i) => ({
      section: section.index,
      cluster: i + 1,
      nodeId: bubble.id
    }))
  };
}

/**
 * 簇级 `@角色` → 右上角变体实例。
 *
 * 组件里通常有一个空的 `职能标记` 载体（绝对定位在标题行右侧）。这里按 md 的
 * `cluster.roles` 逐个实例化声明的变体；已有的同名实例保留，不清空正文。
 * 没有载体 / 没有 key 时静默跳过——老模板维持既有行为。
 */
async function ensureRoleTags(
  backend: FigmaBackend,
  clusterRoot: NodeInfo,
  cluster: SemanticCluster,
  roleBlocks: RoleBlockRuntime | undefined
): Promise<void> {
  if (!roleBlocks || cluster.roles.length === 0) return;
  const prefix = roleBlocks.config.variantPrefix;
  const { nodes } = await backend.scanSubtree(clusterRoot.id, 400);
  const carrier = nodes.find((n) => n.name === CLUSTER_SLOTS.roleFrame);
  if (!carrier) return;
  // 旧式载体（里头是一串 `@角色` 文本）由 syncRoleCarriers 显隐，不要再去 import 变体实例：
  // 那些 key 可能取不到，会把整轮渲染挂住。
  const legacyTexts = nodes.filter(
    (n) => n.type === 'TEXT' && (n.characters ?? '').trim().startsWith('@')
  );
  if (legacyTexts.length > 0) return;
  const have = new Set(
    nodes
      .filter((n) => String(n.name ?? '').startsWith(prefix))
      .map((n) => roleOfVariantName(String(n.name), prefix))
      .filter((r): r is string => typeof r === 'string')
  );
  if (backend.setAutoLayout && carrier.layoutMode !== 'HORIZONTAL') {
    try {
      await backend.setAutoLayout({
        nodeId: carrier.id,
        mode: 'HORIZONTAL',
        itemSpacing: 12,
        padding: { top: 0, right: 0, bottom: 0, left: 0 },
        hugHeight: true,
        counterAlign: 'CENTER'
      });
    } catch {
      /* 载体不是自动布局也能摆，只是位置由模板决定 */
    }
  }
  if (!backend.instantiateByKey) return;
  // `- @角色：正文` 走条目路径（fillCluster 自己实例化），这里只补「簇级注记」的角色。
  const bulletRoles = new Set(
    cluster.bullets
      .map((b) => parseRoleBullet(b)?.role)
      .filter((r): r is string => typeof r === 'string')
  );
  for (const role of [...new Set(cluster.roles)]) {
    if (have.has(role) || bulletRoles.has(role)) continue;
    const key = roleBlocks.variantKeys?.get(role);
    if (!key) continue;
    try {
      await backend.instantiateByKey({
        componentKey: key,
        parentId: carrier.id,
        name: `${prefix}${role}`
      });
      have.add(role);
    } catch {
      // 变体 key 不可用（跨文件未发布 / 精简后端）时保持现状，不因标签缺一位中断整篇。
    }
  }
}

/**
 * 条目清单：渲染完读回节点上的实际文字。
 *
 * markdown 到画布中间有规范化（职能后缀、加粗标记、`配图：` 前缀），拿原文当
 * 「上次写入的值」会让同步每次都判成"改过"。配图没有文字可读，用它在 md 里的
 * 描述（顺序与 `配图：` 条目一致）。
 */
async function collectClusterLayout(
  backend: FigmaBackend,
  node: NodeInfo,
  cluster: SemanticCluster,
  preScanned?: NodeInfo[],
  roleBlocks?: RoleBlockRuntime
): Promise<PartsClusterLayout> {
  const nodes = preScanned ?? (await backend.scanSubtree(node.id, 20000)).nodes;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const figureTexts = cluster.bullets.filter(isFigureSlotBullet).map(stripImageBulletPrefix);
  const rolePrefix = roleBlocks?.config.variantPrefix ?? '职能标记=';
  const ordered = clusterItems(nodes, node.id, rolePrefix);

  // 哪个配图槽是真的放了图？看组里 `配图占位` 矩形的 IMAGE 填充。
  // 不能按「第几个配图槽」猜——填充逻辑会把图放到新克隆的槽上，按序号猜会把
  // 有图的那个判成多余；也不能读 GROUP 自己的 fills（组没有填充，恒为空）。
  const withImage = new Set<string>();
  for (const n of nodes) {
    if (n.name !== CLUSTER_SLOTS.figureRect || n.hasImageFill !== true) continue;
    let cur = n.parentId;
    while (cur && cur !== node.id) {
      const parent = byId.get(cur);
      if (parent?.name === CLUSTER_SLOTS.figure) {
        withImage.add(cur);
        break;
      }
      cur = parent?.parentId;
    }
  }

  // 配图槽的「占位文案」，用来认领哪个槽是这次真正用到的。
  // 不能按序号猜：克隆出来的槽追加在末尾，母版自带的空槽反而排在前头。
  const hintOf = (figureId: string): string | undefined => {
    let cur = figureId;
    for (;;) {
      const kids = nodes.filter((n) => n.parentId === cur);
      const text = kids.find((n) => n.type === 'TEXT');
      if (text) return text.characters ?? '';
      if (kids.length === 0) return undefined;
      const next = kids.find((n) => n.type === 'GROUP' || n.type === 'FRAME');
      if (!next) return undefined;
      cur = next.id;
    }
  };

  const items: PartsItemLayout[] = [];
  const loose: string[] = [];
  const claimed = new Set<string>();
  let figureIndex = 0;
  for (const { id, t } of ordered) {
    if (t === 'role') {
      const bodyId = await findRoleBlockBody(backend, id, roleBlocks?.config.labelTextName ?? '文本');
      items.push({ nodeId: id, t, text: bodyId ? byId.get(bodyId)?.characters ?? '' : '',
        role: roleOfVariantName(byId.get(id)!.name, rolePrefix) });
      continue;
    }
    if (t !== 'figure') {
      items.push({ nodeId: id, t, text: byId.get(id)?.characters ?? '' });
      continue;
    }
    const wants = figureTexts[figureIndex];
    // 有 IMAGE 填充的必须算用到；没图时（`figma_node` 缺失等）用占位文案对账。
    const used =
      withImage.has(id) || (wants !== undefined && hintOf(id) === `配图占位：${wants}`);
    if (!used || wants === undefined) {
      loose.push(id);
      continue;
    }
    claimed.add(id);
    items.push({ nodeId: id, t, text: wants });
    figureIndex += 1;
  }

  // 兜底：`ordered` 不一定数得到模板自带的每一个空槽（簇内嵌套、条目顺序与槽位
  // 顺序不一致都会漏）。真机上因此留下 27 个没被隐藏的空「配图」框。这里按
  // 「子树里所有配图组 − 已认领」求差集，保证每个槽都有结局。
  for (const n of nodes) {
    if (n.name !== CLUSTER_SLOTS.figure || claimed.has(n.id) || loose.includes(n.id)) continue;
    if (withImage.has(n.id)) continue;
    loose.push(n.id);
  }
  // 裸矩形槽（蛋仔这类没有外层 GROUP）：直接挂在簇下、没填图的就是空槽。
  for (const n of nodes) {
    if (n.name !== CLUSTER_SLOTS.figureRect) continue;
    if (n.parentId !== node.id || n.hasImageFill === true) continue;
    if (loose.includes(n.id)) continue;
    loose.push(n.id);
  }
  return {
    nodeId: node.id,
    title: cluster.title,
    roles: cluster.roles,
    items,
    ...(loose.length > 0 ? { looseNodes: loose } : {})
  };
}

/**
 * 隐藏备用池：`reuse` 直接用（模板里的隐藏槽就是池子），其余策略先把池子删掉，
 * 免得隐藏节点参与编号、或残留旧文案混进产物。
 */
async function resetHiddenPool(
  backend: FigmaBackend,
  cluster: NodeInfo,
  policy: TemplatePack['capabilities']['hiddenPool'],
  warnings: SoftWarning[]
): Promise<void> {
  if (ruleFor('hiddenPool', policy).render?.hiddenPool === 'keep') return;
  const { nodes } = await backend.scanSubtree(cluster.id, 400);
  const hidden = nodes.filter((n) => n.visible === false && n.id !== cluster.id).map((n) => n.id);
  // 逐个删：整批删一个藏着别的库实例的隐藏节点时，插件会卡过 Bridge 的 10s 上限。
  // 删不掉也只是留个隐藏节点（不可见、不参与成图），不该让整篇渲染失败。
  let left = 0;
  for (const id of hidden) {
    try {
      await backend.deleteNodes([id]);
    } catch {
      left += 1;
    }
  }
  if (left > 0) {
    warnings.push({
      code: SOFT_WARNING_CODES.W_HIDDEN_POOL_LEFT,
      message: `「${cluster.name}」的隐藏备用池有 ${left} 个节点没删掉（Bridge 超时），它们仍是隐藏状态，不影响成图`
    });
  }
}

/**
 * component-variant：模板自带的职能行按 md 的 `@角色` 取舍。
 *
 * 母版可能预置多个角色实例（燕云三个，带占位正文）。md 只声明本簇用到谁：
 *   - 未标注 → 隐藏（不删：版面按行排，删了会塌一截）；
 *   - 标注且 md 没给正文 → 显示，清空模板占位正文（该模式 md 只写角色名）；
 *   - 标注且 md 用 `@角色：正文` → 隐藏模板载体，正文由新建实例承载。
 * 只认带角色后缀的载体；只叫 `职能标记` 的纯容器（官方 1.14）不动。
 */
async function syncRoleCarriers(
  backend: FigmaBackend,
  clusterRoot: NodeInfo,
  cluster: SemanticCluster,
  roleBlocks: RoleBlockRuntime | undefined,
  warnings: SoftWarning[]
): Promise<void> {
  if (!roleBlocks) return;
  const prefix = roleBlocks.config.variantPrefix;
  const annotated = new Set(cluster.roles);
  const mdBodies = new Map<string, string>();
  for (const bullet of cluster.bullets) {
    const parsed = parseRoleBullet(bullet);
    if (parsed) mdBodies.set(parsed.role, parsed.text);
  }
  const { nodes } = await backend.scanSubtree(clusterRoot.id, 400);
  const parentById = new Map(nodes.map((n) => [n.id, n.parentId]));
  let left = 0;
  for (const n of nodes) {
    if (n.id === clusterRoot.id) continue;
    const name = String(n.name ?? '');
    if (!name.startsWith(prefix)) continue;
    const role = roleOfVariantName(name, prefix);
    if (!role) continue; // 纯容器：可能是实例落点，不动
    const keep = annotated.has(role) && !mdBodies.has(role);
    if (!keep) {
      if (n.visible !== false && typeof backend.setNodeVisible === 'function') {
        try {
          await backend.setNodeVisible(n.id, false);
        } catch {
          left += 1;
        }
      }
      continue;
    }
    // 只有「标签 + 正文」两段式旧载体才清正文；单段的是标签实例（`职位=…注意`），
    // 清空会把标签文字变成空色块。只用本次扫描结果判断，不再额外读节点。
    const textCount = nodes.filter((t) => {
      if (t.type !== 'TEXT') return false;
      let p = t.parentId;
      while (p) {
        if (p === n.id) return true;
        p = parentById.get(p);
      }
      return false;
    }).length;
    if (textCount <= 1) continue;
    const bodyId = await findRoleBlockBody(backend, n.id, roleBlocks.config.labelTextName);
    if (!bodyId) continue;
    try {
      await backend.setTextContent(bodyId, '');
    } catch {
      left += 1;
    }
  }
  if (left > 0) {
    warnings.push({
      code: SOFT_WARNING_CODES.W_ROLE_CARRIER_LEFT,
      message:
        `「${clusterRoot.name}」有 ${left} 个模板职能行没能按 md 角色处理（Bridge 超时），` +
        '可能多显示一行或残留占位正文'
    });
  }
}

/** 摘掉 `配图：` 条目（模板没有配图槽时用）：整簇与各分组一起过滤，保持两者一致。 */
function stripFigureBullets(cluster: SemanticCluster): SemanticCluster {
  const keep = (bullets: string[]): string[] => bullets.filter((b) => !isFigureSlotBullet(b));
  return {
    ...cluster,
    bullets: keep(cluster.bullets),
    groups: cluster.groups.map((g) => ({ ...g, bullets: keep(g.bullets) }))
  };
}

/** `inline-subtitle`：`####` 不占槽位，作为该组首行的前缀写入。 */function inlineSubtitles(
  cluster: SemanticCluster,
  subgroup: RenderRule['subgroup'] | undefined
): SemanticCluster {
  if (subgroup !== 'inline') return cluster;
  const bullets: string[] = [];
  for (const group of cluster.groups) {
    const title = group.title;
    group.bullets.forEach((bullet, i) => {
      bullets.push(title && i === 0 ? `${title}：${bullet}` : bullet);
    });
  }
  return { ...cluster, groups: [{ title: null, bullets }], bullets };
}


async function findNamed(
  backend: FigmaBackend,
  rootId: string,
  name: string
): Promise<string | undefined> {
  const { nodes } = await backend.scanSubtree(rootId, 20000);
  return nodes.find((n) => n.name === name)?.id;
}

/** 删掉子树里符合条件的节点（顶层匹配即整棵删）。 */
async function deleteMatching(
  backend: FigmaBackend,
  rootId: string,
  match: (n: NodeInfo) => boolean
): Promise<void> {
  const { nodes } = await backend.scanSubtree(rootId, 20000);
  const hits = nodes.filter((n) => n.id !== rootId && match(n)).map((n) => n.id);
  if (hits.length > 0) await backend.deleteNodes(hits);
}

function isRoleFrameNode(n: NodeInfo): boolean {
  return n.type === 'FRAME' && isRoleFrame(n.name);
}

/** 给删除操作加上「删的是谁」的上下文；失败时能直接看到节点名与类型。 */
function tracedDeletes(backend: FigmaBackend): FigmaBackend {
  const wrapped = Object.create(backend) as FigmaBackend;
  wrapped.deleteNodes = async (ids: string[]) => {
    try {
      await backend.deleteNodes(ids);
    } catch (e) {
      let detail = '';
      try {
        const infos = await backend.getNodesInfo(ids.slice(0, 5));
        detail = infos.map((i) => `${i.name}[${i.type}]`).join(', ');
      } catch {
        detail = '(names unavailable)';
      }
      throw new Error(
        `deleteNodes(${ids.length})${detail ? ` ${detail}` : ''}: ${(e as Error).message}`
      );
    }
  };
  return wrapped;
}

/** 每个后端方法失败时带上方法名：真机报错能直接定位到那一次调用。 */
function tracedBackend(backend: FigmaBackend): FigmaBackend {
  return new Proxy(backend, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== 'function') return value;
      return async (...args: unknown[]) => {
        try {
          return await (value as (...a: unknown[]) => Promise<unknown>).apply(target, args);
        } catch (e) {
          throw new Error(`${String(prop)}: ${(e as Error).message}`);
        }
      };
    }
  }) as FigmaBackend;
}

function stripIndexPrefix(s: string): string {
  return s.replace(/^\s*\d+\s*[.、．]\s*/, '');
}
