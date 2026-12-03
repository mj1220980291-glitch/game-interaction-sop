/**
 * v2 renderer — orchestrates: parse v2 markdown → fill Figma template 1:14.
 *
 * Single entry: `renderV2MarkdownToFigma({ markdown, assetMap, target, backend })`.
 *
 * High-level flow:
 *   1. parseV2(markdown) → IR  (parser.ts)
 *   2. if errors[] → return early; do not touch Figma.
 *   3. backend.commitUndoCheckpoint("v2-render-start")
 *   4. Clone master template (1:14) into target page.
 *   5. Fill header 5 TEXTs in one batch.
 *   6. Fill overview functional-background + core-interaction (drill into
 *      the body TEXT child of each frame).
 *   7. For each `## NN.` section:
 *        a. Before iterating, strip any pre-existing spare 界面说明
 *           sibling placeholders that ship with some templates, so the
 *           parent contains only the master 界面说明1. Then reuse master
 *           for #01, clone master for #02..N (clones appended after
 *           master, in markdown order).
 *        b. Scan the cloned subtree once → cache all named children.
 *        c. Set 界面名称 label to `## NN.` text.
 *        d. For each ### cluster (in section):
 *             - clone or reuse 小标题块
 *             - set 小标题 text
 *             - decide roleKeep/roleDelete, batch delete
 *             - set 说明文本 to bullets joined
 *             - 正文/规则 + 配图占位 in bullet order: each `配图：` bullet
 *               becomes one 配图 GROUP right after the rule it follows
 *               (several per block allowed); image-free blocks keep the
 *               original in-place path
 *             - prepare bubble: clone 标号/N, set its number, schedule
 *               position from default grid (or asset-supplied coords)
 *        e. Place main image: if assetMap[index] is image → setImageFill
 *           on 主图占位; if figma_node → reparent that node onto 主图占位
 *           rect; if skip → leave placeholder text.
 *        f. Probe-then-batch the bubble moves.
 *   8. Return { ok, runId, summary }.
 *
 * On any FigmaSafetyError or backend throw mid-flight, attempt one
 * triggerUndo(1) and report failure — DO NOT cascade more mutations.
 */

import { parseV2 } from './parser.js';
import { checkCapabilityContract, parseOptsFor } from './capability-contract.js';
import {
  HEADER_SLOTS,
  OVERVIEW_SLOTS,
  SECTION_TEMPLATE,
  SECTION_CHILD_NAMES,
  DEFAULT_BUBBLE_GRID,
  ROLE_TEXT_ORDER
} from './template-map.js';
import { paintRoleTokens } from './role-paint.js';
import {
  resolveTemplateConfig,
  resolvePackWithTrace,
  loadPartsPack,
  isLibraryTemplate,
  DEFAULT_TEMPLATE,
  DEFAULT_VARIANT_PREFIX,
  DEFAULT_LABEL_TEXT_NAME,
  type PackCandidate,
  type PackResolution,
  type TemplateConfig,
  type TemplateRef
} from './template-config.js';
import { renderFromParts, type PartsSummary } from './render/parts/index.js';
import type { TemplatePack } from './template/schema.js';
import { DEFAULT_CAPABILITIES } from './template/schema.js';
import { stampPartsDoc, visibleIds, type PartsDocLayout } from './render/parts/stamp-parts.js';
import { isRoleFrame } from './template-slots.js';
import { splitRuns, runMemberIds } from './template/runs.js';
import {
  describeRoleBlock,
  findRoleBlockBody,
  loadRoleBlocks,
  missingRoles,
  parseRoleBullet,
  rolesInIr,
  type ResolvedRoleBlock,
  type RoleBlockFailure,
  type RoleBlockRuntime
} from './role-block.js';

import {
  cloneNodeSafe,
  decideRoleKeepDelete,
  FigmaSafetyError,
  placeBubbleInFrame,
  probeMoveOrThrow,
  type CropRect,
  type FigmaBackend,
  type FigureSlotGeometry,
  type NodeInfo,
  type TextUpdate,
  type TextWriteResult
} from './figma-client.js';
import { stateBoldLength } from './state-line.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { SOFT_WARNING_CODES } from './ir.js';
import type { DocIR, HardError, SoftWarning, SemanticCluster } from './ir.js';
import { stampRenderedDoc } from './reconcile/layout.js';
import { isDeclaredNoFigureBullet } from './reconcile/stamp.js';
import {
  reconcileV2,
  type ReconcileChange,
  type ReconcileConflict,
  type ReconcilePreserved
} from './reconcile/index.js';
import { isTransientBridgeError, retryTransient } from '../server/retry.js';
import { getBridgeState } from '../server/bridgeState.js';
import { describePortHolders } from '../server/reclaimPorts.js';
import { auditPackFields, auditRenderedContrast } from './pack-audit.js';
import {
  anchorKey,
  badgeDefaultsWarning,
  clampAnchor,
  isOutOfRange,
  isTextAnchor,
  type BadgeAnchorMap
} from './badge-anchor.js';
import { resolveTextAnchors } from './badge-resolve.js';
import { checkPhase1Signoff } from './phase1-signoff.js';
import { ENGINE_VERSION } from './version.js';

// --- Traced clone helper -------------------------------------------------

/**
 * Contextual info attached to each cloneNode call site so that failures
 * surface the exact location in the render pipeline instead of a bare ID.
 */
interface RenderTrace {
  /** Logical name of the call site, e.g. 'phase1.master', 'fillCluster.bubble'. */
  callSite: string;
  /** `## NN.` section index, e.g. "01". */
  sectionIndex?: string;
  /** 0-based cluster index inside the section. */
  clusterIndex?: number;
}

/**
 * Drop-in replacement for `cloneNodeSafe` that enriches any thrown error
 * with the call-site coordinates, making failures immediately locatable
 * without re-running with extra logging.
 *
 * Error message format (prefix appended):
 *   [fillCluster.bubble @ section=02 cluster=2] cloneNode: source not found: 184:10800
 */
async function tracedClone(
  backend: FigmaBackend,
  args: Parameters<typeof cloneNodeSafe>[1],
  trace: RenderTrace
): Promise<NodeInfo> {
  try {
    return await cloneNodeSafe(backend, args);
  } catch (e) {
    const err = e as Error & { code?: string };
    const parts = [`[${trace.callSite}`];
    if (trace.sectionIndex !== undefined) parts.push(` @ section=${trace.sectionIndex}`);
    if (trace.clusterIndex !== undefined) parts.push(` cluster=${trace.clusterIndex}`);
    parts.push('] ');
    err.message = parts.join('') + err.message;
    throw err;
  }
}

// --- Public API ----------------------------------------------------------

export type AssetSpec =
  /** Remote or data-URI image bytes. Backend.setImageFill applies directly. */
  | { type: 'image'; src: string }
  /**
   * A node already living in the current Figma file (COMPONENT/FRAME/GROUP).
   * Engine rasterizes its subtree to PNG and applies as IMAGE fill on
   * 主图占位. This avoids reparenting (which would trigger pitfall #1 since
   * 主图占位's parent `rec组` is a GROUP).
   */
  | {
      type: 'figma_node';
      fileKey: string;
      nodeId: string;
      /** Region of the source node (its local coords). Omitted → whole node. */
      crop?: CropRect;
      /** Export scale. Default 1. */
      scale?: number;
    }
  /** Leave 主图占位 untouched; user will hand-drop an image later. */
  | { type: 'skip' }
  /**
   * Place a LIVE instance of a design master / pasted instance over 主图占位.
   * Unlike `figma_node`, nothing is rasterized: the document keeps a real
   * instance linked to its component, scaled into the placeholder.
   */
  | { type: 'figma_instance'; fileKey: string; nodeId: string };

/** 章级主图可以是单张，也可以是竖叠的多张（写进章节左列）。 */
export type AssetSpecList = AssetSpec | AssetSpec[];

/** `assetMap`：键 `"NN"`（章级）或 `"NN/C/K"`（簇级配图）。 */
export type AssetMap = Record<string, AssetSpecList>;

/** 单值 → 数组，顺手滤掉 `undefined`；后续内部一律面对数组。 */
export function toAssetList(spec: AssetSpecList | undefined): AssetSpec[] {
  if (!spec) return [];
  return Array.isArray(spec) ? spec.filter((s): s is AssetSpec => Boolean(s)) : [spec];
}

/** 一个标号的落地记录：第几章第几簇、画布上的节点 id。 */export interface BubbleRecord {
  /** 章节序号，`"01"` / `"02"` … */
  section: string;
  /** 章内簇序号（1 起），与标号上的数字一致。 */
  cluster: number;
  nodeId: string;
}

/** 一个配图槽：`"NN/C/K"` 键 + 该槽的 `配图：` 描述。 */
export interface FigureSlotRecord {
  /** `"NN/C/K"`，与 `assetMap` 的键同构。 */
  path: string;
  section: string;
  cluster: number;
  /** 簇内第几条 `配图：`（1 起，跨 `####` 连续）。 */
  ordinal: number;
  /** `配图：` 后面的描述文本（去掉前缀）。 */
  title?: string;
  /** 渲染后的槽节点 id（parts 路径有；legacy 路径条目本身可能有多层）。 */
  nodeId?: string;
}

/**
 * 按 IR 列出全部配图槽。
 *
 * 真实动机（E7）：`"NN/C/K"` 要求人工数出每个簇每张「配图：」的顺序，3 章
 * 16 簇的成本极高。引擎把槽位摊成清单后，人只需要在清单上填源画板 id，
 * 不用再回头数 md。渲染流程再把 `nodeId` 合并进来，形成「占位 ↔ 源画板」底表。
 */
export function figureSlotsFromIr(ir: DocIR): FigureSlotRecord[] {
  const out: FigureSlotRecord[] = [];
  for (const section of ir.sections) {
    section.clusters.forEach((cluster, ci) => {
      let ordinal = 0;
      for (const bullet of cluster.bullets) {
        if (!isFigureSlotBullet(bullet)) continue;
        ordinal += 1;
        const title = bullet.replace(/^\s*[-·•*]+\s*/, '').replace(/^配图\s*[：:]\s*/u, '').trim();
        out.push({
          path: `${section.index}/${ci + 1}/${ordinal}`,
          section: section.index,
          cluster: ci + 1,
          ordinal,
          ...(title ? { title } : {})
        });
      }
    });
  }
  return out;
}

export interface RenderInput {
  markdown: string;
  /**
   * Asset sources. Two key shapes:
   *   - `"NN"`      → main image(s) of section NN. A single `AssetSpec`, or an
   *                   array to stack several screenshots down the chapter's left
   *                   column (array of length 1 === single value).
   *                   Missing → "skip".
   *   - `"NN/C/K"`  → K-th `配图：` (1-based) of cluster C (1-based) in
   *                   section NN. K counts every `配图：` in the cluster in
   *                   document order, continuing across `####` groups.
   *                   Only `figma_node` / `skip` are honoured.
   */
  assetMap?: AssetMap;
  /**
   * 标号锚点。键 `"NN/C"`（章/簇，1 起）。两种写法可混用：
   *
   *   1. 坐标：主图归一化坐标（0–1，左上原点）
   *      `{ "01/2": { x: 0.28, y: 0.52, note: "命名输入框左侧" } }`
   *   2. 文本：按主图内控件文字定位，引擎在摆放前读画布换算
   *      `{ "01/2": { text: "Click to input", offset: [-24, -24] } }`
   *
   * 文本锚点是首选：不用量坐标，主图换成真实实例后也不会失效。
   * 命中就按锚点摆标号；文本找不到 → 退回网格并报
   * `V2_W_BADGE_ANCHOR_TEXT_NOT_FOUND`；某簇没给 → 退回网格并报
   * `V2_W_BADGE_ANCHOR_MISSING`；整表不传 → 全部按网格并报
   * `V2_W_BADGE_ANCHOR_DEFAULTED`。
   * 越界坐标会被夹到图内并报 `V2_W_BADGE_ANCHOR_OUT_OF_RANGE`。
   */
  badgeAnchors?: BadgeAnchorMap;
  target?: {
    /**
     * File to render into. Omitted, the render lands in whatever file is
     * currently active in Figma Desktop.
     *
     * Passed, every backend call is routed to that connected file instead —
     * see `FigmaBackend.withFileKey`. This is the safe way to render while
     * the designer is working in a different file: the active file is not
     * switched and not written to.
     */
    fileKey?: string;
    /** Page to host the cloned template instance. If omitted, backend chooses. */
    pageId?: string;
    /**
     * Root of a document this engine rendered earlier. Passed, the render
     * syncs that document in place instead of cloning a new one.
     */
    rootId?: string;
  };
  /** Sync only: limit the sync to section `"NN"` or cluster `"NN/C"`. */
  scope?: string;
  /** Sync only: compute and report the plan without writing. */
  dryRun?: boolean;
  /**
   * 同步时显式接受模板包缺失 / 指纹变化，在旧文档上继续做增量同步。
   *
   * 早期文档由 pack 渲染，后来 pack 文件不在机器上了，或者模板重编过了；
   * 引擎默认拒绝（`V2_PACK_MISMATCH`），因为按新能力改旧结构可能删错节点。
   * 打开这个开关 = 调用方确认「结构没变，只改文字」，引擎会：
   *   - pack 缺失：跳过包相关能力（标号重排等），继续同步文本；
   *   - 指纹变化：按当前包同步，成功后**重打指纹**（adopt）。
   * 给 `template.componentKey` 时，pack 缺失会被视为隐式 adopt（跨文件唯一
   * 可靠寻址方式，也是 M1 现场唯一走得通的路径）。
   */
  forceReconcile?: boolean;
  /**
   * Phase 1 需求挖掘完成声明。机器可验证：`unresolved_conflicts` /
   * `pending_questions` 必须为空，四个维度必须全 true。
   * 传了但不合格 → 拒绝渲染；不传 → 软告警（老调用方不被挡）。
   */
  phase1Signoff?: unknown;
  /**
   * Template to clone. Omitted, {@link resolveTemplateConfig} walks
   * env → `~/.game-interaction-sop/template.json` → default.
   */
  template?: Partial<TemplateRef>;
  /**
   * 新文档落在页面上的坐标。缺省 `(0,0)`，与改动前一致。
   *
   * 真机上 `(0,0)` 正好压在设计稿上，每次都要手工挪（M1 → y=3300，M2 → y=22261）。
   */
  position?: { x: number; y: number };
  /**
   * 按目标页面现有内容自动摆放：`below` 取最下沿、`right` 取最右沿。
   * 与 {@link position} 互斥，同时给时以 `position` 为准并告警。
   */
  autoPlace?: 'below' | 'right';
  /**
   * 创建路径的瞬时错误重试。缺省 1 次重试、5s 间隔，判据与同步一致
   * （只有瞬时桥错误才重试，配置 / 冲突类错误直接返回）。
   */
  retry?: { attempts?: number; delayMs?: number; sleep?: (ms: number) => Promise<void> };
}

export interface RenderResult {
  ok: boolean;
  mode?: 'create' | 'reconcile';
  /** 新文档的根节点 ID（创建）或同步的根节点 ID（同步）。 */
  rootInstanceId?: string;
  /** 本次调用的幂等 token：超时后重跑/对账都带上它。 */
  runId?: string;
  /**
   * 回答本次调用的引擎版本。与 `get_skill_requirements` 同源；
   * 报错文案对不上版本时，先确认跑的是不是新 build（旧 dist / 旧 worker）。
   */
  engineVersion?: string;
  /** 超时/断连后对账出来的副作用（已经落到画布上的部分）。 */
  sideEffects?: {
    /** 创建路径：根帧仍在画布上（回滚未确认）。 */
    createdRootId?: string;
    /** 同步路径：已确认落地的改动路径。 */
    appliedPaths?: string[];
  };
  /**
   * 逐章气泡清单。M3 出现过「返回 bubbleCount:16、画布上 03 章少一个」，
   * 有了这份清单就能逐号对账，不用靠截图猜。
   */
  bubbles?: BubbleRecord[];
  /**
   * 阶段耗时（仅多部件路径）。撞宿主 60s 时用它定位是哪一段吃掉了时间，
   * 不要靠猜「是不是角色标签拖慢的」。
   */
  timings?: { totalMs: number; stages: Array<{ name: string; ms: number }> };
  /**
   * 配图槽清单（path / 章节 / 簇 / 序号 / 描述 / 节点 id）。
   * 簇配图的 `"NN/C/K"` 键要人工数顺序，这份清单是「占位 ↔ 源画板」映射底表。
   */
  figureSlots?: FigureSlotRecord[];
  /**
   * Which template pack this render used. Absent when none was found — then
   * `packMissing` + `packCandidates` explain the four paths that were tried.
   */
  pack?: {
    path: string;
    origin: 'env' | 'cwd' | 'project' | 'default' | 'bundled-project' | 'bundled-default';
    project?: string;
    components: {
      top?: string | null;
      chapter?: string | null;
      cluster?: string | null;
      footer?: string | null;
    };
    capabilities: TemplatePack['capabilities'];
  };
  packMissing?: boolean;
  /** Only populated when `packMissing` — keeps the happy path small. */
  packCandidates?: PackCandidate[];
  /** 本次解析出的角色块配置；未配置时字段不存在。 */
  resolvedRoleBlock?: ResolvedRoleBlock;
  /** 模板配置文件来源；`env:<path>` 表示来自 `$GISOP_TEMPLATE_CONFIG`。 */
  configPath?: string;
  /** 回答本次调用的进程 id —— 多实例排查用。 */
  enginePid?: number;
  /**
   * 桥状态快照。判断顺序：`fallback` → 端口问题；`pluginConnected === false`
   * → 插件没接入；`lastRoundtripMs` 有值但渲染仍失败 → 不是桥的问题。
   *
   * `enginePid` 每调都变 = 宿主重启了整个 MCP（请求超时后的自愈），不是 worker swap。
   */
  bridge?: {
    port?: number;
    preferredPort: number;
    fallback: boolean;
    holderPid?: number;
    pluginConnected?: boolean;
    lastRoundtripMs?: number;
    enginePid: number;
    supervisorPid?: number;
  };
  errors: Array<HardError | { code: string; message: string; details?: string }>;
  warnings: SoftWarning[];
  summary?: {
    sectionCount: number;
    clusterCount: number;
    bubbleCount: number;
    /** 有主图的章数（一章多图也只计 1）。 */
    imagesPlaced: number;
    /** 实际落上去的章级图张数（含竖叠的第 2..N 张）。 */
    chapterImagesPlaced?: number;
    placeholdersUsed: number;
    /** `配图` placeholders filled from `"NN/C/K"` assets. */
    figuresPlaced: number;
    /** md 声明了配图但没有资产 / 不可用，留了占位灰板的槽数。 */
    figuresPlaceholder?: number;
  };
  /** Sync only. */
  changes?: ReconcileChange[];
  conflicts?: ReconcileConflict[];
  preserved?: ReconcilePreserved[];
}

