/**
 * 编译编排 — 把各步骤串成一次可调用的事务。
 *
 * 两段式（Figma 没有发布 API，中间那一下必须由人在 Assets 面板按）：
 *
 *   phase=compile → 前置校验 → 撤销点 → 建 4 部件 → 字体归一化 → 补标号容器
 *                 → 收编嵌套零件 → 产物能力重算 → 报告（components 全 null）
 *   （人工）发布库
 *   phase=verify  → 真 import 冒烟 → 写 template.json（components 回填真实 key）
 *
 * Spec: openspec/changes/template-compile-to-library (D6 / D10 / 11.x)
 */

import type { AdoptResult, FigmaBackend } from '../figma-client.js';
import { buildProbeTree, type ProbeTree } from '../probe/tree.js';
import { DEFAULT_CAPABILITIES, type Capabilities, type TemplatePack } from '../template/schema.js';
import { adoptNestedParts, type AdoptOutcome } from './adopt.js';
import { normalizeSlotNames, type SlotRename } from './normalize-slots.js';
import { slimParts } from './slim-parts.js';
import { applyAdaptiveLayout, type AdaptiveApplied } from './adaptive-layout.js';
import { buildMdContract, MD_CONTRACT_RELATIVE_PATH, type MdContract } from './md-contract.js';
import { loadTemplatePack } from '../template-config.js';
import { intake, type IntakeCheck } from './intake.js';
import { ensureBadgeContainer, ensureBadgeMaster } from './badge-container.js';
import { buildTemplatePack, verifyPublished, type ComponentKeys } from './backfill.js';
import { draftLayout } from './layout-draft.js';
import type { CompileGap } from './errors.js';
import { buildWeightMap, COMPILE_FONT_FAMILY } from './font-normalize.js';
import { buildParts, PART_LABELS, planParts, type PartName } from './parts.js';
import { preflight } from './preflight.js';
import { assertSourceRuns, bulletHostGap, verifyCompiledCluster } from './run-contract.js';
import { deriveCapabilities, type CapabilityDiff } from './verify-capabilities.js';
import { CHAPTER_SLOTS } from '../template-slots.js';
import { captureDocSpacing, captureGeometry, captureGeometryFromKeys, readGeometrySidecar, writeGeometrySidecar } from './geometry.js';
import type { TemplateGeometry } from '../template/schema.js';
import { COMPILE_CODES, compileError } from './errors.js';
import { describeBridgeSnapshot } from '../../server/bridgeState.js';
import { ruleFor } from '../capability-contract.js';

export interface CompileInput {
  phase: 'compile' | 'verify' | 'contract';
  source: { fileKey?: string; nodeId: string };
  library: { fileKey: string; pageId: string };
  project: string;
  /** `_staging` 页上人工粘好的部件节点 id。 */
  staged?: Partial<Record<PartName, string>> & {
    chapterTitle?: string;
    topBanner?: string;
    topIntro?: string;
  };
  /** 收编出来的零件落到哪一页（库文件内）。 */
  partsPageId?: string;
  /** 散落标号模板用来补容器的 `1:14` `气泡` 节点 id。 */
  badgeContainerSourceId?: string;
  /** 源模板的能力判定（来自探针）。 */
  capabilities?: Capabilities;
  /** 探针给出的母版信息，用于进门检查（名字 / 尺寸）。 */
  expectedMasters?: Partial<Record<PartName, { name: string; width?: number; height?: number }>>;
  /** 源模板指纹（探针记录 / 当前实测），用于漂移检查。 */
  expectedFingerprint?: string;
  actualFingerprint?: string;
  /** 文档底色 `#rrggbb`：深色稿在白色画布上整篇文字看不清。 */
  docBackground?: string;
  /** `verify` 阶段：原稿章节母版 id（源模板文件内），用来采章节外框。 */
  sectionSourceId?: string;
  /** `verify` 阶段：原稿图上标号节点 id（源模板文件内），用来采标号网格。 */
  badgeSourceId?: string;
  /** `verify` 阶段：编译产出的 key（人工可在报告里抄，或由上层传入）。 */
  components?: ComponentKeys;
  write?: boolean;
  /** 编译 / 回填需要；`contract` 阶段纯本地，可不传。 */
  backend?: FigmaBackend;
}

