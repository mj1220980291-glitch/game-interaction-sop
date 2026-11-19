/**
 * 默认声明生成器：能力表 → 等价声明。
 *
 * 四套模板（官方 1.14 / 蛋仔 / 燕云 / 旧稿清洗）的产出在这里锁定；
 * 与手写声明的逐节点等价性在布局等价性测试里（阶段 3）。
 *
 * Spec: openspec/changes/declare-template-structure/specs/template-structure-declaration/spec.md
 */

import { describe, it, expect } from 'vitest';
import { DEFAULT_CAPABILITIES, type Capabilities } from '../../src/v2/template/schema.js';
import { generateLayout } from '../../src/v2/template/default-layout.js';
import { validateLayout } from '../../src/v2/template/layout-schema.js';
import { ruleOf } from '../../src/v2/capability-contract.js';
import { CHAPTER_SLOTS, CLUSTER_SLOTS } from '../../src/v2/template-slots.js';

const OFFICIAL: Capabilities = DEFAULT_CAPABILITIES;

const EGG: Capabilities = {
  overview: 'none',
  clusterGroups: 'none',
  badgeSlot: 'container',
  numberBadge: 'instance',
  roleAnnotation: 'inline-suffix',
  figure: 'none',
  hiddenPool: 'reuse',
  column: 'right'
};

const YANYUN: Capabilities = {
  overview: 'none',
  clusterGroups: 'none',
  badgeSlot: 'container',
  numberBadge: 'text',
  roleAnnotation: 'component-variant',
  figure: 'named-group',
  hiddenPool: 'ignore',
  column: 'right'
};

const LEGACY_CLEAN: Capabilities = { ...DEFAULT_CAPABILITIES, roleAnnotation: 'none' };

function clusterOf(caps: Capabilities) {
  return generateLayout(caps).blocks.find((b) => b.id === 'cluster')!;
}

