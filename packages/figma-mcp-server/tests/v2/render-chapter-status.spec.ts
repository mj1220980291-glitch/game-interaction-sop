/**
 * 章节级 `状态说明：…` 的渲染落地。
 *
 * Spec: openspec/changes/chapter-status-note（template-render 增量）
 */

import { describe, it, expect } from 'vitest';
import { parseV2 } from '../../src/v2/parser.js';
import { parseTemplatePack } from '../../src/v2/template/schema.js';
import { renderFromParts } from '../../src/v2/render/parts/index.js';
import { partsBackend, type PNodeSpec } from './helpers/parts-backend.js';

const HEAD = `# 状态说明渲染

跟进UI：苗儿
需求组：测试
易协作链接：#待补充
最后更新时间：2026.11.24

## 设计总览

### 功能背景

背景。

### 核心交互

交互。

## 01. 潜入

`;

const BODY = '### 距离提示\n\n@GUI\n\n- 提示出现\n- 提示消失\n';

function topSpec(): PNodeSpec {
  return {
    id: 't-root',
    name: '顶部',
    type: 'COMPONENT',
    width: 2200,
    height: 320,
    children: [{ id: 't-title', name: '文档标题', type: 'TEXT', characters: '旧文档', width: 600, height: 100 }]
  };
}

function chapterSpec(withStatus: boolean): PNodeSpec {
  return {
    id: 'c-root',
    name: '章节',
    type: 'COMPONENT',
    width: 2200,
    height: 1600,
    children: [
      { id: 'c-name', name: '#Name', type: 'TEXT', characters: '旧章节', width: 500, height: 158 },
      ...(withStatus
        ? [{ id: 'c-status', name: '状态说明', type: 'TEXT', characters: '状态说明占位', width: 2400, height: 115 } as PNodeSpec]
        : []),
      { id: 'c-main', name: '主图占位', type: 'RECTANGLE', width: 1920, height: 1080 },
      { id: 'c-text', name: 'Text', type: 'FRAME', width: 1231, height: 600, layoutMode: 'VERTICAL' as const }
    ]
  };
}

function clusterSpec(): PNodeSpec {
  return {
    id: 'k-root',
    name: '簇',
    type: 'COMPONENT',
    width: 1231,
    height: 400,
    children: [
      { id: 'k-title', name: '#Title_Main', type: 'TEXT', characters: '旧标题', width: 800, height: 100 },
      { id: 'k-b1', name: '正文/规则', type: 'TEXT', characters: '旧一', width: 1100, height: 44 },
      { id: 'k-b2', name: '正文/规则', type: 'TEXT', characters: '旧二', width: 1100, height: 44 }
    ]
  };
}

function setup(statusLine: string, withStatus: boolean) {
  const parsed = parseV2(`${HEAD}${statusLine}${BODY}`);
  if (!parsed.ir) throw new Error(parsed.errors.map((e) => e.message).join('; '));
  const pack = parseTemplatePack({
    schema_version: 1,
    project: '测试项目',
    components: { top: 'k-top', chapter: 'k-chapter', cluster: 'k-cluster' },
    capabilities: {
      overview: 'none',
      clusterGroups: 'none',
      badgeSlot: 'none',
      numberBadge: 'none',
      roleAnnotation: 'component-variant',
      figure: 'none',
      hiddenPool: 'ignore',
      column: 'right'
    }
  });
  if (!pack.ok) throw new Error(pack.errors.join('; '));
  const h = partsBackend({ id: 'page-root', name: 'Page', type: 'PAGE', width: 6000, height: 6000 });
  h.registerComponent('k-top', topSpec());
  h.registerComponent('k-chapter', chapterSpec(withStatus));
  h.registerComponent('k-cluster', clusterSpec());
  return { h, ir: parsed.ir, pack: pack.pack };
}

describe('章节状态说明渲染', () => {
  it('md 写了就写进模板槽位', async () => {
    const { h, ir, pack } = setup('状态说明：评审中\n\n', true);
    const r = await renderFromParts({ ir, pack, pageId: 'page-root', backend: h.backend });
    const note = h.byName(r.rootId, '状态说明');
    expect(note).toHaveLength(1);
    expect(note[0]!.characters).toBe('评审中');
  });

  it('md 没写就不动模板文案，也不告警', async () => {
    const { h, ir, pack } = setup('', true);
    const r = await renderFromParts({ ir, pack, pageId: 'page-root', backend: h.backend });
    const note = h.byName(r.rootId, '状态说明');
    expect(note[0]!.characters).toBe('状态说明占位');
    expect(r.warnings.some((w) => w.code === 'V2_W_CHAPTER_STATUS_SLOT_MISSING')).toBe(false);
  });

  it('模板没有该槽位时报缺槽告警，渲染继续', async () => {
    const { h, ir, pack } = setup('状态说明：评审中\n\n', false);
    const r = await renderFromParts({ ir, pack, pageId: 'page-root', backend: h.backend });
    expect(r.warnings.some((w) => w.code === 'V2_W_CHAPTER_STATUS_SLOT_MISSING')).toBe(true);
    expect(r.rootId).toBeTruthy();
  });
});
