# render-reconcile-parts Specification

## Purpose
TBD - created by archiving change parts-doc-reconcile-sync. Update Purpose after archive.
## Requirements
### Requirement: 多部件文档渲染后携带标记

`render_v2_markdown_to_figma` 走多部件渲染（模板包存在）时，SHALL 在渲染成功后给文档打 stamp；SHALL NOT 因为"部件文档暂不支持同步"而跳过。

`doc` 标记 SHALL 额外记录 `parts.structure = 'parts'` 与 `parts.packHash`；`packHash` SHALL 由四个部件的 component key 与模板包能力组合算出，同一模板包重编后 key 或能力变化时 SHALL 不同。

章节、簇、条目、槽位的标记种类与字段 SHALL 与「引擎节点携带隐藏标记」（`render-reconcile`）一致，差别只在挂载位置：

| kind | 挂在 |
|---|---|
| `section` | `界面说明N` 根帧 |
| `cluster` | 簇实例根帧 |
| `item` | `正文/规则` TEXT、`配图` RECTANGLE |
| `slot` | 说明栏容器（`sections`）、`#Title_Main` 所在标题块（`section.name`）、主图占位（`main`）、气泡（`bubbleFrame`）、标号（`bubble`）、顶部/结尾的模板残留（`template`） |

#### Scenario: parts 渲染产物可被同步

- **WHEN** 用模板包渲染一份文档
- **THEN** 返回 `ok:true`，根帧带 `doc` 标记且 `parts.structure = 'parts'`；随后以该根帧为 `target.rootId` 的同步 SHALL NOT 返回 `V2_NOT_STAMPED`

#### Scenario: 部件重编后指纹变化

- **WHEN** 模板包重编，簇部件的 component key 变化，用旧文档发起同步且未传 `forceReconcile`
- **THEN** 返回 `ok:false`，错误码 `V2_PACK_MISMATCH`，画布不变

#### Scenario: 指纹变化后强制 adopt

- **WHEN** 同样的旧文档，同步时传 `forceReconcile: true`
- **THEN** 同步 SHALL 按当前包完成，成功后重打 `parts.packHash`，并返回 `V2_W_PACK_ADOPTED`

#### Scenario: 当前没有模板包

- **WHEN** 旧 parts 文档发起同步，机器上没有模板包，但调用方传了 `template.componentKey`
- **THEN** SHALL 继续增量同步（跳过标号重排等依赖包能力的步骤），并返回 `V2_W_PACK_ADOPTED`

### Requirement: 角色按结构档案解析

同步 SHALL 依据 `doc` 标记的结构选择结构档案：`parts` 用统一槽位名（`左列` / `舞台` / `气泡` / `说明栏` / `配图` / `正文/规则` / `#Title_Main`），缺省用 `1:14` 图层名。

结构档案 SHALL 只描述命名与层级差异；序列对齐、手改判定、冲突分级、tombstone、锁与幂等的规则 SHALL 与 `render-reconcile` 完全一致。

#### Scenario: 同一份 markdown 同步两种结构的文档

- **WHEN** 一份 legacy 文档与一份 parts 文档由同一份 markdown 渲染而来，两份都用原始 markdown 再同步一次
- **THEN** 两者 SHALL 都返回 `changes` 为空

#### Scenario: 结构名不得串用

- **WHEN** parts 文档同步时读取到名为 `说明块01` 的外来节点
- **THEN** 该节点 SHALL 按外来节点处理，SHALL NOT 被当成簇容器

### Requirement: parts 文档的条目同步

`正文/规则` TEXT 与 `配图` RECTANGLE SHALL 按条目参与对齐与写入；配图条目 SHALL 支持单层矩形（没有外层 GROUP 与占位矩形两层结构）。

配图写入后 SHALL 清掉占位虚线描边，并记录新的 `imageHash`。

#### Scenario: 改一条正文

- **WHEN** markdown 把某簇第 2 条规则改写，设计师未动过它
- **THEN** 该 `正文/规则` 的文字被更新，`changes` 含 `{path, action:'update'}`

