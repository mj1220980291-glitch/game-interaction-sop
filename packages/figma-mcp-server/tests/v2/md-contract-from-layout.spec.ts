/**
 * 契约文案由结构声明生成：槽位名 / 有无总览 / 有无配图都跟着声明走。
 *
 * Spec: openspec/changes/declare-template-structure/specs/template-contract/spec.md
 */

import { describe, it, expect } from 'vitest';
import { parseTemplatePack, DEFAULT_CAPABILITIES } from '../../src/v2/template/schema.js';
import { generateLayout } from '../../src/v2/template/default-layout.js';
import { buildMdContract } from '../../src/v2/compile/md-contract.js';
import { checkCapabilityContract } from '../../src/v2/capability-contract.js';
import { SOFT_WARNING_CODES } from '../../src/v2/ir.js';
import type { LayoutDecl } from '../../src/v2/template/layout-schema.js';

function packWith(layout: LayoutDecl) {
  const parsed = parseTemplatePack({
    schema_version: 2,
    project: '契约项目',
    components: { top: 'k-top', chapter: 'k-chapter', cluster: 'k-cluster', footer: null },
    capabilities: { ...DEFAULT_CAPABILITIES },
    layout
  });
  if (!parsed.ok) throw new Error(parsed.errors.join('; '));
  return parsed.pack;
}

function baseLayout(): LayoutDecl {
  return structuredClone(generateLayout(DEFAULT_CAPABILITIES));
}

describe('buildMdContract 由声明生成', () => {
  it('章节标题槽位名跟声明走', () => {
    const layout = baseLayout();
    layout.blocks.find((b) => b.id === 'chapter')!.slots!.sectionTitle = {
      kind: 'text',
      name: '界面名称',
      source: 'section.name'
    };
    const md = buildMdContract(packWith(layout)).content;
    expect(md).toContain('章节标题写入模板的 `界面名称`');
    expect(md).not.toContain('`#Name`');
  });

  it('顶部槽位删掉后不再出现在「顶部包含」里', () => {
    const layout = baseLayout();
    delete layout.blocks.find((b) => b.id === 'top-header')!.slots!.group;
    const md = buildMdContract(packWith(layout)).content;
    expect(md).toContain('顶部包含：文档标题 / 设计师名称 / 易协作单号链接 / 更新时间。');
  });

  it('删掉总览块 → 契约说没有总览，并进禁写清单', () => {
    const layout = baseLayout();
    layout.blocks = layout.blocks.filter((b) => b.id !== 'top-overview');
    const md = buildMdContract(packWith(layout)).content;
    expect(md).toContain('不写总览（模板没有总览区）。');
    expect(md).toContain('不要写 `## 设计总览`');
    expect(md).not.toContain('### 功能背景');
  });

  it('删掉配图槽 → 契约说不要写配图', () => {
    const layout = baseLayout();
    const cluster = layout.blocks.find((b) => b.id === 'cluster')!;
    for (const key of ['figure', 'figureRect', 'figureHint']) delete cluster.slots![key];
    const md = buildMdContract(packWith(layout)).content;
    expect(md).not.toContain('- 配图：<说明>');
  });

  it('无声明 pack 仍按生成器产出（逐字节稳定）', () => {
    const parsed = parseTemplatePack({
      schema_version: 1,
      project: '契约项目',
      components: { top: 'k-top', chapter: 'k-chapter', cluster: 'k-cluster' },
      capabilities: { ...DEFAULT_CAPABILITIES }
    });
    if (!parsed.ok) throw new Error(parsed.errors.join('; '));
    const a = buildMdContract(parsed.pack).content;
    const b = buildMdContract(parsed.pack).content;
    expect(a).toBe(b);
    expect(a).toContain('顶部包含：文档标题');
  });
});

describe('checkCapabilityContract 覆盖声明', () => {
  it('草案未确认 → DRAFT_UNCONFIRMED', () => {
    const layout = baseLayout();
    for (const b of layout.blocks) b.draft = true;
    const warnings = checkCapabilityContract(packWith(layout));
    expect(warnings.map((w) => w.code)).toContain(
      SOFT_WARNING_CODES.W_TEMPLATE_LAYOUT_DRAFT_UNCONFIRMED
    );
  });

  it('声明的部件没有 component key → 契约自检告警', () => {
    const layout = baseLayout();
    layout.blocks.find((b) => b.id === 'cluster')!.part = 'footer';
    const warnings = checkCapabilityContract(packWith(layout));
    expect(warnings.map((w) => w.message).join('\n')).toContain('footer');
  });

  it('合法声明不产生声明相关告警', () => {
    const warnings = checkCapabilityContract(packWith(baseLayout()));
    expect(
      warnings.filter(
        (w) =>
          w.code === SOFT_WARNING_CODES.W_TEMPLATE_LAYOUT_DRAFT_UNCONFIRMED ||
          w.message.includes('结构声明自检')
      )
    ).toEqual([]);
  });
});