export interface CompileReport {
  phase: 'compile' | 'verify' | 'contract';
  project: string;
  /** 计划（干跑也有），实跑时带 componentId。 */
  parts: Array<{ part: PartName; name: string; componentId: string | null; key: string | null }>;
  adopted: AdoptOutcome['adopted'];
  sets: AdoptResult['sets'];
  /** 槽位命名归一化的逐条改名（幂等：重编已在统一命名的部件时为空）。 */
  renamed?: SlotRename[];
  /** 空壳化删掉的节点数。 */
  slimmed?: number;
  /** 顶部被清空字符的文本数（原稿残留）。 */
  cleared?: number;
  /** 加上了自适应外壳的部件（幂等：已是自动布局的为空）。 */
  adaptive?: AdaptiveApplied[];
  capabilities: Capabilities;
  diffs: CapabilityDiff[];
  anchors: TemplatePack['anchors'];
  gaps: CompileGap[];
  /** 进门检查逐项结果（粘进来的素材对不对）。 */
  checks: IntakeCheck[];
  templateJson?: TemplatePack;
  /** 人读的书写契约（`verify` / `contract` 阶段返回）。 */
  mdContract?: MdContract;
  written: boolean;
}

export async function arrangeCompiledParts(
  backend: FigmaBackend,
  groups: Array<{ pageId: string; nodeIds: string[] }>
): Promise<void> {
  if (!backend.arrangePageChildren) return;
  const byPage = new Map<string, Set<string>>();
  for (const { pageId, nodeIds } of groups) {
    const selected = byPage.get(pageId) ?? new Set<string>();
    for (const id of nodeIds) selected.add(id);
    byPage.set(pageId, selected);
  }
  for (const [pageId, ids] of byPage) {
    if (ids.size > 0) await backend.arrangePageChildren({ pageId, nodeIds: [...ids] });
  }
}

export async function compileTemplate(input: CompileInput): Promise<CompileReport> {
  if (input.phase === 'verify') return verifyPhase(input);
  if (input.phase === 'contract') return contractPhase(input);
  return compilePhase(input);
}

/**
 * `contract` 是纯本地的（只按包推导书写契约），不该要求 Figma 后端——
 * 新用户还没连 Figma 时，正是最需要重建契约的时候（2026-11-12 沙盒实测）。
 */
function requireBackend(input: CompileInput): FigmaBackend {
  if (!input.backend) {
    const err = new Error(
      '编译/回填需要 Figma 后端（createServer({ v2Backend })）；只有 phase=contract 不需要'
    ) as Error & { code?: string };
    err.code = 'V2_BACKEND_UNAVAILABLE';
    throw err;
  }
  return input.backend;
}

/** 给编译各阶段加前缀：真机出错时能直接看出卡在哪一步。 */
async function stage<T>(name: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const err = e as Error & { code?: string };
    throw Object.assign(new Error(`[${name}] ${err.message}`), {
      ...(err.code ? { code: err.code } : {})
    });
  }
}

/** 干跑版的 run 预检：不抛错，转成一条 intake check。 */
async function sourceRunCheck(
  backend: FigmaBackend,
  clusterRootId: string,
  mode: Capabilities['clusterGroups']
): Promise<IntakeCheck> {
  try {
    await assertSourceRuns(backend, clusterRootId, mode);
    return { part: 'cluster', ok: true, detail: '原稿簇可切出完整 run' };
  } catch (e) {
    return { part: 'cluster', ok: false, detail: (e as Error).message };
  }
}