export async function renderV2MarkdownToFigma(
  input: RenderInput,
  backend: FigmaBackend
): Promise<RenderResult> {
  // 模板包只查一次：cwd/env 在整轮渲染里不会变，三处各查一遍只会多出
  // 「读到一半被改」的窗口，也让缺包时的报错各说各话。
  const packResolution = resolvePackWithTrace();
  // 诊断字段：多实例 / 配置漂移时，一次调用就能看清「哪个进程、读的哪个文件」。
  const templateConfig = resolveTemplateConfig(input.template);
  // 库引用模式（componentKey）根本不需要模板包：pack 缺失不该再出现在返回体里，
  // 也不该因为机器上残留一份坏 pack 就拒绝渲染。
  const libraryMode = isLibraryTemplate(templateConfig);
  const packFields = packResultFields(packResolution, {
    libraryMode,
    // 同步不渲染新文档：模板包缺失是 create 期的诊断，塞进 sync 返回体只会
    // 让人以为「少配了东西」。命中时仍回显 pack（用来判断文档是按哪套部件渲染的）。
    sync: Boolean(input.target?.rootId)
  });
  const packCaps = packResolution.hit?.pack.capabilities;  const runId = Math.random().toString(36).slice(2, 10);
  const engineFields: Pick<
    RenderResult,
    'configPath' | 'enginePid' | 'runId' | 'engineVersion' | 'bridge'
  > = {
    enginePid: process.pid,
    runId,
    engineVersion: ENGINE_VERSION,
    bridge: getBridgeState(),
    ...(templateConfig.configPath ? { configPath: templateConfig.configPath } : {})
  };

  // Phase A0 — Phase 1 完成声明。传了就必须合格（机器可验证），不传只软提醒：
  // 老调用方不该被这条新门禁挡住，但 SOP 侧要求 Phase 2 落盘后带着它来。
  if (input.phase1Signoff !== undefined) {
    const signoff = checkPhase1Signoff(input.phase1Signoff);
    if (!signoff.ok) {
      return {
        ok: false,
        ...packFields,
        ...engineFields,
        errors: signoff.errors,
        warnings: []
      };
    }
  }

  // Phase A — Parse + hard-validate.
  // 校验松紧要跟模板走：没有总览区 / 职能写句尾的模板，按官方形状要求会一律拒收。
  const parsed = parseV2(input.markdown, parseOptsFor(packCaps ?? DEFAULT_CAPABILITIES));
  // 能力表 ↔ 实现的加载期自检：不一致只出一条软告警，渲染照旧（解析失败路径也带出去）。
  const contractWarnings = packCaps ? checkCapabilityContract(packCaps) : [];
  parsed.warnings.unshift(...contractWarnings);
  if (!parsed.ok || !parsed.ir) {
    return {
      ok: false,
      ...packFields,
      ...engineFields,
      errors: parsed.errors,
      warnings: parsed.warnings
    };
  }

  if (input.phase1Signoff === undefined) {
    parsed.warnings.push({
      code: SOFT_WARNING_CODES.W_PHASE1_SIGNOFF_MISSING,
      message:
        '本次没有 phase1Signoff：Phase 1 的需求挖掘完成声明缺失。' +
        'SOP 要求 Phase 2 入口先落盘 `.interaction-sop/phase1-signoff.json` 并校验通过'
    });
  }

  // 簇数 > 0 却一个锚点都没传 → 必须说出来（以前是零告警）。
  // 同步模式自己发这条（文案要区分「按网格摆放」和「本次未重排」）。
  if (!input.badgeAnchors && !input.target?.rootId) {
    const clusterCount = parsed.ir.sections.reduce((n, s) => n + s.clusters.length, 0);
    const warning = badgeDefaultsWarning(clusterCount);
    if (warning) parsed.warnings.push(warning);
  }

  // Phase A2 — Bind the target file, before anything touches the canvas.
  const ir = parsed.ir;
  let targetBackend: FigmaBackend;
  try {
    const bound = await bindTargetFile(input, backend, packResolution);
    targetBackend = bound.backend;
    parsed.warnings.push(...bound.warnings);
  } catch (e) {
    const err = e as Error & { code?: string };
    return {
      ok: false,
      ...packFields,
      ...engineFields,
      errors: [{ code: err.code ?? 'V2_TARGET_FILE_ERROR', ...splitDiagnostic(err.message) }],
      warnings: parsed.warnings
    };
  }

  // Phase A3 — 桥还活着吗（默认开，`GISOP_PREFLIGHT=0` 显式关）。
  //
  // 为什么默认开：不探的话，插件 sandbox 假死时第一笔写操作会干等 60s 才抛
  // `Cannot connect`（见 `figma-client.ts` 的 healthCheck 注释），而这 60s 正好
  // 等于宿主「请求超时 → 重启整个 MCP」的阈值：真机现场（2026-11-04）表现成
  // 「每次调用 enginePid 都变 + 永远 Cannot connect」。探活把这一轮压到 15s 内。
  //
  // 曾经误报过一次（探活失败、直连正常），所以给了 5×3s 重试窗口吸收切文件抖动；
  // 那种抖动是「第一次定向调用失败、第二次起正常」，窗口内足够恢复。
  if (targetBackend.healthCheck && process.env.GISOP_PREFLIGHT !== '0') {
    try {
      // 刚切过目标文件时，第一次定向调用经常会先失败一次（figma-console 的连接
      // 建立过程），所以这里自己重试一下，别把可恢复的抖动报成桥断了。
      // worker 换了以后插件要 20s 上下才重连完，窗口给到 15s；仍然远小于
      // 直接开写那种 65s 的干等。
      await retryTransient(() => targetBackend.healthCheck!(), {
        attempts: 5,
        delayMs: 3000,
        log: (m) => process.stderr.write(`[figma-interaction-doc-engine] ${m}\n`)
      });
    } catch (e) {
      // 探活结果（pluginConnected / lastRoundtripMs）已经写进 bridgeState，
      // 这里刷新一次快照，返回体才有「这次到底是哪种失败」。
      engineFields.bridge = getBridgeState();
      // 探活失败时把「端口现在被谁占着」一并报出来：真机 2026-11-10 的现场就是
      // 9223 被残留 figma-console-mcp 占着，而文案只说「没有插件回话」。
      const port = getBridgeState().preferredPort;
      let holderNote = '';
      try {
        const holders = describePortHolders(port);
        if (holders.length > 0) {
          holderNote =
            `\n端口 ${port} 当前被占用：` +
            holders
              .map((h) => `pid=${h.pid}${h.command ? `（${h.command}）` : ''}`)
              .join('、') +
            '。若是另一份 figma-console-mcp，结束它再重开插件。';
        }
      } catch {
        /* 端口查询失败不影响主错误 */
      }
      return {
        ok: false,
        ...packFields,
        ...engineFields,
        errors: [
          {
            code: 'V2_BRIDGE_DOWN',
            message:
              `渲染前探活失败，Bridge 或 Figma 插件没有响应：${(e as Error).message}。` +
              '在 Figma 里关掉并重新运行 Desktop Bridge 插件（Plugins → Development）后重试。' +
              holderNote
          }
        ],
        warnings: parsed.warnings
      };
    }
    engineFields.bridge = getBridgeState();
  }

  if (input.target?.rootId) {
    const reconciled = await reconcileWithRetry(parsed.ir, parsed.warnings, input, targetBackend);
    return { ...packFields, ...engineFields, ...reconciled };
  }

  // Phase B — Render. Wrap in undo checkpoint + try/catch for one-shot rollback.
  const placement = await resolvePlacement(
    input,
    targetBackend,
    packResolution.hit?.pack.geometry?.rootGap ?? 100
  );

  /** 一轮完整创建。重试会整轮重跑，所以账本必须在这里重新开。 */
  const createOnce = async (): Promise<RenderResult> => {
    const figures = makeFigureState(input.assetMap);
    const keyWarnings = findUnmatchedAssetKeys(ir, input.assetMap);
    const roleWarnings: SoftWarning[] = [];
    const bubbles: BubbleRecord[] = [];
    let figureSlots: FigureSlotRecord[] = figureSlotsFromIr(ir);
    let rootInstanceId: string | undefined;
    let partsLayout: PartsDocLayout | undefined;
    let partsSummary: PartsSummary | undefined;
    let partsTimings: { totalMs: number; stages: Array<{ name: string; ms: number }> } | undefined;
    let resolvedRoleBlock: ResolvedRoleBlock | undefined;
    const partsPack = packResolution.hit?.pack;
    try {
      await targetBackend.commitUndoCheckpoint('v2-render-start');
      rootInstanceId = await renderInner(
        ir,
        input,
        targetBackend,
        figures,
        (id) => { rootInstanceId = id; },   // set as soon as root is created
        (w) => roleWarnings.push(w),
        (layout, summary, timings) => { partsLayout = layout; partsSummary = summary; partsTimings = timings; },
        packResolution,
        { x: placement.x, y: placement.y },
        (info) => { resolvedRoleBlock = info; },
        {
          onBubbles: (records) => bubbles.push(...records),
          onFigureSlots: (records) => { figureSlots = records; }
        }
      );
    } catch (e) {
      const err = e as Error & { code?: string; details?: string };
      // Best-effort rollback: delete the entire root subtree if it was created.
      // More reliable than triggerUndo(1) which only undoes the last figma_execute
      // entry and leaves the rest of the partial render on canvas.
    let leakedRootId: string | undefined;
    // 失败路径也带上「观感缺省」那条：它零成本（不碰 Figma），而且失败现场最需要
    // 知道「我配的包是不是根本没带 geometry」。对比度检查要读画布，失败时不做。
    const failureWarnings = [
      ...parsed.warnings,
      ...auditPackFields(packResolution.hit?.pack)
    ];
    if (rootInstanceId) {
      try {
        await targetBackend.deleteNodes([rootInstanceId]);
      } catch {
        /* root may already be partially cleaned up — ignore */
      }
      // E6：写操作超时无法排除「执行成功但响应丢失」。回滚之后再读一次根节点，
      // 还在就说明回滚没确认，必须把 id 交出去，别让人以为画布是干净的。
      try {
        await targetBackend.getNodeInfo(rootInstanceId);
        leakedRootId = rootInstanceId;
        failureWarnings.push({
          code: SOFT_WARNING_CODES.W_WRITE_TIMEOUT_RECONCILED,
          message:
            `渲染失败后回滚未确认：根帧 ${rootInstanceId} 可能仍在画布上（runId ${runId}）。` +
            '先按这个 id 检查后再决定重跑；重跑会新建一份，不会复用它。'
        });
      } catch {
        /* 已删除：回滚确认 */
      }
    }
    // 不带 target 时 legacy 路径会去克隆模板实例，缺包时抛出的是 `cloneNode:
    // source not found` —— 这条和「模板包没配」是同一件事，归一后附上前缀，
    // 否则调用方只会看到一句指向克隆实现内部的报错。
    const missingPackClone =
      !packResolution.hit &&
      !err.code &&
      /cloneNode|source not found/i.test(err.message);
    return {
      ok: false,
      ...packFields,
      ...engineFields,
      ...(leakedRootId ? { sideEffects: { createdRootId: leakedRootId } } : {}),
      errors: [
        {
          code: missingPackClone ? 'V2_TEMPLATE_PACK_MISSING' : err.code ?? 'V2_RENDER_RUNTIME_ERROR',
          ...splitDiagnostic(
            missingPackClone ? describeMissingPack(packResolution, err.message) : err.message
          ),
          ...(err.details ? { details: err.details } : {})
        }
      ],
      warnings: failureWarnings
    };
  }

  // Phase C — Stamp. A failure here leaves a usable document that simply
  // cannot be synced later, so it is a warning, never a rollback.
  //
  // 两种结构两套打标入口：legacy 按 `1:14` 的图层名游标（`stampRenderedDoc`），
  // parts 用渲染期收集的节点清单（章节 / 簇 / 条目 id 都是现成的）。
  const stampWarnings: SoftWarning[] = [];
  try {
    if (partsLayout && partsPack) {
      const { missing } = await stampPartsDoc(targetBackend, partsLayout, ir, partsPack);
      for (const m of missing) {
        stampWarnings.push({
          code: SOFT_WARNING_CODES.W_STAMP_LAYOUT_MISMATCH,
          message: `多部件文档缺槽位 ${m}——该槽位不会参与同步`
        });
      }
    } else {
      const { problems } = await stampRenderedDoc(targetBackend, rootInstanceId, ir, input.assetMap);
      for (const p of problems) {
        stampWarnings.push({ code: SOFT_WARNING_CODES.W_STAMP_LAYOUT_MISMATCH, message: p });
      }
    }
  } catch (e) {
    stampWarnings.push({
      code: SOFT_WARNING_CODES.W_STAMP_FAILED,
      message: `document rendered but not stamped, so it cannot be synced later: ${(e as Error).message}`
    });
  }

  // Phase D — 观感后果自检（只读、只告警、绝不改变结论）。
  //
  // 真机（2026-11-04）：pack 丢了 `docBackground` / `sectionShell`，模板的 `#EEEEEE`
  // 正文压在默认白底上，`ok: true` + `errors: []`，没人知道出了问题。这一层不判错——
  // 缺字段可能是模板本来用不到——只把「看不看得清」和「这次用了默认观感」说出来。
  const auditWarnings: SoftWarning[] = [];
  try {
    const usedPack = partsLayout && partsPack ? partsPack : packResolution.hit?.pack;
    auditWarnings.push(...auditPackFields(usedPack));
    const contrastTargets = partsLayout
      ? partsLayout.sections.map((s) => ({ id: s.nodeId, name: s.name }))
      : [{ id: rootInstanceId, name: ir.header.title }];
    // 章节上方实际压着什么颜色，引擎自己最清楚：内层章节外框 → 文档底色 → 默认白。
    // 不传这条，缺 geometry 的现场（章节无底色）会整章被跳过——正是 11-04 事故的形状。
    const shells = usedPack?.geometry?.sectionShell ?? [];
    const inheritedBackground =
      shells.length > 0
        ? (shells[shells.length - 1]?.fill ?? usedPack?.docBackground ?? '#FFFFFF')
        : (usedPack?.docBackground ?? usedPack?.geometry?.docBackground ?? '#FFFFFF');
    auditWarnings.push(
      ...(await auditRenderedContrast(targetBackend, contrastTargets, {
        inheritedBackground,
        log: (m) => process.stderr.write(`[figma-interaction-doc-engine] ${m}\n`)
      }))
    );
  } catch (e) {
    // 自检自己坏了不能拖累渲染。
    process.stderr.write(
      `[figma-interaction-doc-engine] pack audit skipped: ${(e as Error).message}\n`
    );
  }

    return {
      ok: true,
      mode: 'create',
      rootInstanceId,
      ...packFields,
      ...engineFields,
      ...(resolvedRoleBlock ? { resolvedRoleBlock } : {}),
      ...(bubbles.length > 0 ? { bubbles } : {}),
      ...(figureSlots.length > 0 ? { figureSlots } : {}),
      ...(partsTimings ? { timings: partsTimings } : {}),
      errors: [],
      warnings: [
        ...parsed.warnings,
        ...keyWarnings,
        ...figures.warnings,
        ...stampWarnings,
        ...roleWarnings,
        ...placement.warnings,
        ...alignWarnings(figures.alignNormalized),
        ...auditWarnings
      ],
      summary: partsSummary
        ? {
            sectionCount: partsSummary.sectionCount,
            clusterCount: partsSummary.clusterCount,
            bubbleCount: partsSummary.bubbleCount,
            imagesPlaced: partsSummary.imagesPlaced,
            placeholdersUsed: partsSummary.placeholdersUsed,
            figuresPlaced: figures.placed,
            figuresPlaceholder: figures.placeholders,
            // 验收凭据：缺了这两个数，调用方无法区分「几何已修」与「跑的是旧进程」。
            ...(partsSummary.figureSlotsNormalized !== undefined
              ? { figureSlotsNormalized: partsSummary.figureSlotsNormalized }
              : {}),
            ...(partsSummary.figureSlotsUnhealthy !== undefined
              ? { figureSlotsUnhealthy: partsSummary.figureSlotsUnhealthy }
              : {}),
            ...(partsSummary.chaptersNormalized !== undefined
              ? { chaptersNormalized: partsSummary.chaptersNormalized }
              : {}),
            ...(partsSummary.chapterImagesPlaced !== undefined
              ? { chapterImagesPlaced: partsSummary.chapterImagesPlaced }
              : {})
          }
        : {
            ...summarize(ir, input.assetMap),
            figuresPlaced: figures.placed,
            figuresPlaceholder: figures.placeholders
          }
    };
  };

  return renderWithRetry(createOnce, input.retry);
}

/** 落点计算的结果：坐标 + 需要随渲染一起返回的告警。 */
interface Placement {
  x: number;
  y: number;
  warnings: SoftWarning[];
}

/**
 * 决定新文档落在页面上的哪个位置。
 *
 * `position` 是精确落点——人要的是「放到我预留的那块空白」，算法猜不准；
 * `autoPlace` 只在没给坐标时生效，按页面现有内容的包围盒避让。
 * 算不出来就回落 `(0,0)` 并告警，不动渲染本身。
 */
