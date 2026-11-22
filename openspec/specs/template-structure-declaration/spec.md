# template-structure-declaration

## Purpose

模板结构声明：pack 声明「有哪些块、槽位怎么映射、重复策略、角色/标号形态」；声明是渲染 / 同步 / 契约文案的唯一运行时路径，老 pack 由默认声明生成器补等价声明。

## Requirements

### Requirement: 模板结构 SHALL 由 pack 声明描述

pack SHALL 通过 `layout.blocks` 声明文档结构：每个 block SHALL 声明稳定 `id`、所用部件（`part`）、循环来源（`repeat`）、槽位映射（`slots` / `list` / `table`）、角色组件形态（`roles`）与标号形态（`badge`）。声明 SHALL 只描述结构与槽位，SHALL NOT 描述样式或几何。

#### Scenario: 声明完整
- **WHEN** pack 含 `schema_version: 2` 与 `layout.blocks`
- **THEN** 加载 SHALL 成功，且渲染、同步、契约文案 SHALL 全部以该声明为准

#### Scenario: 声明缺字段
- **WHEN** 某个 block 既没有 `slots` 也没有 `list` / `table` / `roles` / `badge`
- **THEN** 加载 SHALL 报硬错误，指出 block id 与缺失的字段类别

### Requirement: 声明 SHALL 是唯一运行时路径

渲染、同步对账与契约文案生成 SHALL 读取声明；SHALL NOT 保留「按写死槽位名查找」的第二条运行路径。无声明的老 pack SHALL 由默认声明生成器生成等价声明后走同一路径。

#### Scenario: 老 pack 无声明
- **WHEN** pack 为 `schema_version: 1`（无 `layout`）
- **THEN** 引擎 SHALL 用默认声明生成器生成声明，并 SHALL NOT 走另一套渲染逻辑

#### Scenario: 有/无声明等价
- **WHEN** 同一 pack 分别「带显式声明」与「由生成器生成声明」渲染同一份 md
- **THEN** 两棵产物树的节点名、文字、结构与位置 SHALL 逐节点一致

### Requirement: 默认声明生成器 SHALL 以能力表为输入

无声明 pack 的默认声明 SHALL 由 8 项能力取值推导（`overview` / `clusterGroups` / `badgeSlot` / `numberBadge` / `roleAnnotation` / `figure` / `hiddenPool` / `column`）。渲染期 SHALL NOT 直接读取能力枚举。

#### Scenario: 逐项推导
- **WHEN** pack 声明 `roleAnnotation = component-variant`
- **THEN** 生成的声明 SHALL 含 `roles` 段（`职能标记=` 前缀、`文本` 标签槽、三类变体 key），且渲染 SHALL 只依据该段工作

### Requirement: 声明 SHALL 在编译期生成并经人工确认

`figma_compile_template(phase=compile)` SHALL 在收编 / 空壳化 / 归一化之后生成声明草案并写回 pack；草案 SHALL 带 `draft: true`。声明中的槽位 SHALL 在部件中存在，缺失时 SHALL 记 gap；导致渲染必失败的声明 SHALL 使 `phase=verify` 失败。

#### Scenario: 生成草案
- **WHEN** 编译一个含「跟进人 / 修订记录 / 审核 / 需求概述」块的源模板
- **THEN** 生成的 pack SHALL 含对应 block（带 `draft: true`），且每个 block 的槽位 SHALL 指向真实存在的节点

#### Scenario: 声明指向不存在的节点
- **WHEN** 声明中某槽位的 `name` 在部件里找不到
- **THEN** 编译 SHALL 记 gap（含 block id 与槽位名），SHALL NOT 静默忽略

### Requirement: 角色与标号形态 SHALL 由声明决定

角色标签 SHALL 由声明的 `roles.variants`（角色 → 变体 key）与 `roles.labelSlot` 决定；标号 SHALL 由 `badge.mode` 决定（`container` 克隆母版 / `instance` 改实例内数字 / `none` 不生成）。引擎 SHALL NOT 内置对 `职能标记=` 前缀或 `气泡` 容器的假设。

#### Scenario: 非默认角色组件集
- **WHEN** 声明 `roles.componentSetKey` 指向 `职位=GUI注意` 组件集，且 `variants` 把 `GUI` 映射到该组件集的变体 key
- **THEN** 渲染 SHALL 实例化该变体，SHALL NOT 使用 `职能标记=` 组件

#### Scenario: 序号实例形态
- **WHEN** 声明 `badge.mode = instance` 且给出实例内数字槽位
- **THEN** 渲染 SHALL 复用标题行里的序号实例并只改数字，SHALL NOT 克隆标号母版