/**
 * 等桥接能应答再开工。 *
 * 真机现象：部件刚克隆完（簇 1566 节点），插件还在算布局，紧接着的调用被
 * figma-console 直接判「10 秒内连不上」，而插件其实只是忙。这里用一次极小
 * 的读（`getNodeInfo`）反复探，直到它应答为止——探活失败不抛错，只是接着等。
 */
async function waitForBridge(
  backend: FigmaBackend,
  probeNodeId: string,
  timeoutMs = 60000
): Promise<void> {
  const startedAt = Date.now();
  for (;;) {
    try {
      await backend.getNodeInfo(probeNodeId);
      return;
    } catch {
      if (Date.now() - startedAt > timeoutMs) return;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

/**
 * 桥接被占住时的重试——**只能给幂等阶段用**。
 *
 * 真机现象：部件刚克隆完（簇 1566 节点），插件还在算布局，紧接着的调用会被
 * figma-console 判成「10 秒内连不上」；换个时间点手动重跑就过了。归一化 / 空壳化
 * / 自适应三个阶段的重复执行结果一致（改名到同一个名字、删已删的节点、布局跳过），
 * 所以可以安全重试。建部件、补标号容器、收编这些**不幂等**，绝不重试。
 */
async function stageRetry<T>(name: string, fn: () => Promise<T>, attempts = 4): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await stage(name, fn);
    } catch (e) {
      last = e;
      const msg = (e as Error).message ?? '';
      const transient = /Unable to establish connection|still busy|timed out/i.test(msg);
      if (!transient || i === attempts - 1) throw e;
      await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
    }
  }
  throw last;
}

