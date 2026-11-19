/**
 * 默认声明生成器：把 8 项能力取值翻译成等价的 `layout.blocks`。
 *
 * 用途有两个：
 *   1. 老 pack（无 `layout`）在运行时补一份声明，走同一条渲染路径；
 *   2. 编译期生成显式声明草案时的基线。
 *
 * 生成的字段与 `TOP_SLOTS` / `CHAPTER_SLOTS` / `CLUSTER_SLOTS` 一一对应，
 * 因此「生成器生成的声明」与「手写的等价声明」必须渲染出同一棵树。
 *
 * 能力表里的 `column` 属于几何（说明栏在图右/下方），不进声明（D2）。
 *
 * Spec: openspec/changes/declare-template-structure/specs/template-structure-declaration/spec.md
 */

import { ruleOf } from '../capability-contract.js';
import { CHAPTER_SLOTS, CLUSTER_SLOTS, TOP_SLOTS } from '../template-slots.js';
import { OVERVIEW_NAMES } from '../template-map.js';
import type { PackRoleBlock, Capabilities } from './schema.js';
import {
  LAYOUT_SCHEMA_VERSION,
  type BlockDecl,
  type LayoutDecl,
  type RolesDecl,
  type SlotDecl
} from './layout-schema.js';

function text(name: string, source: string): SlotDecl {
  return { kind: 'text', name, source };
}

function group(name: string, source: string): SlotDecl {
  return { kind: 'group', name, source };
}

function topHeaderBlock(): BlockDecl {
  return {
    id: 'top-header',
    part: 'top',
    repeat: 'none',
    slots: {
      title: text(TOP_SLOTS.docTitle, 'header.title'),
      owner: text(TOP_SLOTS.owner, 'header.owner'),
      group: text(TOP_SLOTS.group, 'header.group'),
      ticketLink: text(TOP_SLOTS.ticketLink, 'header.ticketLink'),
      lastUpdate: text(TOP_SLOTS.lastUpdate, 'header.lastUpdate')
    }
  };
}

function topOverviewBlock(caps: Capabilities): BlockDecl | undefined {
  const slots = ruleOf(caps, 'overview').render?.overviewSlots ?? 'none';
  if (slots === 'none') return undefined;
  const declSlots: Record<string, SlotDecl> = {
    background: group(OVERVIEW_NAMES.background, 'overview.background')
  };
  if (slots === 'two') {
    declSlots.coreInteraction = group(OVERVIEW_NAMES.coreInteraction, 'overview.coreInteraction');
  }
  return { id: 'top-overview', part: 'top', repeat: 'none', slots: declSlots };
}

function chapterBlock(): BlockDecl {
  return {
    id: 'chapter',
    part: 'chapter',
    repeat: 'sections',
    slots: {
      sectionTitle: text(CHAPTER_SLOTS.sectionTitle, 'section.name'),
      mainImage: group(CHAPTER_SLOTS.mainImage, 'section.mainImage'),
      mainImageHint: text(CHAPTER_SLOTS.mainImageHint, 'section.mainImageHint'),
      clusters: group(CHAPTER_SLOTS.clusterHost, 'section.clusters')
    }
  };
}

function rolesFor(caps: Capabilities, roleBlock?: PackRoleBlock): RolesDecl {
  const mode = ruleOf(caps, 'roleAnnotation').render?.roleBlocks;
  if (mode === 'suffix') return { mode: 'suffix' };
  if (mode !== 'insert') return { mode: 'none' };
  const roles: RolesDecl = {
    mode: 'component',
    variantPrefix: roleBlock?.variantPrefix ?? '职能标记=',
    labelSlot: roleBlock?.labelTextName ?? '文本'
  };
  if (roleBlock?.componentSetId) roles.componentSetKey = roleBlock.componentSetId;
  if (roleBlock?.variantKeys) roles.variants = { ...roleBlock.variantKeys };
  return roles;
}

function clusterBlock(caps: Capabilities, roleBlock?: PackRoleBlock): BlockDecl {
  const slots: Record<string, SlotDecl> = {};

  if (caps.numberBadge !== 'none') {
    slots.number = text(CLUSTER_SLOTS.number, 'cluster.number');
  }
  slots.title = text(CLUSTER_SLOTS.title, 'cluster.title');
  if ((ruleOf(caps, 'clusterGroups').render?.subgroup ?? 'reject') === 'allow') {
    slots.group = text(CLUSTER_SLOTS.groupSlot, 'cluster.group');
  }
  slots.bullet = text(CLUSTER_SLOTS.bullet, 'cluster.bullet');

  if ((ruleOf(caps, 'figure').render?.figureSlots ?? 'drop') === 'consume') {
    slots.figure = group(CLUSTER_SLOTS.figure, 'cluster.figure');
    slots.figureRect = group(CLUSTER_SLOTS.figureRect, 'cluster.figureRect');
    slots.figureHint = text(CLUSTER_SLOTS.figureHint, 'cluster.figureHint');
  }

  const badgeCount = ruleOf(caps, 'badgeSlot').render?.badgeCount ?? 'none';
  const block: BlockDecl = {
    id: 'cluster',
    part: 'cluster',
    repeat: 'clusters',
    slots,
    list: { template: CLUSTER_SLOTS.bullet, source: 'bullets' },
    roles: rolesFor(caps, roleBlock),
    badge:
      badgeCount === 'clusters'
        ? { mode: 'container', container: CHAPTER_SLOTS.badgeContainer, labelSlot: CLUSTER_SLOTS.number }
        : { mode: 'none' },
    // 现有 placeBadges 的编号是「每章 i+1」，默认值必须与之一致。
    numbering: 'per-section',
    hiddenPool: (ruleOf(caps, 'hiddenPool').render?.hiddenPool ?? 'delete') === 'keep' ? 'keep' : 'delete'
  };
  return block;
}

/** 能力表 → 等价声明。`roleBlock` 提供已发布变体 key（没有也能生成草案）。 */
export function generateLayout(caps: Capabilities, roleBlock?: PackRoleBlock): LayoutDecl {
  const blocks: BlockDecl[] = [topHeaderBlock()];
  const overview = topOverviewBlock(caps);
  if (overview) blocks.push(overview);
  blocks.push(chapterBlock(), clusterBlock(caps, roleBlock));
  return { schemaVersion: LAYOUT_SCHEMA_VERSION, blocks };
}