describe('generateLayout', () => {
  it('官方 1.14：完整形状', () => {
    const layout = generateLayout(OFFICIAL);
    expect(layout).toMatchInlineSnapshot(`
      {
        "blocks": [
          {
            "id": "top-header",
            "part": "top",
            "repeat": "none",
            "slots": {
              "group": {
                "kind": "text",
                "name": "需求组名称",
                "source": "header.group",
              },
              "lastUpdate": {
                "kind": "text",
                "name": "更新时间",
                "source": "header.lastUpdate",
              },
              "owner": {
                "kind": "text",
                "name": "设计师名称",
                "source": "header.owner",
              },
              "ticketLink": {
                "kind": "text",
                "name": "易协作单号链接",
                "source": "header.ticketLink",
              },
              "title": {
                "kind": "text",
                "name": "文档标题",
                "source": "header.title",
              },
            },
          },
          {
            "id": "top-overview",
            "part": "top",
            "repeat": "none",
            "slots": {
              "background": {
                "kind": "group",
                "name": "功能背景",
                "source": "overview.background",
              },
              "coreInteraction": {
                "kind": "group",
                "name": "核心交互",
                "source": "overview.coreInteraction",
              },
            },
          },
          {
            "id": "chapter",
            "part": "chapter",
            "repeat": "sections",
            "slots": {
              "clusters": {
                "kind": "group",
                "name": "Text",
                "source": "section.clusters",
              },
              "mainImage": {
                "kind": "group",
                "name": "主图占位",
                "source": "section.mainImage",
              },
              "mainImageHint": {
                "kind": "text",
                "name": "主图占位文案",
                "source": "section.mainImageHint",
              },
              "sectionTitle": {
                "kind": "text",
                "name": "#Name",
                "source": "section.name",
              },
            },
          },
          {
            "badge": {
              "container": "气泡",
              "labelSlot": "Number",
              "mode": "container",
            },
            "hiddenPool": "delete",
            "id": "cluster",
            "list": {
              "source": "bullets",
              "template": "正文/规则",
            },
            "numbering": "per-section",
            "part": "cluster",
            "repeat": "clusters",
            "roles": {
              "labelSlot": "文本",
              "mode": "component",
              "variantPrefix": "职能标记=",
            },
            "slots": {
              "bullet": {
                "kind": "text",
                "name": "正文/规则",
                "source": "cluster.bullet",
              },
              "figure": {
                "kind": "group",
                "name": "配图",
                "source": "cluster.figure",
              },
              "figureHint": {
                "kind": "text",
                "name": "配图占位文案",
                "source": "cluster.figureHint",
              },
              "figureRect": {
                "kind": "group",
                "name": "配图占位",
                "source": "cluster.figureRect",
              },
              "group": {
                "kind": "text",
                "name": "#Title",
                "source": "cluster.group",
              },
              "number": {
                "kind": "text",
                "name": "Number",
                "source": "cluster.number",
              },
              "title": {
                "kind": "text",
                "name": "#Title_Main",
                "source": "cluster.title",
              },
            },
          },
        ],
        "schemaVersion": 1,
      }
    `);
    expect(validateLayout(layout).ok).toBe(true);
  });

  it('顶部块按 overview 能力增删', () => {
    expect(generateLayout(OFFICIAL).blocks.map((b) => b.id)).toEqual([
      'top-header',
      'top-overview',
      'chapter',
      'cluster'
    ]);
    expect(generateLayout(YANYUN).blocks.map((b) => b.id)).toEqual([
      'top-header',
      'chapter',
      'cluster'
    ]);
  });

  it('cluster 槽位与能力一一对应', () => {
    const official = clusterOf(OFFICIAL).slots!;
    expect(Object.keys(official).sort()).toEqual(
      ['bullet', 'figure', 'figureHint', 'figureRect', 'group', 'number', 'title'].sort()
    );
    expect(official.bullet.name).toBe(CLUSTER_SLOTS.bullet);
    expect(official.group.name).toBe(CLUSTER_SLOTS.groupSlot);

    const egg = clusterOf(EGG).slots!;
    // 蛋仔：不分组、无配图槽
    expect(egg.group).toBeUndefined();
    expect(egg.figure).toBeUndefined();
    expect(egg.figureRect).toBeUndefined();
    expect(egg.figureHint).toBeUndefined();

    const legacy = clusterOf({ ...LEGACY_CLEAN, clusterGroups: 'none' }).slots!;
    expect(legacy.group).toBeUndefined();
  });

  it('numberBadge=none 不声明编号槽', () => {
    expect(clusterOf({ ...OFFICIAL, numberBadge: 'none' }).slots!.number).toBeUndefined();
  });

  it('badge 形态与现有 badgeCount 等价（丹仔 instance 仍按 container 渲染）', () => {
    for (const caps of [OFFICIAL, EGG, YANYUN, LEGACY_CLEAN]) {
      const badge = clusterOf(caps).badge!;
      const count = ruleOf(caps, 'badgeSlot').render?.badgeCount;
      expect(badge.mode).toBe(count === 'clusters' ? 'container' : 'none');
    }
    expect(clusterOf(OFFICIAL).badge).toEqual({
      mode: 'container',
      container: CHAPTER_SLOTS.badgeContainer,
      labelSlot: CLUSTER_SLOTS.number
    });
    expect(clusterOf({ ...OFFICIAL, badgeSlot: 'none' }).badge).toEqual({ mode: 'none' });
  });

  it('roles 形态按 roleAnnotation 生成', () => {
    expect(clusterOf(OFFICIAL).roles).toMatchObject({
      mode: 'component',
      variantPrefix: '职能标记=',
      labelSlot: '文本'
    });
    expect(clusterOf(EGG).roles).toEqual({ mode: 'suffix' });
    expect(clusterOf(LEGACY_CLEAN).roles).toEqual({ mode: 'none' });
  });

  it('roleBlock 的已发布变体 key 透传进声明', () => {
    const roles = clusterOf(OFFICIAL);
    const layout = generateLayout(OFFICIAL, {
      variantPrefix: '职位=',
      labelTextName: '文本',
      componentSetId: '10:20',
      variantKeys: { GUI: 'k-gui', 程序: 'k-dev' }
    });
    const withKeys = layout.blocks.find((b) => b.id === 'cluster')!;
    expect(roles.roles!.variants).toBeUndefined();
    expect(withKeys.roles).toEqual({
      mode: 'component',
      componentSetKey: '10:20',
      variantPrefix: '职位=',
      labelSlot: '文本',
      variants: { GUI: 'k-gui', 程序: 'k-dev' }
    });
  });

  it('hiddenPool 透传；column 不进声明', () => {
    expect(clusterOf(EGG).hiddenPool).toBe('keep');
    expect(clusterOf(OFFICIAL).hiddenPool).toBe('delete');
    expect(JSON.stringify(generateLayout(OFFICIAL))).not.toContain('column');
  });

  it('四套模板全部通过声明校验，且生成确定', () => {
    for (const caps of [OFFICIAL, EGG, YANYUN, LEGACY_CLEAN]) {
      const layout = generateLayout(caps);
      expect(validateLayout(layout)).toEqual({ ok: true, errors: [] });
      expect(generateLayout(caps)).toEqual(layout);
    }
  });

  it('簇块默认每章重置编号（与现有 placeBadges 等价）', () => {
    expect(clusterOf(OFFICIAL).numbering).toBe('per-section');
  });
});
