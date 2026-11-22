/**
 * 表格块（`table`）：列映射 + 按 md 行数克隆/删除行（D10）。
 *
 * 行模板 = `decl.template` 指向的那一行；每行内的单元格按 `columns`
 * （列名 → 槽位名）定位。无数据时零写入（D9）。
 */

import type { FigmaBackend } from '../../figma-client.js';
import { SOFT_WARNING_CODES, type SoftWarning } from '../../ir.js';
import type { TableDecl } from '../../template/layout-schema.js';
import { findByName, firstTextChild } from './text.js';

/** 一行数据：列名 → 文本。 */
export type TableRow = Record<string, string>;

export async function fillTableRows(
  backend: FigmaBackend,
  parentId: string,
  blockId: string,
  decl: TableDecl,
  rows: TableRow[],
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

  const out: string[] = [];
  const parentFor = template.parentId ?? parentId;
  for (let i = 0; i < rows.length; i += 1) {
    const node =
      i === 0
        ? template
        : await backend.cloneNode({ sourceId: template.id, parentId: parentFor });
    for (const [column, slotName] of Object.entries(decl.columns)) {
      const value = rows[i]?.[column] ?? '';
      if (value.trim().length === 0) continue;
      const cell = await findByName(backend, node.id, slotName);
      const text = cell ? await firstTextChild(backend, cell.id) : undefined;
      if (!text) {
        warnings.push({
          code: SOFT_WARNING_CODES.W_TEMPLATE_LAYOUT_SLOT_MISSING,
          message: `块「${blockId}」第 ${i + 1} 行缺列槽位「${slotName}」`,
          context: blockId
        });
        continue;
      }
      await backend.setTextContent(text.id, value);
    }
    out.push(node.id);
  }

  // 模板自带多行时，把多余的行删掉：产物行数必须等于数据行数（D10）。
  const parent = await backend.getNodeInfo(parentFor);
  const siblings = parent.childIds?.length
    ? (await backend.getNodesInfo(parent.childIds)).filter(
        (n) => n.name === decl.template && n.id !== template.id && !out.includes(n.id)
      )
    : [];
  if (siblings.length > 0) await backend.deleteNodes(siblings.map((n) => n.id));

  return out;
}