### Requirement: 新增顶部块 SHALL 可由 md 提供数据

声明中类型为 `list`（来源 `overview`）与 `table`（修订记录）的块 SHALL 从 md 新增段读取数据并按行序填充。数据缺失时 SHALL 对该块零写入（不克隆、不清空、不改文字），产物 SHALL 保留模板源文案作为占位；对账 SHALL 将该块视为 foreign 保留，SHALL NOT 自动删除或改写。

#### Scenario: 修订记录多行
- **WHEN** md 的 `## 修订记录` 表格有 3 行数据，模板行模板只有 1 行
- **THEN** 渲染 SHALL 克隆行到 3 行，并按表头列名映射到声明中的列槽位

#### Scenario: 模板行多于数据行
- **WHEN** md 修订表有 2 行数据，模板表有 4 行
- **THEN** 渲染 SHALL 删除多余 2 行模板行，产物行数 SHALL 等于 2

#### Scenario: 无数据
- **WHEN** md 没有 `## 需求概述` 段
- **THEN** 渲染 SHALL 不写入对应块，产物 SHALL 保留模板源文案，对账 SHALL 将其标为 foreign 并保留

### Requirement: 多个 block MAY 复用同一部件

多个 block MAY 指向同一 `componentKey`；每个 block 的 `id` SHALL 唯一。两个 block 解析到同一节点（`name` 归一化后或 `nodeId` 相同）时，校验 SHALL 报硬错误 `V2_E_TEMPLATE_LAYOUT_SLOT_CONFLICT`。

#### Scenario: 槽位重叠
- **WHEN** `top-header` 与 `top-review` 都声明槽位 `name: "负责人"`
- **THEN** 编译期 SHALL 失败，错误信息 SHALL 给出两个 block 的 id 与重叠槽位名

### Requirement: 标号编号策略 SHALL 可声明

`repeat: 'clusters'` 的 block MAY 声明 `numbering`：`per-section`（默认，每章从 1 重启，等价现有行为）或 `global`（整篇连续）。声明 SHALL 与 `badge.mode` 正交（`container` / `instance` / `none` 均适用）。首版 SHALL NOT 支持自定义格式串。

#### Scenario: 每章重置（默认）
- **WHEN** 声明未写 `numbering`，文档有 2 章各 3 簇
- **THEN** 渲染出的标号 SHALL 为 `1 2 3` / `1 2 3`，与现有 `badgeCount` 行为一致

#### Scenario: 整篇连续
- **WHEN** 声明 `numbering: global`，文档有 2 章各 3 簇
- **THEN** 渲染出的标号 SHALL 为 `1 2 3` / `4 5 6`

### Requirement: 声明草案确认 SHALL 由专用工具完成

草案确认 SHALL 通过 `figma_confirm_template_layout` 工具完成：工具接收修正指令（`accept` / `setSlot` / `setPart` / `removeBlock` / `addBlock`），SHALL 执行同一套 `validateLayout()` 校验与槽位重叠校验，通过后清除 `draft` 并写回 pack，返回修改 diff。`phase=verify` 对残留 `draft` SHALL 只发 `V2_W_TEMPLATE_LAYOUT_DRAFT_UNCONFIRMED` 警告且 SHALL NOT 失败。

#### Scenario: 确认草案
- **WHEN** pack 中某 block 带 `draft: true`，调用工具 `accept` 该 block
- **THEN** 该 block 的 `draft` SHALL 被移除，pack 写回成功，返回值 SHALL 含前后 diff

#### Scenario: 确认时槽位冲突
- **WHEN** 确认请求引入与已有 block 重叠的槽位
- **THEN** 工具 SHALL 拒绝并返回 `V2_E_TEMPLATE_LAYOUT_SLOT_CONFLICT`，pack SHALL 保持不变

### Requirement: 告警 SHALL 有单一来源

声明相关的校验 SHALL 统一产出 `V2_W_TEMPLATE_LAYOUT_*` 组（`SLOT_MISSING` / `IDENTITY_AMBIGUOUS` / `BLOCK_HIDDEN` 等）；旧的 `V2_W_HEADER_SLOT_MISSING` 等 SHALL 作为同一判定的兼容别名，SHALL NOT 存在第二个判定点。

#### Scenario: 槽位缺失
- **WHEN** 渲染期发现声明的槽位在实例中不存在
- **THEN** SHALL 只发一条 `V2_W_TEMPLATE_LAYOUT_SLOT_MISSING`（带 block id、槽位名），SHALL NOT 同时再发旧的 header 级告警
