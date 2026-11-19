/**
 * 声明 → 渲染计划。
 *
 * 把 `layout.blocks` 按 `source` 归到四类部件上，渲染入口只读计划、
 * 不再直接读 `TOP_SLOTS` / `CHAPTER_SLOTS` / `CLUSTER_SLOTS` 常量。
 *
 * 槽位来源命名（生成器与草案都遵循）：
 *   header.* / overview.* → 顶部
 *   section.*             → 章节
 *   cluster.*             → 簇
 *   review.*              → 「审核情况」块
 */

import {
  validateLayout,
  type BadgeDecl,
  type BlockDecl,
  type LayoutDecl,
  type ListDecl,
  type RolesDecl,
  type SlotDecl,
  type TableDecl
} from '../../template/layout-schema.js';
import type { Numbering } from './repeat.js';

export const LAYOUT_RENDER_CODES = {
  /** 声明自检失败，或缺少章节 / 簇这类结构性块。 */
  LAYOUT_INVALID: 'V2_RENDER_LAYOUT_INVALID'
} as const;

export type HeaderKey = 'title' | 'owner' | 'group' | 'ticketLink' | 'lastUpdate';

export type HeaderSlots = Partial<Record<HeaderKey, SlotDecl>>;

export interface TopPlan {
  /** 5 个文件头槽位（声明里没有的字段不会被写入）。 */
  header: HeaderSlots;
  overview: { background?: SlotDecl; coreInteraction?: SlotDecl };
  /** 顶部新增块：修订记录 / 需求概述 / 审核情况等。 */
  extra: BlockDecl[];
}

export interface ChapterPlan {
  blockId: string;
  sectionTitle?: SlotDecl;
  mainImage?: SlotDecl;
  mainImageHint?: SlotDecl;
  clusters?: SlotDecl;
}

export interface ClusterPlan {
  blockId: string;
  number?: SlotDecl;
  title?: SlotDecl;
  group?: SlotDecl;
  bullet?: SlotDecl;
  figure?: SlotDecl;
  figureRect?: SlotDecl;
  figureHint?: SlotDecl;
  roles?: RolesDecl;
  badge?: BadgeDecl;
  numbering: Numbering;
  hiddenPool: 'keep' | 'delete';
  list?: ListDecl;
  table?: TableDecl;
}

export interface LayoutPlan {
  layout: LayoutDecl;
  top: TopPlan;
  chapter: ChapterPlan;
  cluster: ClusterPlan;
}

function fail(message: string): Error {
  return Object.assign(new Error(message), { code: LAYOUT_RENDER_CODES.LAYOUT_INVALID });
}

function slotsOf(block: BlockDecl | undefined): Record<string, SlotDecl> {
  return block?.slots ?? {};
}

function bySource(
  blocks: BlockDecl[],
  source: string
): SlotDecl | undefined {
  for (const block of blocks) {
    for (const slot of Object.values(slotsOf(block))) {
      if (slot.source === source) return slot;
    }
  }
  return undefined;
}

/** 顶部块里没有被 header/overview 消费的那些（新增块）。 */
function isExtraTopBlock(block: BlockDecl): boolean {
  if (block.table || block.list) return true;
  return Object.values(slotsOf(block)).some(
    (s) => !s.source.startsWith('header.') && !s.source.startsWith('overview.')
  );
}

export function buildLayoutPlan(layout: LayoutDecl): LayoutPlan {
  const validation = validateLayout(layout);
  if (!validation.ok) {
    const first = validation.errors[0];
    throw fail(
      `结构声明自检失败：${first ? `${first.code} ${first.message}` : '未知错误'}（共 ${validation.errors.length} 项）`
    );
  }

  const topBlocks = layout.blocks.filter((b) => b.part === 'top');
  const chapterBlock = layout.blocks.find((b) => b.repeat === 'sections');
  const clusterBlock = layout.blocks.find((b) => b.repeat === 'clusters');

  if (!chapterBlock || chapterBlock.part !== 'chapter') {
    throw fail('结构声明缺少 `repeat: sections` 的章节块');
  }
  if (!clusterBlock || clusterBlock.part !== 'cluster') {
    throw fail('结构声明缺少 `repeat: clusters` 的簇块');
  }

  const header: HeaderSlots = {};
  const headerKeys: HeaderKey[] = ['title', 'owner', 'group', 'ticketLink', 'lastUpdate'];
  for (const key of headerKeys) {
    const slot = bySource(topBlocks, `header.${key}`);
    if (slot) header[key] = slot;
  }

  return {
    layout,
    top: {
      header,
      overview: {
        background: bySource(topBlocks, 'overview.background'),
        coreInteraction: bySource(topBlocks, 'overview.coreInteraction')
      },
      extra: topBlocks.filter(isExtraTopBlock)
    },
    chapter: {
      blockId: chapterBlock.id,
      sectionTitle: bySource([chapterBlock], 'section.name'),
      mainImage: bySource([chapterBlock], 'section.mainImage'),
      mainImageHint: bySource([chapterBlock], 'section.mainImageHint'),
      clusters: bySource([chapterBlock], 'section.clusters')
    },
    cluster: {
      blockId: clusterBlock.id,
      number: bySource([clusterBlock], 'cluster.number'),
      title: bySource([clusterBlock], 'cluster.title'),
      group: bySource([clusterBlock], 'cluster.group'),
      bullet: bySource([clusterBlock], 'cluster.bullet'),
      figure: bySource([clusterBlock], 'cluster.figure'),
      figureRect: bySource([clusterBlock], 'cluster.figureRect'),
      figureHint: bySource([clusterBlock], 'cluster.figureHint'),
      roles: clusterBlock.roles,
      badge: clusterBlock.badge,
      numbering: clusterBlock.numbering ?? 'per-section',
      hiddenPool: clusterBlock.hiddenPool ?? 'delete',
      list: clusterBlock.list,
      table: clusterBlock.table
    }
  };
}