async function resolvePlacement(
  input: RenderInput,
  backend: FigmaBackend,
  gapFallback: number
): Promise<Placement> {
  const warnings: SoftWarning[] = [];
  if (input.position) {
    if (input.autoPlace) {
      warnings.push({
        code: SOFT_WARNING_CODES.W_POSITION_OVERRIDE,
        message: `同时给了 position 与 autoPlace="${input.autoPlace}"，按 position 落点`
      });
    }
    return { x: input.position.x, y: input.position.y, warnings };
  }
  if (!input.autoPlace) return { x: 0, y: 0, warnings };

  const pageId = input.target?.pageId;
  if (!pageId) {
    warnings.push({
      code: SOFT_WARNING_CODES.W_AUTOPLACE_FALLBACK,
      message: `autoPlace="${input.autoPlace}" 需要 target.pageId 才能算空位，已回落 (0,0)`
    });
    return { x: 0, y: 0, warnings };
  }

  try {
    const page = await backend.getNodeInfo(pageId);
    const kids = page.childIds ?? [];
    if (kids.length === 0) return { x: 0, y: 0, warnings };
    const infos = await backend.getNodesInfo(kids);
    const boxes = infos
      .map((n) => n.absoluteBoundingBox)
      .filter((b): b is NonNullable<typeof b> => b !== undefined);
    if (boxes.length === 0) {
      warnings.push({
        code: SOFT_WARNING_CODES.W_AUTOPLACE_FALLBACK,
        message: `autoPlace 拿不到页面子节点尺寸（${kids.length} 个节点无 bbox），已回落 (0,0)`
      });
      return { x: 0, y: 0, warnings };
    }
    if (input.autoPlace === 'right') {
      const right = Math.max(...boxes.map((b) => b.x + b.width));
      const top = Math.min(...boxes.map((b) => b.y));
      return { x: Math.round(right + gapFallback), y: Math.round(top), warnings };
    }
    const bottom = Math.max(...boxes.map((b) => b.y + b.height));
    const widest = boxes.reduce((a, b) => (b.width > a.width ? b : a));
    return { x: Math.round(widest.x), y: Math.round(bottom + gapFallback), warnings };
  } catch (e) {
    warnings.push({
      code: SOFT_WARNING_CODES.W_AUTOPLACE_FALLBACK,
      message: `autoPlace 计算失败，已回落 (0,0)：${(e as Error).message}`
    });
    return { x: 0, y: 0, warnings };
  }
}

/**
 * 把一次模板包解析的结果摊成返回字段。
 *
 * 命中 → 摘要（路径 / 来源 / 项目 / 4 个 key / 8 项能力）；未命中 → `packMissing`
 * 加候选轨迹。轨迹只在缺包时给，正常路径的返回体不该被 4 条诊断撑大。
 */
function packResultFields(
  resolution: PackResolution,
  opts: { libraryMode?: boolean; sync?: boolean } = {}
): Pick<RenderResult, 'pack' | 'packMissing' | 'packCandidates'> {
  const hit = resolution.hit;
  if (hit) {
    return {
      pack: {
        path: hit.path,
        origin: hit.origin,
        ...(hit.pack.project ? { project: hit.pack.project } : {}),
        components: hit.pack.components,
        capabilities: hit.pack.capabilities
      }
    };
  }
  // 库引用模式（template.componentKey）根本不用 pack：再把 packMissing +
  // 4 条候选路径塞进返回体，只会让人以为「少配了一个东西」。
  // 同步同理：pack 缺失只影响"能不能新建节点"，返回体里已经有
  // V2_W_PACK_ADOPTED / V2_W_RECONCILE_NO_CREATE 解释，不需要候选清单。
  if (opts.libraryMode || opts.sync) return {};
  if (resolution.disabledByEnv) return {};
  return { packMissing: true, packCandidates: resolution.candidates };
}

/** 缺包的一句话说明：查了哪几个路径、各自为什么没成。原样贴进错误 message。 */
function describeMissingPack(resolution: PackResolution, detail?: string): string {
  if (resolution.disabledByEnv) {
    return (
      `模板包查找被 $GISOP_TEMPLATE_PACK=off 关闭，本次按 legacy 模板渲染` +
      (detail ? `。原始错误：${detail}` : '')
    );
  }
  const lines = resolution.candidates.map((c) => {
    const why = c.reason ? `（${c.reason}）` : '';
    return `- [${c.origin}] ${c.path}: ${c.state}${why}`;
  });
  return (
    `模板包未命中，已查 ${resolution.candidates.length} 个路径：\n` +
    lines.join('\n') +
    '\npack 完整 schema（schema_version: 1 + components.top/chapter/cluster + capabilities）见 ' +
    'packages/skill/references/template-contract.md；没有 pack 时优先用 template.componentKey（跨文件唯一可靠方式）。' +
    (detail ? `\n原始错误：${detail}` : '')
  );
}

/** Node types that a usable 1:14 template could plausibly be. */
const TEMPLATE_CONTAINER_TYPES: ReadonlyArray<NodeInfo['type']> = [
  'FRAME',
  'COMPONENT',
  'INSTANCE',
  'GROUP'
];

/**
 * Resolve which file the render writes into.
 *
 * `target.fileKey` used to be accepted by the tool schema, typed in
 * `RenderInput`, documented in the SOP — and then dropped on the floor. Every
 * render went to whatever file happened to be active in Figma Desktop. Since
 * `TEMPLATE_NODE_ID` is a bare `'1:14'`, pointing at the wrong file does not
 * fail loudly: that id resolves to some unrelated node (in one production file
 * it is a TEXT layer with two names on it) and the renderer starts cloning it.
 *
 * So when a fileKey is given we bind the backend to it and immediately probe
 * `1:14` in that file. A backend that cannot address files by key is a hard
 * error, never a silent fallback to the active file.
 *
 * No fileKey → unchanged behaviour, and crucially no extra backend calls.
 */
/**
 * 同步中途桥掉线重试。
 *
 * 真机现象：同步跑到 `fill.chapterN` 时抛 `Unable to establish connection to Figma
 * after 10 seconds`，同一份 md 立刻重跑就过。同步本身是收敛的——重读树、锁在
 * `finally` 里释放、scratch 会被清掉——所以整轮重跑是安全的，比在批次中间重试
 * （可能已经写了一半）安全得多。冲突、找不到节点这类非瞬时错误不重试。
 */
export async function reconcileWithRetry(
  ir: DocIR,
  warnings: SoftWarning[],
  input: RenderInput,
  backend: FigmaBackend,
  opts: {
    attempts?: number;
    delayMs?: number;
    sleep?: (ms: number) => Promise<void>;
    run?: typeof reconcileV2;
  } = {}
): Promise<RenderResult> {
  const attempts = opts.attempts ?? 2;
  const delayMs = opts.delayMs ?? 5000;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const run = opts.run ?? reconcileV2;
  let last: RenderResult | undefined;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    last = await run(ir, warnings, input, backend);
    if (last.ok) return last;
    const message = last.errors.map((e) => e.message).join(' ');
    if (attempt === attempts || !isTransientBridgeError(message)) return last;
    process.stderr.write(
      `[figma-interaction-doc-engine] sync hiccup (attempt ${attempt}/${attempts}): ` +
        `${message} — retrying in ${delayMs}ms\n`
    );
    await sleep(delayMs);
  }
  return last!;
}

// --- Target file binding -------------------------------------------------

/**
 * 创建路径的瞬时错误重试。
 *
 * 同步侧早有 `reconcileWithRetry`；创建侧没有，于是「第一次 Cannot connect、
 * 第三次才成」被当成随机失败。判据与同步共用 `isTransientBridgeError`，
 * 重试是整轮重跑——`createOnce` 自己会先回滚上一次的根帧。
 */
/**
 * 整轮重试：只在「连接类」失败上重来，且退避递增。
 *
 * 真机（2026-11-11，0.4.7 验收 13.3）：同一配置连续两次都栽在
 * `Unable to establish connection to Figma after 10 seconds`——首轮 + 默认 1 次重试
 * 全撞在同一段抖动里，第三次手动才成功。所以：
 *
 *   - 尝试上限 2 → 3
 *   - 退避 5s 固定 → 3s / 9s 递增，别把两次重试挤在同一个抖动窗口
 *
 * 10 秒是 figma-console 自己的重连预算，不归我们调；放宽它只会让失败更慢。
 * 注意判据看的是**整轮错误 message**，`[fill.chapter1]` 这类阶段前缀不影响是否重试。
 */
/**
 * `template.componentKey` 冒烟：确认这个 key 在当前库里真的能取到。
 *
 * 为什么要独立超时：key 不可用时 `importComponentByKeyAsync` 不会立刻抛，而是一直
 * 挂着，直接把宿主的 60s 请求窗口耗光（真机 2026-11-26：全零 key 卡了整整一轮，
 * 调用方只看到「请求超时」，拿不到任何结论）。超时按「不可用」处理——假的 key
 * 不该让一次渲染白等一分钟。
 */
async function smokeComponentKey(
  backend: FigmaBackend,
  componentKey: string,
  timeoutMs = 10000
): Promise<void> {
  if (typeof backend.importComponentByKey !== 'function') return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const guard = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(Object.assign(new Error(`冒烟超时（${timeoutMs}ms 未返回）`), { kind: 'timeout' }));
    }, timeoutMs);
  });
  try {
    await Promise.race([backend.importComponentByKey(componentKey), guard]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * 阶段耗时写盘（覆盖同一份文件，只留最近一次）。
 *
 * 位置在引擎自己家目录，不污染项目：`~/.game-interaction-sop/render-timings.json`。
 * 失败不抛——测速是辅助手段，不能让它把渲染搞挂。
 */
function persistTimings(
  title: string,
  timings: { totalMs: number; stages: Array<{ name: string; ms: number }> } | undefined
): void {
  if (!timings) return;
  try {
    const dir = join(homedir(), '.game-interaction-sop');
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'render-timings.json'),
      JSON.stringify({ title, at: new Date().toISOString(), ...timings }, null, 2),
      'utf8'
    );
  } catch {
    /* 写不进去就算了 */
  }
}

async function renderWithRetry(
  run: () => Promise<RenderResult>,
  opts: { attempts?: number; delayMs?: number; sleep?: (ms: number) => Promise<void> } = {}
): Promise<RenderResult> {
  const attempts = Math.max(1, opts.attempts ?? 3);
  const delayMs = opts.delayMs ?? 3000;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let last = await run();
  for (let attempt = 2; attempt <= attempts; attempt += 1) {
    if (last.ok) return last;
    const message = last.errors.map((e) => e.message).join(' ');
    if (!isTransientBridgeError(message)) return last;
    const wait = delayMs * Math.pow(3, attempt - 2);
    process.stderr.write(
      `[figma-interaction-doc-engine] render hiccup (attempt ${attempt - 1}/${attempts}): ` +
        `${message.slice(0, 120)} — retrying in ${wait}ms\n`
    );
    await sleep(wait);
    const retried = await run();
    if (retried.ok) {
      return {
        ...retried,
        warnings: [
          ...retried.warnings,
          {
            code: SOFT_WARNING_CODES.W_RENDER_RETRIED,
            message: `首轮渲染遇到瞬时连接错误，整轮重试后成功（${attempts} 次上限）：${message.slice(0, 120)}`
          }
        ]
      };
    }
    last = retried;
  }
  return last;
}

/**
 * 错误 message 收敛成一句结论，明细另放。
 *
 * 真机：报错里塞整段节点 / 选区 dump，关键结论要翻很久才找得到。规则是
 * message 最多一行（≤200 字符），其余进 `details`，调用方按需展开。
 */
function splitDiagnostic(raw: string): { message: string; details?: string } {
  const text = raw.trim();
  if (text.length <= 200 && !text.includes('\n')) return { message: text };
  const firstLine = text.split('\n')[0] ?? text;
  const message = firstLine.length > 200 ? `${firstLine.slice(0, 199)}…` : firstLine;
  return message === text ? { message } : { message, details: text };
}

async function bindTargetFile(
  input: RenderInput,
  backend: FigmaBackend,
  packResolution: PackResolution
): Promise<{ backend: FigmaBackend; warnings: SoftWarning[] }> {
  const warnings: SoftWarning[] = [];
  const template = resolveTemplateConfig(input.template);
  const explicitRef = input.template ?? {};
  const libraryMode = isLibraryTemplate(template);
  const packHit = packResolution.hit;

  // 模板包显式指了路径却读不出来，是配置错误，不是「没配」——静默回落 legacy
  // 会让人对着一个完全无关的模板调试。
  // 库引用模式例外：componentKey 走团队库，模板包在不在都不影响（E2）。
  const envCandidate = packResolution.candidates.find((c) => c.origin === 'env');
  if (!packHit && !libraryMode && envCandidate && envCandidate.state !== 'hit') {
    throw Object.assign(new Error(describeMissingPack(packResolution)), {
      code: 'V2_TEMPLATE_PACK_MISSING'
    });
  }

  // `template` 只喂 legacy 模板寻址（fileKey / nodeId / componentKey），改不了
  // 「用哪个模板包」。pack 命中时传这两个字段等于没传，必须说出来。
  if (packHit && (input.template?.fileKey || input.template?.nodeId)) {
    warnings.push({
      code: SOFT_WARNING_CODES.W_TEMPLATE_ARG_IGNORED,
      message:
        `已命中模板包 ${packHit.path}（origin=${packHit.origin}），` +
        `template.fileKey/nodeId 只影响 legacy 模板寻址，本次未参与任何决策`
    });
  }

  // template.fileKey 以前被接受、被记录、然后被丢弃：渲染永远写进 Figma 当前
  // 活动文件。同文件模式（模板就在这个文件里）下这就是错的，所以没给
  // target.fileKey 时按模板文件定向，并明说这件事。
  let fileKey = input.target?.fileKey;
  if (!fileKey && !libraryMode && !packHit && explicitRef.fileKey) {
    fileKey = explicitRef.fileKey;
    warnings.push({
      code: SOFT_WARNING_CODES.W_TARGET_FROM_TEMPLATE,
      message:
        `未给 target.fileKey，已按 template.fileKey=${fileKey} 定向写入模板所在文件` +
        '（旧行为是写进 Figma 当前活动文件）。要在别的文件落文档请显式传 target.fileKey。'
    });
  }

  if (!fileKey) return { backend, warnings };

  if (!backend.withFileKey) {
    throw Object.assign(
      new Error(
        `target.fileKey=${fileKey} was requested but this backend cannot address ` +
          `files by key, so the render would silently land in whichever file is ` +
          `active. Drop target.fileKey to render into the active file.`
      ),
      { code: 'V2_TARGET_FILE_UNSUPPORTED' }
    );
  }

  const bound = backend.withFileKey(fileKey);

  // Library mode: the template lives in a published library, not in the target
  // file. Nothing to probe — the node id would resolve to an unrelated node in
  // whatever file happens to be open.
  if (libraryMode) return { backend: bound, warnings };

  // 多部件模式：渲染目标是任意空文件，模板在库文件里，目标文件里没有 `1:14`
  // 可探；探了必然报「node not found」。
  if (packHit) return { backend: bound, warnings };

  const templateNodeId = template.nodeId ?? DEFAULT_TEMPLATE.nodeId;
  const templateFileKey = template.fileKey;

  // 跨文件：Figma 不能把另一个文件里的节点克隆进当前文件。先把「模板文件
  // 到底连没连」查清楚，再给一条指向 componentKey 的出路——这正是 E1 里
  // 「在目标文件找 1:14」的误导性回落的根因。
  // 只有**显式传进来的** template.fileKey 才走这条路；来自配置 / 默认值的
  // 模板地址仍按老方式探目标文件（那条检查能挡住「目标文件里的 1:14 是别的图层」）。
  if (explicitRef.fileKey && templateFileKey && templateFileKey !== fileKey) {
    let reachable = false;
    let probeError = '';
    try {
      await backend.withFileKey(templateFileKey).getNodeInfo(templateNodeId);
      reachable = true;
    } catch (e) {
      probeError = (e as Error).message;
    }
    if (!reachable) {
      throw Object.assign(
        new Error(
          `模板文件 ${templateFileKey} 没有连接 Desktop Bridge（在该文件里打开插件后重试）：` +
            `节点 ${templateNodeId} 读不到。当前连接的是目标文件 ${fileKey}。` +
            `如果模板已发布到团队库，改用 template.componentKey——这是跨文件唯一可靠的寻址方式。` +
            `原始错误：${probeError}`
        ),
        { code: 'V2_TEMPLATE_FILE_UNREACHABLE' }
      );
    }
    throw Object.assign(
      new Error(
        `模板节点 ${templateNodeId} 在文件 ${templateFileKey} 里可访问，但渲染目标是 ${fileKey}。` +
          'Figma 不允许跨文件克隆节点。两条出路：① template.componentKey 指向团队库已发布组件（首选）；' +
          '② 让 target.fileKey 等于模板文件（同文件模式）。'
      ),
      { code: 'V2_TEMPLATE_OTHER_FILE' }
    );
  }

  let templateNode: NodeInfo;
  try {
    templateNode = await bound.getNodeInfo(templateNodeId);
  } catch (e) {
    throw Object.assign(
      new Error(
        `模板节点 ${templateNodeId} 在文件 ${fileKey} 里读不到。` +
          `常见原因是该文件不是模板文件、节点 id 不对，或模板文件没在 Figma 里打开并连接 Desktop Bridge。` +
          `（模板地址：${templateFileKey ?? '未配置'} / ${templateNodeId}；模板包未命中，已查 ` +
          `${packResolution.candidates.length} 个路径）改用 template.componentKey 可绕开文件寻址。` +
          `原始错误：${(e as Error).message}`
      ),
      { code: 'V2_TARGET_FILE_UNREACHABLE' }
    );
  }

  if (
    !TEMPLATE_CONTAINER_TYPES.includes(templateNode.type) ||
    !templateNode.childIds ||
    templateNode.childIds.length === 0
  ) {
    throw Object.assign(
      new Error(
        `node ${templateNodeId} in file ${fileKey} is a ${templateNode.type} ` +
          `named "${templateNode.name}" with no children — that is not the template. ` +
          `Expected node ${templateNodeId} (see ~/.game-interaction-sop/template.json).`
      ),
      { code: 'V2_TEMPLATE_NODE_MISMATCH' }
    );
  }

  return { backend: bound, warnings };
}

// --- Inner renderer ------------------------------------------------------