#### Scenario: 给裸配图槽换图

- **WHEN** markdown 中该配图的描述变了，`assetMap` 指向新的源节点
- **THEN** `配图` RECTANGLE 的填充被替换，描边为空，标记中的 `imageHash` 更新

### Requirement: 新增界面与簇由 parts 管线供给

同步需要新节点时，SHALL 用 parts 管线（同一模板包、同一页面）渲染一份临时文档，再从中搬出所需节点；SHALL NOT 克隆目标文件里的 `1:14`，SHALL NOT 复制目标文档里已有的簇作为原型。

临时文档 SHALL 在同步结束（成功或失败）后删除；中断遗留的临时文档 SHALL 在下次同步开始时清除。

#### Scenario: 新增一个簇

- **WHEN** markdown 在已有界面末尾新增一个簇
- **THEN** 新簇 SHALL 来自临时 parts 文档，插入说明栏末尾，且临时文档 SHALL 不存在于画布上

### Requirement: 同步后重算 parts 几何

同步改动章节内的簇集合后，引擎 SHALL 重算受影响章节的：章节高度、左列高度、标号数量与网格坐标。

未受影响的章节 SHALL NOT 被重排；设计师手工摆放的标号坐标 SHALL NOT 被覆盖。

#### Scenario: 新增簇后标号重排

- **WHEN** 某界面从 2 个簇变成 3 个簇
- **THEN** 该章节 SHALL 出现 3 个标号，坐标按模板网格分布，章节与左列高度 SHALL 与内容匹配

#### Scenario: 设计师拖过标号

- **WHEN** 设计师移动了 ② 号标号，markdown 在别的界面改动了一条规则
- **THEN** ② 号标号的坐标 SHALL 不变

### Requirement: 章节外框下的章节发现

多部件文档的章节 SHALL 在 root 子树里按 stamp（`kind: 'section'`）收集，SHALL NOT 依赖「所有章节是同一个容器的直属子级」这一假设。

渲染 SHALL 给每章外层的结构节点（`geometry.sectionShell` 产生的「章节外框」及同层链）写入 `{ kind: 'slot', role: 'template' }` 标记。

同步 SHALL 把「子树里含 stamped 章节」的容器当作结构层跳过，SHALL NOT 列入 `foreign`。

#### Scenario: 壳内章节可识别

- **WHEN** 4 个章节各自被「章节外框」包住，md 未改动
- **THEN** 同步 SHALL 识别全部 4 章，`changes` 为空，`preserved` 中 SHALL NOT 出现 `designer-deleted`

#### Scenario: 结构层不算 foreign

- **WHEN** 文档每章外面套了一层「章节外框」
- **THEN** 这些外框 SHALL NOT 出现在 `preserved` 的 `foreign` 列表中

#### Scenario: 老产物壳没打标

- **WHEN** 章节外框没有 stamp（本变更之前渲染的文档）
- **THEN** 章节发现 SHALL 仍然成立，同步 SHALL NOT 误报 `designer-deleted`

### Requirement: 同步模式下按标号锚点重摆

多部件文档走同步（带 `rootId`）且传入 `badgeAnchors` 时，同步 SHALL 按锚点重摆标号，并遵守下列约束：

- 锚点 SHALL 支持坐标 `{x,y}` 与文本 `{text, offset?, occurrence?}` 两种写法；文本锚点 SHALL 在重摆时按主图子树重新解析（主图被实例替换后仍成立）
- 即使 markdown 没有任何改动（`changes` 为空），同步 SHALL 仍按锚点重摆标号，SHALL NOT 因「无 md 差异」提前返回
- 已存在的标号 SHALL 在该簇给了锚点时移动到锚点位置；该簇没给锚点 SHALL 保持画布原坐标（不覆盖设计师手拖）
- 重摆 SHALL NOT 改变文字、配图与节点顺序；`changes` 与 `preserved` 的报告语义仍只描述 markdown 差异
- 只改动部分簇的锚点时，SHALL NOT 为未给锚点的簇逐个报 `V2_W_BADGE_ANCHOR_MISSING`
- 新标号 SHALL 先补齐、后清理旧标号，以免克隆中断时整章标号被清空；重摆后 SHALL 核对标号数与簇数，不符时报 `V2_W_BADGE_COUNT_MISMATCH`

