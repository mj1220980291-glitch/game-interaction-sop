/**
 * 声明驱动渲染的等价性：同一 pack，「显式声明」与「生成器生成声明」
 * 渲染同一份 md，产物逐节点一致。
 *
 * Spec: openspec/changes/declare-template-structure/specs/template-structure-declaration/spec.md
 */

import { describe, it, expect } from 'vitest';
import { renderFromParts } from '../../src/v2/render/parts/index.js';
import { parseV2 } from '../../src/v2/parser.js';
import { parseTemplatePack, DEFAULT_CAPABILITIES, type Capabilities } from '../../src/v2/template/schema.js';
import { generateLayout } from '../../src/v2/template/default-layout.js';
import type { LayoutDecl } from '../../src/v2/template/layout-schema.js';
import { BADGE_MASTER_NAME } from '../../src/v2/template-slots.js';
import { partsBackend, type PNodeSpec, type PartsBackend } from './helpers/parts-backend.js';
import { stampPartsDoc } from '../../src/v2/render/parts/stamp-parts.js';
import { Tree } from '../../src/v2/reconcile/tree.js';
import { buildSnapshot } from '../../src/v2/reconcile/snapshot.js';
import { planReconcile } from '../../src/v2/reconcile/plan.js';

const MD = `# 需求标题

跟进UI：张三
需求组：战斗
易协作链接：https://example.com
最后更新时间：2026.11.19

## 设计总览

### 功能背景

背景正文

### 核心交互

交互正文

## 01. 战斗界面

### 簇一

@GUI
- 条目一
- 条目二
`;

function topSpec(): PNodeSpec {
  return {
    id: 't-root',
    name: '顶部',
    type: 'COMPONENT',
    width: 1920,
    height: 300,
    children: [
      { id: 't-title', name: '文档标题', type: 'TEXT', characters: '旧标题', width: 600, height: 60 },
      { id: 't-owner', name: '设计师名称', type: 'TEXT', characters: '旧设计师', width: 200, height: 40 },
      { id: 't-group', name: '需求组名称', type: 'TEXT', characters: '旧组', width: 200, height: 40 },
      { id: 't-link', name: '易协作单号链接', type: 'TEXT', characters: '旧链接', width: 300, height: 40 },
      { id: 't-time', name: '更新时间', type: 'TEXT', characters: '旧时间', width: 200, height: 40 },
      {
        id: 't-bg',
        name: '功能背景',
        type: 'FRAME',
        width: 900,
        height: 120,
        children: [{ id: 't-bg-c', name: '#Content', type: 'TEXT', characters: '旧背景', width: 860, height: 80 }]
      },
      {
        id: 't-core',
        name: '核心交互',
        type: 'FRAME',
        width: 900,
        height: 120,
        children: [{ id: 't-core-c', name: '#Content', type: 'TEXT', characters: '旧交互', width: 860, height: 80 }]
      }
    ]
  };
}

function chapterSpec(): PNodeSpec {
  return {
    id: 'c-root',
    name: '章节',
    type: 'COMPONENT',
    width: 1920,
    height: 1200,
    children: [
      { id: 'c-name', name: '#Name', type: 'TEXT', characters: '旧章节', width: 300, height: 70 },
      {
        id: 'c-rec',
        name: 'rec组',
        type: 'FRAME',
        width: 1920,
        height: 1080,
        children: [
          { id: 'c-img', name: '主图占位', type: 'RECTANGLE', width: 1920, height: 1080 },
          { id: 'c-hint', name: '主图占位文案', type: 'TEXT', characters: '待替换', width: 900, height: 90 },
          {
            id: 'c-bubble',
            name: '气泡',
            type: 'FRAME',
            width: 1920,
            height: 1080,
            children: [
              {
                id: 'c-master',
                name: BADGE_MASTER_NAME,
                type: 'FRAME',
                width: 48,
                height: 48,
                visible: false,
                children: [{ id: 'c-master-n', name: '#Number', type: 'TEXT', characters: '0', width: 40, height: 40 }]
              }
            ]
          }
        ]
      },
      { id: 'c-col', name: 'Text', type: 'FRAME', width: 1200, height: 600 }
    ]
  };
}