export async function renderInner(
  ir: DocIR,
  input: RenderInput,
  backend: FigmaBackend,
  figures: FigureState,
  onRootCreated?: (id: string) => void,
  report?: (w: SoftWarning) => void,
  onPartsLayout?: (
    layout: PartsDocLayout,
    summary: PartsSummary,
    timings?: { totalMs: number; stages: Array<{ name: string; ms: number }> }
  ) => void,
  /**
   * 入口解析好的模板包。`undefined` = 交给这里自己查（老调用方）；
   * 传进来的 `hit` 为空即「确认没有包」，此时**不再**回查——否则会把机器上
   * 的 `default.json` 捞出来，替用户悄悄换掉模板。
   */
  resolvedPack?: PackResolution,
  /** 新文档落点（页面坐标）。 */
  placement?: { x: number; y: number },
  /** 角色块解析结果的回显（成功才带）。 */
  onRoleBlocksResolved?: (info: ResolvedRoleBlock | undefined) => void,
  /** 渲染期的对账产物：逐章气泡清单、配图槽清单。 */
  collect?: {
    onBubbles?: (records: BubbleRecord[]) => void;
    onFigureSlots?: (records: FigureSlotRecord[]) => void;
  }
): Promise<string> {
  // 1. Clone master template into target page.
  const template = applyPackRoleBlock(resolveTemplateConfig(input.template), resolvedPack);
  const seenWarnings = new Set<string>();
  const warnRoleBlock = (message: string) => {
    if (seenWarnings.has(message)) return;
    seenWarnings.add(message);
    report?.({ code: SOFT_WARNING_CODES.W_ROLE_BLOCK_MISSING, message });
  };
  const roleLoad = await loadRoleBlocks(backend, template.roleBlock, warnRoleBlock);
  const needsRole = rolesInIr(ir).length > 0;
  let roleBlocks: RoleBlockRuntime | undefined;
  if (roleLoad && !roleLoad.ok) {
    // 没写 @职能 的文档不该被一份坏配置挡住——那条路本来就用不到角色块。
    if (needsRole) throw roleBlockFailureError(roleLoad.failure);
    warnRoleBlock(roleBlockFailureError(roleLoad.failure).message);
  } else if (roleLoad?.ok) {
    roleBlocks = roleLoad.runtime;
    const missing = missingRoles(ir, roleBlocks);
    if (missing.length > 0) {
      throw Object.assign(
        new Error(
          `「职能标记」组件里没有 ${missing.map((r) => `@${r}`).join(' / ')} 对应的变体` +
            `（变体命名应为 "${roleBlocks.config.variantPrefix}<角色>"，变体来源：` +
            `${roleLoad.source === 'keys' ? 'roleBlock.variantKeys' : `组件集 ${roleBlocks.config.componentSetId}`}）`
        ),
        { code: 'V2_ROLE_BLOCK_UNAVAILABLE', details: `missingRoles: ${missing.join(', ')}` }
      );
    }
  }
  assertRoleBlocksAvailable(ir, roleBlocks);
  onRoleBlocksResolved?.(
    roleBlocks && roleLoad?.ok
      ? describeRoleBlock(roleLoad.runtime, roleLoad.source, template.configPath)
      : undefined
  );

  // 模板包带 4 部件 → 多部件渲染；否则完全走旧路径（一行不改）。
  // 入口已经查过一次，这里优先用传下来的结果，避免同一轮读到两份不同的包。
  const packHit = resolvedPack
    ? resolvedPack.hit
      ? { pack: resolvedPack.hit.pack }
      : undefined
    : loadPartsPack();
  const partsReady = packHit !== undefined;
  process.stderr.write(`[render] render mode: ${partsReady ? 'parts' : 'legacy'}\n`);
  if (packHit && partsReady) {
    // 多部件路径用不到 `template.componentKey`，但**调用方显式给的 key** 是意图：
    // 写错必须报，不能因为这条路径不读它就静默渲出一份文档（真机 2026-11-26：
    // 全零 key 照样渲染成功，还因为重试在页上留了两份）。
    //
    // 只冒烟「本次入参带来的 key」：`~/.game-interaction-sop/template.json` 里那份
    // 是老单件模板的遗留 key，parts 路径根本不读它；跟着冒烟只会让有包的项目
    // 被一份过时的全局配置卡死（真机同一天踩到：29a36b6c 挂起 >30s）。
    if (input.template?.componentKey) {
      try {
        await smokeComponentKey(backend, input.template.componentKey);
      } catch (e) {
        const err = e as Error & { code?: string; kind?: string };
        throw Object.assign(
          new Error(
            `template.componentKey 不可用（${input.template.componentKey}）：${err.message}` +
              (err.kind === 'timeout'
                ? '；key 确认无误时先查 Figma 连接（插件是否挂在目标文件）'
                : '；用 figma_compile_template(phase="verify") 核验 key')
          ),
          { code: 'V2_TEMPLATE_KEY_STALE', details: { componentKey: input.template.componentKey } }
        );
      }
    }
    const partsResult = await renderFromParts({
      ir,
      pack: packHit.pack,
      ...(packHit.pack.layout ? { layout: packHit.pack.layout } : {}),
      ...(input.assetMap ? { assetMap: input.assetMap } : {}),
      ...(input.badgeAnchors ? { badgeAnchors: input.badgeAnchors } : {}),
      ...(roleBlocks ? { roleBlocks } : {}),
      ...(input.target?.pageId ? { pageId: input.target.pageId } : {}),
      ...(placement ? { origin: placement } : {}),
      backend,
      ...(onRootCreated ? { onRootCreated } : {})
    });
    for (const w of partsResult.warnings) report?.(w);
    // 阶段耗时落盘：撞宿主 60s 时响应拿不回来，但引擎仍在跑——只有写文件才能事后
    // 看清是哪一段慢（真机 2026-11-26：连着两次超时，全靠猜）。
    persistTimings(ir.header.title, partsResult.timings);
    figures.placed += partsResult.summary.figuresPlaced;
    figures.placeholders += partsResult.summary.figuresPlaceholder;
    collect?.onBubbles?.(partsResult.bubbles);
    collect?.onFigureSlots?.(partsResult.figureSlots);
    onPartsLayout?.(partsResult.layout, partsResult.summary, partsResult.timings);
    return partsResult.rootId;
  }

  let root: NodeInfo;
  if (template.componentKey) {
    if (!backend.instantiateByKey) {
      throw Object.assign(
        new Error('当前 Figma 后端不支持库引用模式（instantiateByKey）'),
        { code: 'V2_LIBRARY_UNSUPPORTED' }
      );
    }
    root = await backend.instantiateByKey({
      componentKey: template.componentKey,
      parentId: input.target?.pageId,
      name: ir.header.title
    });
    // Figma refuses structural edits (cloning 说明块, appending bullets) inside
    // an instance, and imported library instances are the strictest. Detach the
    // root so the rest of the renderer can keep treating it as a plain frame.
    // NOTE: detach replaces the node — the frame has a different id.
    if (backend.detachInstance) root = await backend.detachInstance(root.id);
  } else {
    root = await tracedClone(
      backend,
      {
        sourceId: template.nodeId ?? DEFAULT_TEMPLATE.nodeId,
        parentId: input.target?.pageId,
        name: ir.header.title
      },
      { callSite: 'template.root' }
    );
  }
  // Expose root.id immediately so the outer catch can delete it on failure.
  onRootCreated?.(root.id);

  // 落点：克隆/实例化都沿用模板原坐标（(0,0)），迁到指定位置。
  if (placement && backend.moveNode && (placement.x !== 0 || placement.y !== 0)) {
    await backend.moveNode(root.id, placement.x, placement.y);
  }

  // 2. Resolve all named children of the cloned subtree we need:
  //    - 标题组件 → 4 TEXT slots + 文档标题 (we re-resolve by ID using HEADER_SLOTS' position-equivalents inside the clone)
  //    - 设计总览组件 → 功能背景 + 核心交互 frames
  //    - Comp_1 → 需求目标 → 界面说明1 (master clone source for sections)
  //
  // Strategy: for each named child needed, scan the clone subtree by name
  // and cache by name. The original 1:14 IDs are NOT valid inside the
  // clone — Figma assigns fresh IDs.
  const nameToNode = await indexCloneByName(backend, root.id, [
    '文档标题',
    '设计师名称',
    '需求组名称',
    '易协作单号链接',
    '更新时间',
    '功能背景',
    '核心交互',
    SECTION_TEMPLATE_NAMES.masterGroup
  ]);

  // 3. Fill header 5 TEXTs in one batch.
  const headerUpdates: Array<{ nodeId: string; characters: string }> = [];
  push(headerUpdates, nameToNode['文档标题']?.id, ir.header.title);
  push(headerUpdates, nameToNode['设计师名称']?.id, ir.header.owner);
  push(headerUpdates, nameToNode['需求组名称']?.id, ir.header.group);
  push(headerUpdates, nameToNode['易协作单号链接']?.id, ir.header.ticketLink);
  push(headerUpdates, nameToNode['更新时间']?.id, ir.header.lastUpdate);
  if (headerUpdates.length > 0) {
    await backend.setMultipleTextContents(headerUpdates);
  }

  // 4. Fill overview body TEXTs.
  await fillOverviewBody(backend, nameToNode['功能背景'], ir.overview.background);
  await fillOverviewBody(backend, nameToNode['核心交互'], ir.overview.coreInteraction);

  // 5. Sections.
  const masterSectionGroup = nameToNode[SECTION_TEMPLATE_NAMES.masterGroup];
  if (!masterSectionGroup) {
    throw new Error(`master section group "${SECTION_TEMPLATE_NAMES.masterGroup}" not found in clone`);
  }
  const parentOfSections = masterSectionGroup.parentId;
  if (!parentOfSections) {
    throw new Error('master section group has no parent — cannot clone siblings');
  }

  // 5a. Remove any pre-existing spare 界面说明 placeholders carried in from
  //     the master template, EXCEPT the master we are about to reuse.
  //
  //     Bug fix (2026-05-20): the template historically shipped with two
  //     sibling 界面说明 placeholders (界面说明1 = master, 界面说明2 = spare).
  //     If we left them in place, the renderer's downstream clone-append +
  //     trim-from-tail logic would delete a freshly-filled section instead
  //     of the spare, producing a silent "section missing, summary reports
  //     success" bug. Strip spares up-front so the parent only contains the
  //     master before we clone.
  await removeSparesExceptMaster(backend, parentOfSections, masterSectionGroup.id);

  let placeholdersUsed = 0;
  let imagesPlaced = 0;

  // Bug fix (2026-05-28): Two-phase section rendering.
  //
  // PROBLEM: The original single-loop first rendered section 0 into
  // masterSectionGroup, then cloned the already-filled masterSectionGroup
  // for sections 1..N. Each clone inherited section 0's bubble nodes and
  // cluster blocks, which were never cleaned up, producing:
  //   - Duplicate bubble numbers (②③ from section 0 appearing in section 1's
  //     bubble FRAME alongside section 1's own ①②)
  //   - Section 2/3 main images visually identical to section 1 (inherited
  //     bubble positions from the filled clone)
  //
  // FIX: Split into two phases so ALL clones are made while masterSectionGroup
  // is still blank (before any content is written into it).
  //
  // Phase 1 — Clone all section nodes (masterSectionGroup is still empty).
  const sectionNodes: NodeInfo[] = [masterSectionGroup]; // section 0 reuses master
  for (let i = 1; i < ir.sections.length; i++) {
    const section = ir.sections[i];
    const clone = await tracedClone(
      backend,
      {
        sourceId: masterSectionGroup.id, // ← still blank at this point
        parentId: parentOfSections,
        name: `界面说明${i + 1}`
      },
      { callSite: 'phase1.master', sectionIndex: section?.index }
    );
    sectionNodes.push(clone);
  }

  // Phase 2 — Render each section into its pre-cloned node.
  for (let i = 0; i < ir.sections.length; i++) {
    const section = ir.sections[i];
    const sectionNode = sectionNodes[i];
    if (!section || !sectionNode) continue;

    const sectionBubbles = await renderSection(
      backend,
      sectionNode,
      section,
      toAssetList(input.assetMap?.[section.index])[0],
      figures,
      roleBlocks,
      input.badgeAnchors,
      (w) => report?.(w)
    );
    if (sectionBubbles.length > 0) collect?.onBubbles?.(sectionBubbles);

    if (toAssetList(input.assetMap?.[section.index])[0]?.type === 'image') imagesPlaced++;
    else placeholdersUsed++;
  }

  return root.id;
}

function requireInstantiateByKey(
  backend: FigmaBackend
): NonNullable<FigmaBackend['instantiateByKey']> {
  if (!backend.instantiateByKey) {
    throw Object.assign(
      new Error('当前 Figma 后端不支持按库 key 实例化组件（instantiateByKey）'),
      { code: 'V2_LIBRARY_UNSUPPORTED' }
    );
  }
  return backend.instantiateByKey.bind(backend);
}

function requireInstantiateComponent(
  backend: FigmaBackend
): NonNullable<FigmaBackend['instantiateComponent']> {
  if (!backend.instantiateComponent) {
    throw Object.assign(
      new Error('当前 Figma 后端不支持组件实例化（instantiateComponent），无法渲染 @职能 条目'),
      { code: 'V2_ROLE_BLOCK_UNAVAILABLE' }
    );
  }
  return backend.instantiateComponent.bind(backend);
}

/**
 * `- @职能：…` needs the 职能标记 component set. Without it the bullet would
 * become a plain TEXT, the create-mode stamp would no longer line up with the
 * canvas and the document could never be synced — so fail loudly instead.
 */
function assertRoleBlocksAvailable(
  ir: DocIR,
  roleBlocks: RoleBlockRuntime | undefined
): void {
  if (roleBlocks) return;
  const hasRoleBullet = rolesInIr(ir).length > 0;
  if (!hasRoleBullet) return;
  throw Object.assign(
    new Error(
      'Markdown 里有 `- @职能：…` 条目，但模板未配置「职能标记」组件。' +
        '跨库请用 roleBlock.variantKeys（角色 → 已发布组件 key）；组件集在渲染目标文件内时可用 roleBlock.componentSetId。' +
        '配置写在 ~/.game-interaction-sop/template.json（或 config.local.json）。'
    ),
    { code: 'V2_ROLE_BLOCK_UNAVAILABLE' }
  );
}

/** 角色块配置问题的错误码分流：四种原因以前共用一句话，正是误诊的来源。 */
/**
 * 职能标签配置：**包优先**，用户配置兜底。
 *
 * 7 个变体 key 属于模板身份（没有它 `@GUI` 只是普通文字），以前只存在用户目录，
 * 换机即丢且不报错。挪进包后随仓库分发；用户配置仅在包里没写时生效，保证老用法不变。
 */
export function applyPackRoleBlock(template: TemplateConfig, resolvedPack?: PackResolution): TemplateConfig {
  const packRole = resolvedPack?.hit?.pack.roleBlock;
  if (!packRole || (!packRole.variantKeys && !packRole.componentSetId)) return template;
  return {
    ...template,
    ...(resolvedPack?.hit?.path ? { configPath: resolvedPack.hit.path } : {}),
    roleBlock: {
      ...(packRole.variantKeys ? { variantKeys: packRole.variantKeys } : {}),
      ...(packRole.componentSetId ? { componentSetId: packRole.componentSetId } : {}),
      variantPrefix: packRole.variantPrefix ?? template.roleBlock?.variantPrefix ?? DEFAULT_VARIANT_PREFIX,
      labelTextName: packRole.labelTextName ?? template.roleBlock?.labelTextName ?? DEFAULT_LABEL_TEXT_NAME
    }
  };
}

function roleBlockFailureError(failure: RoleBlockFailure): Error & { code: string; details?: string } {  switch (failure.kind) {
    case 'not-in-target-file':
      return Object.assign(
        new Error(
          `roleBlock.componentSetId=${failure.componentSetId} 在渲染目标文件内解析不到（${failure.cause}）。` +
            'componentSetId 只在渲染目标文件内生效：组件集在别的库时，请改用 roleBlock.variantKeys（角色 → 已发布组件 key）。'
        ),
        { code: 'V2_ROLE_BLOCK_SET_NOT_IN_TARGET_FILE' }
      );
    case 'no-variants':
      return Object.assign(
        new Error(
          `组件集 "${failure.setName}" (${failure.componentSetId}) 下没有 "${failure.variantPrefix}" 开头的变体。` +
            '变体命名应为 `职能标记=<角色>`。'
        ),
        { code: 'V2_ROLE_BLOCK_UNAVAILABLE' }
      );
    case 'no-valid-roles':
      return Object.assign(
        new Error('roleBlock.variantKeys 里没有任何合法角色名（合法角色：策划 / 拼接 / GUI / 动效 / 音频 / 程序 / 美术）'),
        { code: 'V2_ROLE_BLOCK_UNAVAILABLE' }
      );
  }
}

// --- Section rendering ---------------------------------------------------
// TODO(v0.2-fix)  —  必修 bug 清单，详见 docs/figma-mcp-pitfalls.md
//
// 2026-05-13 第二次实盘（玩家等级系统）后补：
//
// Bug 1 [FIXED]: 克隆"说明块"后，内部 `Number` TEXT 没被改。
//               修复：每次 cloneNode 后立即 setTextContent(Number, String(idx+1))。
//
// Bug 2 [FIXED]: 写 #Title_Main 时不要加 "N." 前缀。
//               修复：stripIndexPrefix(cluster.title) 后再写入。
//
// Bug 3 [FIXED]: 配图占位处理必须双向——需要+没有时从兄弟块克隆补上；不需要+有时删除。
//               2026-10-16 (engine-inline-multi-figure)：每条 `配图：` 各一个 GROUP，
//               按 bullet 顺序原位穿插，一块可多张；旧版"保留首个、只写首条描述"已移除。
//
// Bug 4 [FIXED]: 配图 bullet 匹配容忍前缀 "- "/"· "/"• " 和 "：/:"。
//               实现：/(^|\s|^[-·•*]\s*)配图\s*[：:]/
//
// Bug 5 [FIXED]: 气泡 FRAME 的 parent 是 rec组:GROUP，禁止 move 气泡 FRAME 本身（触发陷阱 1 坐标爆炸）。
//               改为 move 气泡 FRAME 内部的 标号/N 子节点（FRAME-local 坐标）。
//               气泡 FRAME 本身当 1920x1080 全屏锚点不动。
//
// Bug 9 [FIXED]: #Title_Main 下方 7-TEXT 角色 FRAME 在模板里有两套兄弟副本（对应 #Title 两份示例）。
//               fillCluster 里只操作第 1 个，多余的（若有）整体删除。
//               类似地 #Title 也有两份，只保留第一个。
//
// Bug 10 [SUPERSEDED 2026-05-22]: 早期版本统一给 bullet 写入 "· " 前缀以补齐
//                列表外观；现版本改为 **不写任何前缀字符**，让模板 TEXT 节点
//                自带的 listOptions / paragraphIndent 负责视觉列表样式，避免
//                "· " 与图层样式重叠出现两个 marker。同时 inline strip
//                markdown emphasis (**xxx** / __xxx__) 防止字面星号残留。
//                parser 侧仍负责去除 "- "/"* " 等原始 bullet 标记。