#### Scenario: 只改锚点也能生效

- **WHEN** 文档已渲染，markdown 一字不改，同步时只传新的 `badgeAnchors`
- **THEN** 标号 SHALL 移动到锚点位置，`changes` 仍为空，文字与配图不变

#### Scenario: 已存在标号按锚点移动

- **WHEN** 某章已有 2 个标号，同步传 `{"01/1": {x:0.25, y:0.4}}`
- **THEN** 标号 1 SHALL 移动到锚点位置，且 SHALL NOT 新克隆出重复标号

#### Scenario: 没给锚点的标号不动

- **WHEN** 同步只给第 1 个簇锚点，第 2 个簇的标号在画布上被设计师拖过
- **THEN** 标号 2 SHALL 保持设计师拖过的坐标，且 SHALL NOT 报缺锚告警

### Requirement: 章节主图落图与统计口径

多部件渲染 SHALL 按「主图槽是否找到 + 资产是否实际落图」统计主图：调用了落图 API（`setImageFill` / `rasterizeNodeToImageFill` / `placeInstance`）的章节计入 `summary.imagesPlaced`，其余计入 `summary.placeholdersUsed`。

主图槽（`CHAPTER_SLOTS.mainImage`）在章节部件里找不到、且该章提供了主图资产时，渲染 SHALL 报 `V2_W_MAIN_SLOT_MISSING`（含章节名），SHALL NOT 只依赖打标阶段的 `V2_W_STAMP_LAYOUT_MISMATCH`。

`imagesPlaced + placeholdersUsed` SHALL 等于章节数。

#### Scenario: 主图实例落图计数

- **WHEN** 3 章文档，每章 `assetMap["NN"]` 均为 `figma_instance`
- **THEN** `summary.imagesPlaced = 3`、`summary.placeholdersUsed = 0`，且 SHALL NOT 报 `V2_W_MAIN_SLOT_MISSING`

#### Scenario: 主图槽缺失

- **WHEN** 某章节部件里没有名为 `主图` 的槽位，但该章传了主图资产
- **THEN** 该章计入 `placeholdersUsed`，并报一条 `V2_W_MAIN_SLOT_MISSING`（`context` 含章节名）

### Requirement: 两种职能写法的语义分工

模板能力 `roleAnnotation = component-variant` 时，渲染 SHALL 支持同一簇内**同时**存在两种职能表达，二者语义不同、SHALL NOT 相互替代或覆盖：

| 写法 | 语义 | 渲染产物 |
|---|---|---|
| 簇首 `@角色1 @角色2` 独立行 | 本条涉及的职能（参与方） | 簇内职能载体的彩色文字标签，按 md 角色显隐 |
| `- @角色：正文` 条目 | 该职能需要重点关注的内容（交付物 / 资源 / 开发要求） | 一个职能组件实例，正文写入实例内非标签 TEXT |

两种写法在簇内的相对顺序 SHALL 与 md 中出现的顺序一致；普通正文条目 SHALL 可穿插在两者之间。

#### Scenario: 双写法并存

- **WHEN** md 某簇首行为 `@GUI @程序`，簇内含 `- @策划：需要输出配表` 与两条普通正文
- **THEN** 簇内 SHALL 出现簇级标签 `@GUI` / `@程序`，SHALL 出现一个职能组件实例（正文「需要输出配表」），两条普通正文 SHALL 按 md 顺序落位

#### Scenario: 只有职能条目

- **WHEN** md 某簇无簇首 `@角色` 行，只含 `- @美术：需要出 4 张图标`
- **THEN** 渲染 SHALL 成功，簇内 SHALL 出现一个职能组件实例，SHALL NOT 因缺簇首角色行报错

#### Scenario: 簇级角色无对应条目

- **WHEN** md 某簇首行为 `@策划`，但该簇没有任何 `- @策划：` 条目
- **THEN** 渲染 SHALL 正常显示 `@策划` 标签，SHALL NOT 报错或告警（只参与、不交付是合法写法）