function clusterSpec(): PNodeSpec {
  return {
    id: 'k-root',
    name: '簇',
    type: 'COMPONENT',
    width: 1200,
    height: 800,
    children: [
      { id: 'k-num', name: 'Number', type: 'TEXT', characters: '9', width: 40, height: 40 },
      { id: 'k-title', name: '#Title_Main', type: 'TEXT', characters: '旧簇标题', width: 300, height: 50 },
      { id: 'k-sub', name: '#Title', type: 'TEXT', characters: '旧分组', width: 200, height: 40 },
      {
        id: 'k-roles',
        name: '职能标记',
        type: 'FRAME',
        width: 400,
        height: 40,
        children: [{ id: 'k-r1', name: '@GUI', type: 'TEXT', characters: '@GUI', width: 80, height: 36 }]
      },
      { id: 'k-b1', name: '正文/规则', type: 'TEXT', characters: '旧内容一', width: 900, height: 44 },
      {
        id: 'k-fig',
        name: '配图',
        type: 'GROUP',
        width: 400,
        height: 300,
        children: [
          { id: 'k-fig-rect', name: '配图占位', type: 'RECTANGLE', width: 400, height: 300 },
          { id: 'k-fig-hint', name: '配图占位文案', type: 'TEXT', characters: '待替换', width: 300, height: 40 }
        ]
      }
    ]
  };
}

function makeHarness(): PartsBackend {
  const h = partsBackend({ id: 'p', name: 'P', type: 'PAGE' });
  h.registerComponent('k-top', topSpec());
  h.registerComponent('k-chapter', chapterSpec());
  h.registerComponent('k-cluster', clusterSpec());
  return h;
}

function makePack(caps: Capabilities = DEFAULT_CAPABILITIES) {
  const parsed = parseTemplatePack({
    schema_version: 1,
    project: '等价性',
    components: { top: 'k-top', chapter: 'k-chapter', cluster: 'k-cluster' },
    capabilities: { ...caps },
    roleBlock: {
      variantPrefix: '职能标记=',
      labelTextName: '文本',
      variantKeys: { GUI: 'k-role-gui' }
    }
  });
  if (!parsed.ok) throw new Error(parsed.errors.join('; '));
  return parsed.pack;
}

/** 结构快照：名字 / 类型 / 文字 / 可见性 / 子节点顺序，不含 id。 */
async function snapshot(h: PartsBackend, id: string): Promise<unknown> {
  const info = await h.backend.getNodeInfo(id);
  const children: unknown[] = [];
  for (const childId of info.childIds ?? []) children.push(await snapshot(h, childId));
  const node = h.nodes.get(id);
  return {
    name: info.name,
    type: info.type,
    characters: node?.characters ?? null,
    visible: node?.visible ?? true,
    children
  };
}

/** 手写的等价声明：语义同生成器，id 保留 block 语义名。 */
function explicitLayout(): LayoutDecl {
  return {
    schemaVersion: 1,
    blocks: [
      {
        id: 'top-header',
        part: 'top',
        repeat: 'none',
        slots: {
          title: { kind: 'text', name: '文档标题', source: 'header.title' },
          owner: { kind: 'text', name: '设计师名称', source: 'header.owner' },
          group: { kind: 'text', name: '需求组名称', source: 'header.group' },
          ticketLink: { kind: 'text', name: '易协作单号链接', source: 'header.ticketLink' },
          lastUpdate: { kind: 'text', name: '更新时间', source: 'header.lastUpdate' }
        }
      },
      {
        id: 'top-overview',
        part: 'top',
        repeat: 'none',
        slots: {
          background: { kind: 'group', name: '功能背景', source: 'overview.background' },
          core: { kind: 'group', name: '核心交互', source: 'overview.coreInteraction' }
        }
      },
      {
        id: 'chapter',
        part: 'chapter',
        repeat: 'sections',
        slots: {
          name: { kind: 'text', name: '#Name', source: 'section.name' },
          image: { kind: 'group', name: '主图占位', source: 'section.mainImage' },
          hint: { kind: 'text', name: '主图占位文案', source: 'section.mainImageHint' },
          host: { kind: 'group', name: 'Text', source: 'section.clusters' }
        }
      },
      {
        id: 'cluster',
        part: 'cluster',
        repeat: 'clusters',
        slots: {
          number: { kind: 'text', name: 'Number', source: 'cluster.number' },
          title: { kind: 'text', name: '#Title_Main', source: 'cluster.title' },
          sub: { kind: 'text', name: '#Title', source: 'cluster.group' },
          bullet: { kind: 'text', name: '正文/规则', source: 'cluster.bullet' },
          image: { kind: 'group', name: '配图', source: 'cluster.figure' },
          rect: { kind: 'group', name: '配图占位', source: 'cluster.figureRect' },
          figHint: { kind: 'text', name: '配图占位文案', source: 'cluster.figureHint' }
        },
        list: { template: '正文/规则', source: 'bullets' },
        roles: { mode: 'component', variantPrefix: '职能标记=', labelSlot: '文本' },
        badge: { mode: 'container', container: '气泡', labelSlot: 'Number' },
        numbering: 'per-section',
        hiddenPool: 'delete'
      }
    ]
  };
}

