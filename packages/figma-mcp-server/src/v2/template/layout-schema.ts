/**
 * 模板结构声明（`layout.blocks`）的 schema 与校验。
 *
 * 声明是渲染/对账/契约文案的唯一运行时路径：它只回答「模板里有哪些块、
 * 每块承载什么数据、重复与组件形态如何」，不描述样式与几何。
 *
 * Spec: openspec/changes/declare-template-structure/specs/template-structure-declaration/spec.md
 */

export const LAYOUT_SCHEMA_VERSION = 1;

export type BlockPart = 'top' | 'chapter' | 'cluster' | 'footer';

export type BlockRepeat = 'sections' | 'clusters' | 'none';

/** 槽位承载方式：文字 / 组件实例 / 分组（其内部子节点由渲染器按来源解析）。 */
export type SlotKind = 'text' | 'instance' | 'group';

export interface SlotDecl {
  kind: SlotKind;
  /** 部件内定位：名字（归一化后）或 nodeId；两者二选一。 */
  name?: string;
  nodeId?: string;
  /** 写入来源：md 字段 / IR 节点 / 常量。 */
  source: string;
}

export interface ListDecl {
  /** 行模板（克隆源）在部件内的名字。 */
  template: string;
  source: 'overview' | 'bullets' | 'revisions';
}

export interface TableDecl {
  /** 行模板（克隆源）在部件内的名字。 */
  template: string;
  /** 表格列名 → 槽位名。 */
  columns: Record<string, string>;
}

/**
 * 角色标签形态。
 *
 * `component` 实例化组件变体；`suffix` 把角色拼进条目句尾；`none` 不表达职能。
 * 三者与 `RenderRule.roleBlocks` 一一对应。
 */
export interface RolesDecl {
  mode: 'component' | 'suffix' | 'none';
  /** 变体来源组件集；跨文件时用已发布 key。 */
  componentSetKey?: string;
  /** 变体名前缀（缺省 `职能标记=`）。 */
  variantPrefix?: string;
  /** 变体里承载文字的图层名。 */
  labelSlot?: string;
  /** 角色 → 变体 key。 */
  variants?: Record<string, string>;
}

export interface BadgeDecl {
  mode: 'container' | 'instance' | 'none';
  /** `container` 模式的母版容器名字。 */
  container?: string;
  /** 承载数字的槽位名（`container` 取母版内文字，`instance` 取实例内文字）。 */
  labelSlot?: string;
}

export interface BlockDecl {
  /** 稳定标识，进 stamp；同一 pack 内唯一，跨 block 可复用同一部件。 */
  id: string;
  part: BlockPart;
  /** 循环来源（章节 / 簇 / 单次）。 */
  repeat?: BlockRepeat;
  /** 编译期生成的草案未确认标记。 */
  draft?: boolean;
  slots?: Record<string, SlotDecl>;
  list?: ListDecl;
  table?: TableDecl;
  roles?: RolesDecl;
  badge?: BadgeDecl;
  /** 标号计数策略，仅 `repeat: 'clusters'` 生效；缺省 `per-section`（现状）。 */
  numbering?: 'per-section' | 'global';
  /** 隐藏备用池处理：keep 保留，delete 清理。 */
  hiddenPool?: 'keep' | 'delete';
}

export interface LayoutDecl {
  schemaVersion: number;
  blocks: BlockDecl[];
}

// --- 校验 ------------------------------------------------------------------

export const LAYOUT_ERROR_CODES = {
  /** 块既没有 slots，也没有 list / table / roles / badge。 */
  EMPTY_BLOCK: 'V2_E_TEMPLATE_LAYOUT_EMPTY_BLOCK',
  /** part / repeat / kind 等枚举取值非法。 */
  UNKNOWN_ENUM: 'V2_E_TEMPLATE_LAYOUT_UNKNOWN_ENUM',
  /** block id 为空或重复。 */
  DUPLICATE_ID: 'V2_E_TEMPLATE_LAYOUT_DUPLICATE_ID',
  /** 槽位 name / nodeId 二选一，且 source 非空。 */
  SLOT_ANCHOR: 'V2_E_TEMPLATE_LAYOUT_SLOT_ANCHOR',
  /** 两个 block 解析到同一节点（名字或 nodeId 相同）。 */
  SLOT_CONFLICT: 'V2_E_TEMPLATE_LAYOUT_SLOT_CONFLICT',
  /** `numbering` 只能出现在 `repeat: 'clusters'` 的块上。 */
  NUMBERING: 'V2_E_TEMPLATE_LAYOUT_NUMBERING',
  /** list / table 缺模板，或表格列映射为空。 */
  ROW_TEMPLATE: 'V2_E_TEMPLATE_LAYOUT_ROW_TEMPLATE',
  /** roles: component 模式缺 labelSlot，或 mode 非法。 */
  ROLES: 'V2_E_TEMPLATE_LAYOUT_ROLES',
  /** badge: container 模式缺 container，instance 模式缺 labelSlot。 */
  BADGE: 'V2_E_TEMPLATE_LAYOUT_BADGE'
} as const;