const INDEX_PREFIX_RE = /^\s*\d+\s*[.、．]\s*/;
const IMAGE_BULLET_RE = /(^|\s|^[-·•*]+\s*)配图\s*[：:]/;

function stripIndexPrefix(s: string): string {
  return s.replace(INDEX_PREFIX_RE, '').trim();
}

function isImageBullet(bullet: string): boolean {
  return IMAGE_BULLET_RE.test(bullet);
}

/** `配图：` 条目里真正要图槽的那些（`配图：无（理由：…）` 不算）。 */
function isFigureSlotBullet(bullet: string): boolean {
  return isImageBullet(bullet) && !isDeclaredNoFigureBullet(bullet);
}

async function renderSection(
  backend: FigmaBackend,
  sectionNode: NodeInfo,
  section: DocIR['sections'][number],
  asset: AssetSpec | undefined,
  figures: FigureState,
  roleBlocks: RoleBlockRuntime | undefined,
  badgeAnchors?: BadgeAnchorMap,
  report?: (w: SoftWarning) => void
): Promise<BubbleRecord[]> {
  // Re-index this section's named children.
  const named = await indexCloneByName(backend, sectionNode.id, [
    SECTION_CHILD_NAMES.interfaceNameLabel,
    SECTION_CHILD_NAMES.mainImagePlaceholder,
    SECTION_CHILD_NAMES.mainImagePlaceholderHint,
    SECTION_CHILD_NAMES.bubbleOverlayFrame,
    SECTION_CHILD_NAMES.rightColumnContainer
  ]);

  // 1) #Name label — interface name. Strip any accidental "NN." prefix.
  const nameLabel = named[SECTION_CHILD_NAMES.interfaceNameLabel];
  if (nameLabel) {
    await backend.setTextContent(nameLabel.id, stripIndexPrefix(section.name));
  }

  // 2) Resolve the right-column container (AUTO_LAYOUT FRAME "Text"), then
  //    reconcile cluster block count to ir.clusters.length.
  const rightCol = named[SECTION_CHILD_NAMES.rightColumnContainer];
  if (!rightCol) {
    throw new Error(
      `section "${section.name}" missing right-column "${SECTION_CHILD_NAMES.rightColumnContainer}"`
    );
  }
  const rightColInfo = await backend.getNodeInfo(rightCol.id);
  const rightColChildren = rightColInfo.childIds
    ? await backend.getNodesInfo(rightColInfo.childIds)
    : [];
  const existingBlocks = rightColChildren.filter((c) =>
    c.name.startsWith(SECTION_CHILD_NAMES.clusterBlockPrefix)
  );

  // One 说明块 per cluster. `####` sub-groups do NOT get their own block —
  // they are rendered as repeated slot runs INSIDE the cluster's block, so
  // the block budget here is exactly the cluster count (see fillGroupSlots).
  const wanted = section.clusters.length;
  const clusterNodes: NodeInfo[] = existingBlocks.slice(0, wanted);
  // Clone from first block for any missing slots.
  const source = existingBlocks[0];
  if (!source) {
    throw new Error(
      `section "${section.name}" has no "${SECTION_CHILD_NAMES.clusterBlockPrefix}XX" children to seed from`
    );
  }
  // PR-2 (backend-batch-clone-nodes): replace serial while-loop with single
  // batchCloneNodes call. Original while-loop left as reference comment:
  //   while (clusterNodes.length < wanted) {
  //     const clone = await cloneNodeSafe(backend, { sourceId: source.id, parentId: rightCol.id });
  //     clusterNodes.push(clone);
  //   }
  const clusterNeeded = wanted - clusterNodes.length;
  if (clusterNeeded > 0) {
    const newClusters = await backend.batchCloneNodes({
      sourceId: source.id,
      parentId: rightCol.id,
      count: clusterNeeded
    });
    clusterNodes.push(...newClusters);
  }
  // Trim extras.
  if (existingBlocks.length > wanted) {
    const extraIds = existingBlocks.slice(wanted).map((n) => n.id);
    await backend.deleteNodes(extraIds);
  }

  // 3) Fill each cluster. Sibling-scan once for a seed 配图 GROUP (used if
  //    a cluster needs an image but its block has none — Bug 3).
  const bubbleFrame = named[SECTION_CHILD_NAMES.bubbleOverlayFrame];
  const imageSeed = makeImageSeed(await findSeedImageGroup(backend, sectionNode.id));

  // Bug fix (2026-05-28): The 1:14 template ships with 2 seed bubbles inside
  // 气泡 FRAME: [标号/2 (id 1:114), 标号/1 (id 1:118)].  fillCluster uses
  // find(startsWith '标号/') which picks the FIRST child — 标号/2 — as the
  // clone source.  标号/1 is never touched and becomes a permanent orphan,
  // visually duplicating the ① bubble at the template's default position.
  //
  // Fix: before the cluster loop, trim the bubble frame to 1 seed.
  // All excess seeds (index ≥ 1) are deleted here; the first seed is kept
  // as the clone source.  Safe for isGlobalSpec sections too (bubbleFrame
  // will be deleted entirely a few lines later).
  if (bubbleFrame) {
    const bubbleFrameInfo = await backend.getNodeInfo(bubbleFrame.id);
    const seedIds = bubbleFrameInfo.childIds ?? [];
    if (seedIds.length > 1) {
      await backend.deleteNodes(seedIds.slice(1));
    }
  }

  const bubbleNodes: NodeInfo[] = [];
  for (let i = 0; i < section.clusters.length; i++) {
    const c = section.clusters[i];
    const cn = clusterNodes[i];
    if (!c || !cn) continue;
    const bubble = await fillCluster(
      backend,
      cn,
      c,
      section.isGlobalSpec ? undefined : bubbleFrame,
      i + 1,
      imageSeed,
      section.index,
      i,
      figures,
      roleBlocks
    );
    if (bubble) bubbleNodes.push(bubble);
  }

  // Every cluster has had its shot at cloning the seed 配图; it can go now.
  await imageSeed.flush(backend);

  // 4) Place main image / asset. OR, for global-spec sections, strip the
  //    main-image + bubble apparatus entirely (Bug 14).
  const mainPlaceholder = named[SECTION_CHILD_NAMES.mainImagePlaceholder];
  if (section.isGlobalSpec) {
    // Global-spec section (e.g. "等级数字全局展示"): no independent UI image,
    // only cluster text matters. Strip main-image + hint + bubble overlay so
    // the section reads as a pure spec list.
    const stripIds: string[] = [];
    if (mainPlaceholder) stripIds.push(mainPlaceholder.id);
    const hint = named[SECTION_CHILD_NAMES.mainImagePlaceholderHint];
    if (hint) stripIds.push(hint.id);
    if (bubbleFrame) stripIds.push(bubbleFrame.id);
    if (stripIds.length > 0) await backend.deleteNodes(stripIds);
    // Bubble nodes collected earlier are now orphan references — discard them
    // so step 5 skips the probe/batch.
    bubbleNodes.length = 0;
  } else if (mainPlaceholder && asset) {
    await applyAsset(backend, mainPlaceholder, asset);
    // Hide the "主图占位 待手动替换" hint once image is applied (Bug 8).
    if (asset.type !== 'skip') {
      // 占位虚线是模板自带描边，填图不清就压在截图上。
      if (backend.clearStrokes) await backend.clearStrokes([mainPlaceholder.id]);
      const hint = named[SECTION_CHILD_NAMES.mainImagePlaceholderHint];
      if (hint) {
        await backend.deleteNodes([hint.id]);
      }
    }
  }

  // 5) Position bubbles. The 气泡 FRAME itself MUST NOT be moved (its parent
  //    rec组 is a GROUP; Bug 5). We only move the 标号/N children, which sit
  //    inside the 气泡 FRAME with FRAME-local coords.
  if (!section.isGlobalSpec && bubbleFrame && bubbleNodes.length > 0) {
    const bubbleFrameInfo = await backend.getNodeInfo(bubbleFrame.id);
    // 锚点是主图归一化坐标；气泡容器就是主图那一层，按它的实际尺寸换算回 px。
    const frameBox = bubbleFrameInfo.absoluteBoundingBox;
    const frameW = frameBox?.width ?? 1920;
    const frameH = frameBox?.height ?? 1080;
    const anchorWarnings: SoftWarning[] = [];
    const picked = section.clusters.map((_, i) => badgeAnchors?.[anchorKey(section.index, i + 1)]);
    // 只有文本锚点才需要读主图矩形：没锚点的老路径必须保持原有调用序列。
    const hasTextAnchors = picked.some((a) => a !== undefined && isTextAnchor(a));
    const imageBox =
      hasTextAnchors && mainPlaceholder
        ? (await backend.getNodeInfo(mainPlaceholder.id)).absoluteBoundingBox
        : undefined;
    // 文本锚点必须在此解析：主图资产已经落好，控件坐标是最终坐标。
    const rect = imageBox ?? {
      x: frameBox?.x ?? 0,
      y: frameBox?.y ?? 0,
      width: frameW,
      height: frameH
    };
    const targets =
      hasTextAnchors && badgeAnchors
        ? await resolveTextAnchors({
            backend,
            searchRootId: mainPlaceholder?.id ?? sectionNode.id,
            rect,
            anchors: picked,
            sectionIndex: section.index,
            warnings: anchorWarnings
          })
        : undefined;
    for (const w of anchorWarnings) report?.(w);
    // 没走文本解析时（没有文本锚点），坐标锚点直接可用。
    const numeric = picked.map((a) =>
      a !== undefined && !isTextAnchor(a) ? a : undefined
    );
    const offsetFor = (i: number): { x: number; y: number } => {
      const anchor = targets ? targets[i] : numeric[i];
      if (!anchor) {
        // 文本锚点解析失败已经报过 TEXT_NOT_FOUND，不再报第二遍。
        const source = picked[i];
        const textAlreadyWarned = source !== undefined && isTextAnchor(source);
        if (badgeAnchors && !textAlreadyWarned) {
          report?.({
            code: SOFT_WARNING_CODES.W_BADGE_ANCHOR_MISSING,
            message: `第 ${section.index} 章第 ${i + 1} 个簇没有标号锚点（badgeAnchors["${section.index}/${i + 1}"]），标号按模板网格放置`,
            context: `${section.index}/${i + 1}`
          });
        }
        return bubbleOffset(i);
      }
      if (isOutOfRange(anchor)) {
        report?.({
          code: SOFT_WARNING_CODES.W_BADGE_ANCHOR_OUT_OF_RANGE,
          message: `第 ${section.index} 章第 ${i + 1} 个簇的锚点 (${anchor.x}, ${anchor.y}) 超出 0–1，已夹到图内`,
          context: `${section.index}/${i + 1}`
        });
      }
      const at = clampAnchor(anchor);
      return { x: Math.round(at.x * frameW), y: Math.round(at.y * frameH) };
    };
    const first = bubbleNodes[0];
    if (first) {
      await probeMoveOrThrow(backend, first, bubbleFrameInfo, offsetFor(0));
    }
    for (let i = 1; i < bubbleNodes.length; i++) {
      const b = bubbleNodes[i];
      if (!b) continue;
      await placeBubbleInFrame(backend, b, bubbleFrameInfo, offsetFor(i));
    }
    // 摆放后自检：气泡数量必须与簇数一致（M3 曾出现少一个且无告警）。
    if (bubbleNodes.length !== section.clusters.length) {
      report?.({
        code: SOFT_WARNING_CODES.W_BADGE_COUNT_MISMATCH,
        message:
          `第 ${section.index} 章标号自检失败：应有 ${section.clusters.length} 个，实际摆放 ${bubbleNodes.length} 个` +
          `（气泡容器 ${bubbleFrame.id}）`
      });
    }
    return bubbleNodes.map((b, i) => ({ section: section.index, cluster: i + 1, nodeId: b.id }));
  }

  return [];
}

/** True when the cluster carries no `####` at all — the fast path. */
function isSingleDefaultGroup(cluster: SemanticCluster): boolean {
  return cluster.groups.length <= 1 && (cluster.groups[0]?.title ?? null) === null;
}

/**
 * A section-scoped clone source for the 配图 GROUP, with a stay of execution.
 *
 * The template's only 配图 lives inside 说明块01, i.e. inside the block that
 * cluster 0 renders into. 说明块02 ships without one, so any later cluster that
 * declares `配图：` has to clone this seed. That put the seed on a collision
 * course with its own block: when cluster 0 needs no image, the reconciliation
 * step deleted every 配图 in the block — the seed included — and the next
 * cluster's clone hit `cloneNode: source not found`, failing the whole render.
 *
 * So deletions are routed through `filterDeletes`: the seed is skipped and
 * merely marked doomed, then `flush` removes it once every cluster in the
 * section has been filled. The seed lingers on canvas for the duration of the
 * cluster loop only; the final state is identical to deleting it in place.
 */
interface ImageSeed {
  /** 配图 GROUP to clone from, or undefined when the section has none. */
  readonly id: string | undefined;
  /** Drop the seed from a delete batch, remembering that it should still die. */
  filterDeletes(ids: string[]): string[];
  /** Delete the seed if some cluster asked for it. Call after the cluster loop. */
  flush(backend: FigmaBackend): Promise<void>;
}

export function makeImageSeed(id: string | undefined): ImageSeed {
  let doomed = false;
  return {
    id,
    filterDeletes(ids) {
      if (id === undefined) return ids;
      const kept = ids.filter((x) => x !== id);
      if (kept.length !== ids.length) doomed = true;
      return kept;
    },
    async flush(backend) {
      if (doomed && id !== undefined) {
        await backend.deleteNodes([id]);
      }
    }
  };
}

// --- Figure assets (`"NN/C/K"` keys) -------------------------------------

type FigmaNodeAsset = Extract<AssetSpec, { type: 'figma_node' }>;

/** Column width of the 1:14 说明块, used if the block's bbox is unavailable. */
const FIGURE_MAX_WIDTH_FALLBACK = 1231;

const SECTION_KEY_RE = /^\d{2}$/;
const FIGURE_KEY_RE = /^(\d{2})\/(\d+)\/(\d+)$/;
/** `"01/2/低血量示意"` —— 按 `配图：` 描述定位的键（byTitle）。 */
const FIGURE_TITLE_KEY_RE = /^(\d{2})\/(\d+)\/(.+)$/;

/** Render-wide bookkeeping for figure assets and text-write side effects. */
export interface FigureState {
  /**
   * Asset for figure K of cluster `prefix` ("NN/C"), if the caller gave one.
   *
   * 两种键：`"NN/C/K"`（数出来的顺序）与 `"NN/C/<配图描述>"`（byTitle）。
   * 给了描述时先认 `"NN/C/K"`，再认描述键——后者不用数顺序，簇里增删
   * `配图：` 也不会把后面几张全部错位。
   */
  lookup(prefix: string, ordinal: number, desc?: string): AssetSpec | undefined;
  warn(key: string, message: string): void;
  /** Record families that had no bold weight for state lines (warned once each). */
  textWritten(r: TextWriteResult): void;
  placed: number;
  /** 声明了配图却没有资产、只能留占位灰板的槽数。 */
  placeholders: number;
  /** 段落对齐被归一化的正文层数（聚合告警用）。 */
  alignNormalized: number;
  readonly warnings: SoftWarning[];
}