async function verifyPhase(raw: CompileInput): Promise<CompileReport> {
  const backend = requireBackend(raw);
  const input = { ...raw, backend };
  const keys = input.components ?? {};
  // 有界就绪探活：桥没通时，四个 key 逐个 import 只会得到四句同一句话，还
  // 会被读成「四个部件都不可用」。一次 `return 1` 就能把结论说清。
  if (typeof backend.healthCheck === 'function') {
    try {
      await stage('verify.bridge', () => backend.healthCheck!());
    } catch (e) {
      const message = (e as Error).message;
      const err = compileError(
        COMPILE_CODES.VERIFY_UNAVAILABLE,
        `${message}——桥没通，未进入部件冒烟`
      );
      throw Object.assign(err, {
        details: { stage: 'verify.bridge', bridge: describeBridgeSnapshot() }
      });
    }
  }
  const verified = await stage('verify.smoke', () => verifyPublished({ backend, keys }));

  // 几何只能在库文件里量（部件在那儿），底色在源模板文件里抄：
  // verify 的后端绑在「非库文件」上做 import 冒烟，所以这里再绑两次。
  const libraryBackend =
    backend.withFileKey && input.library.fileKey
      ? backend.withFileKey(input.library.fileKey)
      : undefined;
  const sourceBackend =
    backend.withFileKey && input.source.fileKey
      ? backend.withFileKey(input.source.fileKey)
      : undefined;
  const geoGaps: CompileGap[] = [];
  let geometry: TemplateGeometry | undefined = readGeometrySidecar(input.project);
  if (!geometry && libraryBackend) {
    const captured = await stage(`verify.geometry library=${input.library.fileKey} chapterKey=${verified.chapter ?? '<none>'}`, () => captureGeometryFromKeys({
      libraryBackend,
      ...(sourceBackend ? { sourceBackend } : {}),
      chapterKey: verified.chapter ?? null,
      sourceRootId: input.source.nodeId,
      ...(input.sectionSourceId ? { sectionSourceId: input.sectionSourceId } : {}),
      ...(input.badgeSourceId ? { badgeSourceId: input.badgeSourceId } : {}),
      ...(input.docBackground ? { docBackground: input.docBackground } : {})
    }));
    geometry = captured.geometry;
    geoGaps.push(...captured.gaps);

    const spacing = await stage(`verify.spacing source=${input.source.fileKey ?? '<active>'}`, () => captureDocSpacing({
      backend: sourceBackend ?? backend,
      ...(input.source.nodeId ? { sourceRootId: input.source.nodeId } : {}),
      ...(input.sectionSourceId ? { sectionSourceId: input.sectionSourceId } : {})
    }));
    geoGaps.push(...spacing.gaps);
    Object.assign(geometry, {
      ...(spacing.docPadding ? { docPadding: spacing.docPadding } : {}),
      ...(spacing.rootGap !== undefined ? { rootGap: spacing.rootGap } : {}),
      ...(spacing.footerGap !== undefined ? { footerGap: spacing.footerGap } : {})
    });
  }

  // 结构声明草案：以能力等价声明为基线，再识别顶部结构外块（全部 draft）。
  // 读不到部件（桥抖）时跳过草案，不因此让 verify 失败。
  const capsForLayout = input.capabilities ?? { ...DEFAULT_CAPABILITIES };
  const layoutDraft = libraryBackend && verified.top
    ? await stage('verify.layout', async () => {
        try {
          const { nodes } = await libraryBackend.scanSubtree(verified.top!, 20000);
          return draftLayout({ caps: capsForLayout, topNodes: nodes });
        } catch {
          return undefined;
        }
      })
    : undefined;
  if (layoutDraft) geoGaps.push(...layoutDraft.gaps);

  const pack = buildTemplatePack({
    project: input.project,
    source: {
      fileKey: input.source.fileKey ?? '',
      nodeIds: [input.source.nodeId],
      ...(input.expectedFingerprint ? { fingerprint: input.expectedFingerprint } : {})
    },
    components: verified,
    capabilities: capsForLayout,
    anchors: {},
    ...(layoutDraft ? { layout: layoutDraft.layout } : {}),
    ...(input.docBackground ? { docBackground: input.docBackground } : {}),
    ...(geometry ? { geometry } : {}),
    mdContract: MD_CONTRACT_RELATIVE_PATH
  });
  const mdContract = buildMdContract(pack);
  return {
    phase: 'verify',
    project: input.project,
    parts: (Object.keys(verified) as PartName[]).map((p) => ({
      part: p,
      name: `${input.project} / ${PART_LABELS[p]}`,
      componentId: null,
      key: verified[p] ?? null
    })),
    adopted: [],
    sets: [],
    capabilities: pack.capabilities,
    diffs: [],
    anchors: pack.anchors,
    gaps: geoGaps,
    checks: [],
    templateJson: pack,
    mdContract,
    written: false
  };
}

/** 只读阶段：按已登记的模板包重新生成 `md-contract.md`，不连 Figma。 */
async function contractPhase(input: CompileInput): Promise<CompileReport> {
  const hit = loadTemplatePack();
  if (!hit) {
    throw compileError(
      COMPILE_CODES.PARTS_NOT_REGISTERED,
      `没有找到「${input.project}」的模板包——先完成编译与回填，再生成书写契约`
    );
  }
  const mdContract = buildMdContract(hit.pack);
  return {
    phase: 'contract',
    project: hit.pack.project ?? input.project,
    parts: (Object.keys(hit.pack.components) as PartName[]).map((p) => ({
      part: p,
      name: `${hit.pack.project ?? input.project} / ${PART_LABELS[p]}`,
      componentId: null,
      key: hit.pack.components[p] ?? null
    })),
    adopted: [],
    sets: [],
    capabilities: hit.pack.capabilities,
    diffs: [],
    anchors: hit.pack.anchors,
    gaps: [],
    checks: [],
    mdContract,
    written: false
  };
}

