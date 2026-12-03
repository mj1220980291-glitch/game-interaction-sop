/**
 * `@职能` 文本上色（`roleAnnotation: 'inline-suffix'` 的模板专用）。
 *
 * 蛋仔这类模板没有「职能标记」组件位，职能以 `@GUI` `@程序` 跟在条目句尾，
 * 原稿里这些 token 是带色的。渲染把 md 整行写进同一个 TEXT 节点，写 characters
 * 会把字符样式冲掉，所以写完再按区间补色。
 *
 * 为什么单独一个文件：`render.ts`（旧单件模板）与 `render/parts`（声明化多部件）
 * 是两条渲染路径，上色逻辑必须共用一份，否则一边有色一边没色。
 */

import type { FigmaBackend, NodeInfo } from './figma-client.js';
import { ROLE_COLORS } from './template-map.js';

/** 职能标记 token：`@GUI` `@程序` … 与 `ROLE_COLORS` 的键一致。 */
const ROLE_TOKEN_RE = new RegExp(`(?:${Object.keys(ROLE_COLORS).join('|')})`, 'g');

/** 文本里 `@职能` 的区间与颜色。 */
export function roleColorRanges(
  text: string
): Array<{ start: number; end: number; color: string }> {
  const out: Array<{ start: number; end: number; color: string }> = [];
  for (const m of text.matchAll(ROLE_TOKEN_RE)) {
    const color = ROLE_COLORS[m[0]];
    if (!color || m.index === undefined) continue;
    out.push({ start: m.index, end: m.index + m[0].length, color });
  }
  return out;
}

/**
 * 给簇里每条正文补上 `@职能` 的颜色。
 *
 * `nodes` 可由调用方传入手头已有的扫描结果——声明化多部件路径本来就为了版面
 * 清单扫过一次簇子树，再扫一遍等于把 RPC 翻倍。
 */
export async function paintRoleTokens(
  backend: FigmaBackend,
  clusterId: string,
  nodes?: NodeInfo[]
): Promise<void> {
  if (typeof backend.setTextRangeFills !== 'function') return;
  const list = nodes ?? (await backend.scanSubtree(clusterId, 400)).nodes;
  const updates: Array<{ nodeId: string; ranges: ReturnType<typeof roleColorRanges> }> = [];
  for (const n of list) {
    if (n.type !== 'TEXT' || !n.characters) continue;
    const ranges = roleColorRanges(n.characters);
    if (ranges.length > 0) updates.push({ nodeId: n.id, ranges });
  }
  if (updates.length > 0) await backend.setTextRangeFills(updates);
}
