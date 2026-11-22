/**
 * 编译期结构声明草案：能力等价声明 + 顶部结构外块识别 + gap。
 *
 * Spec: openspec/changes/declare-template-structure/specs/template-structure-declaration/spec.md
 */

import { describe, it, expect } from 'vitest';
import { draftLayout, type DraftNode } from '../../src/v2/compile/layout-draft.js';
import { buildTemplatePack } from '../../src/v2/compile/backfill.js';
import { DEFAULT_CAPABILITIES } from '../../src/v2/template/schema.js';
import { validateLayout } from '../../src/v2/template/layout-schema.js';
import { TOP_SLOTS } from '../../src/v2/template-slots.js';

function topNodes(): DraftNode[] {
  return [
    { id: '1', name: '顶部', type: 'FRAME' },
    { id: '2', name: TOP_SLOTS.docTitle, type: 'TEXT', parentId: '1' },
    { id: '3', name: TOP_SLOTS.owner, type: 'TEXT', parentId: '1' },
    { id: '4', name: TOP_SLOTS.group, type: 'TEXT', parentId: '1' },
    { id: '5', name: TOP_SLOTS.ticketLink, type: 'TEXT', parentId: '1' },
    { id: '6', name: TOP_SLOTS.lastUpdate, type: 'TEXT', parentId: '1' },
    { id: '7', name: TOP_SLOTS.overviewBackground, type: 'FRAME', parentId: '1' },
    { id: '8', name: TOP_SLOTS.overviewCore, type: 'FRAME', parentId: '1' },
    { id: '9', name: '修订记录', type: 'FRAME', parentId: '1' },
    { id: '10', name: '修订日期', type: 'TEXT', parentId: '9' },
    { id: '11', name: '修订人', type: 'TEXT', parentId: '9' },
    { id: '12', name: '修订内容', type: 'TEXT', parentId: '9' },
    { id: '13', name: '修订原因', type: 'TEXT', parentId: '9' },
    { id: '14', name: '需求概述', type: 'FRAME', parentId: '1' },
    { id: '15', name: '审核情况', type: 'FRAME', parentId: '1' },
    { id: '16', name: '审核人', type: 'TEXT', parentId: '15' },
    { id: '17', name: 'UI', type: 'TEXT', parentId: '15' }
  ];
}

describe('draftLayout', () => {
  it('没有部件节点：只有能力等价声明，全部 draft', () => {
    const { layout, gaps } = draftLayout({ caps: DEFAULT_CAPABILITIES });
    expect(gaps).toEqual([]);
    expect(layout.blocks.map((b) => b.id)).toEqual([
      'top-header',
      'top-overview',
      'chapter',
      'cluster'
    ]);
    expect(layout.blocks.every((b) => b.draft === true)).toBe(true);
    expect(validateLayout(layout).ok).toBe(true);
  });

  it('识别顶部四块：修订表 / 需求概述 / 审核槽位 / 跟进人 gap', () => {
    const { layout, gaps } = draftLayout({
      caps: DEFAULT_CAPABILITIES,
      topNodes: topNodes()
    });
    const ids = layout.blocks.map((b) => b.id);
    expect(ids).toContain('top-revisions');
    expect(ids).toContain('top-overview-notes');
    expect(ids).toContain('top-review');

    const revisions = layout.blocks.find((b) => b.id === 'top-revisions')!;
    expect(revisions.table).toEqual({
      template: '修订记录',
      columns: { 修订日期: '修订日期', 修订人: '修订人', 修订内容: '修订内容', 修订原因: '修订原因' }
    });
    const notes = layout.blocks.find((b) => b.id === 'top-overview-notes')!;
    expect(notes.list).toEqual({ template: '需求概述', source: 'overview' });
    const review = layout.blocks.find((b) => b.id === 'top-review')!;
    expect(review.slots?.['审核人']).toEqual({
      kind: 'text',
      name: '审核人',
      source: 'review.审核人'
    });
    expect(review.slots?.['UI']).toEqual({ kind: 'text', name: 'UI', source: 'review.UI' });

    expect(gaps.map((g) => g.what).join('\n')).not.toContain('修订记录');
    expect(validateLayout(layout).ok).toBe(true);
  });

  it('修订记录缺列 → gap 且不生成表格块', () => {
    const nodes = topNodes().filter((n) => n.name !== '修订原因');
    const { layout, gaps } = draftLayout({ caps: DEFAULT_CAPABILITIES, topNodes: nodes });
    expect(layout.blocks.map((b) => b.id)).not.toContain('top-revisions');
    expect(gaps.map((g) => g.what).join('\n')).toContain('修订原因');
  });

  it('跟进人块生成 owner 来源的槽位', () => {
    const nodes: DraftNode[] = [
      ...topNodes(),
      {
        id: '20',
        name: '跟进人',
        type: 'FRAME',
        parentId: '1',
        characters: undefined
      },
      { id: '21', name: '策划', type: 'TEXT', parentId: '20' },
      { id: '22', name: '程序', type: 'TEXT', parentId: '20' }
    ];
    const { layout, gaps } = draftLayout({ caps: DEFAULT_CAPABILITIES, topNodes: nodes });
    const followers = layout.blocks.find((b) => b.id === 'top-followers');
    expect(followers).toBeDefined();
    expect(followers!.slots!.策划).toEqual({
      kind: 'text',
      name: '策划',
      source: 'owner.策划'
    });
    expect(followers!.slots!.程序!.source).toBe('owner.程序');
    expect(gaps.map((g) => g.what).join('\n')).not.toContain('跟进人');
    expect(validateLayout(layout).ok).toBe(true);
  });

  it('「跟进人员名单」不会被误认成跟进人块', () => {
    const nodes: DraftNode[] = [
      ...topNodes(),
      { id: '30', name: '跟进人员名单', type: 'FRAME', parentId: '1' }
    ];
    const { layout } = draftLayout({ caps: DEFAULT_CAPABILITIES, topNodes: nodes });
    expect(layout.blocks.map((b) => b.id)).not.toContain('top-followers');
  });

  it('声明槽位在部件里不存在 → gap', () => {
    const nodes = topNodes().filter((n) => n.name !== TOP_SLOTS.group);
    const { gaps } = draftLayout({ caps: DEFAULT_CAPABILITIES, topNodes: nodes });
    expect(gaps.map((g) => g.what).join('\n')).toContain(TOP_SLOTS.group);
  });
});

describe('buildTemplatePack + layout', () => {
  it('带声明时升到 schema_version 2，不带时保持 1', () => {
    const withLayout = buildTemplatePack({
      project: 'p',
      components: { top: 'k1', chapter: 'k2', cluster: 'k3' },
      capabilities: DEFAULT_CAPABILITIES,
      layout: draftLayout({ caps: DEFAULT_CAPABILITIES }).layout
    });
    expect(withLayout.schema_version).toBe(2);
    expect(withLayout.layout?.blocks).toHaveLength(4);

    const plain = buildTemplatePack({
      project: 'p',
      components: { top: 'k1', chapter: 'k2', cluster: 'k3' },
      capabilities: DEFAULT_CAPABILITIES
    });
    expect(plain.schema_version).toBe(1);
    expect(plain.layout).toBeUndefined();
  });
});