export type LayoutErrorCode = (typeof LAYOUT_ERROR_CODES)[keyof typeof LAYOUT_ERROR_CODES];

export interface LayoutIssue {
  code: LayoutErrorCode;
  message: string;
  blockId?: string;
  slotId?: string;
}

export interface LayoutValidation {
  ok: boolean;
  errors: LayoutIssue[];
}

const PARTS: readonly BlockPart[] = ['top', 'chapter', 'cluster', 'footer'];
const REPEATS: readonly BlockRepeat[] = ['sections', 'clusters', 'none'];
const SLOT_KINDS: readonly SlotKind[] = ['text', 'instance', 'group'];
const LIST_SOURCES: readonly ListDecl['source'][] = ['overview', 'bullets', 'revisions'];
const ROLE_MODES: readonly RolesDecl['mode'][] = ['component', 'suffix', 'none'];
const BADGE_MODES: readonly BadgeDecl['mode'][] = ['container', 'instance', 'none'];

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * 声明自检：只返回问题，不改声明、不抛异常。
 *
 * 除单块内的字段校验外，还做跨块校验：同一节点不得被两个 block 声明
 * （允许复用部件，但槽位不得重叠，避免双写）。
 */
export function validateLayout(layout: LayoutDecl): LayoutValidation {
  const errors: LayoutIssue[] = [];
  const push = (
    code: LayoutErrorCode,
    message: string,
    blockId?: string,
    slotId?: string
  ): void => {
    errors.push({ code, message, blockId, slotId });
  };

  if (!layout || !Array.isArray(layout.blocks) || layout.blocks.length === 0) {
    push(LAYOUT_ERROR_CODES.EMPTY_BLOCK, 'layout.blocks must be a non-empty array');
    return { ok: false, errors };
  }

  const seenIds = new Set<string>();
  /** `name:<归一化名>` / `nodeId:<id>` → 首个声明它的 block。 */
  const anchors = new Map<string, string>();

  for (const block of layout.blocks) {
    if (!nonEmpty(block.id)) {
      push(LAYOUT_ERROR_CODES.DUPLICATE_ID, 'block id must be a non-empty string');
      continue;
    }
    const id = block.id;
    if (seenIds.has(id)) {
      push(LAYOUT_ERROR_CODES.DUPLICATE_ID, `duplicate block id "${id}"`, id);
    }
    seenIds.add(id);

    if (!PARTS.includes(block.part)) {
      push(LAYOUT_ERROR_CODES.UNKNOWN_ENUM, `block "${id}" has unknown part "${String(block.part)}"`, id);
    }
    const repeat = block.repeat ?? 'none';
    if (!REPEATS.includes(repeat)) {
      push(LAYOUT_ERROR_CODES.UNKNOWN_ENUM, `block "${id}" has unknown repeat "${String(block.repeat)}"`, id);
    }

    const slotIds = Object.keys(block.slots ?? {});
    const hasContent =
      slotIds.length > 0 || block.list !== undefined || block.table !== undefined ||
      block.roles !== undefined || block.badge !== undefined;
    if (!hasContent) {
      push(
        LAYOUT_ERROR_CODES.EMPTY_BLOCK,
        `block "${id}" declares no slots / list / table / roles / badge`,
        id
      );
    }

    for (const slotId of slotIds) {
      const slot = (block.slots as Record<string, SlotDecl>)[slotId];
      if (!slot) {
        push(LAYOUT_ERROR_CODES.SLOT_ANCHOR, `slot "${slotId}" is missing`, id, slotId);
        continue;
      }
      if (!SLOT_KINDS.includes(slot.kind)) {
        push(LAYOUT_ERROR_CODES.UNKNOWN_ENUM, `slot "${slotId}" has unknown kind`, id, slotId);
      }
      const hasName = nonEmpty(slot.name);
      const hasNodeId = nonEmpty(slot.nodeId);
      if (hasName === hasNodeId) {
        push(
          LAYOUT_ERROR_CODES.SLOT_ANCHOR,
          `slot "${slotId}" must declare exactly one of name / nodeId`,
          id,
          slotId
        );
      }
      if (!nonEmpty(slot.source)) {
        push(LAYOUT_ERROR_CODES.SLOT_ANCHOR, `slot "${slotId}" has empty source`, id, slotId);
      }
      const anchor = hasName ? `name:${slot.name}` : hasNodeId ? `nodeId:${slot.nodeId}` : undefined;
      if (anchor) {
        const owner = anchors.get(anchor);
        if (owner && owner !== id) {
          push(
            LAYOUT_ERROR_CODES.SLOT_CONFLICT,
            `anchor ${anchor} declared by both block "${owner}" and block "${id}"`,
            id,
            slotId
          );
        } else if (!owner) {
          anchors.set(anchor, id);
        }
      }
    }

    if (block.numbering !== undefined) {
      if (repeat !== 'clusters') {
        push(
          LAYOUT_ERROR_CODES.NUMBERING,
          `block "${id}" declares numbering but repeat is "${repeat}"`,
          id
        );
      } else if (block.numbering !== 'per-section' && block.numbering !== 'global') {
        push(LAYOUT_ERROR_CODES.UNKNOWN_ENUM, `block "${id}" has unknown numbering`, id);
      }
    }

    if (block.list !== undefined) {
      if (!nonEmpty(block.list.template)) {
        push(LAYOUT_ERROR_CODES.ROW_TEMPLATE, `block "${id}" list.template is empty`, id);
      }
      if (!LIST_SOURCES.includes(block.list.source)) {
        push(LAYOUT_ERROR_CODES.UNKNOWN_ENUM, `block "${id}" has unknown list source`, id);
      }
    }

    if (block.table !== undefined) {
      if (!nonEmpty(block.table.template)) {
        push(LAYOUT_ERROR_CODES.ROW_TEMPLATE, `block "${id}" table.template is empty`, id);
      }
      const columns = Object.entries(block.table.columns ?? {});
      if (columns.length === 0) {
        push(LAYOUT_ERROR_CODES.ROW_TEMPLATE, `block "${id}" table.columns is empty`, id);
      }
      for (const [column, slot] of columns) {
        if (!nonEmpty(column) || !nonEmpty(slot)) {
          push(LAYOUT_ERROR_CODES.ROW_TEMPLATE, `block "${id}" has malformed column mapping`, id);
        }
      }
    }

    if (block.roles !== undefined) {
      if (!ROLE_MODES.includes(block.roles.mode)) {
        push(LAYOUT_ERROR_CODES.ROLES, `block "${id}" has unknown roles.mode`, id);
      } else if (block.roles.mode === 'component' && !nonEmpty(block.roles.labelSlot)) {
        push(
          LAYOUT_ERROR_CODES.ROLES,
          `block "${id}" roles.mode=component requires labelSlot`,
          id
        );
      }
      for (const [role, key] of Object.entries(block.roles.variants ?? {})) {
        if (!nonEmpty(role) || !nonEmpty(key)) {
          push(LAYOUT_ERROR_CODES.ROLES, `block "${id}" has malformed role variant`, id);
        }
      }
    }

    if (block.badge !== undefined) {
      if (!BADGE_MODES.includes(block.badge.mode)) {
        push(LAYOUT_ERROR_CODES.BADGE, `block "${id}" has unknown badge.mode`, id);
      } else if (block.badge.mode === 'container' && !nonEmpty(block.badge.container)) {
        push(LAYOUT_ERROR_CODES.BADGE, `block "${id}" badge.mode=container requires container`, id);
      } else if (block.badge.mode === 'instance' && !nonEmpty(block.badge.labelSlot)) {
        push(LAYOUT_ERROR_CODES.BADGE, `block "${id}" badge.mode=instance requires labelSlot`, id);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}
