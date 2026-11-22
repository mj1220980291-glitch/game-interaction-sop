/**
 * 编译期结构声明草案。
 *
 * 以能力表生成的等价声明为基线，再按顶部部件里的实际块补上
 * 「跟进人 / 修订记录 / 审核情况 / 需求概述」等声明化之前不存在的块。
 *
 * 草案一律带 `draft: true`，由 `figma_confirm_template_layout` 人工确认后清除。
 * 槽位在部件里找不到、或块无法映射数据来源时，只记 gap，不猜。
 *
 * Spec: openspec/changes/declare-template-structure/specs/template-structure-declaration/spec.md
 */

import { generateLayout } from '../template/default-layout.js';
import type {
  BlockDecl,
  LayoutDecl,
  SlotDecl,
  TableDecl
} from '../template/layout-schema.js';
import type { Capabilities, PackRoleBlock } from '../template/schema.js';
import type { CompileGap } from './errors.js';

/** 编译期拿到的最小节点形态（`scanSubtree` 的 NodeInfo 子集）。 */
export interface DraftNode {
  id?: string;
  name: string;
  type?: string;
  parentId?: string;
  characters?: string;
}

export interface LayoutDraftInput {
  caps: Capabilities;
  roleBlock?: PackRoleBlock;
  /** 顶部部件的节点（扁平列表，含根）。 */
  topNodes?: DraftNode[];
}

export interface LayoutDraft {
  layout: LayoutDecl;
  gaps: CompileGap[];
}

const REVISION_COLUMNS = ['修订日期', '修订人', '修订内容', '修订原因'] as const;

const EXTRA_BLOCKS: ReadonlyArray<{
  id: string;
  keywords: string[];
  kind: 'table' | 'list' | 'slots';
  /** 数据来源前缀：`review` → 审核情况键，`owner` → 跟进人键。 */
  source?: 'review' | 'owner';
  /** 只接受精确图层名（避免「跟进人员名单」被误认成「跟进人」块）。 */
  exact?: boolean;
}> = [
  { id: 'top-revisions', keywords: ['修订记录', '修订历史'], kind: 'table' },
  { id: 'top-overview-notes', keywords: ['需求概述', '需求概览'], kind: 'list' },
  { id: 'top-review', keywords: ['审核情况', '审核信息'], kind: 'slots', source: 'review' },
  { id: 'top-followers', keywords: ['跟进人'], kind: 'slots', source: 'owner', exact: true }
];

function gap(what: string, impact: string, fix: string): CompileGap {
  return { what, impact, fix };
}

function textNodes(nodes: DraftNode[]): DraftNode[] {
  return nodes.filter((n) => (n.type ?? '').toUpperCase() === 'TEXT');
}

/** 扁平节点表里取某节点的全部后代（按 parentId 反查，不依赖顺序）。 */
function descendantsOf(nodes: DraftNode[], rootId: string | undefined): DraftNode[] {
  if (!rootId) return [];
  const byParent = new Map<string, DraftNode[]>();
  for (const n of nodes) {
    if (!n.parentId) continue;
    const list = byParent.get(n.parentId) ?? [];
    list.push(n);
    byParent.set(n.parentId, list);
  }
  const out: DraftNode[] = [];
  const queue = [...(byParent.get(rootId) ?? [])];
  while (queue.length > 0) {
    const n = queue.shift()!;
    out.push(n);
    if (n.id) queue.push(...(byParent.get(n.id) ?? []));
  }
  return out;
}

function markDraft(blocks: BlockDecl[]): BlockDecl[] {
  return blocks.map((b) => ({ ...b, draft: true }));
}

