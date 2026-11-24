/**
 * 章级多图：`assetMap["NN"]` 传数组时按序竖叠在章节左列。
 *
 * 单体（单值）必须与改造前等价：不建容器、不克隆。
 *
 * Spec: openspec/changes/chapter-multi-image（D1 / D2 / D3 / D5）
 */

import { describe, it, expect } from 'vitest';
import { parseV2 } from '../../src/v2/parser.js';
import { parseTemplatePack } from '../../src/v2/template/schema.js';
import { renderFromParts } from '../../src/v2/render/parts/index.js';
import { partsBackend, type PNodeSpec } from './helpers/parts-backend.js';

const MD = `# 多图测试

跟进UI：苗儿
需求组：测试
易协作链接：#待补充
最后更新时间：2026.11.24

## 设计总览

### 功能背景

背景。

### 核心交互

交互。

## 01. 潜行

### 距离提示

@GUI

- 提示出现
- 提示消失
`;

const IMG = (n: number): { type: 'image'; src: string } => ({
  type: 'image',
  src: `data:image/png;base64,AAAA${n}`
});

function topSpec(): PNodeSpec {
  return {
    id: 't-root',
    name: '顶部',
    type: 'COMPONENT',
    width: 4600,
    height: 320,
    children: [{ id: 't-title', name: '文档标题', type: 'TEXT', characters: '旧文档', width: 600, height: 100 }]
  };
}

function chapterSpec(): PNodeSpec {
  return {
    id: 'c-root',
    name: '章节',
    type: 'COMPONENT',
    width: 4600,
    height: 2000,
    children: [
      { id: 'c-name', name: '#Name', type: 'TEXT', characters: '旧章节', width: 500, height: 158 },
      {
        id: 'c-sect',
        name: 'sect',
        type: 'FRAME',
        width: 4320,
        height: 1350,
        layoutMode: 'HORIZONTAL',
        children: [
          {
            id: 'c-col',
            name: '界面',
            type: 'FRAME',
            width: 2400,
            height: 1350,
            layoutMode: 'VERTICAL',
            children: [
              {
                id: 'c-stage',
                name: '舞台',
                type: 'FRAME',
                width: 2400,
                height: 1350,
                children: [
                  { id: 'c-main', name: '主图占位', type: 'RECTANGLE', width: 2400, height: 1350 },
                  {
                    id: 'c-bubble',
                    name: '气泡',
                    type: 'FRAME',
                    width: 2400,
                    height: 1350,
                    children: [
                      {
                        id: 'c-master',
                        name: '标号/母版',
                        type: 'FRAME',
                        width: 48,
                        height: 48,
                        visible: false,
                        children: [
                          { id: 'c-master-n', name: '#Number', type: 'TEXT', characters: '0', width: 40, height: 40 }
                        ]
                      }
                    ]
                  },
                  { id: 'c-hint', name: '主图占位文案', type: 'TEXT', characters: '主图占位：待手动替换', width: 920, height: 96 }
                ]
              }
            ]
          },
          { id: 'c-text', name: 'Text', type: 'FRAME', width: 1775, height: 1350, layoutMode: 'VERTICAL' }
        ]
      }
    ]
  };
}

function clusterSpec(): PNodeSpec {
  return {
    id: 'k-root',
    name: '簇',
    type: 'COMPONENT',
    width: 1775,
    height: 400,
    children: [
      { id: 'k-title', name: '#Title_Main', type: 'TEXT', characters: '旧标题', width: 800, height: 100 },
      { id: 'k-b1', name: '正文/规则', type: 'TEXT', characters: '旧一', width: 1700, height: 44 },
      { id: 'k-b2', name: '正文/规则', type: 'TEXT', characters: '旧二', width: 1700, height: 44 }
    ]
  };
}

function setup(geometry?: Record<string, unknown>) {
  const parsed = parseV2(MD);
  if (!parsed.ir) throw new Error(parsed.errors.map((e) => e.message).join('; '));
  const pack = parseTemplatePack({
    schema_version: 1,
    project: '测试项目',
    components: { top: 'k-top', chapter: 'k-chapter', cluster: 'k-cluster' },
    ...(geometry ? { geometry } : {}),
    capabilities: {
      overview: 'none',
      clusterGroups: 'none',
      badgeSlot: 'container',
      numberBadge: 'text',
      roleAnnotation: 'component-variant',
      figure: 'none',
      hiddenPool: 'ignore',
      column: 'right'
    }
  });
  if (!pack.ok) throw new Error(pack.errors.join('; '));
  const h = partsBackend({ id: 'page-root', name: 'Page', type: 'PAGE', width: 8000, height: 8000 });
  h.registerComponent('k-top', topSpec());
  h.registerComponent('k-chapter', chapterSpec());
  h.registerComponent('k-cluster', clusterSpec());
  return { h, ir: parsed.ir, pack: pack.pack };
}

describe('章级多图', () => {
  it('3 张图竖叠：每个槽 2400×1350、间距 20，克隆体没有标号容器与占位文案', async () => {
    const { h, ir, pack } = setup({ mainImage: { width: 2400, height: 1350, stackGap: 20, maxStack: 6 } });
    // 模拟自动布局：clone/resize 不重排，这里只断言节点数与属性。
    const r = await renderFromParts({
      ir,
      pack,
      pageId: 'page-root',
      backend: h.backend,
      assetMap: { '01': [IMG(1), IMG(2), IMG(3)] }
    });

    const cols = h.byName(r.rootId, '界面');
    expect(cols).toHaveLength(1);
    const stages = h.childrenOf(cols[0]!.id);
    expect(stages).toHaveLength(3);
    for (const stage of stages) {
      expect([stage.width, stage.height]).toEqual([2400, 1350]);
      expect(h.byName(stage.id, '主图占位')).toHaveLength(1);
    }
    // 标号容器与占位文案只留在第一张
    expect(h.byName(stages[0]!.id, '气泡')).toHaveLength(1);
    expect(h.byName(stages[1]!.id, '气泡')).toHaveLength(0);
    expect(h.byName(stages[2]!.id, '气泡')).toHaveLength(0);
    expect(h.byName(stages[1]!.id, '主图占位文案')).toHaveLength(0);

    expect(r.summary.chapterImagesPlaced).toBe(3);
    expect(r.summary.imagesPlaced).toBe(1); // 有图的章数
  });

  it('单值等价长度 1：不建新槽、不克隆', async () => {
    const { h, ir, pack } = setup();
    const r = await renderFromParts({
      ir,
      pack,
      pageId: 'page-root',
      backend: h.backend,
      assetMap: { '01': IMG(1) }
    });

    const cols = h.byName(r.rootId, '界面');
    expect(cols).toHaveLength(1);
    expect(h.childrenOf(cols[0]!.id)).toHaveLength(1);
    expect(r.summary.chapterImagesPlaced).toBe(1);
  });

  it('超过 maxStack：只落前 N 张并报 V2_W_CHAPTER_IMAGE_CLIPPED', async () => {
    const { h, ir, pack } = setup({ mainImage: { width: 2400, height: 1350, maxStack: 2 } });
    const r = await renderFromParts({
      ir,
      pack,
      pageId: 'page-root',
      backend: h.backend,
      assetMap: { '01': [IMG(1), IMG(2), IMG(3)] }
    });

    const cols = h.byName(r.rootId, '界面');
    expect(h.childrenOf(cols[0]!.id)).toHaveLength(2);
    expect(r.warnings.some((w) => w.code === 'V2_W_CHAPTER_IMAGE_CLIPPED')).toBe(true);
    expect(r.summary.chapterImagesPlaced).toBe(2);
  });
});
