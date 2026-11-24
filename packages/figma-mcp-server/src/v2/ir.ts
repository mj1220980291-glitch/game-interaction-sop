/**
 * v2 IR (Intermediate Representation) — the parsed, validated form of a
 * v2 Markdown interaction-doc.
 *
 * Spec: skills/game-interaction-sop/references/markdown-v2-spec.md
 *
 * The IR is intentionally flat and dumb. It carries no Figma node IDs,
 * no coordinates, no anchors. Those are the renderer's job.
 */

/** v2 角色名单。任何 @角色 都必须落在这 7 个里面。 */
export const ROLE_NAMES = [
  '程序',
  'GUI',
  '拼接',
  '美术',
  '动效',
  '音频',
  '策划'
] as const;

export type RoleName = (typeof ROLE_NAMES)[number];

/** 文件头 4 字段。 */
export interface DocHeader {
  /** # [需求名称] 一级标题 */
  title: string;
  /** 跟进UI */
  owner: string;
  /** 需求组 */
  group: string;
  /** 易协作链接（原文，不做 URL 校验：允许 #待补充） */
  ticketLink: string;
  /** 最后更新时间（原文） */
  lastUpdate: string;
}

/** ## 设计总览 */
export interface DesignOverview {
  /** ### 功能背景 段正文 */
  background: string;
  /** ### 核心交互 段正文 */
  coreInteraction: string;
}

/**
 * 一个簇内的分组单元。
 *
 * 作者在 `### 簇` 内部可以用 `#### 子分类标题` 把 bullets 切成若干组。
 * 没有 `####` 时，parser 自动包出一个 title=null 的默认分组。
 */
export interface BulletGroup {
  /**
   * 子分类标题文本（已 trim）。
   * - 非 null：由作者写的 `#### 小标题` 提供
   * - null   ：隐式默认分组（簇内无任何 `####`，或 `####` 之前有游离 bullets）
   */
  title: string | null;
  /** 归属该分组的 bullet 内容，不含开头 `- ` 标记 */
  bullets: string[];
}

/**
 * 一个 ### 语义簇。属于某个 ## NN. [界面名称] 章节。
 * order = 章节内 1, 2, 3... ，等于该图上对应气泡编号。
 */
export interface SemanticCluster {
  /** 章节内序号，从 1 开始连号 */
  order: number;
  /** ### 标题文本（已 trim） */
  title: string;
  /** @角色 行解析出的角色集合（已去重，按出现顺序） */
  roles: string[];
  /**
   * 分组列表，至少 1 个元素（`C2_ROLE_LINE_MISSING` 的残缺簇除外，为空数组）。
   * - 无 `####` → 1 个 title=null 的默认分组，bullets 即原全部 bullets。
   * - 有 `####` → 按出现顺序排列；若 `####` 之前有游离 bullets，
   *   则额外在 index=0 插入 title=null 的隐式前置分组并 emit W3 警告。
   */
  groups: BulletGroup[];
  /**
   * `groups` 拍平后的全部 bullet，等价于 `groups.flatMap(g => g.bullets)`。
   *
   * 保留此字段的理由：它是「整簇有没有配图 bullet」「整簇一共几条」这类
   * 跨分组判断的天然载体（见 render.ts 的 `needsImage` / 章节级统计），
   * 用它比每处都写一遍 flatMap 更不容易漏。**它是派生字段**，
   * parser 是唯一写入方，任何按分组渲染的逻辑都必须读 `groups`。
   */
  bullets: string[];
}

/**
 * 一个 ## NN. [界面名称] 章节。
 * index = 章节序号（"01", "02", ...），保留为字符串以保留零填充。
 */
