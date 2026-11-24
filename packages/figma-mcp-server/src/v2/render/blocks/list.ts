/**
 * 列表块（`list`）：按行模板克隆 + 顺序写。
 *
 * 数据来源见 `ListDecl.source`（overview / bullets / revisions）。行数 = 数据行数（D10）。
 * 无数据时零写入（D9）：不克隆、不清空，模板行原样保留。
 *
 * 行槽位是「与模板同名、同父级」的所有兄弟行：先用现成的，不够再克隆，多出来的删掉。
 * 行模板常是「小标题 + 说明」两段（燕云 `Frame 2265`、官方概览两框），有标题数据时
 * 第一段 TEXT 写小标题，最后一段写正文。
 */

import type { FigmaBackend } from '../../figma-client.js';
import { SOFT_WARNING_CODES, type SoftWarning } from '../../ir.js';
import type { ListDecl } from '../../template/layout-schema.js';
import { findByName } from './text.js';

export interface ListRow {
  /** 行内小标题；模板行只有一个 TEXT 时忽略。 */
  title?: string;
  body: string;
}

export async function fillListRows(
  backend: FigmaBackend,
  parentId: string,
  blockId: string,
  decl: ListDecl,
  rows: ListRow[],
  warnings: SoftWarning[]
): Promise<string[]> {
  if (rows.length === 0) return [];

  const template = await findByName(backend, parentId, decl.template);
  if (!template) {
    warnings.push({
      code: SOFT_WARNING_CODES.W_TEMPLATE_LAYOUT_SLOT_MISSING,
      message: `块「${blockId}」的行模板「${decl.template}」在部件里不存在，${rows.length} 行未写入`,
      context: blockId
    });
    return [];
  }

  const parentFor = template.parentId ?? parentId;
  // 文档顺序即视觉顺序：scanSubtree 的 BFS 结果按子级顺序给出。
  const { nodes } = await backend.scanSubtree(parentFor, 5000);
  // 行槽位按「结构签名」认：模板行的子级**类型**序列。模板库里的行常是
  // `Frame 2265 / Frame 2266 / Frame 2267`，而行内 TEXT 的图层名就是占位文案本身
  // （三个行的占位文字长度还不一样），所以只能比类型，不能比名字。同形兄弟才算同一批，
  // 块标题这类外形不同的兄弟不会误伤；行模板本身没有子级时退回按名字认。
  const kids = (id: string): string[] =>
    nodes.filter((n) => n.parentId === id).map((n) => n.type);
  const templateKids = kids(template.id);
  const slots = nodes.filter(
    (n) =>
      n.parentId === parentFor &&
      (templateKids.length > 0 ? kids(n.id).join('|') === templateKids.join('|') : n.name === decl.template)
  );

  const out: string[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const node =
      slots[i] ??
      (await backend.cloneNode({ sourceId: template.id, parentId: parentFor }));
    const info = await backend.getNodeInfo(node.id);
    const texts =
      info.type === 'TEXT'
        ? [info]
        : (await backend.getNodesInfo(info.childIds ?? [])).filter((c) => c.type === 'TEXT');
    const row = rows[i]!;
    const titleNode = row.title && texts.length >= 2 ? texts[0] : undefined;
    const bodyNode = texts[texts.length - 1];
    if (titleNode) await backend.setTextContent(titleNode.id, row.title!);
    if (bodyNode) await backend.setTextContent(bodyNode.id, row.body);
    out.push(node.id);
  }

  const surplus = slots.slice(rows.length).map((n) => n.id);
  if (surplus.length > 0) await backend.deleteNodes(surplus);
  return out;
}
