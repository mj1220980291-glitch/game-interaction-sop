/**
 * 对账标识：`blockId/slotId + 行序` 的格式化、解析与老 stamp 归一化。
 *
 * Spec: openspec/changes/declare-template-structure/specs/render-reconcile/spec.md
 */

import { describe, it, expect } from 'vitest';
import {
  formatIdentity,
  parseIdentity,
  sameScope,
  normalizeLegacyIdentity,
  detectAmbiguousIdentities
} from '../../src/v2/reconcile/layout-identity.js';
import { SOFT_WARNING_CODES, type SoftWarning } from '../../src/v2/ir.js';

describe('formatIdentity / parseIdentity', () => {
  it('无行序', () => {
    expect(formatIdentity('cluster', 'title')).toBe('cluster/title');
    expect(parseIdentity('cluster/title')).toEqual({ blockId: 'cluster', slotId: 'title' });
  });

  it('带行序', () => {
    expect(formatIdentity('cluster', 'bullet', 2)).toBe('cluster/bullet#2');
    expect(parseIdentity('cluster/bullet#2')).toEqual({
      blockId: 'cluster',
      slotId: 'bullet',
      row: 2
    });
  });

  it('非法串返回 undefined；缺省值原样返回', () => {
    expect(parseIdentity(undefined)).toBeUndefined();
    expect(parseIdentity('cluster')).toBeUndefined();
    expect(parseIdentity('/x')).toBeUndefined();
  });
});

describe('sameScope', () => {
  it('同 block 同槽位才同域，行序不参与', () => {
    const a = parseIdentity('cluster/bullet#0');
    const b = parseIdentity('cluster/bullet#5');
    expect(sameScope(a, b)).toBe(true);
    expect(sameScope(a, parseIdentity('cluster/figure#0'))).toBe(false);
    expect(sameScope(a, parseIdentity('chapter/bullet#0'))).toBe(false);
  });

  it('任一侧缺标识 → 视为可配对（老文档兼容）', () => {
    expect(sameScope(undefined, parseIdentity('cluster/bullet#0'))).toBe(true);
  });
});

describe('normalizeLegacyIdentity', () => {
  it('已知名字路径 → 声明槽位', () => {
    expect(normalizeLegacyIdentity('第1章 / 簇一 / 正文/规则')).toEqual({
      blockId: 'cluster',
      slotId: 'bullet'
    });
    expect(normalizeLegacyIdentity('配图')).toEqual({ blockId: 'cluster', slotId: 'figure' });
    expect(normalizeLegacyIdentity('职能标记')).toEqual({ blockId: 'cluster', slotId: 'roles' });
    expect(normalizeLegacyIdentity('文档标题', 'chapter')).toEqual({
      blockId: 'chapter',
      slotId: 'title'
    });
  });

  it('认不出的名字返回 undefined，不瞎猜', () => {
    expect(normalizeLegacyIdentity('说明块01 / 自定义文字')).toBeUndefined();
    expect(normalizeLegacyIdentity('')).toBeUndefined();
  });
});

describe('detectAmbiguousIdentities', () => {
  it('返回重复标识并发一条 IDENTITY_AMBIGUOUS', () => {
    const warnings: SoftWarning[] = [];
    const dup = detectAmbiguousIdentities(
      ['cluster/bullet#0', 'cluster/bullet#1', 'cluster/bullet#0', undefined],
      warnings,
      'c1'
    );
    expect(dup).toEqual(['cluster/bullet#0']);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.code).toBe(SOFT_WARNING_CODES.W_TEMPLATE_LAYOUT_IDENTITY_AMBIGUOUS);
    expect(warnings[0]!.context).toBe('c1');
  });

  it('没有重复时零告警', () => {
    const warnings: SoftWarning[] = [];
    expect(
      detectAmbiguousIdentities(['cluster/bullet#0', 'cluster/bullet#1'], warnings)
    ).toEqual([]);
    expect(warnings).toEqual([]);
  });
});