describe('声明驱动渲染等价性', () => {
  it('显式声明与生成器生成声明：产物逐节点一致', async () => {
    const parsed = parseV2(MD);
    expect(parsed.ok).toBe(true);
    const pack = makePack();

    const a = makeHarness();
    const ra = await renderFromParts({
      ir: parsed.ir!,
      pack,
      layout: generateLayout(pack.capabilities, pack.roleBlock),
      backend: a.backend
    });

    const b = makeHarness();
    const rb = await renderFromParts({
      ir: parsed.ir!,
      pack,
      layout: explicitLayout(),
      backend: b.backend
    });

    expect(await snapshot(b, rb.rootId)).toEqual(await snapshot(a, ra.rootId));
    expect(rb.summary.clusterCount).toBe(ra.summary.clusterCount);
    expect(rb.summary.bubbleCount).toBe(ra.summary.bubbleCount);
  });

  it('显式声明里删掉顶部槽位 = 该字段不写、模板原文保留（D9）', async () => {
    const parsed = parseV2(MD);
    const pack = makePack();
    const layout = explicitLayout();
    delete layout.blocks[0]!.slots!.owner;

    const h = makeHarness();
    const r = await renderFromParts({ ir: parsed.ir!, pack, layout, backend: h.backend });

    const owners = h.byName(r.rootId, '设计师名称');
    expect(owners[0]?.characters).toBe('旧设计师');
  });

  it('声明校验失败时渲染直接拒绝', async () => {
    const parsed = parseV2(MD);
    const pack = makePack();
    const layout = explicitLayout();
    layout.blocks[0]!.slots!.owner = { kind: 'text', source: 'header.owner' };

    const h = makeHarness();
    await expect(
      renderFromParts({ ir: parsed.ir!, pack, layout, backend: h.backend })
    ).rejects.toMatchObject({ code: 'V2_RENDER_LAYOUT_INVALID' });
  });

  it('顶部新增块：修订表克隆行、审核槽位、概述列表', async () => {
    const md = `${MD}
## 需求概述

### 玩法目标

让玩家快速理解战斗节奏。

## 修订记录

| 修订日期 | 修订人 | 修订内容 | 修订原因 |
|---|---|---|---|
| 2026-11-18 | 苗儿 | 初稿 | — |
| 2026-11-19 | 阿花 | 补图 | 缺图 |

## 审核情况

审核人：张三
UI：李四
`;
    const parsed = parseV2(md);
    expect(parsed.ok).toBe(true);
    const pack = makePack();

    const h = partsBackend({ id: 'p', name: 'P', type: 'PAGE' });
    h.registerComponent('k-top', {
      ...topSpec(),
      children: [
        ...topSpec().children!,
        { id: 't-reviewer', name: '审核人', type: 'TEXT', characters: '旧审核', width: 200, height: 40 },
        { id: 't-ui', name: 'UI', type: 'TEXT', characters: '旧UI', width: 200, height: 40 },
        { id: 't-note', name: '概述条目', type: 'TEXT', characters: '旧概述', width: 800, height: 40 },
        {
          id: 't-rev-row',
          name: '修订行',
          type: 'FRAME',
          width: 1200,
          height: 48,
          children: [
            { id: 't-rev-date', name: '修订日期', type: 'TEXT', characters: '旧日期', width: 200, height: 40 },
            { id: 't-rev-person', name: '修订人', type: 'TEXT', characters: '旧人', width: 200, height: 40 },
            { id: 't-rev-content', name: '修订内容', type: 'TEXT', characters: '旧内容', width: 400, height: 40 },
            { id: 't-rev-reason', name: '修订原因', type: 'TEXT', characters: '旧原因', width: 300, height: 40 }
          ]
        }
      ]
    });
    h.registerComponent('k-chapter', chapterSpec());
    h.registerComponent('k-cluster', clusterSpec());

    const layout = explicitLayout();
    layout.blocks.push(
      {
        id: 'top-revisions',
        part: 'top',
        repeat: 'none',
        table: {
          template: '修订行',
          columns: { 修订日期: '修订日期', 修订人: '修订人', 修订内容: '修订内容', 修订原因: '修订原因' }
        }
      },
      {
        id: 'top-review',
        part: 'top',
        repeat: 'none',
        slots: {
          reviewer: { kind: 'text', name: '审核人', source: 'review.审核人' },
          ui: { kind: 'text', name: 'UI', source: 'review.UI' }
        }
      },
      {
        id: 'top-overview-notes',
        part: 'top',
        repeat: 'none',
        list: { template: '概述条目', source: 'overview' }
      }
    );

    const r = await renderFromParts({ ir: parsed.ir!, pack, layout, backend: h.backend });

    expect(h.byName(r.rootId, '审核人')[0]?.characters).toBe('张三');
    expect(h.byName(r.rootId, 'UI')[0]?.characters).toBe('李四');
    expect(h.byName(r.rootId, '概述条目')[0]?.characters).toBe('让玩家快速理解战斗节奏。');
    const rows = h.byName(r.rootId, '修订行');
    expect(rows).toHaveLength(2);
    expect(h.byName(r.rootId, '修订内容').map((n) => n.characters)).toEqual(['初稿', '补图']);
  });

  it('跟进人块：owner.* 槽位写入', async () => {
    const md = `${MD}
## 跟进人

策划：张三
程序：李四
`;
    const parsed = parseV2(md);
    const pack = makePack();

    const h = partsBackend({ id: 'p', name: 'P', type: 'PAGE' });
    h.registerComponent('k-top', {
      ...topSpec(),
      children: [
        ...topSpec().children!,
        {
          id: 't-follow',
          name: '跟进人',
          type: 'FRAME',
          width: 600,
          height: 60,
          children: [
            { id: 't-f1', name: '策划', type: 'TEXT', characters: '旧策划', width: 200, height: 40 },
            { id: 't-f2', name: '程序', type: 'TEXT', characters: '旧程序', width: 200, height: 40 }
          ]
        }
      ]
    });
    h.registerComponent('k-chapter', chapterSpec());
    h.registerComponent('k-cluster', clusterSpec());

    const layout = explicitLayout();
    layout.blocks.push({
      id: 'top-followers',
      part: 'top',
      repeat: 'none',
      slots: {
        策划: { kind: 'text', name: '策划', source: 'owner.策划' },
        程序: { kind: 'text', name: '程序', source: 'owner.程序' }
      }
    });

    const r = await renderFromParts({ ir: parsed.ir!, pack, layout, backend: h.backend });
    expect(h.byName(r.rootId, '策划')[0]?.characters).toBe('张三');
    expect(h.byName(r.rootId, '程序')[0]?.characters).toBe('李四');
  });

  it('三段无数据时顶部块零写入，保留模板原文（D9）', async () => {
    const parsed = parseV2(MD);
    const pack = makePack();

    const h = partsBackend({ id: 'p', name: 'P', type: 'PAGE' });
    h.registerComponent('k-top', {
      ...topSpec(),
      children: [
        ...topSpec().children!,
        { id: 't-reviewer', name: '审核人', type: 'TEXT', characters: '旧审核', width: 200, height: 40 }
      ]
    });
    h.registerComponent('k-chapter', chapterSpec());
    h.registerComponent('k-cluster', clusterSpec());

    const layout = explicitLayout();
    layout.blocks.push({
      id: 'top-review',
      part: 'top',
      repeat: 'none',
      slots: { reviewer: { kind: 'text', name: '审核人', source: 'review.审核人' } }
    });

    const r = await renderFromParts({ ir: parsed.ir!, pack, layout, backend: h.backend });
    expect(h.byName(r.rootId, '审核人')[0]?.characters).toBe('旧审核');
  });

  it('嵌套行模板：克隆挂回模板父级，概述行只写正文', async () => {
    const md = `${MD}
## 需求概述

### 玩法目标

让玩家快速理解战斗节奏。

## 修订记录

| 修订日期 | 修订人 | 修订内容 | 修订原因 |
|---|---|---|---|
| 2026-11-18 | 苗儿 | 初稿 | — |
| 2026-11-19 | 阿花 | 补图 | 缺图 |
`;
    const parsed = parseV2(md);
    const pack = makePack();

    const h = partsBackend({ id: 'p', name: 'P', type: 'PAGE' });
    h.registerComponent('k-top', {
      ...topSpec(),
      children: [
        ...topSpec().children!,
        {
          id: 't-rev-wrap',
          name: '修订记录',
          type: 'FRAME',
          width: 1200,
          height: 100,
          children: [
            {
              id: 't-rev-row',
              name: '修订行',
              type: 'FRAME',
              width: 1200,
              height: 48,
              children: [
                { id: 't-r1', name: '修订日期', type: 'TEXT', characters: '旧', width: 200, height: 40 },
                { id: 't-r2', name: '修订人', type: 'TEXT', characters: '旧', width: 200, height: 40 },
                { id: 't-r3', name: '修订内容', type: 'TEXT', characters: '旧', width: 400, height: 40 },
                { id: 't-r4', name: '修订原因', type: 'TEXT', characters: '旧', width: 300, height: 40 }
              ]
            },
            // 模板自带第二行：渲染必须把它删掉（产物行数 = 数据行数）
            {
              id: 't-rev-row2',
              name: '修订行',
              type: 'FRAME',
              width: 1200,
              height: 48,
              children: [
                { id: 't-s1', name: '修订日期', type: 'TEXT', characters: '模板残留', width: 200, height: 40 }
              ]
            }
          ]
        },
        {
          id: 't-note-wrap',
          name: '概述块',
          type: 'FRAME',
          width: 1200,
          height: 100,
          children: [
            {
              id: 't-note-row',
              name: '概述行',
              type: 'FRAME',
              width: 1200,
              height: 60,
              children: [
                { id: 't-note-h', name: '小标题', type: 'TEXT', characters: '旧标题', width: 300, height: 40 },
                { id: 't-note-b', name: '说明文本', type: 'TEXT', characters: '旧正文', width: 900, height: 40 }
              ]
            }
          ]
        }
      ]
    });
    h.registerComponent('k-chapter', chapterSpec());
    h.registerComponent('k-cluster', clusterSpec());

    const layout = explicitLayout();
    layout.blocks.push(
      {
        id: 'top-revisions',
        part: 'top',
        repeat: 'none',
        table: {
          template: '修订行',
          columns: { 修订日期: '修订日期', 修订人: '修订人', 修订内容: '修订内容', 修订原因: '修订原因' }
        }
      },
      {
        id: 'top-overview-notes',
        part: 'top',
        repeat: 'none',
        list: { template: '概述行', source: 'overview' }
      }
    );

    const r = await renderFromParts({ ir: parsed.ir!, pack, layout, backend: h.backend });

    const rows = h.byName(r.rootId, '修订行');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.parentId).toBe(rows[1]!.parentId);
    expect(h.nodes.get(rows[0]!.parentId!)?.name).toBe('修订记录');
    expect(h.byName(r.rootId, '修订内容').map((n) => n.characters).sort()).toEqual(['初稿', '补图']);

    expect(h.byName(r.rootId, '说明文本')[0]?.characters).toBe('让玩家快速理解战斗节奏。');
    // 「小标题 + 说明」两段的行模板：小标题也要写，否则整列都是模板占位。
    expect(h.byName(r.rootId, '小标题')[0]?.characters).toBe('玩法目标');
    expect(h.byName(r.rootId, '概述行')[0]?.parentId).toBe(h.byName(r.rootId, '概述块')[0]?.id);
  });

  it('列表块：同名兄弟行先用现成的、多的删掉，小标题也写', async () => {
    // 燕云真机（250:69790）：模板 3 行「Frame 2265」，md 4 段 → 只填第一行、其余克隆，
    // 中间两行的「说明文本…」占位留在版面上。
    const parsed = parseV2(`${MD}
## 需求概述

### 玩法目标

让玩家快速理解战斗节奏。
`);
    expect(parsed.ok).toBe(true);
    const pack = makePack();
    const h = partsBackend({ id: 'p', name: 'P', type: 'PAGE' });
    const row = (id: string, name: string): PNodeSpec => ({
      id,
      name,
      type: 'FRAME',
      width: 1200,
      height: 60,
      children: [
        // 行内 TEXT 的图层名就是占位文案本身，且三个行长度不同（真机 `Frame 2265/2266/2267`）：
        // 认行只能按结构，不能按名字。
        { id: `${id}-h`, name: '小标题', type: 'TEXT', characters: '旧标题', width: 300, height: 40 },
        {
          id: `${id}-b`,
          name: `说明文本${'说'.repeat(name.length)}`,
          type: 'TEXT',
          characters: '旧正文',
          width: 900,
          height: 40
        }
      ]
    });
    h.registerComponent('k-top', {
      ...topSpec(),
      children: [
        ...topSpec().children!,
        {
          id: 't-note-wrap',
          name: '概述块',
          type: 'FRAME',
          width: 1200,
          height: 180,
          children: [row('t-n1', '行1'), row('t-n2', '行2'), row('t-n3', '行3')]
        }
      ]
    });
    h.registerComponent('k-chapter', chapterSpec());
    h.registerComponent('k-cluster', clusterSpec());

    const layout = explicitLayout();
    layout.blocks.push({
      id: 'top-overview-notes',
      part: 'top',
      repeat: 'none',
      list: { template: '行1', source: 'overview' }
    });

    const r = await renderFromParts({ ir: parsed.ir!, pack, layout, backend: h.backend });

    const rows = ['行1', '行2', '行3'].flatMap((n) => h.byName(r.rootId, n));
    expect(rows).toHaveLength(1);
    expect(h.childrenOf(rows[0]!.id).map((n) => n.characters)).toEqual([
      '玩法目标',
      '让玩家快速理解战斗节奏。'
    ]);
  });

  it('badge.mode=instance：每个簇的序号实例按簇序写数字', async () => {
    const md = MD.replace(
      '### 簇一\n\n@GUI\n- 条目一\n- 条目二\n',
      '### 簇一\n\n@GUI\n- 条目一\n\n### 簇二\n\n@GUI\n- 条目二\n'
    );
    const parsed = parseV2(md);
    expect(parsed.ok).toBe(true);
    const pack = makePack();

    const h = partsBackend({ id: 'p', name: 'P', type: 'PAGE' });
    h.registerComponent('k-top', topSpec());
    h.registerComponent('k-chapter', chapterSpec());
    h.registerComponent('k-cluster', {
      ...clusterSpec(),
      children: [
        ...clusterSpec().children!,
        {
          id: 'k-seq',
          name: '序号',
          type: 'GROUP',
          width: 60,
          height: 60,
          children: [{ id: 'k-seq-t', name: '1', type: 'TEXT', characters: '1', width: 40, height: 40 }]
        }
      ]
    });

    const layout = explicitLayout();
    layout.blocks.find((b) => b.id === 'cluster')!.badge = { mode: 'instance', labelSlot: '序号' };
    const r = await renderFromParts({ ir: parsed.ir!, pack, layout, backend: h.backend });

    const nums = h
      .byName(r.rootId, '序号')
      .map((n) => h.childrenOf(n.id)[0]?.characters)
      .sort();
    expect(nums).toEqual(['1', '2']);
    expect(r.bubbles).toEqual([]);
  });

  it('打标写入 blockId/slotId 标识，快照读回后零变更', async () => {
    const parsed = parseV2(MD);
    const pack = makePack();
    const h = makeHarness();
    const r = await renderFromParts({ ir: parsed.ir!, pack, backend: h.backend });

    const stamps = new Map<string, string>();
    h.backend.stampNodes = async (entries) => {
      for (const entry of entries) stamps.set(entry.nodeId, JSON.stringify(entry.stamp));
    };
    await stampPartsDoc(h.backend, r.layout, parsed.ir!, pack);

    const snapshot = () =>
      buildSnapshot(
        new Tree(
          {
            nodes: [...h.nodes.values()].map((n) => ({
              ...n,
              childIds: n.children,
              stamp: stamps.get(n.id)
            })),
            truncated: false,
            strayScratchIds: []
          },
          r.rootId
        )
      );

    const snap = snapshot();
    expect(snap.sections[0]?.lid).toBe('chapter/name#0');
    expect(snap.sections[0]?.clusters[0]?.lid).toBe('cluster/title#0');
    const lids = snap.sections[0]?.clusters[0]?.items.map((it) => it.lid) ?? [];
    expect(lids).toContain('cluster/bullet#0');
    expect(lids.every((lid) => lid?.startsWith('cluster/'))).toBe(true);

    // 两次规划都零变更：标识不引入抖动。
    for (let i = 0; i < 2; i += 1) {
      const planned = planReconcile(snapshot(), parsed.ir!);
      expect(planned.ok).toBe(true);
      if (!planned.ok) throw new Error(planned.errors.join('; '));
      expect(planned.plan.changes).toEqual([]);
      expect(planned.plan.conflicts).toEqual([]);
    }
  });
});
