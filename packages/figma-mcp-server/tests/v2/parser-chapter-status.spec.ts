/**
 * 章节级 `状态说明：…` 行：写在 `## NN. 名称` 之后、第一个 `###` 之前。
 *
 * Spec: openspec/changes/chapter-status-note（markdown-v2-contract 增量）
 */

import { describe, it, expect } from 'vitest';
import { parseV2 } from '../../src/v2/parser.js';

const HEAD = `# 状态说明文档

跟进UI：测试
需求组：测试
易协作链接：#待补充
最后更新时间：2026.11.24

## 设计总览

### 功能背景

背景。

### 核心交互

交互。`;

function parse(sectionBody: string) {
  return parseV2(`${HEAD}

## 01. 潜入

${sectionBody}`);
}

describe('章节级状态说明', () => {
  it('标题后的一行被解析进 statusNote', () => {
    const r = parse('状态说明：评审中\n\n### 距离提示\n\n@GUI\n\n- 提示出现\n');
    expect(r.ok).toBe(true);
    expect(r.ir!.sections[0]!.statusNote).toBe('评审中');
  });

  it('全角/半角冒号都认', () => {
    const r = parse('状态说明: 开发中\n\n### 距离提示\n\n@GUI\n\n- 提示出现\n');
    expect(r.ir!.sections[0]!.statusNote).toBe('开发中');
  });

  it('写在第一个 ### 之后不认', () => {
    const r = parse('### 距离提示\n\n@GUI\n\n- 提示出现\n\n状态说明：评审中\n');
    expect(r.ir!.sections[0]!.statusNote).toBeUndefined();
  });

  it('没写就不产生字段，也不报错', () => {
    const r = parse('### 距离提示\n\n@GUI\n\n- 提示出现\n');
    expect(r.ok).toBe(true);
    expect(r.ir!.sections[0]!.statusNote).toBeUndefined();
  });

  it('多行取第一行并报重复告警', () => {
    const r = parse('状态说明：评审中\n状态说明：开发中\n\n### 距离提示\n\n@GUI\n\n- 提示出现\n');
    expect(r.ir!.sections[0]!.statusNote).toBe('评审中');
    expect(r.warnings.some((w) => w.code === 'V2_W_CHAPTER_STATUS_DUPLICATED')).toBe(true);
  });
});