### Requirement: 职能实例的正文节点定位

渲染与同步 SHALL 用同一套规则识别职能组件实例里承载正文的 TEXT 节点：以模板包声明的 `roleBlock.labelTextName`（官方为 `文本`）排除标签 TEXT，其余 TEXT 按文档序取第一个。

该定位 SHALL NOT 依赖正文 TEXT 的图层名（官方模板里正文 TEXT 的名字是原样保留的原句，随模板重编会变）。

由于结构快照 SHALL NOT 下降 `INSTANCE` 子级（否则实例内部节点会被判为外来节点），快照 SHALL 单独采集实例的直接子 TEXT（`instanceTexts`），供上述定位使用。

剩余 TEXT 多于一个时，SHALL 推软告警 `W_ROLE_BODY_AMBIGUOUS`（message 含实例名与候选数）并取文档序第一个，SHALL NOT 中断渲染。

#### Scenario: 正文图层名任意

- **WHEN** 职能实例内正文 TEXT 的名字是「队友距离变化触发箭头的阈值…」而非固定名
- **THEN** 渲染与同步 SHALL 均正确定位该节点，正文写入与比对 SHALL 成立

#### Scenario: 实例不下降时仍能定位

- **WHEN** 快照树的 INSTANCE 节点 `childIds` 为空，正文 TEXT 只在 `instanceTexts` 里
- **THEN** 同步 SHALL 正确定位正文，幂等同步 SHALL NOT 把该职能实例判为 `hand-edit`

#### Scenario: 多正文触发告警

- **WHEN** 某职能变体实例内有 2 个非标签 TEXT
- **THEN** SHALL 推 `W_ROLE_BODY_AMBIGUOUS`，取文档序第一个写入，渲染 SHALL 成功

### Requirement: parts 路径的职能条目

多部件渲染 SHALL 复用渲染入口解析好的角色运行时填充 `@职能` 条目，行为与 legacy 路径一致：一个 bullet 一个角色，产出一个组件实例，正文写入实例内非标签 TEXT。

`roleAnnotation` 能力不为 `component-variant` 时，渲染 SHALL 继续删除簇内职能载体并按既有规则告警，SHALL NOT 因本次改动新增实例。

#### Scenario: parts 路径组件变体

- **WHEN** 模板包 `capabilities.roleAnnotation = component-variant`，md 某簇含 `- @策划：阈值见配表`
- **THEN** 簇内 SHALL 出现一个 `职能标记=#策划` 实例，正文为「阈值见配表」

#### Scenario: 非组件变体不受影响

- **WHEN** `roleAnnotation = inline-suffix`，md 含 `@策划`
- **THEN** 渲染 SHALL 仍按句尾写法处理，SHALL NOT 创建任何 `职能标记` 实例

#### Scenario: 句尾职能上色

- **WHEN** `roleAnnotation = inline-suffix`，簇正文以 `@GUI` / `@程序` 结尾
- **THEN** 这些 token 的字符颜色 SHALL 按 `ROLE_COLORS` 写入（与 legacy 路径同一份实现 `role-paint`），SHALL NOT 保持正文默认色
- **AND** 上色 SHALL 复用该簇已有的子树扫描结果，SHALL NOT 为每个簇额外多扫一遍

### Requirement: 失败清理与阶段耗时

多部件渲染 SHALL 记录本轮创建的节点（顶部 / 章节 / 结尾 / 章节外壳 / 底部留白 / 根帧），渲染抛错时 SHALL 倒序删除它们；删除失败 SHALL NOT 覆盖原始错误。

渲染 SHALL 记录每一步的耗时，并在成功返回体里给出 `timings{totalMs, stages[]}`，同时落盘 `~/.game-interaction-sop/render-timings.json`（覆盖上一份）。落盘失败 SHALL NOT 使渲染失败。

#### Scenario: 整轮重试不留第二份文档