/** byTitle 键的比较口径：去掉空白差异，其余按原文（描述是人写的，不做大小写折叠）。 */
function normalizeFigureTitle(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function makeFigureState(assetMap: AssetMap | undefined): FigureState {
  const warnings: SoftWarning[] = [];
  const boldMissing = new Set<string>();
  // 配图键只会有一个资产；章级键可能带数组，这里取第一张即可（章级走别处）。
  const single = (v: AssetSpecList | undefined): AssetSpec | undefined => toAssetList(v)[0];
  const state: FigureState = {
    lookup: (prefix, ordinal, desc) => {
      const direct = single(assetMap?.[`${prefix}/${ordinal}`]);
      if (direct) return direct;
      if (!desc) return undefined;
      const want = normalizeFigureTitle(desc);
      if (!want) return undefined;
      for (const [key, value] of Object.entries(assetMap ?? {})) {
        const m = /^(\d{2}\/\d+)\/(.+)$/.exec(key);
        if (!m || m[1] !== prefix) continue;
        // 纯数字键是「第 K 张」，不是描述。
        if (/^\d+$/.test(m[2]!)) continue;
        const hit = single(value);
        if (hit && normalizeFigureTitle(m[2]!) === want) return hit;
      }
      return undefined;
    },
    warn(key, message) {
      warnings.push({ code: SOFT_WARNING_CODES.W_FIGURE_FILL_FAILED, message, context: key });
    },
    textWritten(r) {
      for (const family of r.boldUnavailable) {
        if (boldMissing.has(family)) continue;
        boldMissing.add(family);
        warnings.push(boldUnavailableWarning(family));
      }
      if (r.alignNormalized) state.alignNormalized += r.alignNormalized;
    },
    placed: 0,
    placeholders: 0,
    alignNormalized: 0,
    warnings
  };
  return state;
}

export function boldUnavailableWarning(family: string): SoftWarning {  return {
    code: SOFT_WARNING_CODES.W_STATE_BOLD_UNAVAILABLE,
    message: `字体族 ${family} 没有可用的粗体字重，状态名未加粗`,
    context: family
  };
}

/** 一条聚合：正文对齐被拉回 LEFT 的条数。逐条报会淹没真问题。 */
function alignWarnings(count: number): SoftWarning[] {
  if (count <= 0) return [];
  return [
    {
      code: SOFT_WARNING_CODES.W_TEXT_ALIGN_NORMALIZED,
      message: `${count} 条正文层的段落对齐被归一化为 LEFT（模板原为其它对齐）`
    }
  ];
}

/** `("01", 0)` → `"01/1"` — section index + 1-based cluster number. */
function figureKeyPrefix(sectionIndex: string, clusterIndex: number): string {
  return `${sectionIndex}/${clusterIndex + 1}`;
}

/**
 * Every assetMap key must point at something in the document: `"NN"` at an
 * existing section, `"NN/C/K"` at the K-th `配图：` of cluster C in section NN.
 * Anything else is reported, never fatal — a typo should not cost the render.
 */
function findUnmatchedAssetKeys(
  ir: DocIR,
  assetMap: AssetMap | undefined
): SoftWarning[] {
  if (!assetMap) return [];
  const out: SoftWarning[] = [];
  for (const key of Object.keys(assetMap)) {
    let matched = false;
    if (SECTION_KEY_RE.test(key)) {
      matched = ir.sections.some((s) => s.index === key);
    } else {
      const m = FIGURE_KEY_RE.exec(key);
      if (m) {
        const section = ir.sections.find((s) => s.index === m[1]);
        const cluster = section?.clusters[Number(m[2]) - 1];
        const k = Number(m[3]);
        const figureCount = cluster ? cluster.bullets.filter(isFigureSlotBullet).length : 0;
        matched = k >= 1 && k <= figureCount;
      } else {
        // `"NN/C/<配图描述>"` —— byTitle 键，描述必须真的出现在该簇的 `配图：` 里。
        const byTitle = FIGURE_TITLE_KEY_RE.exec(key);
        if (byTitle) {
          const section = ir.sections.find((s) => s.index === byTitle[1]);
          const cluster = section?.clusters[Number(byTitle[2]) - 1];
          const want = normalizeFigureTitle(byTitle[3]!);
          matched = Boolean(
            cluster &&
              cluster.bullets
                .filter(isFigureSlotBullet)
                .some((b) => normalizeFigureTitle(b.replace(/^\s*[-·•*]+\s*/, '').replace(/^配图\s*[：:]\s*/u, '')) === want)
          );
        }
      }
    }
    if (!matched) {
      out.push({
        code: SOFT_WARNING_CODES.W_ASSET_KEY_UNMATCHED,
        message:
          `assetMap["${key}"] does not match any section ("NN") or 配图 ` +
          `("NN/C/K" 顺序键 / "NN/C/<配图描述>" byTitle 键) in the document`,
        context: key
      });
    }
  }
  return out;
}

export async function fillCluster(
  backend: FigmaBackend,
  clusterNode: NodeInfo,
  cluster: SemanticCluster,
  bubbleFrame: NodeInfo | undefined,
  bubbleNumber: number,
  imageSeed: ImageSeed,
  sectionIndex: string,
  clusterIndex: number,
  figures: FigureState,
  roleBlocks: RoleBlockRuntime | undefined
): Promise<NodeInfo | undefined> {
  // Re-index names inside this cluster block.
  // PR-1 (backend-scan-subtree-batch): use single-RTT scanSubtree instead of
  // the old multi-RTT BFS. Falls back to scanAllDescendants when truncated.
  const clusterInfo = await backend.getNodeInfo(clusterNode.id);
  const { nodes: scanned, truncated } = await backend.scanSubtree(clusterNode.id);
  const allDescendants = truncated
    ? await scanAllDescendants(backend, clusterNode.id)
    : scanned;
  if (truncated) {
    process.stderr.write(
      `[render] scanSubtree truncated for cluster ${clusterNode.id} — fell back to multi-RTT BFS\n`
    );
  }

  const singleDefault = isSingleDefaultGroup(cluster);

  // (Bug 1) Number TEXT → 1-based cluster index.
  // 编号常藏在一个 `Number` 实例里：实例内部不许改名（编译期会卡死），所以这里
  // 名字可能是任意值，按「父级是编号载体」结构兜底。
  const numberTexts = allDescendants.filter(
    (n) => n.type === 'TEXT' && n.name === SECTION_CHILD_NAMES.clusterNumberText
  );
  const numberCarrierIds = new Set(
    allDescendants
      .filter((n) => n.name === SECTION_CHILD_NAMES.clusterNumberText && n.type === 'INSTANCE')
      .map((n) => n.id)
  );
  const innerNumber = allDescendants.find(
    (n) => n.type === 'TEXT' && n.parentId !== undefined && numberCarrierIds.has(n.parentId)
  );
  const numberText = numberTexts[0] ?? innerNumber;
  if (numberText) {
    await backend.setTextContent(numberText.id, String(bubbleNumber));
  }

  // (Bug 2) #Title_Main → cluster.title, strip "NN." prefix defensively.
  const titleMains = allDescendants.filter(
    (n) => n.type === 'TEXT' && n.name === SECTION_CHILD_NAMES.clusterTitle
  );
  if (titleMains.length > 0 && titleMains[0]) {
    await backend.setTextContent(
      titleMains[0].id,
      stripIndexPrefix(cluster.title)
    );
    // 编号载体与标题常常挤在同一行：源稿的标题 x 是按原字体宽度定的，换成
    // Noto 后编号里的数字变宽，就会压住标题第一个字（蛋仔真机截图可见）。
    await pushTitleClearOfNumber(backend, titleMains[0], allDescendants);
    // 角标与标题按中线对齐（水平仍保持模板的靠左排版）。
    await alignClusterHeading(backend, titleMains[0], allDescendants);
  }

  // #Title — the sub-group heading slot. The template ships 2 instances
  // ("小标题1 / 小标题2"), one per slot run.
  //   - no `####` in the markdown → nothing to write, so ALL instances are
  //     deleted; otherwise the literal placeholder text leaks into the doc.
  //   - with `####`               → fillGroupSlots owns them; leave alone.
  if (singleDefault) {
    const subTitles = allDescendants.filter(
      (n) => n.type === 'TEXT' && n.name === SECTION_CHILD_NAMES.clusterSubTitle
    );
    if (subTitles.length > 0) {
      await backend.deleteNodes(subTitles.map((n) => n.id));
    }
  }

  // Role tags (Bug 9): template carries one "Frame 4273..." role frame per
  // slot run. The flat path collapses them to a single frame; the grouped
  // path keeps slot 1's frame and lets fillGroupSlots drop the followers'
  // (the @roles line is cluster-level, so repeating it per sub-group would
  // just be noise).
  const protectedContent = allDescendants.filter(
    (n) => n.type === 'TEXT' &&
      (n.name === SECTION_CHILD_NAMES.clusterBulletText || n.name === SECTION_CHILD_NAMES.clusterTitle)
  );
  const byId = new Map(allDescendants.map((n) => [n.id, n]));
  const carriesContent = (candidate: NodeInfo): boolean => protectedContent.some((content) => {
    let parent = content.parentId;
    while (parent && parent !== clusterNode.id) {
      if (parent === candidate.id) return true;
      parent = byId.get(parent)?.parentId;
    }
    return false;
  });
  const roleFrames = allDescendants.filter(
    (n) => n.type === 'FRAME' && isRoleFrame(n.name) && !carriesContent(n)
  );
  const nestedContent = singleDefault && protectedContent.some(
    (n) => n.name === SECTION_CHILD_NAMES.clusterBulletText && n.parentId !== clusterNode.id
  );
  if (nestedContent && roleFrames.length > 0) {
    await backend.deleteNodes(roleFrames.map((n) => n.id));
  }
  if (!nestedContent && singleDefault && roleFrames.length > 1) {
    await backend.deleteNodes(roleFrames.slice(1).map((n) => n.id));
  }
  const primaryRoleFrame = nestedContent ? undefined : roleFrames[0];
  if (primaryRoleFrame) {
    const info = await backend.getNodeInfo(primaryRoleFrame.id);
    if (info.childIds && info.childIds.length > 0) {
      const children = await backend.getNodesInfo(info.childIds);
      // 只有旧式「若干 `@角色` 文本」载体才按文本删；变体实例载体由 syncRoleCarriers 显隐。
      const roleTexts = children.filter(
        (c) => c.type === 'TEXT' && (c.characters ?? '').trim().startsWith('@')
      );
      if (roleTexts.length > 0) {
        const decision = decideRoleKeepDelete(roleTexts, cluster.roles);
        if (decision.delete.length > 0) {
          await backend.deleteNodes(decision.delete);
        }
      }
    }
  }

  if (singleDefault) {
    await fillBlockContent(backend, {
      blockId: clusterNode.id,
      allDescendants,
      bullets: cluster.bullets,
      imageSeed,
      sectionIndex,
      clusterIndex,
      figures,
      roleBlocks
    });
  } else {
    await fillGroupSlots(backend, clusterNode, cluster, {
      imageSeed,
      sectionIndex,
      clusterIndex,
      figures,
      roleBlocks
    });
  }

  void clusterInfo;

  // 职能标记上色：写 characters 会把原稿里彩色的 `@GUI` 区间冲掉，补回来。
  await paintRoleTokens(backend, clusterNode.id);

  // Bubble: clone 标号/N inside 气泡 FRAME, set #Number TEXT.
  if (!bubbleFrame) return undefined;
  const bubbleFrameInfo = await backend.getNodeInfo(bubbleFrame.id);
  if (!bubbleFrameInfo.childIds || bubbleFrameInfo.childIds.length === 0) {
    return undefined;
  }
  const allBubbleChildren = await backend.getNodesInfo(bubbleFrameInfo.childIds);
  const sourceBubble =
    allBubbleChildren.find((c) =>
      c.name.startsWith(SECTION_CHILD_NAMES.bubbleNumberPrefix)
    ) ?? allBubbleChildren[0];
  if (!sourceBubble) return undefined;

  let myBubble: NodeInfo;
  if (bubbleNumber === 1) {
    myBubble = sourceBubble;
  } else {
    myBubble = await tracedClone(
      backend,
      { sourceId: sourceBubble.id, parentId: bubbleFrame.id },
      { callSite: 'fillCluster.bubble', sectionIndex, clusterIndex }
    );
  }
  // Locate #Number TEXT inside the bubble.
  const myBubbleInfo = await backend.getNodeInfo(myBubble.id);
  if (myBubbleInfo.childIds && myBubbleInfo.childIds.length > 0) {
    const kids = await backend.getNodesInfo(myBubbleInfo.childIds);
    const numText =
      kids.find(
        (n) => n.type === 'TEXT' && n.name === SECTION_CHILD_NAMES.bubbleNumberText
      ) ?? kids.find((n) => n.type === 'TEXT');
    if (numText) await backend.setTextContent(numText.id, String(bubbleNumber));
  }
  return myBubble;
}

interface FillBlockContentParams {
  /** The 说明块 FRAME whose contents are being written. */
  blockId: string;
  /** Pre-scanned descendants of `blockId`. Never re-scanned here. */
  allDescendants: NodeInfo[];
  /** The bullets belonging to this block (one group's worth, or the whole cluster). */
  bullets: string[];
  imageSeed: ImageSeed;
  sectionIndex: string;
  clusterIndex: number;
  figures: FigureState;
  roleBlocks: RoleBlockRuntime | undefined;
}

/**
 * Write one flat (no-`####`) 说明块's bullet list and reconcile its 配图占位.
 *
 * Blocks with no `配图：` keep the original in-place path, call for call, so
 * image-free documents render exactly as before. Blocks with any `配图：` go
 * through fillBlockContentInline, which places each image after the rule it
 * illustrates.
 */
async function fillBlockContent(
  backend: FigmaBackend,
  p: FillBlockContentParams
): Promise<void> {
  const { allDescendants, bullets, imageSeed } = p;

  // 隐藏备用池（`hiddenPool: reuse` 时 `resetHiddenPool` 不删）里的正文不能当槽位用：
  // 写进去也是隐藏的，版面少一条、打标也少一条，同步就以为这条被删了。
  // 有效可见性要按祖先链算——蛋仔的 `Group 427319363` 自己是隐藏的，里面三条正文
  // 的 `visible` 却是 true。
  const visible = visibleIds(allDescendants);
  const bulletTexts = allDescendants.filter(
    (n) =>
      n.type === 'TEXT' &&
      n.name === SECTION_CHILD_NAMES.clusterBulletText &&
      visible.has(n.id)
  );

  // 嵌套正文复用顺序构建，但追加到正文自身宿主；不扁平化编号/标题外壳。
  const bulletParent = bulletTexts[0]?.parentId;
  const nestedShell = bulletParent !== undefined && bulletParent !== p.blockId;
  const hasImageBullets = bullets.some(isFigureSlotBullet);
  const hasRoleBullets = bullets.some((b) => parseRoleBullet(b) !== undefined);
  const multiHost = nestedShell && bulletTexts.some((n) => n.parentId !== bulletParent);

  if (multiHost) {
    // 正文分散在多个宿主（蛋仔：4 条在嵌套组、6 条在主框）。inline 的「克隆到单宿主
    // + 删原件」只认 blockId 下的直接子级，另一个宿主的正文会留成模板残留，所以只在
    // **不需要克隆、也没有内联图/职能条目**时退回就地顺序填充；其余情况落点不唯一，
    // 仍然明确拒绝（不猜）。
    if (hasImageBullets || hasRoleBullets || bullets.length > bulletTexts.length) {
      throw Object.assign(new Error('正文/规则 分散在多个宿主，且需要克隆或内联插图，无法确定落点'), {
        code: 'V2_TEMPLATE_STRUCTURE_INVALID'
      });
    }
  } else if (nestedShell) {
    await fillBlockContentInline(backend, { ...p, blockId: bulletParent }, bulletTexts);
    return;
  }

  if (!multiHost && (hasImageBullets || hasRoleBullets)) {
    await fillBlockContentInline(backend, p, bulletTexts);
    return;
  }

  // Bullets: 1 TEXT ("正文/规则") = 1 bullet. Clone or trim to match count.
  // `配图：` 条目不是正文，交给下面的配图槽处理。
  // 非嵌套路径此前不过滤，声明式无配图（`配图：无（理由：…）`）会被当成正文写进去。
  const visibleBullets = bullets.filter((b) => !isImageBullet(b));
  const bulletNodes: NodeInfo[] = bulletTexts.slice(0, visibleBullets.length);
  const bulletSource = bulletTexts[0];
  // PR-2 (backend-batch-clone-nodes): replace serial while-loop with single
  // batchCloneNodes call. Original while-loop left as reference comment:
  //   while (bulletNodes.length < visibleBullets.length && bulletSource) {
  //     const clone = await cloneNodeSafe(backend, { sourceId: bulletSource.id, parentId: bulletSource.parentId });
  //     bulletNodes.push(clone);
  //   }
  const bulletNeeded = visibleBullets.length - bulletNodes.length;
  if (bulletNeeded > 0 && bulletSource?.parentId) {
    const newBullets = await backend.batchCloneNodes({
      sourceId: bulletSource.id,
      parentId: bulletSource.parentId,
      count: bulletNeeded
    });
    bulletNodes.push(...newBullets);
  }
  if (bulletTexts.length > visibleBullets.length) {
    await backend.deleteNodes(
      bulletTexts.slice(visibleBullets.length).map((n) => n.id)
    );
  }
  const bulletUpdates: TextUpdate[] = [];
  for (let i = 0; i < visibleBullets.length; i++) {
    const node = bulletNodes[i];
    const raw = visibleBullets[i] ?? '';
    if (node) {
      // (Bug 10 / 2026-05-22 follow-up)
      // - Strip leading bullet marker ("- " / "* " / "· " / "• ") if any.
      //   The bullet TEXT node in the template is responsible for any
      //   visual list-marker styling; do NOT inline a duplicate "· "
      //   prefix into characters or it shows up twice.
      // - Strip inline markdown emphasis (**bold**, __bold__) — the
      //   template TEXT does not interpret markdown so "**xxx**" would
      //   otherwise leak through as literal asterisks.
      const body = raw
        .replace(/^\s*[-·•*]+\s*/, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .trim();
      bulletUpdates.push({
        nodeId: node.id,
        characters: body,
        bold: stateBoldLength(body),
        align: 'LEFT',
        autoResize: 'HEIGHT'
      });
    }
  }
  if (bulletUpdates.length > 0) {
    p.figures.textWritten(await backend.setMultipleTextContents(bulletUpdates));
  }

  // No 配图 wanted here: drop the template's (the section seed survives
  // until ImageSeed.flush).
  const existingImageGroups = allDescendants.filter(isFigureSlot);
  if (nestedShell) {
    // 嵌套空壳：没有 seed 的概念，槽留着就是每簇一块白框 —— 直接删。
    if (hasImageBullets) {
      await fillNestedFigures(backend, p, existingImageGroups);
    } else if (existingImageGroups.length > 0) {
      await backend.deleteNodes(existingImageGroups.map((n) => n.id));
    }
  } else if (existingImageGroups.length > 0) {
    const doomed = imageSeed.filterDeletes(existingImageGroups.map((n) => n.id));
    if (doomed.length > 0) await backend.deleteNodes(doomed);
  }
}

/**
 * 嵌套空壳里的配图：槽位已经排在正文之后，就地填第一张、多余槽删掉。
 *
 * 蛋仔的簇是「标题 / 正文 / 配图」三层，没有官方那种「GROUP 内含配图占位」，
 * 也就没法走「克隆 + 追加」的 inline 路径。就地填既保持模板版式，又不用重排。
 */
async function fillNestedFigures(
  backend: FigmaBackend,
  p: FillBlockContentParams,
  slots: NodeInfo[]
): Promise<void> {
  const descs = p.bullets.filter(isFigureSlotBullet).map((b) => b.replace(/^\s*[-·•*]+\s*/, '').replace(/^\s*配图\s*[：:]\s*/, '').trim());
  const keyPrefix = figureKeyPrefix(p.sectionIndex, p.clusterIndex);
  if (slots.length === 0) {
    if (descs.length > 0) p.figures.warn(`${keyPrefix}/1`, '模板里没有「配图」槽，配图被丢弃');
    return;
  }
  const [first, ...rest] = slots;
  if (rest.length > 0) await backend.deleteNodes(rest.map((s) => s.id));
  await finishBlockFigures(backend, {
    blockId: p.blockId,
    textUpdates: [],
    images: [{ groupId: first!.id, desc: descs[0] ?? '', ordinal: 1 }],
    figures: p.figures,
    keyPrefix
  });

  // 正文是「原件 + 克隆」拼出来的，配图槽原本夹在中间，会落在两条正文之间。
  // 挪到父级末尾，读起来才是「规则…规则 → 配图」。
  if (typeof backend.reparentNode === 'function' && first?.parentId) {
    await backend.reparentNode({
      nodeId: first.id,
      newParentId: first.parentId,
      preserveAbsolutePosition: false
    });
  }
}

/**
 * Flat-path rendering for a block that declares at least one `配图：`.
 *
 * `配图` must sit right after the rule it illustrates, and a block may carry
 * several. Reusing the template's in-place TEXTs (the image-free path) cannot
 * honour that: the template interleaves `正文 正文 配图 … 正文 正文 配图`, so the
 * kept nodes land wherever the template happened to put them. Instead this
 * uses the same build-then-delete strategy as fillGroupSlots: append every
 * 正文/配图 in bullet order, then delete the template's originals.
 */
async function fillBlockContentInline(
  backend: FigmaBackend,
  p: FillBlockContentParams,
  bulletTexts: NodeInfo[]
): Promise<void> {
  const { blockId, allDescendants, bullets, imageSeed, sectionIndex, clusterIndex, figures } = p;

  const directImageGroups = allDescendants.filter(
    (n) => isFigureSlot(n) && n.parentId === blockId
  );
  const directBulletTexts = bulletTexts.filter((n) => n.parentId === blockId);

  const appended = await appendBulletsInOrder(backend, {
    parentId: blockId,
    bullets,
    protoBulletId: directBulletTexts[0]?.id,
    protoImageId: directImageGroups[0]?.id ?? imageSeed.id,
    ordinal: { next: 1 },
    trace: { callSite: 'fillCluster.inlineImage', sectionIndex, clusterIndex },
    roleBlocks: p.roleBlocks,
    figures
  });

  const originals = imageSeed.filterDeletes([
    ...directBulletTexts.map((n) => n.id),
    ...directImageGroups.map((n) => n.id)
  ]);
  if (originals.length > 0) await backend.deleteNodes(originals);

  await finishBlockFigures(backend, {
    blockId,
    textUpdates: appended.textUpdates,
    images: appended.images,
    figures,
    keyPrefix: figureKeyPrefix(sectionIndex, clusterIndex)
  });
}

interface AppendedImage {
  groupId: string;
  desc: string;
  /** 1-based position among the cluster's `配图：` bullets (spans `####`). */
  ordinal: number;
}

interface AppendedBullets {
  textUpdates: TextUpdate[];
  images: AppendedImage[];
}

/**
 * Append 正文/规则 TEXTs and 配图 GROUPs to `parentId` in bullet order.
 *
 * Consecutive rule bullets share one batchCloneNodes call; each `配图：`
 * costs one cloneNode. For a run with no image, or a single image at the
 * end, that is exactly the call pattern fillGroupSlots used before.
 * Text and hint content are returned, not written — callers batch them.
 *
 * `ordinal` is shared across calls for one cluster so that K in the
 * `"NN/C/K"` asset key keeps counting through `####` groups.
 */
async function appendBulletsInOrder(
  backend: FigmaBackend,
  p: {
    parentId: string;
    bullets: string[];
    protoBulletId: string | undefined;
    protoImageId: string | undefined;
    ordinal: { next: number };
    trace: RenderTrace;
    roleBlocks: RoleBlockRuntime | undefined;
    /** 配图槽几何告警往这里写；缺省时不校验（只归一）。 */
    figures?: FigureState;
  }
): Promise<AppendedBullets> {
  const out: AppendedBullets = { textUpdates: [], images: [] };
  let pending: string[] = [];
  let targetRoleWidth: number | null | undefined;
  const resolveTargetRoleWidth = async (): Promise<number | null> => {
    if (targetRoleWidth !== undefined) return targetRoleWidth;
    if (!p.protoBulletId || typeof backend.resizeWidthHugHeight !== 'function') {
      targetRoleWidth = null;
      return null;
    }
    const info = await backend.getNodeInfo(p.protoBulletId);
    const w = info.absoluteBoundingBox?.width;
    targetRoleWidth = typeof w === 'number' && w > 0 ? w : null;
    return targetRoleWidth;
  };

  const flushRules = async () => {
    if (pending.length === 0 || !p.protoBulletId) {
      pending = [];
      return;
    }
    const cloned = await backend.batchCloneNodes({
      sourceId: p.protoBulletId,
      parentId: p.parentId,
      count: pending.length
    });
    for (let j = 0; j < pending.length; j++) {
      const node = cloned[j];
      if (node) {
        const characters = normalizeBulletText(pending[j] ?? '');
        out.textUpdates.push({
          nodeId: node.id,
          characters,
          bold: stateBoldLength(characters),
          // 正文左对齐 + 自动增高：模板的 `正文/规则` 常常是居中单行（真机 102 条全居中），
          // 克隆继承过来就成了整篇居中。
          align: 'LEFT',
          autoResize: 'HEIGHT'
        });
      }
    }
    pending = [];
  };

  for (const bullet of p.bullets) {
    const roleBullet = parseRoleBullet(bullet);
    if (roleBullet) {
      await flushRules();
      const variantId = p.roleBlocks?.variants.get(roleBullet.role);
      const variantKey = p.roleBlocks?.variantKeys?.get(roleBullet.role);
      if (!p.roleBlocks || (!variantId && !variantKey)) {
        throw Object.assign(
          new Error(
            `「职能标记」组件里没有 @${roleBullet.role} 对应的变体（期望名称："${p.roleBlocks?.config.variantPrefix ?? '职能标记='}#${roleBullet.role}"）`
          ),
          { code: 'V2_ROLE_BLOCK_UNAVAILABLE' }
        );
      }
      const instanceName = `${p.roleBlocks.config.variantPrefix}${roleBullet.role}`;
      const instance = variantKey
        ? await requireInstantiateByKey(backend)({
            componentKey: variantKey,
            parentId: p.parentId,
            name: instanceName
          })
        : await requireInstantiateComponent(backend)({
            componentId: variantId!,
            parentId: p.parentId,
            name: instanceName
          });
      // 跨模板复用「职能标记」卡片（如官方 1231px 卡片插进蛋仔 872px 说明栏）时，
      // 按正文原型宽度收窄卡片并保持高度 HUG，防止卡片撑破簇与根帧右边界。
      const fitW = await resolveTargetRoleWidth();
      const instW = instance.absoluteBoundingBox?.width;
      if (fitW && instW && instW > fitW + 1) {
        await backend.resizeWidthHugHeight!(instance.id, fitW);
      }
      const bodyId = await findRoleBlockBody(
        backend,
        instance.id,
        p.roleBlocks.config.labelTextName
      );
      if (bodyId) out.textUpdates.push({ nodeId: bodyId, characters: roleBullet.text });
      continue;
    }
    if (!isImageBullet(bullet)) {
      pending.push(bullet);
      continue;
    }
    // 声明式「本簇不配图」：既不建图槽，也不当正文写入。
    if (isDeclaredNoFigureBullet(bullet)) continue;
    const ordinal = p.ordinal.next++;
    await flushRules();
    if (!p.protoImageId) continue;
    const imageNode = await tracedClone(
      backend,
      { sourceId: p.protoImageId, parentId: p.parentId },
      p.trace
    );
    out.images.push({ groupId: imageNode.id, desc: stripImageBulletPrefix(bullet), ordinal });
    await normalizeClonedFigureSlot(backend, imageNode.id, p.protoImageId, p.figures, p.trace, ordinal);
  }
  await flushRules();

  return out;
}

/**
 * 克隆出来的配图槽必须重新归一：克隆只带走子节点的相对坐标，不带走模板槽
 * 当年的布局结算结果。真机（2026-11-02）第 2 张起 `配图占位` 的 y 一路累加到
 * 1987、矩形高剩 27、占位文案压成 1~6px，整组溢出簇框，且零告警。
 *
 * 归一失败或归一后仍不满足不变式都只告警：缺图的槽难看，但不该让整篇渲染失败。
 */
async function normalizeClonedFigureSlot(
  backend: FigmaBackend,
  groupId: string,
  sourceGroupId: string | undefined,
  figures: FigureState | undefined,
  trace: RenderTrace,
  ordinal: number
): Promise<void> {
  if (!backend.normalizeFigureSlot) return;
  const key = `${trace.sectionIndex ?? '--'}/${(trace.clusterIndex ?? 0) + 1}/${ordinal}`;
  const warn = (detail: string): void => {
    if (!figures) return;
    figures.warnings.push({
      code: SOFT_WARNING_CODES.W_FIGURE_SLOT_GEOMETRY,
      message: `配图槽 ${key} ${detail}`,
      context: key
    });
  };
  try {
    const geometry = await backend.normalizeFigureSlot({
      groupId,
      ...(sourceGroupId ? { sourceGroupId } : {})
    });
    const problems = figureSlotGeometryProblems(geometry);
    if (problems.length > 0) warn(`几何异常：${problems.join('；')}`);
  } catch (e) {
    warn(`几何归一失败：${(e as Error).message}`);
  }
}

/**
 * 配图槽的几何不变式：矩形回到组内原点、文案没被压扁、组高随内容。
 *
 * auto-layout 的组由 Figma 自己算高度，只校验子节点是否还在框内。
 * 阈值留 2px：画布坐标是整数化过的，四舍五入会抖 1px。
 */
/**
 * 配图槽的几何不变式：矩形贴在组的左上角、文案在矩形下方、组高随内容。
 *
 * 判据一律用**绝对坐标**：GROUP 的子节点坐标写在父级坐标系里，`rect.y = 0` 只
 * 代表「贴在父级顶」，拿它跟组的局部坐标比会把视觉上正常的槽判成异常
 * （真机 2026-11-03：60 条误报）。阈值留 2px —— 画布坐标是整数化过的。
 */
export function figureSlotGeometryProblems(g: FigureSlotGeometry): string[] {
  const out: string[] = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 2;

  const group = g.groupAbs;
  const rect = g.rectAbs;
  const hint = g.hintAbs;

  if (group && rect) {
    if (!near(rect.x, group.x) || !near(rect.y, group.y)) {
      out.push(
        `矩形没贴在组左上角（相对组偏移 ${Math.round(rect.x - group.x)}, ${Math.round(rect.y - group.y)}）`
      );
    }
    if (!(rect.height > 0) || !(rect.width > 0)) {
      out.push(`矩形尺寸异常 ${Math.round(rect.width)}×${Math.round(rect.height)}`);
    }
    if (hint) {
      if (hint.height < 16) out.push(`占位文案被压到 ${Math.round(hint.height)}px`);
      if (hint.y < rect.y + rect.height - 2) {
        out.push(
          `文案压在矩形上（文案 y=${Math.round(hint.y)}，矩形底 ${Math.round(rect.y + rect.height)}）`
        );
      }
    }
    if (!g.autoLayout) {
      const top = Math.min(rect.y, hint ? hint.y : rect.y);
      const bottom = Math.max(rect.y + rect.height, hint ? hint.y + hint.height : 0);
      const content = Math.round(bottom - top);
      if (!near(group.height, content)) {
        out.push(`组高 ${Math.round(group.height)} 与内容高 ${content} 不符`);
      }
    }
    return out;
  }

  // 没有绝对坐标（老后端）：退回局部坐标口径，只做保守判断。
  if (!(g.rectHeight > 0)) out.push(`矩形高 ${Math.round(g.rectHeight)}`);
  if (g.hintHeight !== undefined && g.hintHeight < 16) {
    out.push(`占位文案被压到 ${Math.round(g.hintHeight)}px`);
  }
  return out;
}

/**
 * Last step of composing a 说明块: write body texts + 配图 hints in one
 * batch, then fill every 配图 that has an `"NN/C/K"` asset.
 *
 * One scan of the block resolves each new 配图 GROUP's RECTANGLE and hint
 * TEXT. Figures with an asset skip the hint text (the fill deletes it).
 * A failed fill never aborts the render: it records W_FIGURE_FILL_FAILED
 * and writes the hint text back so the placeholder still says what goes there.
 *
 * With no figure assets in play the call pattern is exactly the old one:
 * at most one scanSubtree plus one setMultipleTextContents.
 */
async function finishBlockFigures(
  backend: FigmaBackend,
  p: {
    blockId: string;
    textUpdates: TextUpdate[];
    images: AppendedImage[];
    figures: FigureState;
    keyPrefix: string;
  }
): Promise<void> {
  const updates = [...p.textUpdates];
  /**
   * 只喂给 `growHintTexts` 的占位文案 id。
   *
   * 以前这里传的是 `updates.map(...)`——把**正文**也一起拉宽、设 HEIGHT、并在
   * `growHintTexts` 里设成 CENTER、再按组居中挪位。真机 M1 的「102 条正文全居中」
   * 就是这么来的：不是样式继承，是这段收尾把正文当占位文案处理了。
   */
  const hintUpdateIds: string[] = [];
  const toFill: Array<{ img: AppendedImage; key: string; asset: FigmaNodeAsset }> = [];
  const parts = new Map<string, { rectId?: string; hintId?: string }>();
  /** 裸矩形配图槽：槽位本身就是要填图的矩形（蛋仔这类模板没有外层 GROUP）。 */
  const bareSlots = new Set<string>();
  let blockWidth: number | undefined;

  const needScan = p.images.some((img) => img.desc || p.figures.lookup(p.keyPrefix, img.ordinal, img.desc));
  if (needScan) {
    const { nodes: scanned, truncated } = await backend.scanSubtree(p.blockId);
    const all = truncated ? await scanAllDescendants(backend, p.blockId) : scanned;
    const slotIds = new Set(p.images.map((img) => img.groupId));
    for (const n of all) {
      if (n.id === p.blockId) blockWidth = n.absoluteBoundingBox?.width;
      if (n.type === 'RECTANGLE' && slotIds.has(n.id) && isFigureSlot(n)) bareSlots.add(n.id);
      if (!n.parentId) continue;
      const entry = parts.get(n.parentId) ?? {};
      if (n.type === 'TEXT' && n.name === SECTION_CHILD_NAMES.optionalImagePlaceholderHint) {
        entry.hintId ??= n.id;
      } else if (n.type === 'RECTANGLE' && n.name === SECTION_CHILD_NAMES.optionalImageRect) {
        entry.rectId ??= n.id;
      }
      parts.set(n.parentId, entry);
    }
  }

  for (const img of p.images) {
    const key = `${p.keyPrefix}/${img.ordinal}`;
    const asset = p.figures.lookup(p.keyPrefix, img.ordinal, img.desc);
    if (asset?.type === 'figma_node') {
      toFill.push({ img, key, asset });
      continue;
    }
    if (asset && asset.type !== 'skip') {
      p.figures.warn(key, `assetMap["${key}"] type "${asset.type}" is not supported for 配图; only figma_node / skip`);
    }
    const hintId = parts.get(img.groupId)?.hintId;
    if (hintId && img.desc) {
      updates.push({ nodeId: hintId, characters: `配图占位：${img.desc}` });
      hintUpdateIds.push(hintId);
    }
  }

  if (updates.length > 0) {
    p.figures.textWritten(await backend.setMultipleTextContents(updates));
    if (hintUpdateIds.length > 0) await growHintTexts(backend, hintUpdateIds);
  }

  for (const { img, key, asset } of toFill) {
    const entry = parts.get(img.groupId) ?? {};
    const hintId = entry.hintId;
    const rectId = figureRectId(entry, bareSlots.has(img.groupId), img.groupId);
    try {
      if (!backend.fillFigurePlaceholder) {
        throw new Error('backend lacks fillFigurePlaceholder');
      }
      if (!rectId) {
        throw new Error(`配图 GROUP ${img.groupId} has no "${SECTION_CHILD_NAMES.optionalImageRect}" RECTANGLE`);
      }
      await backend.fillFigurePlaceholder({
        sourceNodeId: asset.nodeId,
        groupId: img.groupId,
        rectId,
        hintId,
        crop: asset.crop,
        scale: asset.scale,
        maxWidth: blockWidth ?? FIGURE_MAX_WIDTH_FALLBACK
      });
      p.figures.placed++;
    } catch (e) {
      p.figures.warn(key, `assetMap["${key}"] nodeId=${asset.nodeId}: ${(e as Error).message}`);
      if (hintId && img.desc) {
        try {
          await backend.setTextContent(hintId, `配图占位：${img.desc}`);
        } catch {
          /* hint may be gone with a half-applied fill — nothing else to do */
        }
      }
    }
  }
}

/**
 * Render a cluster that uses `####` sub-groups.
 *
 * The 1:14 说明块 is not one flat body — it is a header plus a repeating
 * SLOT RUN, and the template ships two of them:
 *
 *   标题(GROUP)                                   ← cluster identity, once
 *   #Title  Frame4273  正文/规则×2  配图           ← slot run 1
 *   #Title  Frame4273  正文/规则×2  配图           ← slot run 2
 *
 * So a `####` sub-group is a slot run inside ONE block, not a block of its
 * own. The header is left untouched: one cluster owns exactly one numbered
 * bubble on the main image, so its badge and title must appear exactly once.
 *
 * Composition strategy — every slot is rebuilt by cloning the template's
 * first run, then the original runs are deleted:
 *
 *   [orig1, orig2] → [orig1, orig2, new1..newN] → delete orig → [new1..newN]
 *
 * Cloning append-only is the whole reason for this order. The block is an
 * AUTO_LAYOUT stack, so a node cloned into it always lands at the bottom;
 * building the runs in document order and deleting the prototypes afterwards
 * is what makes the final stacking order come out right. It also lets each
 * run be composed to exact size (N bullet TEXTs, 配图 only where a `配图：`
 * bullet asked for it) instead of cloned-then-trimmed.
 *
 * The role-tags frame is cloned for the first group only: `@roles` is
 * declared once per `###`, so repeating the same tag row above every
 * sub-group would be pure noise.
 */
async function fillGroupSlots(
  backend: FigmaBackend,
  clusterNode: NodeInfo,
  cluster: SemanticCluster,
  ctx: {
    imageSeed: ImageSeed;
    sectionIndex: string;
    clusterIndex: number;
    figures: FigureState;
    roleBlocks: RoleBlockRuntime | undefined;
  }
): Promise<void> {
  const blockInfo = await backend.getNodeInfo(clusterNode.id);
  const children = blockInfo.childIds
    ? await backend.getNodesInfo(blockInfo.childIds)
    : [];

  const { runs } = splitRuns(children);
  const prototype = runs[0];
  if (!prototype) {
    // Non-canonical block with no `#Title` at all — nothing to slot on.
    // Fall back to rendering the cluster flat so content is never lost.
    const { nodes } = await backend.scanSubtree(clusterNode.id);
    await fillBlockContent(backend, {
      blockId: clusterNode.id,
      allDescendants: nodes,
      bullets: cluster.bullets,
      imageSeed: ctx.imageSeed,
      sectionIndex: ctx.sectionIndex,
      clusterIndex: ctx.clusterIndex,
      figures: ctx.figures,
      roleBlocks: ctx.roleBlocks
    });
    return;
  }

  const protoTitle = prototype.title;
  const protoRoleFrame = prototype.roleFrame;
  const protoBullet = prototype.body[0];
  const protoImage =
    prototype.figure ??
    (ctx.imageSeed.id ? ({ id: ctx.imageSeed.id } as NodeInfo) : undefined);

  const textUpdates: TextUpdate[] = [];
  const images: AppendedImage[] = [];
  const ordinal = { next: 1 };

  for (let i = 0; i < cluster.groups.length; i++) {
    const group = cluster.groups[i];
    if (!group) continue;

    if (group.title !== null && protoTitle) {
      const titleNode = await tracedClone(
        backend,
        { sourceId: protoTitle.id, parentId: clusterNode.id },
        { callSite: 'fillGroupSlots.title', sectionIndex: ctx.sectionIndex, clusterIndex: ctx.clusterIndex }
      );
      textUpdates.push({ nodeId: titleNode.id, characters: group.title });
    }

    if (i === 0 && protoRoleFrame) {
      await tracedClone(
        backend,
        { sourceId: protoRoleFrame.id, parentId: clusterNode.id },
        { callSite: 'fillGroupSlots.roleFrame', sectionIndex: ctx.sectionIndex, clusterIndex: ctx.clusterIndex }
      );
    }

    const appended = await appendBulletsInOrder(backend, {
      parentId: clusterNode.id,
      bullets: group.bullets,
      protoBulletId: protoBullet?.id,
      protoImageId: protoImage?.id,
      ordinal,
      trace: { callSite: 'fillGroupSlots.image', sectionIndex: ctx.sectionIndex, clusterIndex: ctx.clusterIndex },
      roleBlocks: ctx.roleBlocks,
      figures: ctx.figures
    });
    textUpdates.push(...appended.textUpdates);
    images.push(...appended.images);
  }

  // Prototypes have served their purpose; drop every original run so only
  // the freshly composed ones remain. The 标题 header is not part of any
  // run and therefore survives — and so does the section's seed 配图 if it
  // happens to live in one of these runs (see ImageSeed).
  // 整段删：多出来的职能帧 / 配图槽也在这里，不留孤儿节点。
  const originalIds = ctx.imageSeed.filterDeletes(runs.flatMap(runMemberIds));
  if (originalIds.length > 0) {
    await backend.deleteNodes(originalIds);
  }

  await finishBlockFigures(backend, {
    blockId: clusterNode.id,
    textUpdates,
    images,
    figures: ctx.figures,
    keyPrefix: figureKeyPrefix(ctx.sectionIndex, ctx.clusterIndex)
  });
}

/**
 * 把配图占位文案的框放宽到组宽、并允许换行。
 *
 * 模板给的框是定宽单行，长描述会被省略号截掉（`配图占位：准备阶段与猎人…`）。
 * 只拉宽不换行没用——`textAutoResize = NONE` 会按框裁剪；改成 `HEIGHT` 后
 * 高度跟着行数长，两行正好够。
 */
async function growHintTexts(
  backend: FigmaBackend,
  hintIds: ReadonlyArray<string>
): Promise<void> {
  if (typeof backend.resizeNode !== 'function' || typeof backend.setTextAutoResize !== 'function') {
    return;
  }
  for (const hintId of hintIds) {
    try {
      const hint = await backend.getNodeInfo(hintId);
      const group = hint.parentId ? await backend.getNodeInfo(hint.parentId) : undefined;
      const groupWidth = group?.absoluteBoundingBox?.width ?? 0;
      const width = Math.max(groupWidth > 0 ? groupWidth - 40 : 0, 480);
      const height = Math.max(hint.absoluteBoundingBox?.height ?? 0, 96);
      await backend.resizeNode(hintId, width, height * 2);
      await backend.setTextAutoResize({ nodeId: hintId, mode: 'HEIGHT' });
      // 模板给的框贴左贴底，长文案居中才像「占位说明」而不是漏排。
      if (backend.setTextAlign) {
        await backend.setTextAlign({ nodeId: hintId, horizontal: 'CENTER', vertical: 'CENTER' });
      }
      // 位置交给归一：以前这里按「组中心」挪文案，正落在灰板上；模板的真实
      // 形态是「文案在灰板下方」，居中会让灰板压住文案（真机第 2 张起更明显）。
      if (backend.normalizeFigureSlot && hint.parentId) {
        await backend.normalizeFigureSlot({ groupId: hint.parentId });
      }
    } catch {
      /* 文案框拉不开不影响成图 */
    }
  }
}

/** `- **文本**` → `文本`. The template TEXT does not interpret markdown. */
function normalizeBulletText(raw: string): string {
  return raw
    .replace(/^\s*[-·•*]+\s*/, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .trim();
}

/** `- 配图：低血量示意` → `低血量示意`. */
function stripImageBulletPrefix(raw: string): string {
  return raw
    .replace(/^\s*[-·•*]+\s*/, '')
    .replace(/^配图\s*[：:]\s*/u, '')
    .trim();
}

/**
 * Locate a seed 配图 GROUP anywhere under the section, to use as a clone
 * source for clusters whose template block shipped without one. Falls back
 * to `undefined` if none exists (caller must decide whether to warn).
 */async function findSeedImageGroup(
  backend: FigmaBackend,
  sectionRootId: string
): Promise<string | undefined> {
  // PR-1 (backend-scan-subtree-batch): single-RTT scanSubtree.
  const { nodes: scanned, truncated } = await backend.scanSubtree(sectionRootId);
  const all = truncated
    ? await scanAllDescendants(backend, sectionRootId)
    : scanned;
  if (truncated) {
    process.stderr.write(
      `[render] scanSubtree truncated for section ${sectionRootId} in findSeedImageGroup\n`
    );
  }
  const hit = all.find((n) => isFigureSlot(n));
  return hit?.id;
}

/**
 * 配图槽：名字统一是「配图」，但**类型不必**跟官方一致。
 *
 * 官方 `1:14` 是「GROUP 内含配图占位」，蛋仔这类项目直接把一个裸矩形留在簇里。
 * 归一化只承诺统一槽位名；要求类型也得一样，等于让模板迁就引擎。
 */
export function isFigureSlot(n: NodeInfo): boolean {
  return (
    n.name === SECTION_CHILD_NAMES.optionalImagePlaceholder &&
    (n.type === 'GROUP' || n.type === 'RECTANGLE' || n.type === 'FRAME')
  );
}

/**
 * 真正被填图的那个矩形的 id。
 *
 * 官方形态是「GROUP 内含 `配图占位` 矩形」，蛋仔的槽位本身就是裸矩形 —— 后者的
 * 槽位 id 就是矩形 id，直接拿来填。
 */
export function figureRectId(
  entry: { rectId?: string } | undefined,
  isBareSlot: boolean,
  groupId: string
): string | undefined {
  if (entry?.rectId) return entry.rectId;
  return isBareSlot ? groupId : undefined;
}

/**
 * BFS all descendants of a subtree. Used by fillCluster to reach deeply
 * nested TEXT/FRAME nodes (the template isn't a flat structure).
 */
async function scanAllDescendants(
  backend: FigmaBackend,
  rootId: string,
  maxNodes = 500
): Promise<NodeInfo[]> {
  const out: NodeInfo[] = [];
  const queue: string[] = [rootId];
  const seen = new Set<string>();
  while (queue.length > 0 && out.length < maxNodes) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const info = await backend.getNodeInfo(id);
    out.push(info);
    if (info.childIds) for (const c of info.childIds) queue.push(c);
  }
  return out;
}

// --- Helpers -------------------------------------------------------------

async function fillOverviewBody(
  backend: FigmaBackend,
  frameNode: NodeInfo | undefined,
  body: string
): Promise<void> {
  if (!frameNode) return;
  // The 功能背景 / 核心交互 frame holds two TEXT children:
  //   - #Title    : "1.功能背景" / "2.核心交互"     (must NOT be overwritten)
  //   - #Content  : "功能背景说明文本..." 占位         (target of this fill)
  // Bug fix (2026-05-20): historically the renderer picked the FIRST TEXT,
  // which is #Title, leaving the real body placeholder untouched and
  // clobbering the small section heading. Now we resolve by name; fall
  // back to "last TEXT" if names ever change, since the layout convention
  // is heading-on-top / body-below.
  const info = await backend.getNodeInfo(frameNode.id);
  if (!info.childIds || info.childIds.length === 0) return;
  const children = await backend.getNodesInfo(info.childIds);
  const texts = children.filter((c) => c.type === 'TEXT');
  if (texts.length === 0) return;
  const byName =
    texts.find((c) => c.name === '#Content') ||
    texts.find((c) => c.name === '#Body');
  const target = byName ?? texts[texts.length - 1];
  if (target) {
    // 模板的正文块自带「·」这类排版符号，md 的 `- ` 再写进去就变成「· - 文本」。
    await backend.setTextContent(target.id, normalizeBulletText(body));
  }
}

/**
 * Apply one main-image asset to a placeholder.
 *
 * Returns whether an image was actually written — callers use it for
 * `imagesPlaced` stats instead of guessing from the asset type.
 */
export async function applyAsset(
  backend: FigmaBackend,
  mainPlaceholder: NodeInfo,
  asset: AssetSpec
): Promise<boolean> {
  switch (asset.type) {
    case 'image':
      if (!backend.setImageFill) return false;
      await backend.setImageFill({ nodeId: mainPlaceholder.id, src: asset.src });
      return true;
    case 'figma_node':
      // Bug 6 fix: COMPONENT/FRAME/GROUP source → rasterize to PNG → apply as
      // IMAGE fill. Do NOT reparent the source into rec组 (GROUP parent would
      // trigger pitfall #1 coord explosion).
      if (backend.rasterizeNodeToImageFill) {
        await backend.rasterizeNodeToImageFill({
          sourceNodeId: asset.nodeId,
          targetNodeId: mainPlaceholder.id,
          scale: asset.scale ?? 1, // Bug 7: default SCALE=1
          crop: asset.crop
        });
      } else {
        // Fallback for older backends without rasterize — still avoid the
        // unsafe reparent path. Just leave the placeholder; caller will see
        // that no image was applied.
        // eslint-disable-next-line no-console
        console.warn(
          `[render.ts] backend lacks rasterizeNodeToImageFill; skipping figma_node asset for placeholder ${mainPlaceholder.id}`
        );
        return false;
      }
      return true;
    case 'figma_instance':
      if (!backend.placeInstance) return false;
      await backend.placeInstance({
        sourceId: asset.nodeId,
        placeholderId: mainPlaceholder.id
      });
      return true;
    case 'skip':
      // Leave placeholder text untouched.
      return false;
  }
}

/**
 * Scan a node subtree and return a name → first-match map, limited to the
 * names we care about.
 *
 * PR-1 (backend-scan-subtree-batch): uses single-RTT scanSubtree when
 * available, falling back to the old multi-RTT BFS when truncated.
 */
export async function indexCloneByName(
  backend: FigmaBackend,
  rootId: string,
  names: string[]
): Promise<Record<string, NodeInfo>> {
  const wanted = new Set(names);
  const found: Record<string, NodeInfo> = {};

  // Fast path: get entire subtree in one RTT, then filter in-process.
  const { nodes: scanned, truncated } = await backend.scanSubtree(rootId, 20000);
  if (!truncated) {
    for (const info of scanned) {
      if (wanted.has(info.name) && !found[info.name]) {
        found[info.name] = info;
      }
    }
    return found;
  }

  // Fallback: truncated subtree — revert to original multi-RTT BFS.
  process.stderr.write(
    `[render] scanSubtree truncated for ${rootId} in indexCloneByName — falling back to multi-RTT BFS\n`
  );
  const queue: string[] = [rootId];
  const seen = new Set<string>();
  while (queue.length > 0 && Object.keys(found).length < names.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const info = await backend.getNodeInfo(id);
    // Match by exact name OR by name starting with the wanted token (for
    // e.g. "界面说明1" matching wanted "界面说明1").
    if (wanted.has(info.name) && !found[info.name]) {
      found[info.name] = info;
    }
    if (info.childIds) {
      for (const c of info.childIds) queue.push(c);
    }
  }
  return found;
}

/** 编号载体与标题之间至少留这么多像素。 */
const TITLE_NUMBER_GAP = 8;

/**
 * 标题别压在编号上。
 *
 * 簇的编号载体（`Number` 实例 / `#Number` 文本）和 `#Title_Main` 通常并排在
 * 同一行，源稿把标题的 x 按原字体宽度定死。字体统一成 Noto Sans SC 之后编号
 * 里的数字变宽，就会盖住标题第一个字——蛋仔真机截图里 `1` 直接压在「入口」上。
 *
 * 只在真的重叠时右移标题，位置本就够的模板一个像素都不动。
 */
async function pushTitleClearOfNumber(
  backend: FigmaBackend,
  title: NodeInfo,
  allDescendants: NodeInfo[]
): Promise<void> {
  if (typeof backend.moveNode !== 'function') return;
  const carrier = allDescendants.find(
    (n) =>
      n.name === SECTION_CHILD_NAMES.clusterNumberText &&
      n.parentId === title.parentId &&
      n.id !== title.id &&
      n.absoluteBoundingBox !== undefined
  );
  const titleBox = title.absoluteBoundingBox;
  const numberBox = carrier?.absoluteBoundingBox;
  if (!carrier || !titleBox || !numberBox) return;
  if (typeof title.x !== 'number' || typeof title.y !== 'number') return;

  const needed = numberBox.x + numberBox.width + TITLE_NUMBER_GAP;
  const delta = needed - titleBox.x;
  if (delta <= 0.5) return;
  await backend.moveNode(title.id, title.x + delta, title.y);
}

/** `@职能` 上色：与声明化多部件渲染共用一份实现。 */
export { roleColorRanges } from './role-paint.js';

/**
 * 角标与簇标题按中线对齐。
 *
 * 角标是三角形（比文字高），两者都贴顶时文字看着往下掉一截。水平方向不动：
 * 簇标题是模板的靠左排版，居中会破坏版式（真机踩过）。
 */
async function alignClusterHeading(
  backend: FigmaBackend,
  title: NodeInfo,
  allDescendants: NodeInfo[]
): Promise<void> {
  if (typeof backend.moveNode !== 'function') return;
  const carrier = allDescendants.find(
    (n) => n.name === SECTION_CHILD_NAMES.clusterNumberText && n.parentId === title.parentId
  );
  if (!carrier) return;
  const [freshTitle, freshCarrier] = await backend.getNodesInfo([title.id, carrier.id]);
  const tb = freshTitle?.absoluteBoundingBox;
  const nb = freshCarrier?.absoluteBoundingBox;
  if (!tb || !nb) return;
  const delta = tb.y + (tb.height - nb.height) / 2 - nb.y;
  if (Math.abs(delta) < 0.5) return;
  if (typeof freshCarrier.x !== 'number' || typeof freshCarrier.y !== 'number') return;
  await backend.moveNode(carrier.id, freshCarrier.x, freshCarrier.y + delta);
}

/**
 * Remove every direct child of `parentId` whose id is not `masterId`.
 *
 * Used to strip pre-existing duplicate 界面说明 placeholders that some
 * historical templates shipped with. We do this BEFORE cloning so the
 * remaining clone+append+fill path operates on a clean parent containing
 * only the master section group.
 */
async function removeSparesExceptMaster(
  backend: FigmaBackend,
  parentId: string,
  masterId: string
): Promise<void> {
  const parent = await backend.getNodeInfo(parentId);
  if (!parent.childIds || parent.childIds.length <= 1) return;
  const toDelete = parent.childIds.filter((id) => id !== masterId);
  if (toDelete.length > 0) await backend.deleteNodes(toDelete);
}

export function bubbleOffset(index0: number): { x: number; y: number } {
  const grid = DEFAULT_BUBBLE_GRID[index0];
  if (grid) return grid;
  // Beyond the default 8 → wrap into a uniform 4-col grid below the defaults.
  const beyond = index0 - DEFAULT_BUBBLE_GRID.length;
  const col = beyond % 4;
  const row = Math.floor(beyond / 4);
  return {
    x: 200 + col * 480,
    y: 980 + row * 80
  };
}

function summarize(
  ir: DocIR,
  assetMap?: AssetMap
): Omit<NonNullable<RenderResult['summary']>, 'figuresPlaced'> {
  let clusters = 0;
  let bubbles = 0;
  for (const s of ir.sections) {
    clusters += s.clusters.length;
    bubbles += s.clusters.length;
  }
  let imagesPlaced = 0;
  let placeholdersUsed = 0;
  for (const s of ir.sections) {
    const a = toAssetList(assetMap?.[s.index])[0];
    if (a?.type === 'image' || a?.type === 'figma_node') imagesPlaced++;
    else placeholdersUsed++;
  }
  return {
    sectionCount: ir.sections.length,
    clusterCount: clusters,
    bubbleCount: bubbles,
    imagesPlaced,
    placeholdersUsed
  };
}

function push(
  list: Array<{ nodeId: string; characters: string }>,
  id: string | undefined,
  characters: string
): void {
  if (id) list.push({ nodeId: id, characters });
}

// Re-export name constant subset for callers that only need this.
const SECTION_TEMPLATE_NAMES = {
  masterGroup: '界面说明1'
} as const;

// Mark unused imports as intentional.
void ROLE_TEXT_ORDER;
void SECTION_TEMPLATE;
void HEADER_SLOTS;
void OVERVIEW_SLOTS;
void FigmaSafetyError;