export interface InterfaceSection {
  /** "01" / "02" / ... */
  index: string;
  /** 数字形态，1 / 2 / ...，便于排序与校验连续性 */
  indexNum: number;
  /** 界面名称（## NN. 后面的文本，已 trim） */
  name: string;
  /** ### 语义簇列表，至少 1 个 */
  clusters: SemanticCluster[];
  /**
   * 是否为"全局规范"章节（无独立交互图，仅描述组件/规范/汇总等）。
   * 命中规则：`name` 包含关键词 `全局 / 规范 / 组件 / 汇总 / 展示汇总`。
   * renderer 在此类章节上跳过"主图贴图"与"气泡布点"两步，只渲染右栏说明块。
   */
  isGlobalSpec: boolean;
  /**
   * 章节标题下的 `状态说明：<文本>`（可选）。写在 `## NN. 名称` 之后、第一个
   * `###` 之前；渲染时写进模板的 `状态说明` 槽位，没写就不动模板占位（D9）。
   */
  statusNote?: string;
}

/**
 * `## 需求概述` 下的一条：`### 小标题` + 正文。
 */
export interface OverviewNote {
  /** `### 小标题` 文本（已 trim） */
  title: string;
  /** 小标题下的正文（已 trim） */
  body: string;
}

/** `## 修订记录` 表格的一行；列顺序可变，解析后按语义归一。 */
export interface RevisionEntry {
  date: string;
  person: string;
  content: string;
  reason: string;
}

/** `## 审核情况` 的一行 `键名：值`。 */
export interface ReviewEntry {
  key: string;
  value: string;
}

/** `## 跟进人` 的一行 `键名：值`（策划 / UX / GUI / 程序 …）。 */
export type OwnerEntry = ReviewEntry;

/** v2 IR 根。 */
export interface DocIR {
  header: DocHeader;
  overview: DesignOverview;
  sections: InterfaceSection[];
  /** `## 需求概述` 条目；无该段时为空数组。 */
  overviewNotes: OverviewNote[];
  /** `## 修订记录` 行；无该段时为空数组。 */
  revisions: RevisionEntry[];
  /** `## 审核情况` 键值行；无该段时为空数组。 */
  review: ReviewEntry[];
  /** `## 跟进人` 键值行；无该段时为空数组。 */
  owners: OwnerEntry[];
}

// --- 错误码 ----------------------------------------------------------------

/**
 * 强校验错误码。任何一项 → 引擎拒绝写 Figma。
 *
 * 编号约定：
 *   H* — Header  (文件头)
 *   O* — Overview (设计总览)
 *   S* — Section (## 章节级)
 *   C* — Cluster (### 语义簇级)
 *   H_* — sub-Group (#### 簇内子分类级)
 */
export const HARD_ERROR_CODES = {
  H1_HEADER_MISSING: 'V2_H1_HEADER_MISSING',
  H2_TITLE_MISSING: 'V2_H2_TITLE_MISSING',
  O1_OVERVIEW_MISSING: 'V2_O1_OVERVIEW_MISSING',
  O2_OVERVIEW_SUBSECTIONS_INVALID: 'V2_O2_OVERVIEW_SUBSECTIONS_INVALID',
  S1_NO_SECTIONS: 'V2_S1_NO_SECTIONS',
  S2_SECTION_INDEX_NOT_CONTIGUOUS: 'V2_S2_SECTION_INDEX_NOT_CONTIGUOUS',
  C1_NO_CLUSTERS: 'V2_C1_NO_CLUSTERS',
  C2_ROLE_LINE_MISSING: 'V2_C2_ROLE_LINE_MISSING',
  /** G1 — `####` 出现在 `## NN.` 直属内容区（`###` 之前） */
  H_H4_ORPHAN: 'V2_H_H4_ORPHAN',
  /** G2 — `####` 标题显示宽度 > 24 */
  H_GROUP_TITLE_LEN_OVERFLOW: 'V2_H_GROUP_TITLE_LEN_OVERFLOW',
  /** G3 — 同一簇内 `####` 标题重复（大小写不敏感） */
  H_GROUP_TITLE_DUPLICATE: 'V2_H_GROUP_TITLE_DUPLICATE',
  /** R1 — `## 修订记录` 段存在，但不是合法 Markdown 表格（无表头 / 无分隔行 / 行列数不一致） */
  R1_REVISION_TABLE_INVALID: 'V2_R1_REVISION_TABLE_INVALID',
  /** R2 — 修订表列不合规：缺四列之一，或出现未知名列 */
  R2_REVISION_COLUMNS_INVALID: 'V2_R2_REVISION_COLUMNS_INVALID'
} as const;

