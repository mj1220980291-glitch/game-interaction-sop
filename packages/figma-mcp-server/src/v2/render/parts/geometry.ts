/**
 * 多部件文档的几何收尾：章节高度、左列贴合、标号摆放。
 *
 * 渲染和同步都要用：同步新增一个簇之后，章节高度与标号数量都得跟着变，
 * 否则画布上会出现"簇多了但标号还是两个、章节下方多出一截空白"。
 *
 * Spec: openspec/changes/parts-doc-reconcile-sync (D5)
 */

import type { FigmaBackend, NodeInfo } from '../../figma-client.js';
import type { SoftWarning } from '../../ir.js';
import { SOFT_WARNING_CODES } from '../../ir.js';
import { MAIN_IMAGE_SIZE } from '../../template-map.js';
import {
  BADGE_MASTER_NAME,
  CHAPTER_SLOTS,
  isBadgeFrame,
  isBadgeMaster
} from '../../template-slots.js';
import { bubbleOffset } from '../../render.js';
import type { TemplateGeometry } from '../../template/schema.js';
import { clampAnchor, isOutOfRange, isTextAnchor, type BadgeAnchor, type CoordBadgeAnchor } from '../../badge-anchor.js';
import { resolveTextAnchors, type ImageRect } from '../../badge-resolve.js';
import { ruleFor } from '../../capability-contract.js';

export const PARTS_GEOMETRY_CODES = {
  BADGE_MASTER_MISSING: 'V2_RENDER_BADGE_MASTER_MISSING'
} as const;

