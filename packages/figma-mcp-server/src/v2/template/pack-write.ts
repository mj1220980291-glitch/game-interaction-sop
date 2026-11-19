/**
 * 把结构声明写回模板包文件。
 *
 * 只改 `schema_version` 与 `layout` 两个键，其余字段原样保留——模板包里
 * 有几何、anchors、docBackground 这些手工维护的内容，重写整份会丢注释外的
 * 未知字段（以及未来新增的字段）。
 *
 * Spec: openspec/changes/declare-template-structure/specs/template-structure-declaration/spec.md
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { parseTemplatePack, type TemplatePack } from './schema.js';
import { validateLayout, type BlockDecl, type LayoutDecl } from './layout-schema.js';

export interface LayoutWriteResult {
  path: string;
  pack: TemplatePack;
}

export const LAYOUT_WRITE_CODES = {
  INVALID: 'V2_E_TEMPLATE_LAYOUT_INVALID',
  FILE: 'V2_E_TEMPLATE_PACK_WRITE'
} as const;

function fail(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

/** 读取 pack 文件原始 JSON（保留未知字段）；坏文件直接报错，不覆盖。 */
export function readRawPack(path: string): Record<string, unknown> {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    throw fail(LAYOUT_WRITE_CODES.FILE, `读不了模板包 ${path}：${(e as Error).message}`);
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw fail(LAYOUT_WRITE_CODES.FILE, `模板包 ${path} 不是 JSON 对象`);
  }
  return raw as Record<string, unknown>;
}

/** 写回 `layout` 并升级 `schema_version`，返回解析后的 pack。 */
export function writeLayoutToPackFile(path: string, layout: LayoutDecl): LayoutWriteResult {
  const validation = validateLayout(layout);
  if (!validation.ok) {
    const first = validation.errors[0];
    // 保留具体错误码（SLOT_CONFLICT / SLOT_ANCHOR…），调用方要能据此定位。
    throw fail(
      first?.code ?? LAYOUT_WRITE_CODES.INVALID,
      first ? `${first.code} ${first.message}` : '结构声明校验失败'
    );
  }

  const raw = readRawPack(path);
  const next = { ...raw, schema_version: 2, layout };
  const parsed = parseTemplatePack(next);
  if (!parsed.ok) {
    throw fail(LAYOUT_WRITE_CODES.INVALID, parsed.errors?.join('；') ?? '模板包校验失败');
  }

  try {
    writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  } catch (e) {
    throw fail(LAYOUT_WRITE_CODES.FILE, `写不了模板包 ${path}：${(e as Error).message}`);
  }
  return { path, pack: parsed.pack };
}

/** 去掉这些块的 `draft` 标记（确认动作）。 */
export function clearDraft(blocks: BlockDecl[], ids: Iterable<string>): void {
  const accept = new Set(ids);
  for (const block of blocks) {
    if (!accept.has(block.id)) continue;
    delete block.draft;
  }
}

/** 结构差异：给工具返回值用，不写文件。 */
export interface LayoutDiffEntry {
  action: 'accept' | 'setSlot' | 'removeSlot' | 'setPart' | 'removeBlock' | 'addBlock';
  blockId: string;
  slotId?: string;
}

export function pickLayoutOrFail(pack: TemplatePack): LayoutDecl {
  if (!pack.layout) {
    throw fail(
      LAYOUT_WRITE_CODES.INVALID,
      '模板包没有 layout.blocks——先跑 figma_compile_template(phase=verify) 生成草案'
    );
  }
  return structuredClone(pack.layout);
}