/** 声明里的槽位在部件里是否存在；只检查给了节点清单的部件。 */
function checkSlots(layout: LayoutDecl, topNodes: DraftNode[], gaps: CompileGap[]): void {
  const names = new Set(topNodes.map((n) => n.name));
  for (const block of layout.blocks) {
    if (block.part !== 'top' || !block.slots) continue;
    for (const [slotId, slot] of Object.entries(block.slots)) {
      if (!slot.name) continue;
      if (!names.has(slot.name)) {
        gaps.push(
          gap(
            `块「${block.id}」的槽位「${slotId}」指向「${slot.name}」，顶部部件里没有这个节点`,
            '该字段渲染时写不进去，产物会保留模板原文',
            '确认节点名后改声明，或把该槽位移除'
          )
        );
      }
    }
  }
}

function extraBlocks(topNodes: DraftNode[], gaps: CompileGap[]): BlockDecl[] {
  const found: BlockDecl[] = [];

  for (const spec of EXTRA_BLOCKS) {
    const hit = spec.exact
      ? topNodes.find((n) => spec.keywords.includes(n.name))
      : topNodes.find((n) => spec.keywords.some((k) => n.name.includes(k)));
    if (!hit) continue;
    // 只认块内部的节点：顶部别处同名文本（标题/设计师名）不能算进来。
    const inside = descendantsOf(topNodes, hit.id);
    const texts = textNodes(inside);

    if (spec.kind === 'table') {
      const missing = REVISION_COLUMNS.filter((c) => !inside.some((n) => n.name === c));
      if (missing.length > 0) {
        gaps.push(
          gap(
            `修订记录块「${hit.name}」缺列：${missing.join(' / ')}`,
            '表格块无法声明，修订记录不会渲染',
            '把单元格文本改名成「修订日期 / 修订人 / 修订内容 / 修订原因」后重编'
          )
        );
        continue;
      }
      const table: TableDecl = {
        template: hit.name,
        columns: Object.fromEntries(REVISION_COLUMNS.map((c) => [c, c]))
      };
      found.push({ id: spec.id, part: 'top', repeat: 'none', table });
      continue;
    }

    if (spec.kind === 'list') {
      found.push({
        id: spec.id,
        part: 'top',
        repeat: 'none',
        list: { template: hit.name, source: 'overview' }
      });
      continue;
    }

    // slots：块内文本图层名就是键名，数据来源由 source 前缀区分。
    const slots: Record<string, SlotDecl> = {};
    for (const t of texts) {
      const key = t.name.trim();
      if (!key || key === hit.name) continue;
      if (key.includes('/')) continue; // 结构性名字（正文/规则）不是键
      slots[key] = { kind: 'text', name: key, source: `${spec.source ?? 'review'}.${key}` };
    }
    if (Object.keys(slots).length === 0) {
      gaps.push(
        gap(
          `「${hit.name}」块里没有可识别的键名文本`,
          '该块本轮不会被声明，渲染时保持模板原文',
          '给每个数据项一个独立文本图层（图层名 = 键名）后重编'
        )
      );
      continue;
    }
    found.push({ id: spec.id, part: 'top', repeat: 'none', slots });
  }

  return found;
}

/**
 * 生成草案：能力等价声明 + 顶部结构外块。所有块 `draft: true`。
 */
export function draftLayout(input: LayoutDraftInput): LayoutDraft {
  const base = generateLayout(input.caps, input.roleBlock);
  const gaps: CompileGap[] = [];
  const topNodes = input.topNodes ?? [];
  const extras = topNodes.length > 0 ? extraBlocks(topNodes, gaps) : [];
  // 复用的 id 不允许重复：能力声明已占用的 id 跳过并记 gap。
  const used = new Set(base.blocks.map((b) => b.id));
  for (const block of extras) {
    if (used.has(block.id)) {
      gaps.push(
        gap(
          `草案块 id「${block.id}」与能力声明重复`,
          '该块未加入草案',
          '改草案块的 id 后重编'
        )
      );
      continue;
    }
    used.add(block.id);
    base.blocks.push(block);
  }

  const layout: LayoutDecl = { schemaVersion: base.schemaVersion, blocks: markDraft(base.blocks) };
  if (topNodes.length > 0) checkSlots(layout, topNodes, gaps);
  return { layout, gaps };
}