export type HardErrorCode = (typeof HARD_ERROR_CODES)[keyof typeof HARD_ERROR_CODES];

/**
 * 软约束警告码。引擎照常写 Figma，但提醒用户。
 */
export const SOFT_WARNING_CODES = {
  W1_UNKNOWN_ROLE: 'V2_W1_UNKNOWN_ROLE',
  W2_DEAD_CATEGORY_CLUSTER_NAME: 'V2_W2_DEAD_CATEGORY_CLUSTER_NAME',
  /** W5 — `####` 之前存在游离 bullet，分组与不分组混用 */
  W3_CLUSTER_MIXED_FREE_BULLETS_AND_GROUPS:
    'V2_W3_CLUSTER_MIXED_FREE_BULLETS_AND_GROUPS',
  /** T9 — 同组内状态行之间夹着普通规则 */
  W_STATE_LINES_SCATTERED: 'V2_W_STATE_LINES_SCATTERED',
  /** 状态行仍使用 `状态·` / `状态｜` 前缀 */
  W_LEGACY_STATE_PREFIX: 'V2_W_LEGACY_STATE_PREFIX',
  /** render — 正文字体族没有可用的粗体字重，状态名未加粗 */
  W_STATE_BOLD_UNAVAILABLE: 'V2_W_STATE_BOLD_UNAVAILABLE',
  /** render — assetMap 的键匹配不到任何章节 / 配图 */
  W_ASSET_KEY_UNMATCHED: 'V2_W_ASSET_KEY_UNMATCHED',
  /** render — 单张配图填充失败（源节点不存在、导出失败等），占位保留文案 */
  W_FIGURE_FILL_FAILED: 'V2_W_FIGURE_FILL_FAILED',
  /**
   * render — md 声明了 `配图：`，但 assetMap 里没有对应 key。
   * 占位灰板留着不难看，难的是没人知道图漏了——以前这条是完全静默的。
   */
  W_FIGURE_ASSET_MISSING: 'V2_W_FIGURE_ASSET_MISSING',
  /** render — 带 @职能 的条目找不到对应「职能标记」变体，降级为普通正文 */
  W_ROLE_BLOCK_MISSING: 'V2_W_ROLE_BLOCK_MISSING',
  /** render — 模板没有配图槽（`figure = none`），md 里的配图被丢弃 */
  W_FIGURE_DROPPED: 'V2_W_FIGURE_DROPPED',
  /** render — 模板不支持图上标号（`badgeSlot` 非 container），标号未摆放 */
  W_BADGE_UNPLACED: 'V2_W_BADGE_UNPLACED',  /** 渲染成功但验收截图导出失败（不影响文档本身） */
  W_SCREENSHOT_FAILED: 'V2_W_SCREENSHOT_FAILED',
  /** render — 顶部部件里没有总览槽位，总览内容未写入 */
  W_OVERVIEW_SLOTS_MISSING: 'V2_W_OVERVIEW_SLOTS_MISSING',
  /** render — 渲染产物与 IR 对不上，对应部分未打标记，之后无法同步 */
  W_STAMP_LAYOUT_MISMATCH: 'V2_W_STAMP_LAYOUT_MISMATCH',
  /** render — 打标记失败，文档可用但无法同步 */
  W_STAMP_FAILED: 'V2_W_STAMP_FAILED',
  /** reconcile — 多个节点携带同一个标记 id（设计师复制了节点），只认第一个 */
  W_DUPLICATE_STAMP: 'V2_W_DUPLICATE_STAMP',
  /** render — 隐藏备用池没删干净（Bridge 超时），节点仍隐藏，不影响成图 */
  /** render — 模板自带的职能行没能按 md 角色隐藏/清空（Bridge 超时） */
  W_ROLE_CARRIER_LEFT: 'V2_W_ROLE_CARRIER_LEFT',
  /** markdown — 模板不表达职能（roleAnnotation = none），写了 `@角色` 行会被忽略 */
  W_ROLE_LINE_IGNORED: 'V2_W_ROLE_LINE_IGNORED',
  /**
   * 同步 — 职能组件实例里有多个非标签 TEXT，无法确定哪个承载正文。
   * 按文档序取第一个，并告警（变体应只有一个正文 TEXT）。
   */
  W_ROLE_BODY_AMBIGUOUS: 'V2_W_ROLE_BODY_AMBIGUOUS',
  W_HIDDEN_POOL_LEFT: 'V2_W_HIDDEN_POOL_LEFT',
  /**
   * render — 模板包已命中，但调用方仍传了 `template.fileKey/nodeId`。
   * 这两个字段只影响 legacy 模板寻址，不影响模板包查找，传了等于没传。
   */
  W_TEMPLATE_ARG_IGNORED: 'V2_W_TEMPLATE_ARG_IGNORED',
  /**
   * render — 正文层的段落对齐被归一化为 LEFT（模板原为 CENTER 等）。
   * 一条聚合，带被改的条数；逐条报会把真问题埋掉（真机 102 条）。
   */
  W_TEXT_ALIGN_NORMALIZED: 'V2_W_TEXT_ALIGN_NORMALIZED',
  /** render — 同时给了 `position` 与 `autoPlace`，按 `position` 落点。 */
  W_POSITION_OVERRIDE: 'V2_W_POSITION_OVERRIDE',
  /** render — `autoPlace` 算不出空位（拿不到页面子节点），回落 `(0,0)`。 */
  W_AUTOPLACE_FALLBACK: 'V2_W_AUTOPLACE_FALLBACK',
  /** render — 第一轮渲染遇到瞬时连接错误，整轮重试了一次。 */
  W_RENDER_RETRIED: 'V2_W_RENDER_RETRIED',
  /** render — 该簇没有给 `badgeAnchors`，标号退回模板网格（位置是示意位）。 */
  W_BADGE_ANCHOR_MISSING: 'V2_W_BADGE_ANCHOR_MISSING',
  /** render — 锚点坐标不在 0–1，已夹到图内。 */
  W_BADGE_ANCHOR_OUT_OF_RANGE: 'V2_W_BADGE_ANCHOR_OUT_OF_RANGE',
  /**
   * render — 整份文档一个锚点都没传，所有标号落在模板网格上。
   * 以前这条是完全静默的，调用方无从判断标号是否与主图控件对位。
   */
  W_BADGE_ANCHOR_DEFAULTED: 'V2_W_BADGE_ANCHOR_DEFAULTED',
  /** render — 文本锚点 `text` 在主图里找不到（或主图里没有文本可匹配）。 */
  W_BADGE_ANCHOR_TEXT_NOT_FOUND: 'V2_W_BADGE_ANCHOR_TEXT_NOT_FOUND',
  /** render — 文本锚点命中多个控件，取了第一个。用 `occurrence` 指定。 */
  W_BADGE_ANCHOR_TEXT_AMBIGUOUS: 'V2_W_BADGE_ANCHOR_TEXT_AMBIGUOUS',
  /**
   * render — 标号摆放后自检：容器里的标号数与簇数不符（多/少）。
   * M3 出现过「返回 bubbleCount:16，画布上 03 章少一个」这类无声丢失。
   */
  W_BADGE_COUNT_MISMATCH: 'V2_W_BADGE_COUNT_MISMATCH',
  /** render — 章节部件里找不到主图槽，该章的主图资产未落图。 */
  W_MAIN_SLOT_MISSING: 'V2_W_MAIN_SLOT_MISSING',
  /**
   * render — 章级多图被截断：超过 `geometry.mainImage.maxStack`，或模板主图槽外
   * 没有竖向容器（旧模板）时只落第一张。不静默丢图。
   */
  W_CHAPTER_IMAGE_CLIPPED: 'V2_W_CHAPTER_IMAGE_CLIPPED',
  /** render — md 写了 `状态说明：…`，但模板章节里没有同名槽位。 */
  W_CHAPTER_STATUS_SLOT_MISSING: 'V2_W_CHAPTER_STATUS_SLOT_MISSING',
  /** parse — 同一章写了多行 `状态说明：…`，取第一行。 */
  W_CHAPTER_STATUS_DUPLICATED: 'V2_W_CHAPTER_STATUS_DUPLICATED',
  /**
   * render — 配图槽的几何归一后仍不满足不变式（子节点越框 / 文案被压扁）。
   * 克隆出来的槽以前从不归尺寸：第 2 张起整组塌掉也是零告警。
   */
  W_FIGURE_SLOT_GEOMETRY: 'V2_W_FIGURE_SLOT_GEOMETRY',
  /**
   * reconcile — 槽级填图（含缩放/裁剪）失败，退化成「只把图刷进矩形」。
   * 图还在，但尺寸不会再按源图比例调；以前这种情况是整张图丢掉。
   */
  W_FIGURE_FILL_FALLBACK: 'V2_W_FIGURE_FILL_FALLBACK',
  /**
   * reconcile — 重新插入的配图槽原本有图（stamp 里带 imageHash），但这次没给资产。
   * 槽是新建的空槽，旧图不会自己回来；以前是无声丢图。
   */
  W_FIGURE_IMAGE_LOST: 'V2_W_FIGURE_IMAGE_LOST',
  /**
   * render — 模板声明了 `roleAnnotation: 'inline-suffix'`（把职能拼进标题），
   * 引擎尚未实现。以前是静默：职能条目直接消失，文档里搜不到任何 @职能。
   */
  W_ROLE_ANNOTATION_UNSUPPORTED: 'V2_W_ROLE_ANNOTATION_UNSUPPORTED',
  /**
   * reconcile — 模板包缺失 / 指纹变了，但调用方显式要求（或给了 componentKey）
   * 继续增量同步。旧文档按 adopt 流程继续，指纹在成功后重打。
   */
  W_PACK_ADOPTED: 'V2_W_PACK_ADOPTED',
  /**
   * render — 没传 `phase1Signoff`。Phase 1 完成声明是 Phase 2 的硬门禁，
   * 引擎只软提醒（老调用方不该被这条挡住）。
   */
  W_PHASE1_SIGNOFF_MISSING: 'V2_W_PHASE1_SIGNOFF_MISSING',
  /**
   * reconcile — 模板包缺失（adopt）时本轮不能新建节点：需要新增的界面/簇/条目
   * 记在 `conflicts`（kind: `needs-new-node`）里，其余改动照常写入。
   */
  W_RECONCILE_NO_CREATE: 'V2_W_RECONCILE_NO_CREATE',
  /**
   * render/reconcile — 写操作遇到 Bridge 超时或断连后，引擎做了一次状态对账：
   * 返回体的 changes / sideEffects 就是已经落地的部分，重跑同参数是幂等的。
   */
  W_WRITE_TIMEOUT_RECONCILED: 'V2_W_WRITE_TIMEOUT_RECONCILED',
  /**
   * render — 只给了 template.fileKey、没给 target.fileKey：已按模板所在文件写入
   * （以前是静默写进 Figma 当前活动文件，与调用方的模板地址无关）。
   */
  W_TARGET_FROM_TEMPLATE: 'V2_W_TARGET_FROM_TEMPLATE',
  /**
   * render — 正文文字与它下面那层实心背景的对比度低于阈值，字压字看不清。
   * 真机（2026-11-04）：模板正文是 `#EEEEEE`，pack 丢了底色 → 白底浅字，整章不可读。
   * 只告警不判错：低对比也可能是设计有意为之（水印、装饰文本）。
   */
  W_TEXT_CONTRAST_LOW: 'V2_W_TEXT_CONTRAST_LOW',
  /**
   * render — 本次用的 pack 缺观感字段（`docBackground` / `sectionShell`），
   * 走了默认值。缺字段不算错（不同模板结构可以不同），但使用者要知道「为什么
   * 这次底色/外框跟以前不一样」。
   */
  W_PACK_GEOMETRY_DEFAULTED: 'V2_W_PACK_GEOMETRY_DEFAULTED',
  /**
   * render/compile — 能力表（`capability-contract.ts`）声明的写法与实现不一致：
   * 解析闸门松紧、渲染分支或契约文案有一处没跟上表。只告警不中断——渲染照旧，
   * 但按契约写的 md 可能被拒收、或产物与契约不符，排查从这里开始。
   */
  W_CAPABILITY_CONTRACT_MISMATCH: 'V2_W_CAPABILITY_CONTRACT_MISMATCH',
  /**
   * markdown — `## 审核情况` 里的键在模板结构声明中没有对应槽位。
   * 解析照常成功；该键在渲染期被忽略，所以提前提醒作者。
   */
  W_REVIEW_KEY_UNMAPPED: 'V2_W_REVIEW_KEY_UNMAPPED',
  /** layout — 声明的槽位在实例里不存在（块级唯一来源，含旧 header 判定）。 */
  W_TEMPLATE_LAYOUT_SLOT_MISSING: 'V2_W_TEMPLATE_LAYOUT_SLOT_MISSING',
  /** layout — 部件里有节点未被任何声明使用（有数据也没地方写）。 */
  W_TEMPLATE_LAYOUT_BLOCK_HIDDEN: 'V2_W_TEMPLATE_LAYOUT_BLOCK_HIDDEN',
  /** layout — pack 里的声明仍是未确认草案。 */
  W_TEMPLATE_LAYOUT_DRAFT_UNCONFIRMED: 'V2_W_TEMPLATE_LAYOUT_DRAFT_UNCONFIRMED',
  /** reconcile — 同一容器里出现多个相同的 `blockId/slotId` 标识，无法唯一定位。 */
  W_TEMPLATE_LAYOUT_IDENTITY_AMBIGUOUS: 'V2_W_TEMPLATE_LAYOUT_IDENTITY_AMBIGUOUS',
  /**
   * @deprecated 兼容别名：与 `W_TEMPLATE_LAYOUT_SLOT_MISSING` 同一判定、同一取值，
   * 只为不破坏既有引用保留。
   */
  W_HEADER_SLOT_MISSING: 'V2_W_TEMPLATE_LAYOUT_SLOT_MISSING'
} as const;

export type SoftWarningCode =
  (typeof SOFT_WARNING_CODES)[keyof typeof SOFT_WARNING_CODES];

export interface ValidationIssue<C extends string = string> {
  code: C;
  message: string;
  /** 与问题相关的 Markdown 行号（1-based），可选 */
  line?: number;
  /** 上下文，例如哪个章节 / 哪个簇 */
  context?: string;
}

export type HardError = ValidationIssue<HardErrorCode>;
export type SoftWarning = ValidationIssue<SoftWarningCode>;

export interface ParseResult {
  ok: boolean;
  /** 强校验失败时也可能拿到部分 IR，便于 IDE / 错误高亮；但 renderer 不应使用 */
  ir?: DocIR;
  errors: HardError[];
  warnings: SoftWarning[];
}
