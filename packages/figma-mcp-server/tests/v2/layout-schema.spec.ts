/**
 * 结构声明的 schema 校验。
 *
 * Spec: openspec/changes/declare-template-structure/specs/template-structure-declaration/spec.md
 */

import { describe, it, expect } from 'vitest';
import { DEFAULT_CAPABILITIES } from '../../src/v2/template/schema.js';
import { generateLayout } from '../../src/v2/template/default-layout.js';
import {
  LAYOUT_ERROR_CODES,
  validateLayout,
  type BlockDecl,
  type LayoutDecl
} from '../../src/v2/template/layout-schema.js';

function base(): LayoutDecl {
  return generateLayout(DEFAULT_CAPABILITIES);
}

function codesOf(layout: LayoutDecl): string[] {
  return validateLayout(layout).errors.map((e) => e.code);
}

describe('validateLayout', () => {
  it('生成的等价声明合法', () => {
    expect(validateLayout(base())).toEqual({ ok: true, errors: [] });
  });

  it('blocks 为空 → EMPTY_BLOCK', () => {
    expect(codesOf({ schemaVersion: 1, blocks: [] })).toContain(
      LAYOUT_ERROR_CODES.EMPTY_BLOCK
    );
  });

  it('block id 重复 → DUPLICATE_ID', () => {
    const layout = base();
    layout.blocks.push({ ...layout.blocks[0] });
    expect(codesOf(layout)).toContain(LAYOUT_ERROR_CODES.DUPLICATE_ID);
  });

  it('未知 part → UNKNOWN_ENUM', () => {
    const layout = base();
    layout.blocks[0] = { ...layout.blocks[0], part: 'sidebar' as BlockDecl['part'] };
    expect(codesOf(layout)).toContain(LAYOUT_ERROR_CODES.UNKNOWN_ENUM);
  });

  it('块没有任何内容 → EMPTY_BLOCK', () => {
    const layout = base();
    layout.blocks.push({ id: 'ghost', part: 'top', repeat: 'none' });
    expect(codesOf(layout)).toContain(LAYOUT_ERROR_CODES.EMPTY_BLOCK);
  });

  it('槽位同时给 name 与 nodeId → SLOT_ANCHOR', () => {
    const layout = base();
    layout.blocks[0].slots!.title = {
      kind: 'text',
      name: '标题',
      nodeId: '1:1',
      source: 'header.title'
    };
    expect(codesOf(layout)).toContain(LAYOUT_ERROR_CODES.SLOT_ANCHOR);
  });

  it('槽位 source 为空 → SLOT_ANCHOR', () => {
    const layout = base();
    layout.blocks[0].slots!.title = { kind: 'text', name: '标题', source: ' ' };
    expect(codesOf(layout)).toContain(LAYOUT_ERROR_CODES.SLOT_ANCHOR);
  });

  it('两个 block 声明同一节点 → SLOT_CONFLICT', () => {
    const layout = base();
    layout.blocks.push({
      id: 'top-review',
      part: 'top',
      repeat: 'none',
      slots: { reviewer: { kind: 'text', name: '设计师名称', source: 'review.reviewer' } }
    });
    const errors = validateLayout(layout).errors;
    expect(errors.map((e) => e.code)).toContain(LAYOUT_ERROR_CODES.SLOT_CONFLICT);
    expect(errors.find((e) => e.code === LAYOUT_ERROR_CODES.SLOT_CONFLICT)?.blockId).toBe(
      'top-review'
    );
  });

  it('复用同一部件但槽位不重叠 → 合法', () => {
    const layout = base();
    layout.blocks.push({
      id: 'top-review',
      part: 'top',
      repeat: 'none',
      slots: { reviewer: { kind: 'text', name: '审核人', source: 'review.reviewer' } }
    });
    expect(validateLayout(layout).ok).toBe(true);
  });

  it('numbering 出现在非簇循环块 → NUMBERING', () => {
    const layout = base();
    layout.blocks[0] = { ...layout.blocks[0], numbering: 'per-section' };
    expect(codesOf(layout)).toContain(LAYOUT_ERROR_CODES.NUMBERING);
  });

  it('簇块 numbering = per-section → 合法', () => {
    const layout = base();
    const cluster = layout.blocks.find((b) => b.id === 'cluster')!;
    cluster.numbering = 'per-section';
    expect(validateLayout(layout).ok).toBe(true);
  });

  it('table 缺 template / 空 columns → ROW_TEMPLATE', () => {
    const layout = base();
    layout.blocks.push({
      id: 'top-revisions',
      part: 'top',
      repeat: 'none',
      table: { template: '', columns: {} }
    });
    const codes = codesOf(layout);
    expect(codes.filter((c) => c === LAYOUT_ERROR_CODES.ROW_TEMPLATE)).toHaveLength(2);
  });

  it('roles component 缺 labelSlot → ROLES', () => {
    const layout = base();
    const cluster = layout.blocks.find((b) => b.id === 'cluster')!;
    cluster.roles = { mode: 'component' };
    expect(codesOf(layout)).toContain(LAYOUT_ERROR_CODES.ROLES);
  });

  it('badge container 缺 container → BADGE', () => {
    const layout = base();
    const cluster = layout.blocks.find((b) => b.id === 'cluster')!;
    cluster.badge = { mode: 'container' };
    expect(codesOf(layout)).toContain(LAYOUT_ERROR_CODES.BADGE);
  });

  it('badge instance 缺 labelSlot → BADGE', () => {
    const layout = base();
    const cluster = layout.blocks.find((b) => b.id === 'cluster')!;
    cluster.badge = { mode: 'instance' };
    expect(codesOf(layout)).toContain(LAYOUT_ERROR_CODES.BADGE);
  });
});