- **WHEN** 首轮在 `fill.cluster*` 抛瞬时错误，引擎整轮重试并成功
- **THEN** 页面上 SHALL 只有重试那一次创建的文档根帧

#### Scenario: 超时后仍可定位慢阶段

- **WHEN** 渲染耗时超过宿主请求窗口，调用方拿不到响应
- **THEN** 引擎 SHALL 在渲染结束时把 `timings` 写入磁盘，事后可据此定位最慢的 stage

### Requirement: 同步不重复插入职能条目

多部件文档走同步时，`@职能` 条目 SHALL NOT 被当作普通正文条目参与文本对齐以外的处理：其载体是组件实例，比对 SHALL 用实例内正文节点（见「职能实例的正文节点定位」）。

因此幂等同步（md 与画布一致）SHALL 返回 `changes: []`，SHALL NOT 为每个 `@职能` bullet 生成 `insert`，且这些实例 SHALL NOT 出现在 `preserved` 的任何类别里（含 `hand-edit`）。

该边界 SHALL 写入文档：同步模式不支持把普通正文改写成 `@职能` 实例，需要时整篇重渲。

#### Scenario: 幂等同步

- **WHEN** 文档含 2 个 `@职能` 实例，md 一字不改再同步
- **THEN** `changes` SHALL NOT 含任何 `@职能` 文本的 `insert`，这些实例 SHALL NOT 出现在 `preserved` 的 `foreign` 或 `hand-edit` 里

#### Scenario: 新增职能条目需重渲

- **WHEN** md 新增一条 `- @程序：…` 并对旧文档同步
- **THEN** 同步 SHALL NOT 自行插入组件实例（已知限制），报告需提示重渲或手工替换

### Requirement: 条目序号与打标清单同源

parts 同步 SHALL 用与打标条目清单同一份口径生成条目序号（`ref.i`）：`正文/规则` 与 `配图` 计入条目，`####` 子标题与 `@职能` 条目 SHALL NOT 计入。

用于解析临时文档节点的序号 SHALL 与计划阶段的序号一致；不一致时 SHALL 报可读错误，SHALL NOT 抛出裸 runtime error（如 `scratch node not found`）。

#### Scenario: 带两个子分组、十条条目的簇同步

- **WHEN** 某簇 markdown 为「`#### 基础行为` + 4 条规则 + `#### 控件状态` + 3 条状态 + 3 张配图」，且已在画布上渲染过
- **THEN** 同步 SHALL 成功完成，`errors` 为空，SHALL NOT 报 `V2_RECONCILE_RUNTIME_ERROR`

#### Scenario: 序号越界时报可读错误

- **WHEN** 计划阶段的条目序号在临时文档的条目清单里找不到对应节点
- **THEN** 同步 SHALL 返回错误码 `V2_RECONCILE_ITEM_OUT_OF_RANGE`，message SHALL 含 `s` / `c` / `i` 与两侧条目数量

#### Scenario: 幂等同步仍为零改动

- **WHEN** markdown 未变，对已渲染的带 `####` 分组的 parts 文档执行同步
- **THEN** `changes` SHALL 为空，`preserved` SHALL 为空

### Requirement: 章级图数变化在同步里的处理

同步 SHALL 比较 `assetMap["NN"]` 的图数与画布上章节左列界面槽数：

- 相等 → SHALL NOT 重放图、SHALL NOT 产生 changes
- 不等 → SHALL 记 conflict `{ path: "NN", kind: "needs-new-node", detail: "章级图 N→M" }`，并保留画布现状

同步 SHALL NOT 在章级增删图槽：章级图不参与条目打标，增删会牵动标号锚点基准。

#### Scenario: md 加了一张图

- **WHEN** 画布该章左列 1 个图槽，本次 `assetMap["01"]` 传 2 张
- **THEN** 同步 SHALL 返回 `conflicts` 含 `needs-new-node`（detail `章级图 1→2`），画布节点数不变

#### Scenario: 二次同步不重放图

- **WHEN** 同稿第二次同步，`assetMap` 与首次一致
- **THEN** `changes` 与 `conflicts` SHALL 均为空，SHALL NOT 再次调用图片写入