async function compilePhase(input: CompileInput): Promise<CompileReport> {
  const { backend, project } = { ...input, backend: requireBackend(input) };
  const staged = input.staged ?? {};
  const plan = planParts({ project, staged });
  const gaps: CompileGap[] = [];
  // 同一句话只留一条：planParts / buildParts 都会吐「没有结尾块」。
  const seenGaps = new Set<string>();
  const pushGaps = (more: CompileGap[]) => {
    for (const g of more) {
      if (seenGaps.has(g.what)) continue;
      seenGaps.add(g.what);
      gaps.push(g);
    }
  };
  pushGaps(plan.gaps);
  const source = input.capabilities ?? { ...DEFAULT_CAPABILITIES };

  // 配置错误优先于素材错误：缺落点页面先说清楚，别让人去查粘贴。
  if (input.write && !input.partsPageId) {
    throw compileError(
      COMPILE_CODES.LIBRARY_UNWRITABLE,
      'partsPageId 必填：收编出来的零件需要一个落脚的页面'
    );
  }

  // 进门检查：粘错项目 / 漏粘 / 粘了张截图，都在建组件之前拦掉。
  let checks: IntakeCheck[] = [];
  if (Object.keys(staged).length > 0) {
    try {
      const r = await intake({
        backend,
        staged,
        expected: input.expectedMasters ?? {},
        ...(input.badgeContainerSourceId
          ? { badgeContainerSourceId: input.badgeContainerSourceId }
          : {})
      });
      checks = r.checks;
      gaps.push(...r.gaps);
    } catch (e) {
      if (input.write) throw e;
      gaps.push({
        what: `进门检查未通过：${(e as Error).message}`,
        impact: '干跑仍给出计划，但实跑会被拒绝',
        fix: '按提示重新粘贴或修正 id'
      });
    }
  }

  if (!input.write) {
    if (staged.cluster && ruleFor('clusterGroups', source.clusterGroups).render?.subgroup === 'allow') {
      checks = [
        ...checks,
        await sourceRunCheck(backend, staged.cluster, source.clusterGroups)
      ];
    }
    return {
      phase: 'compile',
      project,
      parts: plan.steps.map((s) => ({ part: s.part, name: s.name, componentId: null, key: null })),
      adopted: [],
      sets: [],
      capabilities: { ...source },
      diffs: [],
      anchors: {},
      gaps,
      checks,
      written: false
    };
  }

  if (!input.partsPageId) {
    throw compileError(
      COMPILE_CODES.LIBRARY_UNWRITABLE,
      'partsPageId 必填：收编出来的零件需要一个落脚的页面'
    );
  }

  // run 契约的第一段：原稿簇切不出完整 run 时，一个节点都还没建，直接失败。
  if (staged.cluster) {
    await stage('run.contract', () =>
      assertSourceRuns(backend, staged.cluster!, source.clusterGroups)
    );
  }

  await preflight({
    backend,
    libraryPageId: input.library.pageId,
    ...(input.expectedFingerprint ? { expectedFingerprint: input.expectedFingerprint } : {}),
    ...(input.actualFingerprint ? { actualFingerprint: input.actualFingerprint } : {})
  });

  if (backend.commitUndoCheckpoint) {
    await backend.commitUndoCheckpoint('template-compile');
  }

  const built = await stage('buildParts', () =>
    buildParts({
      project,
      staged,
      pageId: input.library.pageId,
      backend
    })
  );
  pushGaps(built.gaps);

  // 字体归一化：只换字体族，字号 / 行距 / 字色一律不动。
  if (backend.normalizeFontsInSubtree) {
    for (const part of built.built) {
      const r = await stage(`font.${part.part}`, () =>
        backend.normalizeFontsInSubtree!({
          rootId: part.componentId,
          family: COMPILE_FONT_FAMILY,
          weightMap: buildWeightMap()
        })
      );
      if (r.unmapped.length > 0) {
        gaps.push({
          what: `「${part.name}」有 ${r.unmapped.length} 处字重做了就近映射`,
          impact: '视觉字重可能与原模板略有差异',
          fix: '如需精确，改用更多档字体'
        });
      }
    }
  }

  // 标号容器：散落标号的模板补一个 1:14 形态的空容器。
  const chapter = built.built.find((p) => p.part === 'chapter');
  if (chapter) {
    // 按**产物实测**判断有没有容器，而不是按能力表：章节走「造壳」路径时
    // 气泡不会跟着搬过来，能力表却还是 container，结果两处都说"有"，成图没标号。
    const chapterScan = await backend.scanSubtree(chapter.componentId, 4000);
    const alreadyHasContainer = chapterScan.nodes.some(
      (n) => n.name === CHAPTER_SLOTS.badgeContainer
    );
    const badge = await stage('badge.container', () =>
      ensureBadgeContainer({
        backend,
        chapterComponentId: chapter.componentId,
        alreadyHasContainer,
        ...(input.badgeContainerSourceId ? { containerSourceId: input.badgeContainerSourceId } : {})
      })
    );
    gaps.push(...badge.gaps);

    // 收口母版：容器里只留一个隐藏的 `标号/母版`，渲染期克隆它生成标号。
    const master = await stage('badge.master', () =>
      ensureBadgeMaster({
        backend,
        chapterComponentId: chapter.componentId,
        ...(badge.containerId ? { containerId: badge.containerId } : {})
      })
    );
    gaps.push(...master.gaps);

    // 几何：主图尺寸/占位色从**产物**量（名字已归一化），标号点位从**粘进来的
    // 原稿**量（产物里 `标号/N` 已被收口成只剩母版）。
    const captured = await stage('geometry.capture', () =>
      captureGeometry({
        backend,
        chapterComponentId: chapter.componentId,
        sourceRootId: input.source.nodeId,
        ...(input.staged?.chapter
          ? { sectionSourceId: input.staged.chapter, badgeSourceId: input.staged.chapter }
          : {}),
        ...(input.docBackground ? { docBackground: input.docBackground } : {}),
        ...(input.source.fileKey && backend.withFileKey
          ? { sourceBackend: backend.withFileKey(input.source.fileKey) }
          : {})
      })
    );
    gaps.push(...captured.gaps);

    // 文档级留白只能在原稿的整篇文档里量：部件里没有「章与章空 60」「结尾前空 200」。
    const sourceProbe = input.source.fileKey && backend.withFileKey
      ? backend.withFileKey(input.source.fileKey)
      : backend;
    const spacing = await stage('geometry.docSpacing', () =>
      captureDocSpacing({
        backend: sourceProbe,
        ...(input.source.nodeId ? { sourceRootId: input.source.nodeId } : {}),
        ...(input.staged?.chapter ? { sectionSourceId: input.staged.chapter } : {})
      })
    );
    gaps.push(...spacing.gaps);
    Object.assign(captured.geometry, {
      ...(spacing.docPadding ? { docPadding: spacing.docPadding } : {}),
      ...(spacing.rootGap !== undefined ? { rootGap: spacing.rootGap } : {}),
      ...(spacing.footerGap !== undefined ? { footerGap: spacing.footerGap } : {})
    });

    writeGeometrySidecar(input.project, captured.geometry);
  }

  const adopted = await stage('adopt', () =>
    adoptNestedParts({
      backend,
      parts: built.built,
      partsPageId: input.partsPageId ?? input.library.pageId,
      project
    })
  );
  gaps.push(...adopted.gaps);

  // 槽位命名归一化：渲染只按统一名取值，名字在这里一次改好（已是统一名则零改动）。
  // 先探活：部件刚克隆完时插件常还在算布局，直接开工会被判「连不上」。
  await waitForBridge(backend, built.built[0]?.componentId ?? input.library.pageId);
  const normalized = await stageRetry('normalize', () =>
    normalizeSlotNames({
      backend,
      parts: built.built.map((p) => ({ part: p.part, nodeId: p.componentId })),
      capabilities: source
    })
  );
  pushGaps(normalized.gaps);

  // 空壳化：把克隆母版带进来的原稿簇 / 多余内容行删掉，只留样式载体。
  // 不做的后果是真机渲染时插件在大树里扫描删除，直接断连（蛋仔 7235 节点）。
  const slim = await stageRetry('slim', () =>
    slimParts({
      backend,
      parts: built.built.map((p) => ({ part: p.part, nodeId: p.componentId })),
      capabilities: source
    })
  );
  pushGaps(slim.gaps);

  const clusterPart = built.built.find((p) => p.part === 'cluster');
  if (clusterPart) {
    const hostGap = await stageRetry('run.hosts', () =>
      bulletHostGap(backend, clusterPart.componentId, source.clusterGroups)
    );
    if (hostGap) pushGaps([hostGap]);
  }

  // run 契约的第二段：产物才是渲染真正要填的东西，配图被拍平、正文被裁、
  // 孤儿职能帧都发生在瘦身这一步。失败时组件已经建好，报告里列出 id 供清理。
  if (clusterPart) {
    const problems = await stageRetry('run.verify', () =>
      verifyCompiledCluster(backend, clusterPart.componentId, source.clusterGroups)
    );
    checks = [
      ...checks,
      {
        part: 'cluster',
        ok: problems.length === 0,
        detail:
          problems.length === 0 ? '簇产物满足 run 契约' : problems.join('；')
      }
    ];
    if (problems.length > 0) {
      const created = built.built.map((p) => `${p.part}=${p.componentId}`).join(', ');
      throw compileError(
        COMPILE_CODES.RUN_CONTRACT_BROKEN,
        `簇产物不满足 run 契约：${problems.join('；')}。` +
          `已建组件未回填 key，需人工清理：${created}`
      );
    }
  }

  // 自适应外壳：把根框接回 HUG 链，渲染期就不用再量一遍子级压高度。
  await waitForBridge(backend, built.built[0]?.componentId ?? input.library.pageId);
  const adaptive = await stageRetry('adaptive', () =>
    applyAdaptiveLayout({
      backend,
      parts: built.built.map((p) => ({ part: p.part, nodeId: p.componentId }))
    })
  );
  pushGaps(adaptive.gaps);

  // 产物能力重算：配置必须描述产物，而不是源模板。
  const treeOf = async (part: PartName): Promise<ProbeTree | undefined> => {
    const hit = built.built.find((b) => b.part === part);
    if (!hit || typeof backend.scanSubtree !== 'function') return undefined;
    const scan = await backend.scanSubtree(hit.componentId, 6000);
    return buildProbeTree(scan.nodes, hit.componentId, scan.truncated);
  };
  const topTree = await treeOf('top');
  const chapterTree = await treeOf('chapter');
  const verdict = deriveCapabilities({
    ...(topTree ? { top: topTree } : {}),
    ...(chapterTree ? { chapter: chapterTree } : {}),
    source
  });
  gaps.push(...verdict.gaps);

  // 仅排列本轮创建的资产；同页合并，绝不扫描移动整个页面。
  await arrangeCompiledParts(backend, [
    { pageId: input.library.pageId, nodeIds: built.built.map((p) => p.componentId) },
    { pageId: input.partsPageId, nodeIds: [
      ...adopted.adopted.map((p) => p.componentId),
      ...adopted.sets.map((s) => s.setId)
    ] }
  ]);

  return {
    phase: 'compile',
    project,
    parts: built.built.map((b) => ({
      part: b.part,
      name: b.name,
      componentId: b.componentId,
      key: null
    })),
    adopted: adopted.adopted,
    sets: adopted.sets,
    renamed: normalized.renamed,
    slimmed: slim.deleted,
    cleared: slim.cleared,
    adaptive: adaptive.applied,
    capabilities: verdict.capabilities,
    diffs: verdict.diffs,
    anchors: {},
    gaps,
    checks,
    written: true
  };
}
