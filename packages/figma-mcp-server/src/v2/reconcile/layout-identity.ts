/**
 * 对账标识：`blockId/slotId + 行序`。
 *
 * 形式：`cluster/bullet#2`、`chapter/name#0`。行序从 0 开始，省略表示「该槽位唯一」。
 *
 * 老文档（老 stamp）没有标识，只有名字路径；`normalizeLegacyIdentity` 负责把
 * 已知槽位名映射回声明槽位，映射不到时返回 `undefined`（调用方回落到文本比对）。
 *
 * Spec: openspec/changes/declare-template-structure/specs/render-reconcile/spec.md
 */

import { CLUSTER_SLOTS, TOP_SLOTS, isRoleFrame } from '../template-slots.js';
import { SOFT_WARNING_CODES, type SoftWarning } from '../ir.js';

export interface LayoutIdentity {
  blockId: string;
  slotId: string;
  /** 行序（重复块内的第几行）；单块槽位省略。 */
  row?: number;
}

export function formatIdentity(
  blockId: string,
  slotId: string,
  row?: number
): string {
  return row === undefined ? `${blockId}/${slotId}` : `${blockId}/${slotId}#${row}`;
}

export function parseIdentity(value?: string): LayoutIdentity | undefined {
  if (!value) return undefined;
  const m = /^([^/#]+)\/([^#]+)(?:#(\d+))?$/.exec(value);
  if (!m) return undefined;
  const row = m[3] === undefined ? undefined : Number.parseInt(m[3], 10);
  return {
    blockId: m[1]!,
    slotId: m[2]!,
    ...(row === undefined ? {} : { row })
  };
}

/** 同一 block 同一槽位才算同域（行序不参与）。任一侧缺标识 → 视为可配对。 */
export function sameScope(a?: LayoutIdentity, b?: LayoutIdentity): boolean {
  if (!a || !b) return true;
  return a.blockId === b.blockId && a.slotId === b.slotId;
}

/** 已知槽位名 → 声明槽位 id（老 stamp 的名字路径归一化表）。 */
const LEGACY_SLOT_IDS: ReadonlyArray<{ match: (name: string) => boolean; slotId: string }> = [
  { match: (n) => n === CLUSTER_SLOTS.bullet, slotId: 'bullet' },
  { match: (n) => n === CLUSTER_SLOTS.figure, slotId: 'figure' },
  { match: (n) => n === CLUSTER_SLOTS.figureRect, slotId: 'figureRect' },
  { match: (n) => n === CLUSTER_SLOTS.figureHint, slotId: 'figureHint' },
  { match: (n) => n === CLUSTER_SLOTS.number, slotId: 'number' },
  { match: (n) => n === CLUSTER_SLOTS.title, slotId: 'title' },
  { match: (n) => n === CLUSTER_SLOTS.groupSlot, slotId: 'group' },
  { match: (n) => isRoleFrame(n), slotId: 'roles' },
  { match: (n) => n === TOP_SLOTS.docTitle, slotId: 'title' }
];

/**
 * 老名字路径 → 标识。只认已知槽位名，认不出返回 `undefined`。
 *
 * 名字路径形如 `章节名 / 簇标题 / 正文/规则`；比对时只看最后一段槽位名。
 */
export function normalizeLegacyIdentity(
  namePath: string,
  blockId = 'cluster'
): LayoutIdentity | undefined {
  if (!namePath) return undefined;
  // 名字路径用 " / " 分隔；槽位名自己可能带斜杠（`正文/规则`），不能按 '/' 切。
  const last = namePath.split(' / ').pop()?.trim() ?? namePath.trim();
  const hit = LEGACY_SLOT_IDS.find((e) => e.match(last));
  return hit ? { blockId, slotId: hit.slotId } : undefined;
}

/**
 * 同一容器内出现重复标识 → 无法唯一定位，记一条 `IDENTITY_AMBIGUOUS` 并保留。
 * 返回重复的标识串。
 */
export function detectAmbiguousIdentities(
  values: Array<string | undefined>,
  warnings?: SoftWarning[],
  context?: string
): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const v of values) {
    if (!v) continue;
    if (seen.has(v)) dup.add(v);
    seen.add(v);
  }
  const out = [...dup];
  if (warnings && out.length > 0) {
    warnings.push({
      code: SOFT_WARNING_CODES.W_TEMPLATE_LAYOUT_IDENTITY_AMBIGUOUS,
      message: `同一容器里出现重复标识：${out.join(' / ')}——按出现顺序取第一个，其余保留`,
      ...(context ? { context } : {})
    });
  }
  return out;
}