function fail(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

/** 章节高度贴合内容；自动布局的章节高度是算出来的，跳过。 */
export async function fitChapterHeight(backend: FigmaBackend, chapterId: string, geom?: TemplateGeometry): Promise<void> {
  if (typeof backend.resizeNode !== 'function') return;
  const info = await backend.getNodeInfo(chapterId);
  if (info.layoutMode === 'HORIZONTAL' || info.layoutMode === 'VERTICAL') return;
  const top = info.absoluteBoundingBox?.y ?? 0;
  let bottom = 0;
  for (const childId of info.childIds ?? []) {
    const child = await backend.getNodeInfo(childId);
    const box = child.absoluteBoundingBox;
    if (!box) continue;
    bottom = Math.max(bottom, box.y + box.height);
  }
  const height = Math.max(bottom - top, 1);
  if (Math.abs(height - (info.absoluteBoundingBox?.height ?? 0)) > 1) {
    await backend.resizeNode(chapterId, info.absoluteBoundingBox?.width ?? geom?.chapterWidth ?? 2209, height);
  }
}

/**
 * 左列（标题 + 舞台）高度是模板写死的，说明栏随文案变长后两列底边不齐。
 *
 * **章节是自动布局时不要拉**：那正是「左列 1920×10873」的来源——把 HUG 改成
 * 固定高，主图下面留几千 px 空白，同步还会把这个固定高当既成事实越滚越大
 * （真机 2026-11-03：create 后 1200 HUG，4 次同步后变 6716 FIXED）。
 * 自动布局章节的对齐交给 `counterAxisAlignItems = MIN` + 两列各自 HUG。
 */
export async function stretchLeftColumn(backend: FigmaBackend, chapterId: string): Promise<void> {
  if (typeof backend.resizeNode !== 'function') return;
  const info = await backend.getNodeInfo(chapterId);
  // 旧的非自动布局章节才需要手工对齐底边。
  if (info.layoutMode === 'HORIZONTAL' || info.layoutMode === 'VERTICAL') return;
  let taller = 0;
  let left: NodeInfo | undefined;
  for (const childId of info.childIds ?? []) {
    const child = await backend.getNodeInfo(childId);
    const box = child.absoluteBoundingBox;
    if (!box) continue;
    if (child.name === CHAPTER_SLOTS.leftColumn) left = child;
    else taller = Math.max(taller, box.height);
  }
  const box = left?.absoluteBoundingBox;
  if (!left || !box || taller <= box.height + 1) return;
  await backend.resizeNode(left.id, box.width, taller);
}

/** 章节的两条几何收尾，渲染与同步共用。 */
export async function refreshChapterGeometry(
  backend: FigmaBackend,
  chapterId: string,
  geom?: TemplateGeometry
): Promise<void> {
  await fitChapterHeight(backend, chapterId, geom);
  await stretchLeftColumn(backend, chapterId);
}

async function findNamed(
  backend: FigmaBackend,
  rootId: string,
  name: string
): Promise<string | undefined> {
  const { nodes } = await backend.scanSubtree(rootId, 20000);
  return nodes.find((n) => n.name === name)?.id;
}

/**
 * 按簇数重摆标号：只留母版，其余按网格克隆。
 *
 * `known` 是已经存在的标号（同步时来自画布），数量不够才克隆新的；
 * 多出来的删掉。没有锚点时不动已有坐标（设计师手工挪过的保留）；
 * 给了锚点就以锚点为准重摆，包括本来就存在的标号。
 */
export async function placeBadges(
  backend: FigmaBackend,
  chapterId: string,
  clusterCount: number,
  chapterIndex: string,
  warnings: SoftWarning[],
  badges: 'container' | 'manual' | 'none',
  known: NodeInfo[] = [],
  geom?: TemplateGeometry,
  /**
   * 每簇的标号锚点（主图归一化坐标）。给了就按锚点摆，缺的退回网格并告警；
   * 整表 `undefined` = 调用方没启用锚点，行为与改动前完全一致。
   */
  anchors?: Array<BadgeAnchor | undefined>,
  /** 缺锚点是否逐簇告警。同步只改几个锚点时可传 false，避免刷屏。 */
  warnMissing = true,
  /**
   * 标号起始偏移。`numbering: global` 时传入前面章节的簇数，编号跨章连续；
   * 缺省 0 = 每章从 1 开始（现状）。
   */
  numberOffset = 0
): Promise<NodeInfo[]> {
  if (clusterCount === 0) return [];
  if (ruleFor('badgeSlot', badges).render?.badgeCount !== 'clusters') {
    warnings.push({
      code: SOFT_WARNING_CODES.W_BADGE_UNPLACED,
      message: `第 ${chapterIndex} 章：模板不支持图上标号（badgeSlot = ${badges}），标号未摆放`
    });
    return [];
  }

  const containerId = await findNamed(backend, chapterId, CHAPTER_SLOTS.badgeContainer);
  if (!containerId) {
    throw fail(
      PARTS_GEOMETRY_CODES.BADGE_MASTER_MISSING,
      `第 ${chapterIndex} 章：找不到标号容器「${CHAPTER_SLOTS.badgeContainer}」——重编该项目的模板`
    );
  }
  const container = await backend.getNodeInfo(containerId);
  const children = container.childIds ? await backend.getNodesInfo(container.childIds) : [];
  const master =
    children.find((c) => isBadgeMaster(c.name)) ?? children.find((c) => isBadgeFrame(c.name));
  if (!master) {
    throw fail(
      PARTS_GEOMETRY_CODES.BADGE_MASTER_MISSING,
      `第 ${chapterIndex} 章：标号容器里没有母版「${BADGE_MASTER_NAME}」——重编该项目的模板`
    );
  }

  // 标号要贴在主图上，而主图不一定是 1920×1080（蛋仔 1200×745）。
  // 网格本身仍按 1920×1080 的目标位置定义，这里换算到主图的实际矩形。
  const image = await imageRectInContainer(backend, chapterId, container);
  const rect = image.rect;

  // 文本锚点必须在这里解析：主图实例已经贴好了，控件坐标是最终坐标。
  const targets = anchors
    ? await resolveTextAnchors({
        backend,
        searchRootId: image.imageId ?? chapterId,
        rect,
        anchors,
        sectionIndex: chapterIndex,
        warnings
      })
    : undefined;

  // 气泡自己也得跟主图一样大：留着 1920×1080 会盖住说明栏。
  if (backend.resizeNode && (container.layoutMode ?? 'NONE') === 'NONE') {
    const needsResize =
      Math.abs((container.absoluteBoundingBox?.width ?? 0) - rect.width) > 1 ||
      Math.abs((container.absoluteBoundingBox?.height ?? 0) - rect.height) > 1;
    if (needsResize) await backend.resizeNode(containerId, rect.width, rect.height);
  }

  const existing = known.length > 0 ? known : [];
  // 删除时序：**先补齐、后清理**。
  //
  // 旧顺序是「先删所有不在 known 里的标号，再克隆」——克隆中途断连/超时就留下
  // 一份标号比簇少的文档（M3 的 03 章少一个号只能这么解释，而且零告警）。
  // 反过来的代价只是短暂的「多几个标号」，失败时人的直觉也更接近真相。
  if (master.visible !== false && backend.setNodeVisible) {
    await backend.setNodeVisible(master.id, false);
  }

  const out: NodeInfo[] = [];
  for (let i = 0; i < clusterCount; i += 1) {
    const num = numberOffset + i + 1;
    const already = existing[i];
    const anchor = targets?.[i];
    if (targets) {
      if (!anchor) {
        // 文本锚点解析失败时已经报过 TEXT_NOT_FOUND，这里不再报第二遍。
        const source = anchors?.[i];
        const textAlreadyWarned = source !== undefined && isTextAnchor(source);
        if (warnMissing && !textAlreadyWarned) {
          warnings.push({
            code: SOFT_WARNING_CODES.W_BADGE_ANCHOR_MISSING,
            message: `第 ${chapterIndex} 章第 ${i + 1} 个簇没有标号锚点（badgeAnchors["${chapterIndex}/${i + 1}"]），标号按模板网格放置`,
            context: `${chapterIndex}/${i + 1}`
          });
        }
      } else if (isOutOfRange(anchor)) {
        warnings.push({
          code: SOFT_WARNING_CODES.W_BADGE_ANCHOR_OUT_OF_RANGE,
          message: `第 ${chapterIndex} 章第 ${i + 1} 个簇的锚点 (${anchor.x}, ${anchor.y}) 超出 0–1，已夹到图内`,
          context: `${chapterIndex}/${i + 1}`
        });
      }
    }
    let bubble = already;
    if (bubble) {
      // 有锚点就以锚点为准重摆（同步时已存在的标号也算）；没锚点保持原地，
      // 免得覆盖设计师手工拖过的坐标。
      if (anchor) {
        const at = badgePosition(i, rect, master, geom, anchor);
        await backend.moveNode(bubble.id, at.x, at.y);
      }
    } else {
      const created = await backend.cloneNode({ sourceId: master.id, parentId: containerId });
      if (backend.renameNode) await backend.renameNode(created.id, `标号/${num}`);
      const at = badgePosition(i, rect, master, geom, anchor);
      await backend.moveNode(created.id, at.x, at.y);
      if (backend.setNodeVisible) await backend.setNodeVisible(created.id, true);
      bubble = created;
    }
    await setBadgeNumber(backend, bubble.id, num);
    out.push(bubble);
  }
  // 多出来的标号（簇变少）删掉。
  const surplus = existing.slice(clusterCount).map((b) => b.id);
  if (surplus.length > 0) await backend.deleteNodes(surplus);

  // 不在本次清单里的旧标号：补齐之后再清理，避免「删完没克隆成」。
  const keep = new Set(out.map((b) => b.id));
  const stale = children
    .filter((c) => isBadgeFrame(c.name) && !isBadgeMaster(c.name) && c.id !== master.id)
    .filter((c) => !keep.has(c.id))
    .map((c) => c.id);
  if (stale.length > 0) await backend.deleteNodes(stale);

  await auditBadgeCount(backend, chapterId, containerId, chapterIndex, clusterCount, warnings, numberOffset);
  return out;
}

/**
 * 摆放后自检：容器里可见的标号数必须等于簇数。
 *
 * 真机 M3：渲染返回 `bubbleCount: 16`，两轮只读/改位置脚本之后 03 章只剩 2 个
 * 标号。引擎侧原本没有任何「摆完再数一遍」的检查，所以这种丢失只能靠人眼在
 * 截图里发现。这里重新读一次容器，数量不符就点名缺了哪几号。
 */
async function auditBadgeCount(
  backend: FigmaBackend,
  chapterId: string,
  containerId: string,
  chapterIndex: string,
  clusterCount: number,
  warnings: SoftWarning[],
  numberOffset = 0
): Promise<void> {
  try {
    const container = await backend.getNodeInfo(containerId);
    const kids = container.childIds ? await backend.getNodesInfo(container.childIds) : [];
    const frames = kids.filter((c) => isBadgeFrame(c.name) && !isBadgeMaster(c.name));
    if (frames.length === clusterCount) return;
    const numbers = frames.map((f) => badgeOrdinal(f.name)).sort((a, b) => a - b);
    const missing: number[] = [];
    for (let n = numberOffset + 1; n <= numberOffset + clusterCount; n += 1) {
      if (!numbers.includes(n)) missing.push(n);
    }
    warnings.push({
      code: SOFT_WARNING_CODES.W_BADGE_COUNT_MISMATCH,
      message:
        `第 ${chapterIndex} 章（章节 ${chapterId}）标号自检失败：应有 ${clusterCount} 个，容器里 ${frames.length} 个` +
        (missing.length > 0 ? `，缺 ${missing.join(' / ')} 号` : '') +
        `（现有编号：${numbers.join(',') || '无'}）。用气泡清单对账后重跑同步可补齐`,
      context: chapterIndex
    });
  } catch {
    /* 自检读不到不是渲染失败：画布本身可能已经写成功 */
  }
}

/**
 * 只读：列出一章画布上真实存在的标号（按编号排序），并核对数量。
 *
 * 同步模式用它出具 `bubbles` 清单——渲染期的 id 在同步里拿不到（章节可能没动），
 * 但画布上的编号才是调用方要对账的东西。模板没有图上标号时返回空数组。
 */
export async function readBadges(
  backend: FigmaBackend,
  chapterId: string,
  chapterIndex: string,
  expectedCount: number,
  warnings: SoftWarning[],
  badgeSlot?: 'container' | 'manual' | 'none'
): Promise<NodeInfo[]> {
  // `none` = 模板没有图上标号：空清单且不告警。`manual` 仍照读画布（设计师手工摆的也在里面），
  // 能力表的 badgeCount 把两者合并，暂保留按取值判断（tasks 4.6）。
  if (badgeSlot === 'none') return [];
  // 清单是"附加对账"，读不到不该让整轮同步失败（老后端 / 精简 fake 没有 scanSubtree）。
  let containerId: string | undefined;
  try {
    containerId = await findNamed(backend, chapterId, CHAPTER_SLOTS.badgeContainer);
  } catch {
    return [];
  }
  if (!containerId) return [];
  const container = await backend.getNodeInfo(containerId);
  const children = container.childIds ? await backend.getNodesInfo(container.childIds) : [];
  const frames = children
    .filter((c) => isBadgeFrame(c.name) && !isBadgeMaster(c.name))
    .sort((a, b) => badgeOrdinal(a.name) - badgeOrdinal(b.name));
  // 一个都没有：可能是模板本来就没有图上标号（manual / 老模板）。不冒险告警。
  if (frames.length === 0) {
    if (badgeSlot && ruleFor('badgeSlot', badgeSlot).render?.badgeCount === 'clusters' && expectedCount > 0) {
      warnings.push({
        code: SOFT_WARNING_CODES.W_BADGE_COUNT_MISMATCH,
        message: `第 ${chapterIndex} 章（章节 ${chapterId}）标号自检失败：模板声明 badgeSlot=container，但容器里一个标号都没有（应有 ${expectedCount} 个）`,
        context: chapterIndex
      });
    }
    return [];
  }
  if (frames.length !== expectedCount) {
    const numbers = frames.map((f) => badgeOrdinal(f.name));
    const missing: number[] = [];
    for (let n = 1; n <= expectedCount; n += 1) if (!numbers.includes(n)) missing.push(n);
    warnings.push({
      code: SOFT_WARNING_CODES.W_BADGE_COUNT_MISMATCH,
      message:
        `第 ${chapterIndex} 章（章节 ${chapterId}）标号自检失败：应有 ${expectedCount} 个，画布上 ${frames.length} 个` +
        (missing.length > 0 ? `，缺 ${missing.join(' / ')} 号` : '') +
        `（现有编号：${numbers.join(',') || '无'}）`,
      context: chapterIndex
    });
  }
  return frames;
}

/**
 * 同步后重排标号：只重摆本次新增的那几个。
 *
 * `keepCount` 是同步前的簇数——它的标号位置是设计师的和渲染期的，不能动；
 * 之后的按网格克隆。scratch 搬过来的标号带的是临时文档的坐标，不能留。
 *
 * 返回摆放后的标号节点（对账用）；模板不支持图上标号时返回空数组。
 */
export async function relayoutBadges(
  backend: FigmaBackend,
  chapterId: string,
  chapterIndex: string,
  clusterCount: number,
  keepCount: number,
  badges: 'container' | 'manual' | 'none',
  warnings: SoftWarning[],
  geom?: TemplateGeometry,
  anchors?: Array<BadgeAnchor | undefined>,
  warnMissing = true
): Promise<NodeInfo[]> {
  if (badges !== 'container') return [];
  const containerId = await findNamed(backend, chapterId, CHAPTER_SLOTS.badgeContainer);
  if (!containerId) return [];
  const container = await backend.getNodeInfo(containerId);
  const children = container.childIds ? await backend.getNodesInfo(container.childIds) : [];
  const ordered = children
    .filter((c) => isBadgeFrame(c.name) && !isBadgeMaster(c.name))
    .sort((a, b) => badgeOrdinal(a.name) - badgeOrdinal(b.name));
  const kept = ordered.filter((b) => badgeOrdinal(b.name) <= keepCount).slice(0, clusterCount);
  return placeBadges(
    backend,
    chapterId,
    clusterCount,
    chapterIndex,
    warnings,
    badges,
    kept,
    geom,
    anchors,
    warnMissing
  );
}

function badgeOrdinal(name: string): number {
  const m = /(\d+)\s*$/.exec(name);
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
}

async function imageRectInContainer(
  backend: FigmaBackend,
  chapterId: string,
  container: NodeInfo
): Promise<{ rect: ImageRect; imageId?: string }> {
  const box = container.absoluteBoundingBox;
  const fallback = { x: 0, y: 0, width: MAIN_IMAGE_SIZE.width, height: MAIN_IMAGE_SIZE.height };
  if (!box) return { rect: fallback };
  const imageId = await findNamed(backend, chapterId, CHAPTER_SLOTS.mainImage);
  if (!imageId) return { rect: fallback };
  const image = await backend.getNodeInfo(imageId);
  const img = image.absoluteBoundingBox;
  if (!img) return { rect: fallback, imageId };
  return { rect: { x: img.x - box.x, y: img.y - box.y, width: img.width, height: img.height }, imageId };
}

/**
 * 第 i 个标号落在主图矩形里的位置。
 *
 * `bubbleOffset` 的网格是按 1920×1080 的主图定义的；这里按主图实际宽高等比
 * 缩放，并夹在矩形内，避免标号跑到图外（蛋仔的主图只有 1200×745）。
 */
function badgePosition(
  index: number,
  rect: { x: number; y: number; width: number; height: number },
  master: NodeInfo,
  geom?: TemplateGeometry,
  anchor?: CoordBadgeAnchor
): { x: number; y: number } {
  const [nx, ny] = anchor ? [clampAnchor(anchor).x, clampAnchor(anchor).y] : gridRatio(index, geom);
  const w = master.absoluteBoundingBox?.width ?? geom?.badgeSize?.width ?? 48;
  const h = master.absoluteBoundingBox?.height ?? geom?.badgeSize?.height ?? 48;
  const x = rect.x + nx * rect.width;
  const y = rect.y + ny * rect.height;
  return {
    x: Math.round(Math.min(Math.max(x, rect.x), rect.x + rect.width - w)),
    y: Math.round(Math.min(Math.max(y, rect.y), rect.y + rect.height - h))
  };
}

/**
 * 第 i 个标号的**比例坐标**。
 *
 * 优先用模板实测网格（`geometry.bubbleGrid`，编译期从 `气泡` 里量出来的比例），
 * 没有就退回 `DEFAULT_BUBBLE_GRID`（按 1920×1080 定义）。超出网格长度的按最后
 * 一格的步长延续，避免全叠在同一处。
 */
function gridRatio(index: number, geom?: TemplateGeometry): [number, number] {
  const grid = geom?.bubbleGrid;
  if (grid && grid.length > 0) {
    if (index < grid.length) return [grid[index]!.x, grid[index]!.y];
    const last = grid[grid.length - 1]!;
    const prev = grid.length > 1 ? grid[grid.length - 2]! : last;
    const step = index - (grid.length - 1);
    return [last.x + (last.x - prev.x) * step, last.y + (last.y - prev.y) * step];
  }
  const base = bubbleOffset(index);
  const w = geom?.mainImage?.width ?? MAIN_IMAGE_SIZE.width;
  const h = geom?.mainImage?.height ?? MAIN_IMAGE_SIZE.height;
  return [base.x / w, base.y / h];
}

async function setBadgeNumber(
  backend: FigmaBackend,
  bubbleId: string,
  value: number
): Promise<void> {
  const info = await backend.getNodeInfo(bubbleId);
  if (!info.childIds || info.childIds.length === 0) return;
  const children = await backend.getNodesInfo(info.childIds);
  const text =
    children.find((c) => c.type === 'TEXT' && c.name === '#Number') ??
    children.find((c) => c.type === 'TEXT');
  if (text) await backend.setTextContent(text.id, String(value));
}
