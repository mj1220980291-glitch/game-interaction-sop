/**
 * Builds a FigmaBackend by forwarding calls to figma-console-mcp
 * via an MCP client, using figma_execute for all complex operations.
 *
 * Important:
 * - figma-console wraps results as { success, result, error, ... }
 * - Figma plugin requires figma.getNodeByIdAsync (not getNodeById)
 * - figma_execute code must be async-aware
 */

import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { retryTransient } from './retry.js';
import { describeBridgeFailure, describeNoReply, getBridgeState, NO_REPLY_CODE, setBridgeState } from './bridgeState.js';
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import type { FigmaBackend, NodeInfo, FigmaNodeType, Box, FigureSlotGeometry } from '../v2/figma-client.js';
import { SCRATCH_ROOT_NAME, STAMP_KEY, STAMP_NAMESPACE } from '../v2/reconcile/stamp.js';

// ---- image sources -------------------------------------------------------

const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
};

/**
 * The plugin sandbox cannot fetch `file://` URLs (nor your localhost), so a
 * local image path must be inlined as a data URI before it reaches
 * `figma_execute`. Remote URLs and data URIs pass through untouched.
 */
function toFetchableImageSrc(src: string): string {
  if (/^(https?|data|blob):/i.test(src)) return src;
  const path = src.replace(/^file:\/\//i, '');
  if (!existsSync(path)) return src;
  const mime = IMAGE_MIME[extname(path).toLowerCase()] ?? 'image/png';
  return `data:${mime};base64,${readFileSync(path).toString('base64')}`;
}

// ---- low-level execute helper -------------------------------------------

/**
 * Replace a main-image placeholder with an instance of the asset source.
 *
 * Kept as a named builder so the "keep the placeholder's slot index and name"
 * rule is testable without a live Figma session — appending instead is what
 * made main images cover the badge layer (feedback #2, P1-3).
 */
export function buildPlaceInstanceScript(sourceId: string, placeholderId: string): string {
  return `
        ${SERIALIZE_NODE_FN}
        const src = await figma.getNodeByIdAsync(${JSON.stringify(sourceId)});
        if (!src) throw new Error('placeInstance: source not found: ' + ${JSON.stringify(sourceId)});
        const ph = await figma.getNodeByIdAsync(${JSON.stringify(placeholderId)});
        if (!ph) throw new Error('placeInstance: placeholder not found');
        const parent = ph.parent;
        if (!parent) throw new Error('placeInstance: placeholder has no parent');
        const inst = src.type === 'COMPONENT' ? src.createInstance() : src.clone();
        // 保位：主图常与「气泡」同父且排在它前面。appendChild 会把实例扔到父级
        // 末尾，直接盖住标号——反馈 #2 的 P1-3。插回占位原索引即可。
        const idx = parent.children.indexOf(ph);
        if (idx >= 0) parent.insertChild(idx, inst);
        else parent.appendChild(inst);
        const px = ph.x, py = ph.y, pw = ph.width, phh = ph.height;
        const s = Math.min(pw / inst.width, phh / inst.height);
        if (isFinite(s) && s > 0 && s !== 1) inst.resize(Math.round(inst.width * s), Math.round(inst.height * s));
        inst.x = px + Math.round((pw - inst.width) / 2);
        inst.y = py + Math.round((phh - inst.height) / 2);
        // 继承槽位名：同步打标按名找「主图」，不继承就会报缺槽位、统计归零。
        try { inst.name = ph.name; } catch (e) { /* 改名失败只丢诊断精度 */ }
        ph.remove();
        return serNode(inst);
      `;
}

/**
 * 客户端侧上限：插件 timeout + 5s。
 *
 * 插件一直不回话时，`client.callTool` 会挂到 figma-console 连接层的超时（实测
 * 60s），正好等于宿主「请求超时 → 重启整个 MCP」的阈值：于是每次渲染都变成
 * 「干等 60s，然后 enginePid 变了」。这里自己收口，把失败压到 20s 内。
 */
export function execBudget(pluginTimeout: number): number {
  const override = Number(process.env.GISOP_EXEC_TIMEOUT_MS);
  if (Number.isFinite(override) && override > 0) return override;
  return pluginTimeout + 5000;
}

/**
 * 给一次 `client.callTool` 加客户端侧超时。
 *
 * 超时后原 promise 仍可能 reject，先挂空 catch，避免 unhandled rejection 把
 * worker 顶掉。
 */
export async function withExecBudget<T>(call: Promise<T>, budgetMs: number): Promise<T> {
  call.catch(() => {});
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(Object.assign(new Error(describeNoReply(budgetMs)), { code: NO_REPLY_CODE }));
    }, budgetMs);
  });
  try {
    return await Promise.race([call, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function exec(
  client: Client,
  code: string,
  timeout = 15000,
  fileKey?: string
): Promise<unknown> {
  const startedAt = Date.now();
  const res = await withExecBudget(
    client.callTool({
      name: 'figma_execute',
      arguments: fileKey ? { code, timeout, fileKey } : { code, timeout }
    }),
    execBudget(timeout)
  );
  // figma-console MCP wraps content as: [{ type: 'text', text: JSON }]
  const content = (res as { content?: Array<{ type: string; text?: string }> }).content;
  if (!content || content.length === 0) return null;
  const first = content[0];
  if (!first?.text) return null;

  let parsed: unknown;
  try { parsed = JSON.parse(first.text); } catch { return first.text; }

  const envelope = parsed !== null && typeof parsed === 'object'
    ? parsed as { success?: boolean; result?: unknown; error?: string; _mcp?: string }
    : undefined;
  // Newer console releases may omit _mcp; MCP errors must never become node data.
  if ((res as { isError?: boolean }).isError || envelope?.success === false ||
      (envelope?.error !== undefined && envelope.success !== true)) {
    const message = `figma_execute failed: ${envelope?.error ?? first.text}`;
    const bridge = describeBridgeFailure(message);
    if (bridge) {
      setBridgeState({ pluginConnected: false, lastRoundtripMs: undefined });
      const s = getBridgeState();
      const portConflict = s.fallback || s.holderPid !== undefined;
      throw Object.assign(new Error(`${message}\n${bridge}`), {
        ...(portConflict ? { code: 'E_BRIDGE_PORT_CONFLICT' } : {}),
        details: { bridge: s }
      });
    }
    // Errors inside a plugin script (including import network failures) do not
    // prove that the bridge has no clients. Preserve the last successful probe.
    throw new Error(message);
  }
  if (envelope?.success === true) {
    setBridgeState({ pluginConnected: true, lastRoundtripMs: Date.now() - startedAt });
    return envelope.result ?? null;
  }
  return parsed;
}

// ---- text weight helpers (runs inside Figma plugin) ---------------------

/**
 * Regular / bold weight resolution for state-line bolding (runs inside the
 * plugin). `fonts` is the call's already-loaded, deduped font map; each
 * family is resolved once per call, so at most a few extra loadFontAsync.
 *
 * Regular = a non-bold style already on the batch's nodes, else `Regular`.
 * Bold    = first loadable of BOLD_STYLES. Missing → family reported back.
 *
 * Writing `characters` inherits the old first character's style, so callers
 * always pass `bold` (0 included) for bullet text; applyWeight then resets
 * the whole run to regular before bolding the prefix.
 */
const TEXT_WEIGHT_FNS = `
const BOLD_STYLES = ['Bold', 'SemiBold', 'Semibold', 'Medium'];
async function resolveWeights(families, fonts) {
  const loaded = new Set(fonts.keys());
  const tryLoad = async (f) => {
    const k = f.family + '\\u0000' + f.style;
    if (loaded.has(k)) return true;
    try { await figma.loadFontAsync(f); loaded.add(k); return true; } catch (e) { return false; }
  };
  const out = new Map();
  for (const family of families) {
    const own = [...fonts.values()].filter((f) => f.family === family);
    let regular = own.find((f) => !BOLD_STYLES.includes(f.style)) || null;
    if (!regular) {
      const r = { family, style: 'Regular' };
      if (await tryLoad(r)) regular = r;
    }
    let bold = null;
    for (const style of BOLD_STYLES) {
      const b = { family, style };
      if (await tryLoad(b)) { bold = b; break; }
    }
    out.set(family, { regular, bold });
  }
  return out;
}
function applyWeight(n, family, bold, weights, unavailable) {
  const w = weights.get(family);
  const len = n.characters.length;
  if (!w || len === 0) return;
  if (w.regular) n.setRangeFontName(0, len, w.regular);
  if (bold > 0) {
    if (w.bold) n.setRangeFontName(0, Math.min(bold, len), w.bold);
    else unavailable.add(family);
  }
}
`;

// ---- node shape serialiser (runs inside Figma plugin, async-aware) ------

const SERIALIZE_NODE_FN = `
function serNode(n) {
  if (!n) return null;
  const chars = n.type === 'TEXT' ? String(n.characters ?? '') : null;
  return {
    id: n.id,
    name: n.name,
    type: n.type,
    absoluteBoundingBox: n.absoluteBoundingBox ?? null,
    parentId: n.parent ? n.parent.id : null,
    parentType: n.parent ? n.parent.type : null,
    childIds: ('children' in n) ? n.children.map(c => c.id) : null,
    // Capped: capability detection only needs a line's opening (and inline
    // \`@角色\` tags, which never sit past the first few hundred chars). Keeping
    // whole paragraphs made 14k-node documents exceed the 25s scan budget.
    characters: chars === null ? null : chars.slice(0, 400),
    visible: typeof n.visible === 'boolean' ? n.visible : true,
    layoutMode: ('layoutMode' in n) ? n.layoutMode : null,
    padding: ('paddingTop' in n)
      ? { top: n.paddingTop, right: n.paddingRight, bottom: n.paddingBottom, left: n.paddingLeft }
      : null,
    hasImageFill: ('fills' in n && Array.isArray(n.fills)) ? n.fills.some(f => f.type === 'IMAGE') : false,
    x: typeof n.x === 'number' ? n.x : null,
    y: typeof n.y === 'number' ? n.y : null
  };
}
`;

// ---- region export (runs inside Figma plugin) ---------------------------
//
// Crops through a temporary clipping FRAME + exportAsync. `imageTransform`
// is deliberately avoided: in the plugin sandbox it reads back correctly but
// is ignored at render time. The temp FRAME is removed in `finally` so a
// failed export never leaves debris on the page. Returned width/height are
// the region's logical size (independent of export scale).
const EXPORT_REGION_FN = `
async function exportRegion(src, crop, scale) {
  const constraint = { type: 'SCALE', value: scale };
  if (!crop) {
    const bytes = await src.exportAsync({ format: 'PNG', constraint });
    return { bytes, width: src.width, height: src.height };
  }
  const frame = figma.createFrame();
  try {
    frame.name = '__crop_tmp__';
    frame.fills = [];
    frame.clipsContent = true;
    frame.x = -100000;
    frame.y = -100000;
    frame.resize(crop.width, crop.height);
    const clone = src.clone();
    frame.appendChild(clone);
    clone.x = -crop.x;
    clone.y = -crop.y;
    const bytes = await frame.exportAsync({ format: 'PNG', constraint });
    return { bytes, width: crop.width, height: crop.height };
  } finally {
    frame.remove();
  }
}
`;

// ---- type coercions -----------------------------------------------------

function toNodeType(t: string): FigmaNodeType {
  const map: Record<string, FigmaNodeType> = {
    FRAME: 'FRAME', GROUP: 'GROUP', TEXT: 'TEXT',
    COMPONENT: 'COMPONENT', INSTANCE: 'INSTANCE',
    RECTANGLE: 'RECTANGLE', PAGE: 'PAGE'
  };
  return map[t] ?? 'OTHER';
}

function isPadding(v: unknown): v is { top: number; right: number; bottom: number; left: number } {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as Record<string, unknown>;
  return ['top', 'right', 'bottom', 'left'].every((k) => typeof p[k] === 'number');
}

function mapNode(raw: Record<string, unknown>): NodeInfo {  return {
    id: String(raw['id'] ?? ''),
    name: String(raw['name'] ?? ''),
    type: toNodeType(String(raw['type'] ?? '')),
    absoluteBoundingBox: raw['absoluteBoundingBox'] as NodeInfo['absoluteBoundingBox'] ?? undefined,
    parentId: raw['parentId'] != null ? String(raw['parentId']) : undefined,
    parentType: raw['parentType'] != null ? toNodeType(String(raw['parentType'])) : undefined,
    childIds: Array.isArray(raw['childIds']) ? (raw['childIds'] as string[]) : undefined,
    characters: raw['characters'] != null ? String(raw['characters']) : undefined,
    visible: typeof raw['visible'] === 'boolean' ? (raw['visible'] as boolean) : undefined,
    layoutMode:
      raw['layoutMode'] === 'HORIZONTAL' || raw['layoutMode'] === 'VERTICAL' || raw['layoutMode'] === 'NONE'
        ? (raw['layoutMode'] as NodeInfo['layoutMode'])
        : undefined,
    hasImageFill: typeof raw['hasImageFill'] === 'boolean' ? (raw['hasImageFill'] as boolean) : undefined,
    padding: isPadding(raw['padding']) ? raw['padding'] : undefined,
    x: typeof raw['x'] === 'number' ? (raw['x'] as number) : undefined,
    y: typeof raw['y'] === 'number' ? (raw['y'] as number) : undefined
  };
}

// ---- public factory -----------------------------------------------------

/**
 * Build a backend bound to a specific Figma file.
 *
 * `fileKey` is optional. Omitted, every `figma_execute` lands in whatever file
 * is currently active in Figma Desktop — which is exactly how `target.fileKey`
 * used to be silently ignored. Passed, the Bridge routes each call to that
 * connected file instead, without switching the user's active file.
 * (Local Mode only; Cloud Mode rejects `fileKey` outright.)
 */
// ---- 配图槽几何归一（插件脚本） -------------------------------------------

interface FigureSlotSpec {
  groupId: string;
  /** 克隆源：间距真值从它量。 */
  sourceGroupId?: string;
}

/**
 * 配图槽归一的插件脚本。
 *
 * **GROUP 的子节点坐标写在「组所在父级」的坐标系里**（真机 2026-11-03 实测：
 * `rect.y = 814` 而 `rect.absoluteBoundingBox === group.absoluteBoundingBox`）。
 * 所以「把矩形归零」是错的——那会把它挪到父级顶端；正确做法是挪到组的原点
 * （`group.x / group.y`）。FRAME 的子节点才是 0 基局部坐标。
 *
 * 顺序也重要：先摆矩形，再按矩形算文案的 y。反过来的话，文案原先在矩形上方时
 * 组 bbox 顶部会跟着变，间距就再也算不对了。
 */
function figureNormalizeScript(p: {
  groups: FigureSlotSpec[];
  rectName: string;
  hintName: string;
  gap: number;
  minRectHeight: number;
}): string {
  return `
    const pick = (root, name) => {
      if (!root) return null;
      if (root.name === name) return root;
      if (!('findAll' in root)) return null;
      const hits = root.findAll((n) => n.name === name);
      return hits.length > 0 ? hits[0] : null;
    };
    const absBox = (n) => {
      try {
        const b = n && n.absoluteBoundingBox;
        return b ? { x: b.x, y: b.y, width: b.width, height: b.height } : null;
      } catch (e) { return null; }
    };
    const relax = (n) => {
      if (!n) return;
      if ('layoutAlign' in n) n.layoutAlign = 'INHERIT';
      if ('layoutGrow' in n) n.layoutGrow = 0;
    };

    const out = [];
    for (const spec of ${JSON.stringify(p.groups)}) {
      const gid = spec.groupId;
      const group = await figma.getNodeByIdAsync(gid);
      if (!group) { out.push({ groupId: gid, missing: true }); continue; }
      const rect = pick(group, ${JSON.stringify(p.rectName)});
      if (!rect) { out.push({ groupId: gid, missing: true }); continue; }
      const hint = pick(group, ${JSON.stringify(p.hintName)});

      // 间距真值从克隆源量：不同项目 pack 的间距不同，写死会错位。
      let slotGap = ${p.gap};
      if (spec.sourceGroupId) {
        const src = await figma.getNodeByIdAsync(spec.sourceGroupId);
        const sRect = pick(src, ${JSON.stringify(p.rectName)});
        const sHint = pick(src, ${JSON.stringify(p.hintName)});
        if (sRect && sHint && typeof sHint.y === 'number' && typeof sRect.y === 'number') {
          const measured = Math.round(sHint.y - (sRect.y + sRect.height));
          if (Number.isFinite(measured)) slotGap = Math.max(0, Math.min(measured, 64));
        }
      }

      const autoLayout = 'layoutMode' in group && group.layoutMode && group.layoutMode !== 'NONE';
      const isGroup = group.type === 'GROUP';
      const ox = typeof group.x === 'number' ? group.x : 0;
      const oy = typeof group.y === 'number' ? group.y : 0;

      relax(rect);
      // 已贴图却只有个位数高度的槽：先恢复到最小可读高度，否则图片等于看不见。
      const minH = ${p.minRectHeight};
      if (minH > 0 && (rect.height ?? 0) < minH) {
        try { rect.resize(Math.max(rect.width, 1), minH); } catch (e) {}
      }
      if (autoLayout) {
        if ('layoutSizingHorizontal' in rect) rect.layoutSizingHorizontal = 'FIXED';
        if ('layoutSizingVertical' in rect) rect.layoutSizingVertical = 'FIXED';
      } else {
        rect.x = isGroup ? ox : 0;
        rect.y = isGroup ? oy : 0;
      }

      if (hint) {
        relax(hint);
        if ('textAutoResize' in hint) hint.textAutoResize = 'HEIGHT';
        try { hint.resize(Math.max(Math.round(rect.width), 1), Math.max(hint.height, 1)); } catch (e) {}
        if (autoLayout) {
          if ('layoutSizingHorizontal' in hint) hint.layoutSizingHorizontal = 'FIXED';
        } else {
          hint.x = rect.x;
          hint.y = Math.round(rect.y + rect.height + slotGap);
        }
      }

      // GROUP 的 bbox 由子节点决定（不能 resize）；FRAME 无布局时才需要显式定高。
      if (!autoLayout && !isGroup) {
        const w = Math.max(Math.round(rect.width), hint ? Math.round(hint.width) : 0, 1);
        const h = Math.round(rect.height + (hint ? slotGap + hint.height : 0));
        try { group.resize(w, Math.max(h, 1)); } catch (e) {}
      }

      out.push({
        groupId: gid,
        groupWidth: group.width,
        groupHeight: group.height,
        rectX: rect.x,
        rectY: rect.y,
        rectWidth: rect.width,
        rectHeight: rect.height,
        hintX: hint ? hint.x : null,
        hintY: hint ? hint.y : null,
        hintWidth: hint ? hint.width : null,
        hintHeight: hint ? hint.height : null,
        groupAbs: absBox(group),
        rectAbs: absBox(rect),
        hintAbs: hint ? absBox(hint) : null,
        autoLayout: !!autoLayout,
        isGroup
      });
    }
    return out;
  `;
}

function toFigureSlotGeometry(row: Record<string, unknown>): FigureSlotGeometry {
  const num = (v: unknown): number => (typeof v === 'number' ? v : 0);
  const opt = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);
  const box = (v: unknown): Box | undefined => {
    if (!v || typeof v !== 'object') return undefined;
    const o = v as Record<string, unknown>;
    if (typeof o['x'] !== 'number' || typeof o['y'] !== 'number') return undefined;
    return {
      x: o['x'],
      y: o['y'],
      width: typeof o['width'] === 'number' ? o['width'] : 0,
      height: typeof o['height'] === 'number' ? o['height'] : 0
    };
  };
  const groupAbs = box(row['groupAbs']);
  const rectAbs = box(row['rectAbs']);
  const hintAbs = box(row['hintAbs']);
  return {
    groupWidth: num(row['groupWidth']),
    groupHeight: num(row['groupHeight']),
    rectX: num(row['rectX']),
    rectY: num(row['rectY']),
    rectWidth: num(row['rectWidth']),
    rectHeight: num(row['rectHeight']),
    hintX: opt(row['hintX']),
    hintY: opt(row['hintY']),
    hintWidth: opt(row['hintWidth']),
    hintHeight: opt(row['hintHeight']),
    ...(groupAbs ? { groupAbs } : {}),
    ...(rectAbs ? { rectAbs } : {}),
    ...(hintAbs ? { hintAbs } : {}),
    autoLayout: row['autoLayout'] === true
  };
}

/**
 * 正文对比度体检的插件脚本。
 *
 * 注意这条曾经写错过一次（2026-11-06 真机验收打出 3 条假阳性）：
 *
 * ```
 * const own = solid(n);        // TEXT 自己的文字色
 * const nextBg = own ?? bg;    // ❌ 把它当成了「子节点的背景」
 * ratio(fill.color, nextBg.color)   // → 永远是自己比自己，恒等于 1.00:1
 * ```
 *
 * 现在：`nextBg` 只由**非 TEXT** 节点的填充决定（TEXT 不构成它自己的背景），
 * 比值一律用祖先背景 `bg`。这条靠 `tests/server/contrast-audit-script.spec.ts`
 * 用假 figma 树回归，别再凭肉眼改。
 *
 * 规则：
 *   - 只认不透明 SOLID 填充（渐变 / 图片 / 半透明一律不判，宁可不报也不误报）
 *   - `INSTANCE` 内部跳过（组件内部不归我们管），隐藏节点跳过
 *   - **起点背景由调用方给**（`inheritedBackground`）：审计从章节节点开始走，章节
 *     上方的根帧 / 章节外框不在子树里，靠这条把「章节实际压在什么颜色上」补上。
 *     没有它时，缺 geometry 的现场（白底）会整章被跳过，正好屏蔽掉 11-04 那类事故。
 *   - **只统计正文层**（`bodyNames`，默认 `正文/规则`）：章节标题是白字、标号是数字，
 *     把它们算进来会让样本变成「标题白字压白底」，报的却不是正文的真实颜色
 *     （2026-11-10 验收）。识别不到正文层时才退回「全部文本」，并在 `basis` 里标明。
 *   - 只有既无实心祖先、调用方也没给继承背景时，才计 skipped 的 `no-solid-ancestor`
 */
export function buildContrastAuditScript(
  rootIds: string[],
  minRatio = 3,
  inheritedBackground?: string,
  bodyNames: string[] = ['正文/规则']
): string {
  return `
        const toHex = (c) => '#' + [c.r, c.g, c.b]
          .map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
        const parseHex = (hex) => {
          const s = String(hex).replace('#', '');
          return { r: parseInt(s.slice(0, 2), 16) / 255, g: parseInt(s.slice(2, 4), 16) / 255, b: parseInt(s.slice(4, 6), 16) / 255, hex: '#' + s.toUpperCase() };
        };
        const lin = (v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
        const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
        const ratio = (a, b) => {
          const l1 = lum(a), l2 = lum(b);
          const hi = Math.max(l1, l2), lo = Math.min(l1, l2);
          return (hi + 0.05) / (lo + 0.05);
        };
        const solid = (n) => {
          const fills = n.fills;
          if (!Array.isArray(fills) || fills.length === 0) return null;
          for (const f of fills) {
            if (f.type !== 'SOLID' || f.visible === false) continue;
            if ((f.opacity ?? 1) < 0.5) continue;
            return { color: f.color, hex: toHex(f.color) };
          }
          return null;
        };

        const min = ${JSON.stringify(minRatio)};
        const bodyNames = ${JSON.stringify(bodyNames)};
        const out = [];
        for (const rootId of ${JSON.stringify(rootIds)}) {
          const root = await figma.getNodeByIdAsync(rootId);
          if (!root) { out.push({ rootId, checked: 0, lowContrast: 0, skipped: 1, basis: 'all-text', skipReasons: ['root-missing'] }); continue; }
          const row = { rootId, rootName: root.name, checked: 0, lowContrast: 0, skipped: 0, basis: 'body', skipReasons: [], samples: [] };
          const body = { checked: 0, lowContrast: 0, samples: [] };
          const other = { checked: 0, lowContrast: 0, samples: [] };
          const mark = (why) => { if (row.skipReasons.indexOf(why) < 0) row.skipReasons.push(why); };
          // 章节上方的颜色：章节外框（内层）填充 → 文档底色 → 默认白。审计从章节
          // 开始走，看不到这些祖先，必须由调用方按「我们实际刷了什么」传进来。
          const inheritedHex = ${JSON.stringify(inheritedBackground ?? null)};
          const inherited = inheritedHex
            ? (() => { const p = parseHex(inheritedHex); return { color: { r: p.r, g: p.g, b: p.b }, hex: p.hex }; })()
            : null;
          const walk = (n, bg) => {
            if (n.visible === false) { row.skipped++; mark('hidden'); return; }
            if (n.type === 'INSTANCE') { row.skipped++; mark('instance-internal'); return; }
            const isText = n.type === 'TEXT';
            const fill = isText ? solid(n) : null;
            // TEXT 的填充是「前景」，不能当成自己或子节点的背景。
            const own = isText ? null : solid(n);
            const nextBg = own ?? bg;
            if (isText) {
              if (!fill) { row.skipped++; mark('text-without-solid-fill'); }
              else if (!bg) { row.skipped++; mark('no-solid-ancestor'); }
              else {
                const isBody = bodyNames.length === 0 || bodyNames.indexOf(n.name) >= 0;
                const bucket = isBody ? body : other;
                bucket.checked++;
                const r = ratio(fill.color, bg.color);
                if (r < min) {
                  bucket.lowContrast++;
                  if (bucket.samples.length < 3) bucket.samples.push({ textId: n.id, textName: n.name, textFill: fill.hex, bgFill: bg.hex, ratio: r });
                }
              }
            }
            if ('children' in n) { for (const c of n.children) walk(c, nextBg); }
          };
          walk(root, inherited);
          if (body.checked > 0) {
            row.basis = 'body';
            row.checked = body.checked;
            row.lowContrast = body.lowContrast;
            row.samples = body.samples;
          } else {
            // 这套模板的正文层不叫「正文/规则」：退回全部文本，并把口径标出来，
            // 免得把标题白字当成正文报给用户。
            row.basis = 'all-text';
            row.checked = body.checked + other.checked;
            row.lowContrast = body.lowContrast + other.lowContrast;
            row.samples = body.samples.concat(other.samples).slice(0, 3);
          }
          row.otherLowContrast = other.lowContrast;
          out.push(row);
        }
        return out;
      `;
}

export function buildFigmaConsoleBackend(client: Client, fileKey?: string): FigmaBackend {
  // Single choke point: every op below goes through `run`, so binding the file
  // here is all it takes to target a file end to end.
  const run = async (code: string, timeout?: number, operation = 'execute') => {
    try {
      return await exec(client, code, timeout, fileKey);
    } catch (e) {
      const err = e as Error & { code?: string; details?: unknown };
      throw Object.assign(new Error(`[${operation} file=${fileKey ?? '<active>'}] ${err.message ?? String(e)}`), {
        ...(err.code ? { code: err.code } : {}),
        ...(err.details ? { details: err.details } : {})
      });
    }
  };

  return {

    withFileKey(nextFileKey) {
      return buildFigmaConsoleBackend(client, nextFileKey);
    },

    async healthCheck() {
      const result = await run(`return 1;`, 5000);
      if (result !== 1) throw new Error('Bridge health check returned an unexpected result');
    },

    async auditTextContrast({ rootIds, minRatio, inheritedBackground, bodyNames }) {
      const rows = await run(
        buildContrastAuditScript(rootIds, minRatio ?? 3, inheritedBackground, bodyNames),
        45000
      ) as Array<{
        rootId: string;
        rootName?: string;
        checked: number;
        lowContrast: number;
        skipped: number;
        basis?: 'body' | 'all-text';
        otherLowContrast?: number;
        skipReasons?: string[];
        samples?: Array<{ textId: string; textName?: string; textFill: string; bgFill: string; ratio: number }>;
      }> | null;
      return rows ?? [];
    },

    // --- Read ops --------------------------------------------------------

    async getNodeInfo(nodeId) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        return serNode(n);
      `, undefined, `getNodeInfo node=${nodeId}`) as Record<string, unknown> | null;
      if (!r) throw new Error(`getNodeInfo: node ${nodeId} not found`);
      return mapNode(r);
    },

    async getNodesInfo(nodeIds) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const ids = ${JSON.stringify(nodeIds)};
        const results = [];
        for (const id of ids) {
          const n = await figma.getNodeByIdAsync(id);
          const s = await serNode(n);
          if (s) results.push(s);
        }
        return results;
      `, 20000) as Array<Record<string, unknown>>;
      return (r ?? []).map(mapNode);
    },

    async scanSubtree(rootId, maxNodes = 20000) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const root = await figma.getNodeByIdAsync(${JSON.stringify(rootId)});
        if (!root) return { nodes: [], truncated: false };
        const result = [];
        let truncated = false;
        const budget = ${maxNodes};
        // Iterative BFS — avoids deep recursion; children prop is sync
        const queue = [root];
        let head = 0;
        while (head < queue.length) {
          if (result.length >= budget) { truncated = true; break; }
          const node = queue[head++];
          const s = serNode(node);
          if (s) result.push(s);
          if ('children' in node) {
            for (const c of node.children) queue.push(c);
          }
        }
        return { nodes: result, truncated };
      `, 25000, `scanSubtree root=${rootId}`) as { nodes: Array<Record<string, unknown>>; truncated: boolean };
      return {
        nodes: (r?.nodes ?? []).map(mapNode),
        truncated: r?.truncated ?? false
      };
    },

    // --- Write ops -------------------------------------------------------

    async batchCloneNodes({ sourceId, parentId, count }) {
      // Short-circuit: no work needed, avoid round-trip.
      if (count <= 0) return [];

      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const src = await figma.getNodeByIdAsync(${JSON.stringify(sourceId)});
        if (!src) {
          const topLevel = figma.currentPage.children.map(c => ({ id: c.id, name: c.name, type: c.type }));
          throw new Error('batchCloneNodes: source not found: ' + ${JSON.stringify(sourceId)} + ' | top-level: ' + JSON.stringify(topLevel));
        }
        const parent = await figma.getNodeByIdAsync(${JSON.stringify(parentId)});
        if (!parent) throw new Error('batchCloneNodes: parent not found: ' + ${JSON.stringify(parentId)});
        if (parent.type === 'GROUP') {
          throw new Error('batchCloneNodes: refusing to clone into a GROUP parent (id=' + ${JSON.stringify(parentId)} + ')');
        }
        const results = [];
        for (let i = 0; i < ${count}; i++) {
          const clone = src.clone();
          parent.appendChild(clone);
          results.push(await serNode(clone));
        }
        return results;
      `, 20000) as Array<Record<string, unknown>>;
      return (r ?? []).map(mapNode);
    },

    async placeInstance({ sourceId, placeholderId }) {
      const r = await run(buildPlaceInstanceScript(sourceId, placeholderId), 30000) as Record<string, unknown>;
      return mapNode(r);
    },

    async detachInstance(nodeId) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) throw new Error('detachInstance: node not found');
        if (n.type !== 'INSTANCE') return serNode(n);
        const frame = n.detachInstance();
        return serNode(frame);
      `, 15000) as Record<string, unknown>;
      return mapNode(r);
    },

    async createComponentFromNode({ nodeId, name }) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) throw new Error('createComponentFromNode: node not found: ' + ${JSON.stringify(nodeId)});
        if (n.type === 'COMPONENT') {
          ${name != null ? `n.name = ${JSON.stringify(name)};` : ''}
          return serNode(n);
        }
        // Figma 不接受 GROUP 直转（真机报 "Cannot create component from node"）。
        // 项目母版大多是 GROUP（796 的 Group 2363 / 798 的 Group 2360），
        // 所以先套一个同尺寸的透明 FRAME，再把这个 FRAME 转成组件。
        let target = n;
        if (n.type === 'GROUP') {
          const parent = n.parent;
          const gx = n.x, gy = n.y, gw = n.width, gh = n.height;
          const f = figma.createFrame();
          f.name = n.name;
          f.fills = [];
          f.clipsContent = false;
          f.resize(Math.max(gw, 1), Math.max(gh, 1));
          if (parent) parent.appendChild(f);
          f.x = gx;
          f.y = gy;
          f.appendChild(n);
          n.x = 0;
          n.y = 0;
          target = f;
        } else if (n.type !== 'FRAME' && n.type !== 'COMPONENT') {
          throw new Error('createComponentFromNode: unsupported type ' + n.type + ' for node ' + ${JSON.stringify(nodeId)});
        }
        const comp = figma.createComponentFromNode(target);
        ${name != null ? `comp.name = ${JSON.stringify(name)};` : ''}
        return serNode(comp);
      `, 60000) as Record<string, unknown>;
      return mapNode(r);
    },

    async combineAsVariants({ componentIds, parentId, name }) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const ids = ${JSON.stringify(componentIds)};
        if (ids.length < 2) throw new Error('combineAsVariants: need at least 2 components, got ' + ids.length);
        const comps = [];
        for (const id of ids) {
          const n = await figma.getNodeByIdAsync(id);
          if (!n) throw new Error('combineAsVariants: component not found: ' + id);
          if (n.type !== 'COMPONENT') throw new Error('combineAsVariants: not a COMPONENT: ' + id + ' (' + n.type + ')');
          comps.push(n);
        }
        const parent = await figma.getNodeByIdAsync(${JSON.stringify(parentId)});
        if (!parent) throw new Error('combineAsVariants: parent not found: ' + ${JSON.stringify(parentId)});
        const set = figma.combineAsVariants(comps, parent);
        ${name != null ? `set.name = ${JSON.stringify(name)};` : ''}
        return serNode(set);
      `, 20000) as Record<string, unknown>;
      return mapNode(r);
    },

    async setPluginData(entries) {
      if (entries.length === 0) return;
      await run(`
        const NS = ${JSON.stringify(STAMP_NAMESPACE)};
        const ops = ${JSON.stringify(entries)};
        for (const op of ops) {
          const n = await figma.getNodeByIdAsync(op.nodeId);
          if (!n) throw new Error('setPluginData: node not found: ' + op.nodeId);
          n.setSharedPluginData(NS, op.key, op.value === null ? '' : op.value);
        }
        return null;
      `, 20000);
    },

    async renameNode(nodeId, name) {
      await run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) throw new Error('renameNode: node not found: ' + ${JSON.stringify(nodeId)});
        n.name = ${JSON.stringify(name)};
        return null;
      `, 15000);
    },

    async readComponentKey(nodeId) {
      const r = await run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n || n.type !== 'COMPONENT') return null;
        return n.key || null;
      `, 15000) as string | null;
      return r ?? null;
    },

    async importComponentByKey(componentKey) {
      const r = await retryTransient(() =>
        run(`
        ${SERIALIZE_NODE_FN}
        let stage = 'import';
        try {
          const comp = await figma.importComponentByKeyAsync(${JSON.stringify(componentKey)});
          if (!comp) throw new Error('importComponentByKey: not published: ' + ${JSON.stringify(componentKey)});
          stage = 'serialize';
          return serNode(comp);
        } catch (e) {
          throw new Error('[importComponentByKey key=' + ${JSON.stringify(componentKey)} + ' stage=' + stage + ' actualFile=' + figma.fileKey + '] ' + String(e.message || e));
        }
      `, 40000, `importComponentByKey key=${componentKey}`)
      ) as Record<string, unknown>;
      return mapNode(r);
    },

    async createInvisibleAnchor({ parentId, role }) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const parent = await figma.getNodeByIdAsync(${JSON.stringify(parentId)});
        if (!parent) throw new Error('createInvisibleAnchor: parent not found: ' + ${JSON.stringify(parentId)});
        const f = figma.createFrame();
        f.name = ${JSON.stringify('#anchor:')} + ${JSON.stringify(role)};
        f.resize(1, 1);
        f.fills = [];
        f.clipsContent = false;
        f.visible = false;
        parent.appendChild(f);
        return serNode(f);
      `, 15000) as Record<string, unknown>;
      return mapNode(r);
    },

    async setNodeVisible(nodeId, visible) {
      await run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) throw new Error('setNodeVisible: node not found: ' + ${JSON.stringify(nodeId)});
        n.visible = ${visible ? 'true' : 'false'};
        return null;
      `, 15000);
    },

    async createFrame({ parentId, name, x = 0, y = 0, width, height }) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const f = figma.createFrame();
        f.name = ${JSON.stringify(name)};
        f.resize(${width}, ${height});
        f.fills = [];
        f.clipsContent = false;
        ${parentId ? `const parent = await figma.getNodeByIdAsync(${JSON.stringify(parentId)});
        if (!parent) throw new Error('createFrame: parent not found: ' + ${JSON.stringify(parentId)});
        parent.appendChild(f);` : ''}
        f.x = ${x};
        f.y = ${y};
        return serNode(f);
      `, 15000) as Record<string, unknown>;
      return mapNode(r);
    },

    async resizeNode(nodeId, width, height) {
      await run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) throw new Error('resizeNode: node not found: ' + ${JSON.stringify(nodeId)});
        if (typeof n.resize === 'function') n.resize(${width}, ${height});
        return null;
      `, 15000);
    },

    async resizeWidthHugHeight(nodeId, width) {
      await run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) throw new Error('resizeWidthHugHeight: node not found: ' + ${JSON.stringify(nodeId)});
        if (typeof n.resize === 'function') n.resize(${width}, Math.max(n.height || 1, 1));
        if ('layoutSizingVertical' in n && n.layoutMode && n.layoutMode !== 'NONE') {
          n.layoutSizingVertical = 'HUG';
        }
        return null;
      `, 15000);
    },

    async setTextAutoResize({ nodeId, mode }) {
      await run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) throw new Error('setTextAutoResize: node not found: ' + ${JSON.stringify(nodeId)});
        if ('textAutoResize' in n) n.textAutoResize = ${JSON.stringify(mode)};
        return null;
      `, 15000);
    },

    async setTextAlign({ nodeId, horizontal, vertical }) {
      await run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) throw new Error('setTextAlign: node not found: ' + ${JSON.stringify(nodeId)});
        ${horizontal ? `if ('textAlignHorizontal' in n) n.textAlignHorizontal = ${JSON.stringify(horizontal)};` : ''}
        ${vertical ? `if ('textAlignVertical' in n) n.textAlignVertical = ${JSON.stringify(vertical)};` : ''}
        return null;
      `, 15000);
    },

    async setAutoLayout({ nodeId, mode, itemSpacing, padding, hugHeight, absoluteChildIds, counterAlign }) {
      const p = padding ?? {};
      await run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) throw new Error('setAutoLayout: node not found: ' + ${JSON.stringify(nodeId)});
        if (!('layoutMode' in n)) throw new Error('setAutoLayout: node has no layout: ' + n.type);

        // Figma 只允许「父级已是自动布局」的子级设 ABSOLUTE，所以顺序只能是：
        // 先记下绝对定位子级的坐标 → 开自动布局（会重排一次）→ 设 ABSOLUTE →
        // 把坐标写回去。反过来（先 ABSOLUTE）会直接抛错。
        const abs = [];
        for (const id of ${JSON.stringify(absoluteChildIds ?? [])}) {
          const c = await figma.getNodeByIdAsync(id);
          if (c) abs.push({ node: c, x: c.x, y: c.y });
        }
        // 开自动布局的那一瞬间，绝对定位子级还是普通子级，会把宽度一起撑大
        // （蛋仔章节：1200 + 77 + 932 + 77 + 1920 = 4206）。原宽度先记下来。
        const keepWidth = n.width;

        n.layoutMode = ${JSON.stringify(mode)};
        n.paddingTop = ${p.top ?? 0};
        n.paddingRight = ${p.right ?? 0};
        n.paddingBottom = ${p.bottom ?? 0};
        n.paddingLeft = ${p.left ?? 0};
        n.itemSpacing = ${itemSpacing};
        n.primaryAxisAlignItems = 'MIN';
        n.counterAxisAlignItems = ${JSON.stringify(counterAlign ?? 'MIN')};
        n.primaryAxisSizingMode = 'FIXED';
        n.counterAxisSizingMode = 'FIXED';
        n.layoutSizingHorizontal = 'FIXED';
        ${hugHeight ? `n.layoutSizingVertical = 'HUG';` : `n.layoutSizingVertical = 'FIXED';`}

        for (const { node, x, y } of abs) {
          if ('layoutPositioning' in node) node.layoutPositioning = 'ABSOLUTE';
          node.x = x;
          node.y = y;
        }
        // 宽度是模板身份（跨模板 2209 / 3382 / 3698 各不相同），不跟着内容走。
        if (Math.abs(n.width - keepWidth) > 0.5) n.resize(keepWidth, n.height);
        return null;
      `, 20000);
    },

    async readPaints(nodeIds) {
      const r = await run(`
        const hex = (c) => '#' + [c.r, c.g, c.b]
          .map((v) => Math.round(v * 255).toString(16).padStart(2, '0'))
          .join('')
          .toUpperCase();
        const first = (list) => {
          if (!Array.isArray(list)) return undefined;
          for (const p of list) {
            if (p && p.type === 'SOLID' && p.visible !== false && p.color) return hex(p.color);
          }
          return undefined;
        };
        // Figma can leave getNodeByIdAsync(instance-descendant-id) pending even
        // while the same live child is readable through its instance tree.
        const resolve = async (id) => {
          const match = /^I([^;]+);.+$/.exec(id);
          if (!match) return figma.getNodeByIdAsync(id);
          const root = await figma.getNodeByIdAsync(match[1]);
          if (!root) return null;
          const stack = [root];
          let visited = 0;
          while (stack.length) {
            if (++visited > 20000) throw new Error('readPaints: instance traversal budget exceeded: ' + id);
            const node = stack.pop();
            if (node.id === id) return node;
            if ('children' in node) {
              for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
            }
          }
          return null;
        };
        const out = [];
        for (const id of ${JSON.stringify(nodeIds)}) {
          const n = await resolve(id);
          if (!n) continue;
          const fill = 'fills' in n ? first(n.fills) : undefined;
          const stroke = 'strokes' in n ? first(n.strokes) : undefined;
          out.push({ nodeId: id, ...(fill ? { fill } : {}), ...(stroke ? { stroke } : {}) });
        }
        return out;
      `, 20000, `readPaints nodes=${nodeIds.join(',')}`) as Array<{ nodeId: string; fill?: string; stroke?: string }> | null;
      return r ?? [];
    },

    async clearFills(nodeIds) {
      await run(`
        for (const id of ${JSON.stringify(nodeIds)}) {
          const n = await figma.getNodeByIdAsync(id);
          if (n && 'fills' in n) n.fills = [];
        }
        return null;
      `, 20000);
    },

    async clearStrokes(nodeIds) {
      await run(`
        for (const id of ${JSON.stringify(nodeIds)}) {
          const n = await figma.getNodeByIdAsync(id);
          if (!n || !('strokes' in n)) continue;
          n.strokes = [];
          try { n.dashPattern = []; } catch (e) {}
        }
        return null;
      `, 20000);
    },

    async replaceWithPlaceholder({ nodeId, name }) {
      const r = await run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) return false;
        const parent = n.parent;
        if (!parent) return false;
        const idx = parent.children.indexOf(n);
        const w = Math.max(n.width, 1), h = Math.max(n.height, 1), x = n.x, y = n.y;
        const rect = figma.createRectangle();
        rect.name = ${JSON.stringify(name)};
        rect.resize(w, h);
        rect.fills = [{ type: 'SOLID', color: { r: 0.96, g: 0.96, b: 0.96 } }];
        rect.strokes = [{ type: 'SOLID', color: { r: 0.75, g: 0.75, b: 0.75 } }];
        rect.strokeWeight = 2;
        rect.dashPattern = [12, 12];
        parent.insertChild(idx, rect);
        rect.x = x;
        rect.y = y;
        n.remove();
        return true;
      `, 20000);
      return r === true;
    },

    async groupNodes({ parentId, name, childIds }) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const parent = await figma.getNodeByIdAsync(${JSON.stringify(parentId)});
        if (!parent) throw new Error('groupNodes: parent not found: ' + ${JSON.stringify(parentId)});
        const kids = [];
        for (const id of ${JSON.stringify(childIds)}) {
          const n = await figma.getNodeByIdAsync(id);
          if (n) kids.push(n);
        }
        if (kids.length === 0) throw new Error('groupNodes: no resolvable children');
        // figma.group 保留子级绝对坐标，包壳不改版面。
        const g = figma.group(kids, parent);
        g.name = ${JSON.stringify(name)};
        return serNode(g);
      `, 20000) as Record<string, unknown>;
      return mapNode(r);
    },

    async groupFigure({ parentId, nodeId, name, rectName, hintName, hintText }) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const parent = await figma.getNodeByIdAsync(${JSON.stringify(parentId)});
        if (!parent) throw new Error('groupFigure: parent not found: ' + ${JSON.stringify(parentId)});
        let node = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!node) throw new Error('groupFigure: node not found: ' + ${JSON.stringify(nodeId)});

        // 实例 / 框不能当填图目标：换成同尺寸占位矩形（保留原位置）。
        if (node.type !== 'RECTANGLE') {
          const w = Math.max(node.width, 1), h = Math.max(node.height, 1);
          const x = node.x, y = node.y;
          const rect = figma.createRectangle();
          rect.name = ${JSON.stringify(rectName)};
          rect.resize(w, h);
          rect.fills = [{ type: 'SOLID', color: { r: 0.27, g: 0.27, b: 0.27 } }];
          rect.strokes = [{ type: 'SOLID', color: { r: 0.27, g: 0.27, b: 0.27 } }];
          rect.strokeWeight = 2;
          rect.dashPattern = [12, 12];
          const idx = parent.children.indexOf(node);
          parent.insertChild(idx, rect);
          rect.x = x;
          rect.y = y;
          node.remove();
          node = rect;
        } else {
          node.name = ${JSON.stringify(rectName)};
          node.fills = [];
        }

        const group = figma.group([node], parent);
        group.name = ${JSON.stringify(name)};

        await Promise.all(
          ['Regular', 'Bold'].map((style) =>
            figma.loadFontAsync({ family: 'Noto Sans SC', style }).catch(() => null)
          )
        );
        const hint = figma.createText();
        hint.name = ${JSON.stringify(hintName)};
        hint.fontName = { family: 'Noto Sans SC', style: 'Regular' };
        hint.characters = ${JSON.stringify(hintText)};
        hint.textAutoResize = 'NONE';
        hint.resize(node.width, 64);
        hint.textAlignHorizontal = 'CENTER';
        hint.textAlignVertical = 'CENTER';
        group.appendChild(hint);
        // 组内实时坐标：node.x/node.y 已经是相对 GROUP 的。
        hint.x = node.x;
        hint.y = node.y + Math.round((node.height - 64) / 2);

        return serNode(group);
      `, 30000) as Record<string, unknown>;
      return mapNode(r);
    },

    async createText({ parentId, name, characters, box, fontSize = 24, fill, align = 'CENTER' }) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const parent = await figma.getNodeByIdAsync(${JSON.stringify(parentId)});
        if (!parent) throw new Error('createText: parent not found: ' + ${JSON.stringify(parentId)});
        await Promise.all(
          ['Regular', 'Medium'].map((style) =>
            figma.loadFontAsync({ family: 'Noto Sans SC', style }).catch(() => null)
          )
        );
        const t = figma.createText();
        t.name = ${JSON.stringify(name)};
        try { t.fontName = { family: 'Noto Sans SC', style: 'Regular' }; } catch (e) {}
        t.characters = ${JSON.stringify(characters)};
        t.fontSize = ${fontSize};
        parent.appendChild(t);
        ${box ? `t.textAutoResize = 'NONE';
        t.resize(${box.width}, ${box.height});
        t.x = ${box.x};
        t.y = ${box.y};
        t.textAlignHorizontal = ${JSON.stringify(align)};` : ''}
        ${fill ? `t.fills = [{ type: 'SOLID', color: { r: parseInt(${JSON.stringify(fill)}.slice(1, 3), 16) / 255, g: parseInt(${JSON.stringify(fill)}.slice(3, 5), 16) / 255, b: parseInt(${JSON.stringify(fill)}.slice(5, 7), 16) / 255 } }];` : ''}
        return serNode(t);
      `, 20000) as Record<string, unknown>;
      return mapNode(r);
    },

    async setNodePaint({ nodeId, fill, stroke, strokeWeight = 1, dash }) {
      await run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) throw new Error('setNodePaint: node not found: ' + ${JSON.stringify(nodeId)});
        const hex = (h) => ({
          r: parseInt(h.slice(1, 3), 16) / 255,
          g: parseInt(h.slice(3, 5), 16) / 255,
          b: parseInt(h.slice(5, 7), 16) / 255
        });
        const fill = ${JSON.stringify(fill ?? null)};
        if (fill && 'fills' in n) n.fills = [{ type: 'SOLID', color: hex(fill) }];
        const stroke = ${JSON.stringify(stroke ?? null)};
        if (stroke && 'strokes' in n) {
          n.strokes = [{ type: 'SOLID', color: hex(stroke) }];
          n.strokeWeight = ${strokeWeight};
          n.strokeAlign = 'INSIDE';
          try { n.dashPattern = ${dash ? '[12, 12]' : '[]'}; } catch (e) {}
        }
        return null;
      `, 15000);
    },

    async arrangePageChildren({ pageId, nodeIds, gapX = 120, gapY = 120, maxWidth = 6000 }) {
      // 运行期旧调用者也必须 fail closed，不能回退到全页排列。
      if (!nodeIds?.length) return [];
      const r = await run(`
        const page = await figma.getNodeByIdAsync(${JSON.stringify(pageId)});
        if (!page) throw new Error('arrangePageChildren: page not found: ' + ${JSON.stringify(pageId)});
        const GAP_X = ${gapX}, GAP_Y = ${gapY}, MAX_W = ${maxWidth};
        const ids = new Set(${JSON.stringify(nodeIds)});
        const kids = page.children.filter(n => ids.has(n.id) &&
          (n.type === 'COMPONENT' || n.type === 'COMPONENT_SET'))
          .sort((a, b) => String(a.name).localeCompare(String(b.name)));
        const selected = new Set(kids.map(n => n.id));
        const others = page.children.filter(n => !selected.has(n.id));
        const startY = others.length ? Math.max(0, ...others.map(n => n.y + n.height)) + GAP_Y : 0;
        let x = 0, y = startY, rowH = 0;
        const out = [];
        for (const n of kids) {
          if (x > 0 && x + n.width > MAX_W) { x = 0; y += rowH + GAP_Y; rowH = 0; }
          n.x = x;
          n.y = y;
          out.push({ name: n.name, x: Math.round(x), y: Math.round(y) });
          x += n.width + GAP_X;
          rowH = Math.max(rowH, n.height);
        }
        return out;
      `, 30000) as Array<{ name: string; x: number; y: number }>;
      return r ?? [];
    },

    async adoptInstances({ rootId, partsPageId, project, reuse, contentSize }) {
      const r = await run(`
        const ROOT = ${JSON.stringify(rootId)};
        const PARTS = ${JSON.stringify(partsPageId)};
        const PROJECT = ${JSON.stringify(project)};
        // 内容闸门：截图 / 界面局部图是项目原稿内容，渲染时会被替换，
        // 收进库只会污染资产。只有小尺寸的结构性零件才值得收编。
        const MAX_W = ${contentSize?.width ?? 600};
        const MAX_H = ${contentSize?.height ?? 400};
        // 原组件 id → 已收编的本库组件 id。跨部件回传，避免同一个 num
        // 三角被几十个实例各造一份组件。
        const reused = Object.assign({}, ${JSON.stringify(reuse ?? {})});
        const root = await figma.getNodeByIdAsync(ROOT);
        if (!root) throw new Error('adoptInstances: root not found: ' + ROOT);
        const partsPage = await figma.getNodeByIdAsync(PARTS);
        if (!partsPage) throw new Error('adoptInstances: parts page not found: ' + PARTS);

        const out = { adopted: [], sets: [], createdInstances: [], unresolved: [], skipped: [] };
        const ours = {};            // 已收编的组件 id，避免自我循环
        const bySet = {};           // 原组件集名 -> [{compId, variantName}]

        function collect(node, acc) {
          // dynamic-page 权限下 mainComponent 必须异步取（同步读会直接报错）。
          const walkAsync = async (n) => {
            if (n.type === 'INSTANCE') {
              const main = await n.getMainComponentAsync();
              // 自己造的实例不再二次收编，否则每轮都会把自己拆一遍。
              if (main && ours[main.id]) return;
              if (main && main.parent && main.parent.id === PARTS) return;
              acc.push({ inst: n, main: main });
              return;
            }
            if ('children' in n) for (const c of n.children) await walkAsync(c);
          };
          return walkAsync(node).then(() => acc);
        }

        let pass = 0;
        while (pass < 6) {
          pass++;
          const found = await collect(root, []);
          if (found.length === 0) break;
          for (const entry of found) {
            const inst = entry.inst;
            const main = entry.main;
            const parent = inst.parent;
            if (!parent) { out.unresolved.push({ nodeId: inst.id, reason: 'no parent' }); continue; }
            if (!main) { out.unresolved.push({ nodeId: inst.id, reason: 'no mainComponent' }); continue; }
            if (inst.width > MAX_W || inst.height > MAX_H) {
              out.skipped.push({ nodeId: inst.id, name: inst.name, width: Math.round(inst.width), height: Math.round(inst.height) });
              continue;
            }
            const index = parent.children.indexOf(inst);
            const x = inst.x, y = inst.y;
            const instName = inst.name;
            const originalName = main.name;
            const mp = main.parent;
            const originalSetName = (mp && mp.type === 'COMPONENT_SET') ? mp.name : null;
            let frame;
            try { frame = inst.detachInstance(); }
            catch (e) { out.unresolved.push({ nodeId: inst.id, reason: 'detach: ' + (e && e.message) }); continue; }
            const compName = originalSetName ? originalName : (PROJECT + ' / 零件 / ' + originalName);
            const originalId = main.id;
            let comp = null;
            let instance = null;
            try {
              // 同一个源组件只收编一次；后续实例直接复用已有组件。
              if (reused[originalId]) {
                const existing = await figma.getNodeByIdAsync(reused[originalId]);
                if (existing) {
                  instance = existing.createInstance();
                  instance.name = instName;
                  parent.insertChild(Math.max(index, 0), instance);
                  instance.x = x;
                  instance.y = y;
                  out.createdInstances.push(instance.id);
                  frame.remove();
                  continue;
                }
              }
              // 必须先挪出部件再转组件：图层还嵌在 COMPONENT 里时，
              // Figma 会直接拒绝（真机报 "Cannot create component from node"）。
              partsPage.appendChild(frame);
              comp = figma.createComponentFromNode(frame);
              comp.name = compName;
              comp.x = 0;
              comp.y = 0;
              reused[originalId] = comp.id;
              instance = comp.createInstance();
              instance.name = instName;
              parent.insertChild(Math.max(index, 0), instance);
              instance.x = x;
              instance.y = y;
            } catch (e) {
              // 单个零件失败不拖垮整篇：记进 unresolved，交给报告与人工处理。
              out.unresolved.push({ nodeId: inst.id, reason: 'adopt: ' + (e && e.message) });
              continue;
            }
            ours[comp.id] = true;
            out.createdInstances.push(instance.id);
            out.adopted.push({
              componentId: comp.id,
              name: compName,
              originalName: originalName,
              originalSetName: originalSetName
            });
            if (originalSetName) {
              (bySet[originalSetName] = bySet[originalSetName] || []).push({
                compId: comp.id,
                variantName: originalName
              });
            }
          }
        }

        // 变体集必须重建：detach 抹掉了变体关系，不重组就退化成互不相关的图层。
        for (const setName of Object.keys(bySet)) {
          const members = bySet[setName];
          if (members.length < 2) {
            // 只有一个成员时无法组集，但它已经是我们的独立组件、实例也换好了。
            // 改成独立组件的名字即可，不算"未收编"（否则报告会误报外部依赖）。
            const only = await figma.getNodeByIdAsync(members[0].compId);
            if (only) only.name = PROJECT + ' / 零件 / ' + setName;
            continue;
          }
          const comps = [];
          for (const m of members) {
            const c = await figma.getNodeByIdAsync(m.compId);
            if (c) comps.push(c);
          }
          try {
            const set = figma.combineAsVariants(comps, partsPage);
            set.name = PROJECT + ' / 零件 / ' + setName;
            // 仅排列本轮重建集的内部成员，不让 Page 排列提升/移动祖先。
            let variantY = 40, variantW = 0;
            for (const comp of comps) {
              comp.x = 40;
              comp.y = variantY;
              variantY += comp.height + 40;
              variantW = Math.max(variantW, comp.width);
            }
            set.resizeWithoutConstraints(variantW + 80, variantY);
            set.x = 0;
            set.y = 0;
            out.sets.push({ setId: set.id, name: set.name, variants: comps.map((c) => c.name) });
          } catch (e) {
            out.unresolved.push({ nodeId: comps[0] ? comps[0].id : '', reason: 'combine: ' + (e && e.message) });
          }
        }
        return { adopted: out.adopted, sets: out.sets, createdInstances: out.createdInstances, unresolved: out.unresolved, skipped: out.skipped, mapping: reused };
      `, 120000) as {
        adopted: unknown[];
        sets: unknown[];
        createdInstances: string[];
        unresolved: unknown[];
        skipped: Array<{ nodeId: string; name: string; width: number; height: number }>;
        mapping: Record<string, string>;
      };
      return {
        adopted: (r?.adopted ?? []) as never,
        sets: (r?.sets ?? []) as never,
        createdInstances: r?.createdInstances ?? [],
        unresolved: (r?.unresolved ?? []) as never,
        skipped: r?.skipped ?? [],
        mapping: r?.mapping ?? {}
      };
    },

    async normalizeFontsInSubtree({ rootId, family, weightMap }) {
      const r = await run(`
        const root = await figma.getNodeByIdAsync(${JSON.stringify(rootId)});
        if (!root) throw new Error('normalizeFontsInSubtree: node not found: ' + ${JSON.stringify(rootId)});
        const FAMILY = ${JSON.stringify(family)};
        const MAP = ${JSON.stringify(weightMap)};
        const res = { changed: 0, unmapped: [] };
        const loaded = {};
        const keyOf = (s) => String(s || '').toLowerCase().replace(/[\\s_-]/g, '');
        async function apply(n, start, end, fontName) {
          const k = keyOf(fontName.style);
          const style = MAP[k] || 'Regular';
          if (fontName.family === FAMILY && fontName.style === style) return;
          const fk = FAMILY + '/' + style;
          if (!loaded[fk]) { await figma.loadFontAsync({ family: FAMILY, style: style }); loaded[fk] = true; }
          if (start == null) n.fontName = { family: FAMILY, style: style };
          else n.setRangeFontName(start, end, { family: FAMILY, style: style });
          res.changed++;
          // 「映射」的判据：原字重名与目标字重名不同（Light→Regular 要记，
          // Bold→Bold 不记）。与 font-normalize.ts 的 mapFontStyle 同义。
          if (k !== String(style).toLowerCase()) {
            const from = fontName.family + '/' + fontName.style;
            if (!res.unmapped.some((u) => u.nodeId === n.id && u.from === from)) {
              res.unmapped.push({ nodeId: n.id, from: from });
            }
          }
        }
        async function walk(n) {
          if (n.type === 'TEXT' && n.characters && n.characters.length > 0) {
            let segs = null;
            try { segs = n.getStyledTextSegments ? n.getStyledTextSegments(['fontName']) : null; } catch (e) { segs = null; }
            if (segs && segs.length > 0) {
              for (const s of segs) await apply(n, s.start, s.end, s.fontName);
            } else if (n.fontName) {
              await apply(n, null, null, n.fontName);
            }
          }
          if ('children' in n) { for (const c of n.children) await walk(c); }
        }
        await walk(root);
        return res;
      `, 60000) as { changed: number; unmapped: Array<{ nodeId: string; from: string }> };
      return { changed: r?.changed ?? 0, unmapped: r?.unmapped ?? [] };
    },

    async instantiateByKey({ componentKey, parentId, name }) {
      let r: Record<string, unknown>;
      try {
        r = (await retryTransient(() =>
          run(`
        ${SERIALIZE_NODE_FN}
        let stage = 'import';
        let inst;
        try {
          const comp = await figma.importComponentByKeyAsync(${JSON.stringify(componentKey)});
          if (!comp) throw new Error('instantiateByKey: component not found for key ' + ${JSON.stringify(componentKey)});
          stage = 'create';
          inst = comp.createInstance();
          ${name != null ? `inst.name = ${JSON.stringify(name)};` : ''}
          stage = 'parent';
          ${parentId != null ? `
            const parent = await figma.getNodeByIdAsync(${JSON.stringify(parentId)});
            if (!parent) throw new Error('instantiateByKey: parent not found: ' + ${JSON.stringify(parentId)});
            parent.appendChild(inst);
          ` : ''}
          stage = 'serialize';
          return serNode(inst);
        } catch (e) {
          let cleanup = '';
          if (inst) {
            try { inst.remove(); } catch (ce) { cleanup = ' cleanupFailed=' + inst.id + ': ' + String(ce.message || ce); }
          }
          throw new Error('[instantiateByKey stage=' + stage + ' actualFile=' + figma.fileKey + '] ' + String(e.message || e) + cleanup);
        }
      `, 30000, `instantiateByKey key=${componentKey}`)
        )) as Record<string, unknown>;
      } catch (err) {
        const original = (err as Error).message ?? String(err);
        const stale = /Could not find.*(?:published )?component|published component.*not found|component not found for key/i.test(original);
        const prior = err as Error & { code?: string; details?: unknown };
        throw Object.assign(
          new Error(
            `[instantiateByKey key=${componentKey}${name ? ` purpose=${name}` : ''}] ${original}` +
              (stale ? '\n组件不可用：用 figma_compile_template(phase="verify") 核验当前 key 并更新模板包。' : '')
          ),
          {
            ...(stale ? { code: 'V2_TEMPLATE_KEY_STALE' } : prior.code ? { code: prior.code } : {}),
            details: { componentKey, ...(prior.details ? { upstream: prior.details } : {}) }
          }
        );
      }
      return mapNode(r);
    },

    async instantiateComponent({ componentId, parentId, name }) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const src = await figma.getNodeByIdAsync(${JSON.stringify(componentId)});
        if (!src) throw new Error('instantiateComponent: component not found: ' + ${JSON.stringify(componentId)});
        if (src.type !== 'COMPONENT') throw new Error('instantiateComponent: not a COMPONENT: ' + src.type);
        const parent = await figma.getNodeByIdAsync(${JSON.stringify(parentId)});
        if (!parent) throw new Error('instantiateComponent: parent not found: ' + ${JSON.stringify(parentId)});
        const inst = src.createInstance();
        ${name != null ? `inst.name = ${JSON.stringify(name)};` : ''}
        parent.appendChild(inst);
        return serNode(inst);
      `, 20000) as Record<string, unknown>;
      return mapNode(r);
    },

    async cloneNode({ sourceId, parentId, x, y, name }) {      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const src = await figma.getNodeByIdAsync(${JSON.stringify(sourceId)});
        if (!src) {
          const topLevel = figma.currentPage.children.map(c => ({ id: c.id, name: c.name, type: c.type }));
          throw new Error('cloneNode: source not found: ' + ${JSON.stringify(sourceId)} + ' | top-level: ' + JSON.stringify(topLevel));
        }
        const clone = src.clone();
        ${name != null ? `clone.name = ${JSON.stringify(name)};` : ''}
        ${parentId != null ? `
          const parent = await figma.getNodeByIdAsync(${JSON.stringify(parentId)});
          if (!parent) throw new Error('cloneNode: parent not found: ' + ${JSON.stringify(parentId)});
          parent.appendChild(clone);
        ` : ''}
        ${x != null ? `clone.x = ${x};` : ''}
        ${y != null ? `clone.y = ${y};` : ''}
        return serNode(clone);
      `, 60000) as Record<string, unknown>;
      return mapNode(r);
    },

    async cloneSlimPart({ sourceId, parentId, name, part }) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const src = await figma.getNodeByIdAsync(${JSON.stringify(sourceId)});
        if (!src) throw new Error('cloneSlimPart: source not found: ' + ${JSON.stringify(sourceId)});
        const clone = src.clone();
        ${parentId ? `
          const parent = await figma.getNodeByIdAsync(${JSON.stringify(parentId)});
          if (!parent) throw new Error('cloneSlimPart: parent not found: ' + ${JSON.stringify(parentId)});
          parent.appendChild(clone);
        ` : ''}
        ${name ? `clone.name = ${JSON.stringify(name)};` : ''}

        // 克隆与清空放在同一次 exec：中间不留 RPC 间隙，插件不会被连接层判死。
        const part = ${JSON.stringify(part)};
        if (part === 'chapter') {
          let col = null;
          let best = -1;
          for (const c of clone.children) {
            const n = c.findAll((x) => x.type === 'TEXT').length;
            if (n > best) { best = n; col = c; }
          }
          if (col) for (const c of [...col.children]) c.remove();
        }
        // 簇不在这一步裁：run 边界由引擎按槽位段判定（见 template/runs.ts），
        // 这里按名字裁会把第二段 run 的小标题/职能帧/配图当多余兄弟删掉。
        return serNode(clone);
      `, 90000) as Record<string, unknown>;
      return mapNode(r);
    },

    async buildTopShell({ sourceId, bannerSourceId, introSourceId, parentId, name }) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const titleSrc = await figma.getNodeByIdAsync(${JSON.stringify(sourceId)});
        if (!titleSrc) throw new Error('buildTopShell: source not found: ' + ${JSON.stringify(sourceId)});
        const parent = ${parentId ? `await figma.getNodeByIdAsync(${JSON.stringify(parentId)})` : 'figma.currentPage'};
        if (!parent) throw new Error('buildTopShell: parent not found');

        const parts = [];
        const banner = ${bannerSourceId ? `await figma.getNodeByIdAsync(${JSON.stringify(bannerSourceId)})` : 'null'};
        if (banner) parts.push({ node: banner, name: 'Banner' });
        parts.push({ node: titleSrc, name: '标题行' });
        const intro = ${introSourceId ? `await figma.getNodeByIdAsync(${JSON.stringify(introSourceId)})` : 'null'};
        if (intro) parts.push({ node: intro, name: '文档说明' });

        const root = figma.createFrame();
        root.name = ${JSON.stringify(name ?? '顶部')};
        root.fills = [];
        root.clipsContent = false;
        root.resize(Math.max(...parts.map((p) => p.node.width), 1), 1);
        parent.appendChild(root);

        for (const part of parts) {
          const clone = part.node.clone();
          root.appendChild(clone);
          clone.name = part.name;
          if (clone.parent === root) { clone.x = 0; }
        }

        // 文档说明里的「区块标题」是收编过的零件实例（同一个组件被「文档说明」和
        // 「界面说明」两处引用，各自用文字覆盖）。发布后实例解析到组件本体，覆盖
        // 就丢了——真机上这一段标题直接消失。这块是静态区，拆平成普通图层最稳。
        // 拆平时把每个 TEXT 的文字先存下来再写回：detach 会把这些覆盖重置成组件
        // 的默认文字，两处标题就都变成「文档说明」。
        for (const clone of root.children) {
          if (clone.name !== '文档说明') continue;
          const saved = clone.findAll((n) => n.type === 'TEXT').map((n) => n.characters);
          const fonts = new Map();
          for (const t of clone.findAll((n) => n.type === 'TEXT')) {
            for (const f of t.getRangeAllFontNames(0, Math.max(t.characters.length, 1))) {
              fonts.set(f.family + '\\u0000' + f.style, f);
            }
          }
          for (let pass = 0; pass < 4; pass += 1) {
            const insts = clone.findAll((n) => n.type === 'INSTANCE');
            if (insts.length === 0) break;
            for (const inst of insts) {
              try { inst.detachInstance(); } catch (e) {}
            }
          }
          for (const f of fonts.values()) await figma.loadFontAsync(f);
          const after = clone.findAll((n) => n.type === 'TEXT');
          for (let i = 0; i < after.length; i += 1) {
            const want = saved[i];
            if (typeof want === 'string' && after[i].characters !== want) {
              after[i].characters = want;
            }
          }
        }

        root.layoutMode = 'VERTICAL';
        root.primaryAxisSizingMode = 'AUTO';
        root.counterAxisSizingMode = 'FIXED';
        root.itemSpacing = 0;
        root.paddingTop = 0;
        root.paddingBottom = 0;
        root.paddingLeft = 0;
        root.paddingRight = 0;
        root.primaryAxisAlignItems = 'MIN';
        root.counterAxisAlignItems = 'MIN';
        root.layoutSizingVertical = 'HUG';
        root.layoutSizingHorizontal = 'FIXED';
        return serNode(root);
      `, 60000) as Record<string, unknown>;
      return mapNode(r);
    },

    async buildChapterShell({ sourceId, parentId, name, titleSourceId }) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const src = await figma.getNodeByIdAsync(${JSON.stringify(sourceId)});
        if (!src) throw new Error('buildChapterShell: source not found: ' + ${JSON.stringify(sourceId)});
        const parent = ${parentId ? `await figma.getNodeByIdAsync(${JSON.stringify(parentId)})` : 'figma.currentPage'};
        if (!parent) throw new Error('buildChapterShell: parent not found');

        // 只看章根及一层布局容器；不扫描业务簇。明确槽位优先于尺寸猜测。
        const visible = (n) => n.visible !== false;
        const hosts = [src, ...src.children.filter((n) => visible(n) && n.type !== 'TEXT' &&
          n.children && n.layoutMode === 'HORIZONTAL')];
        const pairs = hosts.flatMap((host) => {
          const kids = host.children.filter(visible);
          const columns = kids.filter((n) => n.name === 'Text' && n.type !== 'TEXT' && n.children);
          const graphics = kids.filter((n) => ['舞台', 'rec组', '主图占位'].includes(n.name));
          return columns.flatMap((column) => graphics.map((graphic) => ({ host, column, graphic })));
        });
        const hasSlots = hosts.some((host) => host.children.some((n) => visible(n) &&
          ((n.name === 'Text' && n.type !== 'TEXT') || ['舞台', '主图占位'].includes(n.name))));
        if (pairs.length > 1 || (hasSlots && pairs.length !== 1)) {
          throw new Error('buildChapterShell: ambiguous or incomplete chapter slots');
        }
        if (pairs.length === 1) {
          const { host, column, graphic } = pairs[0];
          const mains = graphic.name === '主图占位' ? [graphic] :
            (graphic.children || []).filter((n) => visible(n) && n.name === '主图占位');
          if (mains.length > 1) throw new Error('buildChapterShell: ambiguous main image slot');
          const main = mains[0] || graphic;
          const fonts = ['Regular', 'Bold'].map((style) => ({ family: 'Noto Sans SC', style }));
          await Promise.all(fonts.map((font) => figma.loadFontAsync(font)));
          const normalize = (node) => {
            const texts = node.type === 'TEXT' ? [node] : node.findAll((n) => n.type === 'TEXT');
            for (const text of texts) {
              const weight = typeof text.fontWeight === 'number' ? text.fontWeight : 400;
              text.fontName = fonts[weight >= 600 ? 1 : 0];
            }
          };
          // 仅造同属性容器，不克隆右列的数千业务节点。
          const shell = (source, label) => {
            const out = figma.createFrame();
            out.name = label || source.name;
            out.resize(Math.max(source.width, 1), Math.max(source.height, 1));
            for (const key of ['fills','strokes','strokeWeight','strokeAlign','effects','opacity',
              'cornerRadius','topLeftRadius','topRightRadius','bottomLeftRadius','bottomRightRadius',
              'clipsContent','layoutMode','itemSpacing','counterAxisSpacing','layoutWrap',
              'paddingLeft','paddingRight','paddingTop','paddingBottom',
              'primaryAxisSizingMode','counterAxisSizingMode','primaryAxisAlignItems','counterAxisAlignItems']) {
              if (source[key] !== undefined && key in out) out[key] = source[key];
            }
            return out;
          };
          const root = shell(src, ${JSON.stringify(name ?? '章节')});
          parent.appendChild(root);
          root.x = src.x;
          root.y = src.y;
          const content = host === src ? root : shell(host);
          const copyPosition = (out, source) => {
            // ABSOLUTE 仅能写入自动布局父级；自由布局靠 x/y 定位。
            const layoutMode = out.parent && out.parent.layoutMode;
            if (source.layoutPositioning && layoutMode && layoutMode !== 'NONE') {
              out.layoutPositioning = source.layoutPositioning;
            }
            out.x = source.x;
            out.y = source.y;
          };
          const addGraphic = (target) => {
            const stage = shell(graphic, '舞台');
            // 舞台内绝对定位；主图尺寸不能由标题/状态或右列推导。
            stage.layoutMode = 'NONE';
            stage.clipsContent = false;
            target.appendChild(stage);
            copyPosition(stage, graphic);
            const image = figma.createRectangle();
            image.name = '主图占位';
            image.resize(Math.max(main.width, 1), Math.max(main.height, 1));
            image.fills = [{ type: 'SOLID', color: { r: 0.96, g: 0.96, b: 0.96 } }];
            image.strokes = [{ type: 'SOLID', color: { r: 0.75, g: 0.75, b: 0.75 } }];
            image.dashPattern = [12, 12];
            stage.appendChild(image);
            image.x = main === graphic ? 0 : main.x;
            image.y = main === graphic ? 0 : main.y;
            for (const child of graphic.children || []) {
              if (child.name !== '气泡') continue;
              const bubble = child.clone();
              stage.appendChild(bubble);
              copyPosition(bubble, child);
              normalize(bubble);
            }
            const hint = figma.createText();
            hint.name = '主图占位文案';
            hint.fontName = fonts[1];
            hint.characters = '主图占位：待手动替换';
            hint.fontSize = 68;
            hint.textAutoResize = 'NONE';
            hint.resize(Math.min(920, image.width), Math.min(96, image.height));
            hint.textAlignHorizontal = 'CENTER';
            hint.textAlignVertical = 'CENTER';
            stage.appendChild(hint);
            hint.x = image.x + (image.width - hint.width) / 2;
            hint.y = image.y + (image.height - hint.height) / 2;
          };
          const fillHost = () => {
            for (const child of host.children) {
              if (child === graphic) addGraphic(content);
              else if (child === column) {
                const col = shell(column, 'Text');
                content.appendChild(col);
                copyPosition(col, column);
                col.resize(Math.max(column.width, 1), 1);
                if (col.layoutMode !== 'NONE') col.layoutSizingVertical = 'HUG';
              } else if (visible(child)) {
                const copy = child.clone();
                content.appendChild(copy);
                copyPosition(copy, child);
                normalize(copy);
              }
            }
          };
          if (host === src) fillHost();
          else for (const child of src.children) {
            if (child === host) {
              root.appendChild(content);
              copyPosition(content, host);
              fillHost();
            } else if (visible(child)) {
              const copy = child.clone();
              root.appendChild(copy);
              copyPosition(copy, child);
              normalize(copy);
            }
          }
          // 已有内置标题优先，不重复插入另传的 chapterTitle。
          const ownTitle = root.findAll((n) => n.type === 'TEXT' && n.name === '#Name');
          ${titleSourceId ? `
          if (ownTitle.length === 0) {
            const title = await figma.getNodeByIdAsync(${JSON.stringify(titleSourceId)});
            if (title) {
              const copy = title.clone();
              if (host === src && root.layoutMode === 'HORIZONTAL') {
                const stage = root.children.find((n) => n.name === '舞台');
                const index = root.children.indexOf(stage);
                const left = figma.createFrame();
                left.name = '左列';
                left.fills = [];
                left.clipsContent = false;
                left.resize(Math.max(graphic.width, 1), 1);
                left.layoutMode = 'VERTICAL';
                left.primaryAxisSizingMode = 'AUTO';
                left.counterAxisSizingMode = 'FIXED';
                left.itemSpacing = title.parent === src.parent
                  ? Math.min(Math.max(Math.round(src.y - title.y - title.height), 24), 200) : 24;
                root.insertChild(index, left);
                left.appendChild(copy);
                left.appendChild(stage);
              } else root.insertChild(0, copy);
              normalize(copy);
              const text = copy.type === 'TEXT' ? copy : copy.findAll((n) => n.type === 'TEXT')[0];
              if (text) text.name = '#Name';
            }
          }` : ''}
          root.resize(Math.max(src.width, 1), root.height);
          return serNode(root);
        }

        const root = figma.createFrame();
        root.name = ${JSON.stringify(name ?? '章节')};
        root.fills = [];
        root.clipsContent = false;
        root.resize(Math.max(src.width, 1), Math.max(src.height, 1));
        parent.appendChild(root);
        root.x = src.x;
        root.y = src.y;

        // 说明栏 = 最高的那个子节点（横跨整章）；图区 = 另一个最宽的。
        // 不用「统计文本数」：那要遍历整棵 7000 节点子树，单次调用会超 10 秒。
        const titleId = ${JSON.stringify(titleSourceId ?? null)};
        const candidates = src.children.filter((c) => visible(c) && c.type !== 'TEXT' &&
          c.id !== titleId && c.name !== '标题' &&
          !(c.children || []).some((n) => n.name === '#Name'));
        if (candidates.length !== 2) throw new Error('buildChapterShell: cannot identify two chapter columns');
        let graphic = null, column = null, gBest = -1, cBest = -1;
        for (const c of candidates) {
          const h = c.height ?? 0;
          if (h > cBest) { cBest = h; column = c; }
        }
        for (const c of candidates) {
          if (c === column) continue;
          const w = c.width ?? 0;
          if (w > gBest) { gBest = w; graphic = c; }
        }

        const gw = Math.max(graphic ? graphic.width : src.width, 1);
        const gh = Math.max(graphic ? graphic.height : src.height, 1);
        const colW = Math.max(column ? column.width : 0, 1);
        const gap = column && graphic ? Math.max(Math.round(column.x - (graphic.x + graphic.width)), 0) : 0;

        // 左列：标题 + 舞台，纵向自动布局、高度 HUG。
        const left = figma.createFrame();
        left.name = '左列';
        left.resize(gw, 1);
        left.fills = [];
        left.clipsContent = false;
        root.appendChild(left);
        left.layoutMode = 'VERTICAL';
        left.primaryAxisSizingMode = 'AUTO';
        left.counterAxisSizingMode = 'FIXED';
        left.itemSpacing = 24;
        left.paddingTop = 0;
        left.paddingBottom = 0;
        left.paddingLeft = 0;
        left.paddingRight = 0;

        // 章节标题：部分项目（蛋仔）的标题是章节外的独立块，章节组里没有它，
        // 产物就会没有章节名。现在它进左列第一行，跟官方模板一致。
        ${titleSourceId ? `
        const titleSrc = await figma.getNodeByIdAsync(${JSON.stringify(titleSourceId)});
        if (titleSrc) {
          const t = titleSrc.clone();
          left.appendChild(t);
          t.name = '标题';
          // 标题与图之间的间距沿用原稿：两块的相对位置就是设计稿里的呼吸感，
          // 写死一个数会让每一套模板都贴得过近（蛋仔原文是 60）。
          if (titleSrc.parent === src.parent) {
            const gap = Math.round(src.y - (titleSrc.y + titleSrc.height));
            if (gap > 0) left.itemSpacing = Math.min(gap, 200);
          } else if (titleSrc.parent === src && graphic) {
            // 标题本来就在章节里（官方1.14）：间距 = 主图顶 − 标题底。
            const gap = Math.round(graphic.y - (titleSrc.y + titleSrc.height));
            if (gap > 0) left.itemSpacing = Math.min(gap, 200);
          }
          // 槽位名落在里面的 TEXT 上：渲染写标题就是用 setTextContent。
          const txt = t.findAll((x) => x.type === 'TEXT')[0];
          if (txt) txt.name = '#Name';
          // 标题块里的其它文本（编号之类）是原稿写死的序号，留着会让每一章
          // 都显示同一个数字，直接清掉。
          for (const other of t.findAll((x) => x.type === 'TEXT')) {
            if (other !== txt) other.remove();
          }
        }
        ` : ''}

        // 舞台：图区 + 气泡的共同父级（官方模板里叫 rec组）。不裁切，气泡可以
        // 比舞台大；舞台尺寸就是主图尺寸，渲染按它算标号位置。
        const stage = figma.createFrame();
        stage.name = '舞台';
        stage.resize(gw, gh);
        stage.fills = [];
        stage.clipsContent = false;
        left.appendChild(stage);

        const g = figma.createRectangle();
        g.name = '主图占位';
        g.resize(gw, gh);
        g.x = 0;
        g.y = 0;
        // 灰底 + 虚线：库里打开部件能一眼看出这是占位，不是一块空。
        g.fills = [{ type: 'SOLID', color: { r: 0.96, g: 0.96, b: 0.96 } }];
        g.strokes = [{ type: 'SOLID', color: { r: 0.75, g: 0.75, b: 0.75 } }];
        g.strokeWeight = 2;
        g.dashPattern = [12, 12];
        stage.appendChild(g);
        // 旧直接两列模板也保留气泡/隐藏母版，不复制原稿业务图。
        for (const child of graphic?.children || []) {
          if (child.name !== '气泡') continue;
          const bubble = child.clone();
          stage.appendChild(bubble);
          bubble.x = child.x;
          bubble.y = child.y;
        }

        // 主图占位文案：模板里居中那句「主图占位：待手动替换」。没有它，文档
        // 没配截图时左列就是一块纯灰，看不出是占位。有图时渲染会删掉它。
        try {
          await Promise.all(
            ['Regular', 'Bold'].map((style) =>
              figma.loadFontAsync({ family: 'Noto Sans SC', style }).catch(() => null)
            )
          );
          const hint = figma.createText();
          hint.name = '主图占位文案';
          hint.fontName = { family: 'Noto Sans SC', style: 'Bold' };
          hint.characters = '主图占位：待手动替换';
          hint.fontSize = 68;
          hint.fills = [{ type: 'SOLID', color: { r: 168 / 255, g: 168 / 255, b: 168 / 255 } }];
          hint.textAutoResize = 'NONE';
          hint.resize(920, 96);
          hint.textAlignHorizontal = 'CENTER';
          hint.textAlignVertical = 'CENTER';
          stage.appendChild(hint);
          hint.x = Math.round((gw - 920) / 2);
          hint.y = Math.round((gh - 96) / 2);
        } catch (e) {}

        if (column) {
          const col = figma.createFrame();
          col.name = 'Text';
          col.resize(colW, Math.max(column.height, 1));
          root.appendChild(col);
          // 复制布局与外观属性（说明栏靠它们维持排版）
          for (const key of ['layoutMode','itemSpacing','paddingLeft','paddingRight','paddingTop','paddingBottom','primaryAxisSizingMode','counterAxisSizingMode','cornerRadius','clipsContent']) {
            if (column[key] !== undefined && key in col) { try { col[key] = column[key]; } catch (e) {} }
          }
          try { col.fills = column.fills; } catch (e) {}
          try { col.strokes = column.strokes; } catch (e) {}
          // 空壳高度要归零再 HUG：直接切 HUG 会把克隆时的显式高度（1769）留成
          // 下限，章节跟着虚高一大截。先 FIXED 压到 1，再 HUG 让内容决定。
          if ('layoutSizingVertical' in col) {
            col.layoutSizingVertical = 'FIXED';
            col.resize(Math.max(colW, 1), 1);
            col.layoutSizingVertical = 'HUG';
          }
        }

        // 章节根：横向自动布局（左列 | 说明栏），高度 HUG——内容长了整章跟着长。
        root.layoutMode = 'HORIZONTAL';
        root.primaryAxisSizingMode = 'FIXED';
        root.counterAxisSizingMode = 'FIXED';
        root.itemSpacing = gap;
        root.paddingTop = 0;
        root.paddingBottom = 0;
        root.paddingLeft = 0;
        root.paddingRight = 0;
        root.primaryAxisAlignItems = 'MIN';
        root.counterAxisAlignItems = 'MIN';
        root.layoutSizingHorizontal = 'FIXED';
        root.layoutSizingVertical = 'HUG';
        root.resize(Math.max(gw + gap + (column ? colW : 0), 1), root.height);
        await Promise.all(['Regular', 'Bold'].map((style) => figma.loadFontAsync({ family: 'Noto Sans SC', style })));
        for (const text of root.findAll((n) => n.type === 'TEXT')) {
          const bold = typeof text.fontWeight === 'number' && text.fontWeight >= 600;
          text.fontName = { family: 'Noto Sans SC', style: bold ? 'Bold' : 'Regular' };
        }

        return serNode(root);
      `, 30000) as Record<string, unknown>;
      return mapNode(r);
    },

    async moveNode(nodeId, x, y) {      await run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) throw new Error('moveNode: node not found: ' + ${JSON.stringify(nodeId)});
        n.x = ${x};
        n.y = ${y};
        return null;
      `);
    },

    async setTextContent(nodeId, characters) {
      await run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n || n.type !== 'TEXT') throw new Error('setTextContent: TEXT node not found: ' + ${JSON.stringify(nodeId)});
        const len = n.characters.length || 1;
        const fonts = n.getRangeAllFontNames(0, len);
        for (const f of fonts) await figma.loadFontAsync(f);
        n.characters = ${JSON.stringify(characters)};
        return null;
      `, 15000);
    },

    async setMultipleTextContents(updates) {
      // Load each distinct font once, then write. Figma throttles repeated
      // loadFontAsync calls (~1s each after the first handful, even for an
      // already-loaded font), so loading per node pushed a 47-text batch past
      // the plugin's 30s execute cap; deduped, the same batch takes ~13ms.
      const r = await run(`
        ${TEXT_WEIGHT_FNS}
        const updates = ${JSON.stringify(updates)};
        const targets = [];
        const fonts = new Map();
        const families = new Set();
        for (const { nodeId, characters, bold, align, autoResize } of updates) {
          const n = await figma.getNodeByIdAsync(nodeId);
          if (!n || n.type !== 'TEXT') continue;
          const own = n.getRangeAllFontNames(0, n.characters.length || 1);
          const family = own[0] ? own[0].family : undefined;
          targets.push([n, characters, bold, family, align, autoResize]);
          for (const f of own) fonts.set(f.family + '\\u0000' + f.style, f);
          if (bold !== undefined && family) families.add(family);
        }
        for (const f of fonts.values()) await figma.loadFontAsync(f);
        const weights = families.size > 0 ? await resolveWeights(families, fonts) : new Map();
        const unavailable = new Set();
        let alignNormalized = 0;
        for (const [n, characters, bold, family, align, autoResize] of targets) {
          n.characters = characters;
          if (bold !== undefined) applyWeight(n, family, bold, weights, unavailable);
          // 段落样式跟文本一起写：单独一轮 setTextAlign 在真机上是 N 次往返。
          // 只有「模板给了别的对齐」才算归一化，本来是 LEFT 的不该刷告警。
          if (align && n.textAlignHorizontal && n.textAlignHorizontal !== align) {
            n.textAlignHorizontal = align;
            alignNormalized += 1;
          } else if (align && !n.textAlignHorizontal) {
            n.textAlignHorizontal = align;
          }
          if (autoResize && n.textAutoResize !== autoResize) {
            try { n.textAutoResize = autoResize; } catch (e) {}
          }
        }
        return { boldUnavailable: [...unavailable], alignNormalized };
      `, 30000) as { boldUnavailable?: string[]; alignNormalized?: number } | null;
      return {
        boldUnavailable: r?.boldUnavailable ?? [],
        alignNormalized: r?.alignNormalized ?? 0
      };
    },

    async setTextRangeFills(updates) {
      const r = await run(`
        const hex = (h) => {
          const n = parseInt(h.replace('#',''), 16);
          return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
        };
        const done = [];
        for (const { nodeId, ranges } of ${JSON.stringify(updates)}) {
          const n = await figma.getNodeByIdAsync(nodeId);
          if (!n || n.type !== 'TEXT') continue;
          const len = n.characters.length;
          for (const r of ranges) {
            const s = Math.max(0, Math.min(r.start, len));
            const e = Math.max(0, Math.min(r.end, len));
            if (e <= s) continue;
            n.setRangeFills(s, e, [{ type: 'SOLID', color: hex(r.color) }]);
          }
          done.push(nodeId);
        }
        return done;
      `, 20000) as string[] | null;
      return r ?? [];
    },

    async deleteNodes(nodeIds) {
      await run(`
        const ids = ${JSON.stringify(nodeIds)};
        for (const id of ids) {
          // 实例子层的 id 形如 \`I123;456\`：dynamic-page 下 getNodeByIdAsync 对它
          // 永远不返回，整个调用卡到连接超时（真机实测）。这类节点属于实例内部，
          // 本来也不该被单独删。
          if (id.includes(';')) continue;
          const n = await figma.getNodeByIdAsync(id);
          if (n) n.remove();
        }
        return null;
      `, 30000);
    },

        async exportNodeImage(nodeId, maxSide = 1568) {
      // 截图经常是「渲染跑完、插件连接刚抖了一下」：真机（2026-11-06）连续两次都是
      // `Unable to establish connection to Figma after 10 seconds`，但画布内容完全正常。
      // 这类是瞬时的（figma-console 自己重连有 10s 上限），重试一次基本就回来了。
      const r = await retryTransient(() =>
        run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) throw new Error('exportNodeImage: node not found: ' + ${JSON.stringify(nodeId)});
        const w = n.width || 1, h = n.height || 1;
        const scale = Math.min(1, ${maxSide} / Math.max(w, h));
        const bytes = await n.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: scale } });
        let bin = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        return { base64: btoa(bin), width: Math.round(w * scale), height: Math.round(h * scale) };
      `, 60000),
        { attempts: 3, delayMs: 3000 }
      ) as { base64: string; width: number; height: number } | null;
      if (!r) throw new Error('exportNodeImage: empty result');
      return r;
    },

    async reparentNode({ nodeId, newParentId, preserveAbsolutePosition }) {
      await run(`
        const node = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        const parent = await figma.getNodeByIdAsync(${JSON.stringify(newParentId)});
        if (!node || !parent) throw new Error('reparentNode: node or parent not found');
        ${preserveAbsolutePosition !== false ? `
          const bbox = node.absoluteBoundingBox;
          const absX = bbox ? bbox.x : node.x;
          const absY = bbox ? bbox.y : node.y;
          parent.appendChild(node);
          const pBbox = parent.absoluteBoundingBox;
          if (pBbox) { node.x = absX - pBbox.x; node.y = absY - pBbox.y; }
        ` : `parent.appendChild(node);`}
        return null;
      `, 15000);
    },

    async setImageFill({ nodeId, src }) {
      // src is a URL, data URI, or a local path (inlined as a data URI here).
      const fetchable = toFetchableImageSrc(src);
      await run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) throw new Error('setImageFill: node not found');
        const resp = await fetch(${JSON.stringify(fetchable)});
        const buf = await resp.arrayBuffer();
        const image = figma.createImage(new Uint8Array(buf));
        n.fills = [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: image.hash }];
        return null;
      `, 30000);
    },

    async rasterizeNodeToImageFill({ sourceNodeId, targetNodeId, scale = 1, crop }) {
      await run(`
        ${EXPORT_REGION_FN}
        const src = await figma.getNodeByIdAsync(${JSON.stringify(sourceNodeId)});
        let tgt = await figma.getNodeByIdAsync(${JSON.stringify(targetNodeId)});
        if (!src) throw new Error('rasterizeNodeToImageFill: source node not found: ' + ${JSON.stringify(sourceNodeId)});
        if (!tgt) throw new Error('rasterizeNodeToImageFill: target node not found: ' + ${JSON.stringify(targetNodeId)});
        // 组不接受 fills：往 GROUP 上写会抛 object is not extensible，这里先下沉到矩形。
        if (!('fills' in tgt) && 'findAll' in tgt) {
          const rects = tgt.findAll((n) => 'fills' in n && n.type === 'RECTANGLE');
          if (rects.length > 0) tgt = rects[0];
        }
        if (!('fills' in tgt)) {
          throw new Error(
            'rasterizeNodeToImageFill[setFills] target does not accept fills: ' +
            tgt.type + ' ' + tgt.id
          );
        }
        const { bytes } = await exportRegion(src, ${JSON.stringify(crop ?? null)}, ${scale});
        const image = figma.createImage(bytes);
        tgt.fills = [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: image.hash }];
        return null;
      `, 30000);
    },

    async fillFigurePlaceholder({ sourceNodeId, groupId, rectId, hintId, crop, scale = 1, maxWidth }) {
      const r = await run(`
        ${EXPORT_REGION_FN}
        const step = (name, e) => new Error('fillFigurePlaceholder[' + name + '] ' + ((e && e.message) || e));
        const src = await figma.getNodeByIdAsync(${JSON.stringify(sourceNodeId)});
        if (!src) throw new Error('fillFigurePlaceholder: source node not found: ' + ${JSON.stringify(sourceNodeId)});
        const group = await figma.getNodeByIdAsync(${JSON.stringify(groupId)});
        if (!group) throw new Error('fillFigurePlaceholder[getGroup] group not found: ' + ${JSON.stringify(groupId)});

        // 要写 fills 的节点必须真的接受 fills。GROUP 没有 fills —— 往组上赋
        // \`fills\` 时 Figma 抛的就是 \`TypeError: object is not extensible\`，
        // 而且同步/退化两条路都会死在同一处（真机 2026-11-03，create 正常）。
        // 所以这里不信任传入的 rectId：按名字找、再按类型兜底。
        const acceptsFills = (n) => !!n && 'fills' in n;
        let rect = null;
        try {
          const hinted = await figma.getNodeByIdAsync(${JSON.stringify(rectId)});
          if (acceptsFills(hinted)) rect = hinted;
        } catch (e) { /* 传进来的 id 不存在也继续按名字找 */ }
        if (!rect && 'findAll' in group) {
          const named = group.findAll((n) => n.name === ${JSON.stringify('配图占位')} && 'fills' in n);
          if (named.length > 0) rect = named[0];
        }
        if (!rect && 'findAll' in group) {
          const rects = group.findAll((n) => n.type === 'RECTANGLE' && 'fills' in n);
          if (rects.length > 0) rect = rects[0];
        }
        if (!rect) {
          throw new Error(
            'fillFigurePlaceholder[getRect] 组 ' + ${JSON.stringify(groupId)} +
            ' 里找不到可写 fills 的矩形（传入 rectId=' + ${JSON.stringify(rectId)} + '）'
          );
        }

        const softFails = [];
        const CROP = ${JSON.stringify(crop ?? null)};

        // 导出是唯一不可退让的一步，但「带裁剪导出失败」可以退成整图导出。
        let exported;
        try {
          exported = await exportRegion(src, CROP, ${scale});
        } catch (e) {
          if (!CROP) throw step('export', e);
          softFails.push('export.crop: ' + ((e && e.message) || e));
          exported = await exportRegion(src, null, ${scale});
        }
        const { bytes, width: srcW, height: srcH } = exported;
        const image = figma.createImage(bytes);
        const w = Math.max(1, Math.min(srcW, ${maxWidth}));
        const h = Math.max(1, Math.round(srcH * w / srcW));

        // **图必须落上**：这一步失败才算填图失败，且错误要带 step。
        try {
          rect.fills = [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: image.hash }];
        } catch (e) {
          throw new Error(
            'fillFigurePlaceholder[setFills] ' + ((e && e.message) || e) +
            ' | targetType=' + rect.type + ' id=' + rect.id + ' hasFills=' + ('fills' in rect)
          );
        }

        // 以下都是锦上添花：清虚线、改尺寸、居中、删占位文案。
        // 目标文档里的槽可能不在 auto-layout 父级下，\`layoutSizingHorizontal\`
        // 这类赋值会抛 \`TypeError: object is not extensible\`，以前它把整张图一起带走。
        const soft = async (name, fn) => { try { await fn(); } catch (e) { softFails.push(name + ': ' + ((e && e.message) || e)); } };

        await soft('strokes', () => { if ('strokes' in rect && rect.strokes.length > 0) rect.strokes = []; });
        await soft('rect.resize', () => { rect.resize(w, h); });
        await soft('group.sizing', () => {
          // 只有父级真是自动布局时才设 sizing，否则这个属性没有意义
          const parent = group.parent;
          const inAuto = parent && 'layoutMode' in parent && parent.layoutMode && parent.layoutMode !== 'NONE';
          if (inAuto && 'layoutSizingHorizontal' in group) group.layoutSizingHorizontal = 'FIXED';
        });
        await soft('group.resize', () => {
          if ((!group.layoutMode || group.layoutMode === 'NONE') && group.type !== 'GROUP') {
            group.resize(group.width, h);
          }
        });
        await soft('rect.center', () => {
          if (typeof rect.x === 'number' && (!group.layoutMode || group.layoutMode === 'NONE') && group.width > w) {
            rect.x = Math.round((group.width - w) / 2);
          }
        });
        ${hintId ? `
        await soft('hint.remove', async () => {
          const hint = await figma.getNodeByIdAsync(${JSON.stringify(hintId)});
          if (hint) hint.remove();
        });
        ` : ''}
        return { width: w, height: h, ...(softFails.length > 0 ? { softFails } : {}) };
      `, 30000) as { width: number; height: number; softFails?: string[] };
      return r;
    },

    async normalizeFigureSlot({ groupId, sourceGroupId, rectName = '配图占位', hintName = '配图占位文案', gap = 16 }) {
      const rows = (await run(
        figureNormalizeScript({
          groups: [sourceGroupId ? { groupId, sourceGroupId } : { groupId }],
          rectName,
          hintName,
          gap,
          minRectHeight: 0
        }),
        20000
      )) as Array<Record<string, unknown>>;
      const row = rows[0];
      if (!row || row['missing'] === true) {
        throw new Error(`normalizeFigureSlot: 配图槽 ${groupId} 里找不到「${rectName}」`);
      }
      return toFigureSlotGeometry(row);
    },

    async normalizeFigureSlots({ groups, rectName = '配图占位', hintName = '配图占位文案', gap = 16, minRectHeight = 0 }) {
      const rows = (await run(
        figureNormalizeScript({ groups, rectName, hintName, gap, minRectHeight }),
        40000
      )) as Array<Record<string, unknown>>;
      return rows.map((row) => ({
        groupId: String(row['groupId'] ?? ''),
        missing: row['missing'] === true,
        ...toFigureSlotGeometry(row)
      }));
    },

    async normalizeChapterLayout({ chapterId }) {
      const r = await run(`
        const root = await figma.getNodeByIdAsync(${JSON.stringify(chapterId)});
        if (!root) return { ok: false, reason: 'chapter not found' };
        const report = { ok: true, stretched: [], align: null, rootHeight: 0 };
        if (!('layoutMode' in root) || !root.layoutMode || root.layoutMode === 'NONE') return { ok: false, reason: 'chapter is not auto-layout' };
        // 横向章节：高度必须由内容决定；子级顶对齐，别让高的一栏把矮的拉长。
        if (root.layoutMode === 'HORIZONTAL') {
          try { root.counterAxisAlignItems = 'MIN'; } catch (e) {}
          try { root.counterAxisSizingMode = 'AUTO'; } catch (e) {}
          try { root.layoutSizingVertical = 'HUG'; } catch (e) {}
          report.align = 'MIN';
        }
        for (const child of root.children) {
          if (!('layoutMode' in child) || !child.layoutMode || child.layoutMode === 'NONE') continue;
          const before = child.height;
          try { child.layoutAlign = 'INHERIT'; } catch (e) {}
          try { child.layoutGrow = 0; } catch (e) {}
          try { child.primaryAxisSizingMode = 'AUTO'; } catch (e) {}
          try { child.layoutSizingVertical = 'HUG'; } catch (e) {}
          if (Math.abs((child.height ?? 0) - (root.height ?? 0)) <= 1) {
            report.stretched.push({ id: child.id, name: child.name, before, after: child.height });
          }
        }
        // 覆盖层（layoutPositioning = ABSOLUTE）不参与父级 auto-layout 的高度计算：
        // 燕云的说明栏是 sect 里绝对定位的一栏（1775 宽、x=625），簇变多后它长到
        // 4104，sect 却只按舞台的 1350 定高，整章 2183 把下面的内容裁掉。
        // 自底向上补：容器里有绝对定位子级时，把容器定到「所有子级的下沿」。
        const stack = [];
        const collect = (n) => {
          stack.push(n);
          if ('children' in n) for (const c of n.children) collect(c);
        };
        collect(root);
        for (let i = stack.length - 1; i >= 0; i--) {
          const n = stack[i];
          if (!('layoutMode' in n) || !n.layoutMode || n.layoutMode === 'NONE') continue;
          if (!('children' in n)) continue;
          if (!n.children.some((c) => c.layoutPositioning === 'ABSOLUTE')) continue;
          let needed = 0;
          for (const c of n.children) needed = Math.max(needed, c.y + c.height);
          needed = Math.ceil(needed + (n.paddingBottom ?? 0));
          if (needed <= n.height + 1) continue;
          const before = n.height;
          try { n.layoutSizingVertical = 'FIXED'; } catch (e) {}
          n.resize(n.width, needed);
          report.stretched.push({ id: n.id, name: n.name, before, after: needed });
        }
        report.rootHeight = root.height;
        return report;
      `, 20000) as Record<string, unknown>;
      return {
        ok: r['ok'] === true,
        ...(typeof r['reason'] === 'string' ? { reason: r['reason'] } : {}),
        align: (r['align'] as string | null) ?? null,
        rootHeight: typeof r['rootHeight'] === 'number' ? r['rootHeight'] : 0,
        stretched: Array.isArray(r['stretched']) ? (r['stretched'] as Array<Record<string, unknown>>) : []
      };
    },

    async growToFitChildren({ nodeId }) {
      const r = await run(`
        const n = await figma.getNodeByIdAsync(${JSON.stringify(nodeId)});
        if (!n) return { ok: false, reason: 'node not found' };
        if (!('children' in n)) return { ok: false, reason: 'no children' };
        // 自动布局要连 paddingBottom 一起算；普通 Frame（燕云顶部就是 NONE）只按子级下沿。
        const auto = 'layoutMode' in n && n.layoutMode && n.layoutMode !== 'NONE';
        let needed = 0;
        for (const c of n.children) needed = Math.max(needed, c.y + c.height);
        needed = Math.ceil(needed + (auto ? (n.paddingBottom ?? 0) : 0));
        const before = n.height;
        if (needed <= before + 1) return { ok: true, from: before, to: before };
        if (auto) { try { n.layoutSizingVertical = 'FIXED'; } catch (e) {} }
        n.resize(n.width, needed);
        return { ok: true, from: before, to: needed };
      `, 20000) as Record<string, unknown>;
      return {
        ok: r['ok'] === true,
        ...(typeof r['reason'] === 'string' ? { reason: r['reason'] } : {}),
        ...(typeof r['from'] === 'number' ? { from: r['from'] } : {}),
        ...(typeof r['to'] === 'number' ? { to: r['to'] } : {})
      };
    },

    async commitUndoCheckpoint(_label) {
      await run(`figma.commitUndo(); return null;`);
    },

    async triggerUndo(times) {
      for (let i = 0; i < times; i++) {
        await run(`figma.triggerUndo(); return null;`);
      }
    },

    async scanByTypes(rootId, types) {
      const r = await run(`
        ${SERIALIZE_NODE_FN}
        const types = ${JSON.stringify(types)};
        const root = await figma.getNodeByIdAsync(${JSON.stringify(rootId)});
        if (!root) return [];
        const result = [];
        async function walk(n) {
          if (types.includes(n.type)) result.push(await serNode(n));
          if ('children' in n) for (const c of n.children) await walk(c);
        }
        await walk(root);
        return result;
      `, 25000) as Array<Record<string, unknown>>;
      return (r ?? []).map(mapNode);
    },

    async readStampedTree(rootId, maxNodes = 20000) {
      const r = await run(`
        const root = await figma.getNodeByIdAsync(${JSON.stringify(rootId)});
        if (!root) return null;
        let page = root.parent;
        while (page && page.type !== 'PAGE') page = page.parent;
        const budget = ${maxNodes};
        const nodes = [];
        let truncated = false;
        const queue = [root];
        let head = 0;
        while (head < queue.length) {
          if (nodes.length >= budget) { truncated = true; break; }
          const n = queue[head++];
          let hash = null;
          if ('fills' in n && Array.isArray(n.fills)) {
            const f = n.fills.find((x) => x.type === 'IMAGE');
            if (f) hash = f.imageHash;
          }
          const descend = 'children' in n && n.type !== 'INSTANCE';
          // 实例不下降，但职能实例的正文 TEXT 在这一层：单独取一份。
          const instanceTexts = n.type === 'INSTANCE' && 'children' in n
            ? n.children
                .filter((c) => c.type === 'TEXT')
                .map((c) => ({ id: c.id, name: c.name, characters: c.characters }))
            : null;
          nodes.push({
            id: n.id,
            name: n.name,
            type: n.type,
            parentId: n.parent ? n.parent.id : null,
            childIds: descend ? n.children.map((c) => c.id) : [],
            characters: n.type === 'TEXT' ? n.characters : null,
            stamp: n.getSharedPluginData(${JSON.stringify(STAMP_NAMESPACE)}, ${JSON.stringify(STAMP_KEY)}) || null,
            imageHash: hash,
            width: 'width' in n ? n.width : null,
            instanceTexts
          });
          if (descend) for (const c of n.children) queue.push(c);
        }
        const strayScratchIds = page
          ? page.children.filter((c) => c.name === ${JSON.stringify(SCRATCH_ROOT_NAME)}).map((c) => c.id)
          : [];
        return { nodes, truncated, pageId: page ? page.id : null, strayScratchIds };
      `, 30000) as {
        nodes: Array<Record<string, unknown>>;
        truncated: boolean;
        pageId: string | null;
        strayScratchIds: string[];
      } | null;
      if (!r) throw new Error(`readStampedTree: node ${rootId} not found`);
      return {
        nodes: r.nodes.map((raw) => ({
          id: String(raw['id']),
          name: String(raw['name'] ?? ''),
          type: toNodeType(String(raw['type'] ?? '')),
          parentId: raw['parentId'] != null ? String(raw['parentId']) : undefined,
          childIds: Array.isArray(raw['childIds']) ? (raw['childIds'] as string[]) : [],
          characters: raw['characters'] != null ? String(raw['characters']) : undefined,
          stamp: raw['stamp'] != null ? String(raw['stamp']) : undefined,
          imageHash: (raw['imageHash'] as string | null | undefined) ?? null,
          width: typeof raw['width'] === 'number' ? (raw['width'] as number) : undefined,
          ...(Array.isArray(raw['instanceTexts'])
            ? {
                instanceTexts: (raw['instanceTexts'] as Array<Record<string, unknown>>).map((t) => ({
                  id: String(t['id']),
                  name: String(t['name'] ?? ''),
                  characters: String(t['characters'] ?? '')
                }))
              }
            : {})
        })),
        truncated: r.truncated,
        pageId: r.pageId ?? undefined,
        strayScratchIds: r.strayScratchIds ?? []
      };
    },

    async stampNodes(entries) {
      if (entries.length === 0) return;
      await run(`
        ${FIRST_IMAGE_HASH_FN}
        const entries = ${JSON.stringify(entries)};
        for (const e of entries) {
          const n = await figma.getNodeByIdAsync(e.nodeId);
          if (!n) continue;
          if (e.stamp === null) {
            n.setSharedPluginData(${JSON.stringify(STAMP_NAMESPACE)}, ${JSON.stringify(STAMP_KEY)}, '');
            continue;
          }
          const data = Object.assign({}, e.stamp);
          if (e.captureHash) {
            const h = firstImageHash(n);
            data.imageHash = h;
            if (!h) delete data.asset;
          }
          n.setSharedPluginData(${JSON.stringify(STAMP_NAMESPACE)}, ${JSON.stringify(STAMP_KEY)}, JSON.stringify(data));
        }
        return null;
      `, 30000);
    },

    async applyOps(ops) {
      if (ops.length === 0) return { applied: 0 };
      const r = await run(`
        ${TEXT_WEIGHT_FNS}
        const NS = ${JSON.stringify(STAMP_NAMESPACE)};
        const KEY = ${JSON.stringify(STAMP_KEY)};
        const ops = ${JSON.stringify(ops)};
        const fonts = new Map();
        const families = new Set();
        const familyOf = new Map();
        for (const op of ops) {
          if (op.op !== 'setText') continue;
          const n = await figma.getNodeByIdAsync(op.nodeId);
          if (!n || n.type !== 'TEXT') continue;
          const own = n.getRangeAllFontNames(0, n.characters.length || 1);
          for (const f of own) fonts.set(f.family + '\\u0000' + f.style, f);
          if (own[0]) familyOf.set(op.nodeId, own[0].family);
          if (op.bold !== undefined && own[0]) families.add(own[0].family);
        }
        for (const f of fonts.values()) await figma.loadFontAsync(f);
        const weights = families.size > 0 ? await resolveWeights(families, fonts) : new Map();
        const unavailable = new Set();

        let applied = 0;
        for (let i = 0; i < ops.length; i++) {
          const op = ops[i];
          try {
            const n = await figma.getNodeByIdAsync(op.nodeId);
            if (op.op === 'delete') {
              if (n) n.remove();
            } else if (!n) {
              return { applied, failedAt: i, reason: op.op + ': node not found: ' + op.nodeId };
            } else if (op.op === 'setText') {
              if (n.type !== 'TEXT') return { applied, failedAt: i, reason: 'setText: not a TEXT: ' + op.nodeId };
              n.characters = op.text;
              if (op.bold !== undefined) applyWeight(n, familyOf.get(op.nodeId), op.bold, weights, unavailable);
            } else if (op.op === 'stamp') {
              n.setSharedPluginData(NS, KEY, op.stamp === null ? '' : JSON.stringify(op.stamp));
            } else if (op.op === 'place') {
              const p = await figma.getNodeByIdAsync(op.parentId);
              if (!p || !('children' in p)) return { applied, failedAt: i, reason: 'place: parent not found: ' + op.parentId };
              if (n.parent === p) p.appendChild(n);
              const kids = p.children.filter((c) => c !== n);
              let idx = 0;
              if (op.afterId) {
                const a = kids.findIndex((c) => c.id === op.afterId);
                if (a < 0) return { applied, failedAt: i, reason: 'place: anchor not found: ' + op.afterId };
                idx = a + 1;
              }
              while (idx < kids.length && !kids[idx].getSharedPluginData(NS, KEY)) idx++;
              p.insertChild(idx, n);
            }
            applied++;
          } catch (e) {
            return { applied, failedAt: i, reason: String(e && e.message ? e.message : e) };
          }
        }
        return { applied, boldUnavailable: [...unavailable] };
      `, 30000) as { applied: number; failedAt?: number; reason?: string; boldUnavailable?: string[] };
      return r;
    }
  };
}

const FIRST_IMAGE_HASH_FN = `
function firstImageHash(n) {
  if ('fills' in n && Array.isArray(n.fills)) {
    const f = n.fills.find((x) => x.type === 'IMAGE');
    if (f) return f.imageHash;
  }
  if ('children' in n) {
    for (const c of n.children) {
      const h = firstImageHash(c);
      if (h) return h;
    }
  }
  return null;
}
`;
