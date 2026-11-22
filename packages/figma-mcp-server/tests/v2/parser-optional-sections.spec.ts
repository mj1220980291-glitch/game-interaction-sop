/**
 * md 三段可选内容：`## 需求概述` / `## 修订记录` / `## 审核情况`。
 *
 * Spec: openspec/changes/declare-template-structure/specs/markdown-v2-contract/spec.md
 */

import { describe, it, expect } from 'vitest';
import { parseV2 } from '../../src/v2/parser.js';
import { HARD_ERROR_CODES, SOFT_WARNING_CODES } from '../../src/v2/ir.js';

const BASE = `# Demo

跟进UI：a
需求组：b
易协作链接：c
最后更新时间：2026.05.27

## 设计总览

### 功能背景

背景

### 核心交互

交互

## 01. 战斗

### 簇一

@GUI
- 条目一
`;

const REVISIONS = `## 修订记录

| 修订日期 | 修订人 | 修订内容 | 修订原因 |
|---|---|---|---|
| 2026-11-18 | 苗儿 | 初稿 | — |
`;

const NOTES = `## 需求概述

### 小标题一

第一段

### 小标题二

第二段
`;

const REVIEW = `## 审核情况

审核人：张三
UI：李四
`;

function withSections(...sections: string[]): string {
  return `${BASE}\n${sections.join('\n')}`;
}

describe('三段可选内容', () => {
  it('三段齐全', () => {
    const r = parseV2(withSections(NOTES, REVISIONS, REVIEW));
    expect(r.ok).toBe(true);
    expect(r.ir?.overviewNotes).toEqual([
      { title: '小标题一', body: '第一段' },
      { title: '小标题二', body: '第二段' }
    ]);
    expect(r.ir?.revisions).toEqual([
      { date: '2026-11-18', person: '苗儿', content: '初稿', reason: '—' }
    ]);
    expect(r.ir?.review).toEqual([
      { key: '审核人', value: '张三' },
      { key: 'UI', value: '李四' }
    ]);
  });

  it('三段都没有 → 空数组且不报错', () => {
    const r = parseV2(BASE);
    expect(r.ok).toBe(true);
    expect(r.ir?.overviewNotes).toEqual([]);
    expect(r.ir?.revisions).toEqual([]);
    expect(r.ir?.review).toEqual([]);
  });

  it('只写其中一段，另两段为空', () => {
    const r = parseV2(withSections(REVISIONS));
    expect(r.ok).toBe(true);
    expect(r.ir?.revisions).toHaveLength(1);
    expect(r.ir?.overviewNotes).toEqual([]);
    expect(r.ir?.review).toEqual([]);
  });

  it('三段内容不污染章节解析', () => {
    const r = parseV2(withSections(NOTES, REVISIONS, REVIEW));
    expect(r.ir?.sections).toHaveLength(1);
    expect(r.ir?.sections[0]?.clusters[0]?.bullets).toEqual(['条目一']);
  });

  it('需求概述没有 ### 时为空数组，不报错', () => {
    const r = parseV2(withSections('## 需求概述\n\n只有一段游离正文\n'));
    expect(r.ok).toBe(true);
    expect(r.ir?.overviewNotes).toEqual([]);
  });
});

describe('修订记录表格校验', () => {
  it('缺列 → 硬错误并指出缺哪列', () => {
    const md = withSections(`## 修订记录

| 修订日期 | 修订人 | 修订内容 |
|---|---|---|
| 2026-11-18 | 苗儿 | 初稿 |
`);
    const r = parseV2(md);
    expect(r.ok).toBe(false);
    const err = r.errors.find((e) => e.code === HARD_ERROR_CODES.R2_REVISION_COLUMNS_INVALID);
    expect(err?.message).toContain('修订原因');
  });

  it('未知名列 → 硬错误', () => {
    const md = withSections(`## 修订记录

| 修订日期 | 修订人 | 修订内容 | 修订原因 | 备注 |
|---|---|---|---|---|
| 2026-11-18 | 苗儿 | 初稿 | — | x |
`);
    const r = parseV2(md);
    const err = r.errors.find((e) => e.code === HARD_ERROR_CODES.R2_REVISION_COLUMNS_INVALID);
    expect(err?.message).toContain('备注');
  });

  it('缺分隔行 → R1', () => {
    const md = withSections(`## 修订记录

| 修订日期 | 修订人 | 修订内容 | 修订原因 |
| 2026-11-18 | 苗儿 | 初稿 | — |
`);
    const r = parseV2(md);
    expect(r.errors.map((e) => e.code)).toContain(HARD_ERROR_CODES.R1_REVISION_TABLE_INVALID);
  });

  it('数据行列数不匹配 → R1', () => {
    const md = withSections(`## 修订记录

| 修订日期 | 修订人 | 修订内容 | 修订原因 |
|---|---|---|---|
| 2026-11-18 | 苗儿 | 初稿 |
`);
    const r = parseV2(md);
    expect(r.errors.map((e) => e.code)).toContain(HARD_ERROR_CODES.R1_REVISION_TABLE_INVALID);
  });

  it('空行与列顺序可变', () => {
    const md = withSections(`## 修订记录

| 修订人 | 修订原因 | 修订日期 | 修订内容 |
|---|---|---|---|
| 苗儿 | — | 2026-11-18 | 初稿 |

| 阿花 | 补图 | 2026-11-19 | 加图 |
`);
    const r = parseV2(md);
    expect(r.ok).toBe(true);
    expect(r.ir?.revisions).toEqual([
      { date: '2026-11-18', person: '苗儿', content: '初稿', reason: '—' },
      { date: '2026-11-19', person: '阿花', content: '加图', reason: '补图' }
    ]);
  });

  it('只有表头没有数据行 → 合法，空数组', () => {
    const md = withSections(`## 修订记录

| 修订日期 | 修订人 | 修订内容 | 修订原因 |
|---|---|---|---|
`);
    const r = parseV2(md);
    expect(r.ok).toBe(true);
    expect(r.ir?.revisions).toEqual([]);
  });
});

describe('审核情况', () => {
  it('未知键在给了声明键清单时告警并保留', () => {
    const r = parseV2(withSections(REVIEW), { knownReviewKeys: ['审核人'] });
    expect(r.ok).toBe(true);
    const w = r.warnings.find((x) => x.code === SOFT_WARNING_CODES.W_REVIEW_KEY_UNMAPPED);
    expect(w?.message).toContain('UI');
    expect(r.ir?.review.map((x) => x.key)).toEqual(['审核人', 'UI']);
  });

  it('不给键清单时不产生新告警', () => {
    const r = parseV2(withSections(REVIEW));
    expect(r.warnings.map((w) => w.code)).not.toContain(
      SOFT_WARNING_CODES.W_REVIEW_KEY_UNMAPPED
    );
  });

  it('英文冒号与空行', () => {
    const r = parseV2(withSections('## 审核情况\n\n审核人: 张三\n\nUI： 李四\n'));
    expect(r.ir?.review).toEqual([
      { key: '审核人', value: '张三' },
      { key: 'UI', value: '李四' }
    ]);
  });

  it('跟进人段：键值行解析为 owners', () => {
    const r = parseV2(withSections('## 跟进人\n\n策划：张三\n程序: 李四\n'));
    expect(r.ir?.owners).toEqual([
      { key: '策划', value: '张三' },
      { key: '程序', value: '李四' }
    ]);
    expect(r.ir?.review).toEqual([]);
  });

  it('没有跟进人段 → owners 为空数组', () => {
    const r = parseV2(BASE);
    expect(r.ir?.owners).toEqual([]);
  });
});
