/**
 * 文本槽位写入的公共原语。
 *
 * 「块存在但数据为空」的处理是 D9：**零写入**，模板源文案原样保留。
 * 这条在 `writeText` / `pushText` 里是唯一实现点，所有块渲染器共用。
 */

import type { FigmaBackend, NodeInfo } from '../../figma-client.js';

export interface TextUpdate {
  nodeId: string;
  characters: string;
}

/** 空文本不写入（D9）。 */
export function pushText(
  updates: TextUpdate[],
  missing: string[],
  name: string,
  node: NodeInfo | undefined,
  text: string
): void {
  if (!node) {
    missing.push(name);
    return;
  }
  if (text.trim().length === 0) return;
  updates.push({ nodeId: node.id, characters: text });
}

export async function flushTexts(backend: FigmaBackend, updates: TextUpdate[]): Promise<void> {
  if (updates.length === 0) return;
  await backend.setMultipleTextContents(updates);
}

/** 按名字在子树里找一个节点（BFS，取第一个）。 */
export async function findByName(
  backend: FigmaBackend,
  rootId: string,
  name: string
): Promise<NodeInfo | undefined> {
  const root = await backend.getNodeInfo(rootId);
  const queue = [...(root.childIds ?? [])];
  while (queue.length > 0) {
    const id = queue.shift()!;
    const info = await backend.getNodeInfo(id);
    if (info.name === name) return info;
    if (info.childIds) queue.push(...info.childIds);
  }
  return undefined;
}

/** 取节点下的第一个 TEXT 子节点；节点本身是 TEXT 时返回自己。 */
export async function firstTextChild(
  backend: FigmaBackend,
  nodeId: string
): Promise<NodeInfo | undefined> {
  const info = await backend.getNodeInfo(nodeId);
  if (info.type === 'TEXT') return info;
  if (!info.childIds || info.childIds.length === 0) return undefined;
  const children = await backend.getNodesInfo(info.childIds);
  return children.find((c) => c.type === 'TEXT');
}

/**
 * 取节点下的最后一个 TEXT 子节点。
 *
 * 列表行模板常是「小标题 + 说明」两段：要写的是后面那段正文，
 * 不是小标题。单个 TEXT 的模板等价于 firstTextChild。
 */
export async function lastTextChild(
  backend: FigmaBackend,
  nodeId: string
): Promise<NodeInfo | undefined> {
  const info = await backend.getNodeInfo(nodeId);
  if (info.type === 'TEXT') return info;
  if (!info.childIds || info.childIds.length === 0) return undefined;
  const children = await backend.getNodesInfo(info.childIds);
  const texts = children.filter((c) => c.type === 'TEXT');
  return texts[texts.length - 1];
}
