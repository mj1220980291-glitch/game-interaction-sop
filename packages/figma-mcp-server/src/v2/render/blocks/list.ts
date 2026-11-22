/**
 * 列表块（`list`）：按行模板克隆 + 顺序写。
 *
 * 数据来源见 `ListDecl.source`（overview / bullets / revisions）。行数 = 数据行数（D10）。
 * 无数据时零写入（D9）：不克隆、不清空，模板行原样保留。
 */

import type { FigmaBackend } from '../../figma-client.js';
import { SOFT_WARNING_CODES, type SoftWarning } from '../../ir.js';
import type { ListDecl } from '../../template/layout-schema.js';
import { findByName, lastTextChild } from './text.js';

export async function fillListRows(
  backend: FigmaBackend,
  parentId: string,
  blockId: string,
  decl: ListDecl,
  rows: string[],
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
    // 行模板若带小标题，正文在最后一段 TEXT 里。
    const text = await lastTextChild(backend, node.id);
    if (text) await backend.setTextContent(text.id, rows[i]!);
    out.push(node.id);
  }
  return out;
}
