# template-render Specification

## Purpose
TBD - created by archiving change engine-multi-part-template-render. Update Purpose after archive.
## Requirements
### Requirement: 渲染路径分派

`render_v2_markdown_to_figma` SHALL 在建立任何画布节点之前解析模板包：当且仅当 `components.top`、`components.chapter`、`components.cluster` 三者均非空时走「多部件渲染」路径；任一缺失时 SHALL 完全回落既有克隆路径。

渲染 SHALL 在 stderr 输出一行 `render mode: parts|legacy`，便于真机排障。

#### Scenario: 无模板包回落旧路径
- **WHEN** 项目没有登记模板包（或 `components` 全为 `null`）
- **THEN** 渲染 SHALL 与变更前逐节点一致，SHALL NOT 调用 `importComponentByKey`

#### Scenario: 有模板包走新路径
- **WHEN** 模板包含 `top` / `chapter` / `cluster` 三个 key
- **THEN** 渲染 SHALL 按 key 导入部件，且 SHALL NOT 克隆模板根节点

#### Scenario: 缺结尾不阻断
- **WHEN** 模板包 `components.footer` 为 `null`
- **THEN** 渲染 SHALL 正常完成，文档不含结尾区，SHALL NOT 报错

### Requirement: 嵌套 none 簇内容宿主保留

`clusterGroups:none` 簇的正文槽位位于同一嵌套容器时，渲染 SHALL 在该宿主内复用顺序构建机制，按 IR 交错创建普通正文、职能实例与配图；无图、多正文、长文同样适用。SHALL 保留 Number、簇标题与宿主布局，仅清除模板内容及不承载正文/标题的旧职能标签框。正文跨宿主 SHALL 明确失败，不扁平化样板，不以能力 none 降级规避。

#### Scenario: 嵌套职能实例与配图参与同步
- **WHEN** 簇 text 宿主含普通正文、GUI / 程序 / 拼接条目及多张配图
- **THEN** SHALL 按 IR 顺序渲染并按文档深度优先顺序打标，职能实例记录规范 role 和独立正文内容，不把标签文本当正文
- **AND** 相同输入重复规划 SHALL 无变更，修改单条职能正文 SHALL 局部更新；旧 parts 文档未打职能条目标记时 SHALL 保持旧同步口径
- **AND** 扁平与 slot-run 既有行为 SHALL 保持兼容；CCS=拼接仅作项目映射，不新增全局别名；缺变体明确失败
- **AND** 自动测试不替代发布、跨文件导入、长文视觉与真实重复同步验收

### Requirement: 部件导入与拼装

新路径 SHALL 对每个部件执行 `importComponentByKey` → `createInstance` → `detach`，并把 detach 后的节点挂到新建的文档根帧下：`top` 在前，`chapter` 按 md 顺序，`footer` 在末。

文档根帧 SHALL 由渲染创建并设为纵向自动布局（`itemSpacing` = 部件间隔、高度 HUG），部件挂入后由自动布局排布与撑高；根帧宽度 SHALL 取各部件最大宽度。

后端未实现 `setAutoLayout` 时 SHALL 回落手工排版：逐部件写 y 坐标并一次性设根帧高度，行为与变更前一致。

部件自带自适应（根 `layoutMode` 为 `HORIZONTAL` / `VERTICAL`）时，渲染 SHALL NOT 手工改写其高度。

#### Scenario: 章节增高不错位
- **WHEN** 某章节簇数量远多于模板自带槽位，填充后章节高度增大
- **THEN** 后续章节与结尾 SHALL 整体下移，且任意两部件 y 区间 SHALL NOT 重叠

#### Scenario: 根帧自动布局
- **WHEN** 后端实现了 `setAutoLayout`
- **THEN** 文档根帧 SHALL 是纵向自动布局且高度 HUG，渲染 SHALL NOT 手工累加 y

#### Scenario: 部件自带 HUG 链
- **WHEN** 章节部件根 `layoutMode = HORIZONTAL`
- **THEN** 渲染 SHALL NOT 对该章节调用 `resizeNode` 改高度

#### Scenario: 后端不支持布局
- **WHEN** 后端未实现 `createFrame` 或 `resizeNode`
- **THEN** 渲染 SHALL 返回 `V2_RENDER_LAYOUT_UNSUPPORTED`，且 SHALL NOT 在画布上留下任何节点

#### Scenario: 隐藏母版克隆后可见
- **WHEN** 被导入的部件由隐藏母版编译而来
- **THEN** 渲染 SHALL 将挂载后的节点设为可见

### Requirement: 清空部件原稿

渲染 SHALL 在填充每个部件之前清空其原稿内容，且 SHALL 保留结构、层级与样式载体。

| 部件 | SHALL 清空 | SHALL 保留 |
|---|---|---|
| `chapter` | `Text` 容器全部子节点、`#Name` 文本、`主图占位` 的图片填充、`气泡` 内除母版外的标号 | `气泡`、标号母版、图区几何 |
| `cluster` | 编号文本、`#Title_Main` 文本、多余内容行、多余分组槽、`配图` 填充、职能标签可见性 | 样式载体、一份最小槽位 |
| `top` | 5 个元信息文本、2 个 `#Content` 正文 | 标题类文本与结构 |

#### Scenario: 不残留上一份文档内容
- **WHEN** 用带有原稿的 `蛋仔派对` 部件渲染另一份 md
- **THEN** 产物中 SHALL 不含部件原稿的任何文本、截图填充或簇

### Requirement: 槽位按结构声明读取

渲染 SHALL 按 pack 的 `layout.blocks` 读取槽位；没有声明的老 pack SHALL 由默认声明生成器补等价声明后走同一路径。渲染 SHALL NOT 在渲染期按形状推断槽位，SHALL NOT 按写死的槽位名常量查找。

声明槽位在部件中缺失时 SHALL 返回 `V2_RENDER_PART_SLOT_MISSING`（结构性块）或 `V2_W_TEMPLATE_LAYOUT_SLOT_MISSING`（数据字段）并指明块与槽位名，SHALL NOT 用相邻节点顶替。

兼容读法 SHALL 只读、不写：`职能标记` 缺失时接受 `Frame 4273*` 前缀；`标号/母版` 缺失时取 `气泡` 下第一个 `标号/*`。

#### Scenario: 关键槽位缺失
- **WHEN** 章节部件内没有声明为 `section.clusters` 的簇容器
- **THEN** 渲染 SHALL 在建画布前返回 `V2_RENDER_PART_SLOT_MISSING`，错误信息含块 id 与槽位名

#### Scenario: 旧命名部件仍可渲染
- **WHEN** 部件里的职能标签帧仍叫 `Frame 427319720`
- **THEN** 渲染 SHALL 正常按职能填充，且 SHALL NOT 修改该部件

### Requirement: 渲染 SHALL 由结构声明驱动

渲染 SHALL 遍历 `layout.blocks`：`text` 槽位写文字、`list` 按行模板克隆（正文取行内最后一段 TEXT）、`table` 按列映射填行并删除多余模板行、`repeat` 按章节/簇循环、`roles` 按声明形态实例化、`badge` 按 `mode` 生成或改数字（`instance` 每簇复用标题行序号实例）。渲染 SHALL NOT 依赖写死的槽位名常量或能力枚举。

角色形态 SHALL 取自声明（`roles.mode`）：`component` → 插组件实例；`suffix` → 拼句尾；`none`/缺省 → 删载体。声明缺 `roles` 时 SHALL 由 `capabilities.roleAnnotation` 推导等价形态，行为与改动前一致。

#### Scenario: 声明缺 roles 时的等价推导
- **WHEN** pack 的 `layout.blocks` 未声明 `roles`，`capabilities.roleAnnotation = component-variant`
- **THEN** 渲染 SHALL 按「插组件实例」处理，与显式声明 `roles.mode = component` 结果一致

#### Scenario: 未声明的节点
- **WHEN** 部件里存在节点，但声明中没有对应槽位
- **THEN** 渲染 SHALL 不写入该节点，且 SHALL 记一条 `V2_W_TEMPLATE_LAYOUT_BLOCK_HIDDEN` 级别的诊断

#### Scenario: 新增顶部块
- **WHEN** 声明含 `top-revisions`（table）与 `top-review`（slots）两个块
- **THEN** 渲染 SHALL 写入修订表行与审核槽位，SHALL NOT 依赖 `TOP_SLOTS` 常量

#### Scenario: 无数据块零写入
- **WHEN** md 缺少某块的数据段
- **THEN** 渲染 SHALL 对该块零写入，产物保留模板源文案

#### Scenario: 块级渲染失败可定位
- **WHEN** 某块声明的槽位在实例中不存在
- **THEN** 渲染 SHALL 继续写其它块，并产出 `V2_W_TEMPLATE_LAYOUT_SLOT_MISSING`（含块 id 与槽位名）

### Requirement: 职能载体的两种形态识别

模板簇内的职能载体 SHALL 按形态区分处理，SHALL NOT 用一种逻辑套两种形态：

| 形态 | 判据 | 处理 |
|---|---|---|
| 旧式文本载体 | 载体子树里存在 `characters` 以 `@` 开头的 TEXT | 按 md 的簇级角色逐个显隐（`decideRoleKeepDelete`），SHALL NOT 尝试 import 变体实例 |
| 组件实例载体 | 子树里存在名字以 `roleBlock.variantPrefix` 开头的节点 | 按簇级角色显隐 / 补插实例 |

形态判定失败（两种都不匹配）时，SHALL 保持载体原样，SHALL NOT 删除或隐藏。

#### Scenario: 旧式文本载体
- **WHEN** 簇内 `职能标记` 容器下有 7 个 TEXT（`@GUI`、`@程序` …），md 簇级角色为 `程序` 与 `GUI`
- **THEN** 渲染 SHALL 保留这 2 个 TEXT、隐藏其余 5 个，SHALL NOT 为它们 import 任何变体实例

#### Scenario: 组件实例载体
- **WHEN** 簇内 `职能标记` 容器下已有 `职位=GUI`、`职位=VX`、`职位=程序` 三个分离帧，md 簇级角色为 `GUI` 与 `程序`
- **THEN** 渲染 SHALL 按名字显隐这三个帧，SHALL NOT 用文本匹配

### Requirement: 能力表 SHALL 作为默认声明生成器的输入

能力表保留为「默认声明生成器 + 契约文案选择」的输入；渲染期 SHALL NOT 直接按能力取值分支（`column` / `clusterGroups` 的写作差异等非结构信息除外，需在代码中显式注释）。

### Requirement: 分组填充分叉

渲染 SHALL 按 `clusterGroups` 选择分组填充算法：

- `slot-run`：每个 `####` 占用一个 `#Title` 槽位运行段；首段复用唯一槽位，其余克隆；多余槽位删除。
- `inline-subtitle`：SHALL NOT 克隆槽位；`####` 文本 SHALL 作为该组首行内容的前缀写入。
- `none`：md 含 `####` 时 SHALL 拒绝渲染（`V2_RENDER_SUBGROUP_UNSUPPORTED`）。

#### Scenario: 槽位跑批
- **WHEN** 某簇有 3 个 `####`，而部件只有 1 个 `#Title` 槽位
- **THEN** 渲染 SHALL 克隆 2 个槽位并按顺序承载，且每组内容行数正确

#### Scenario: 不支持分组
- **WHEN** `clusterGroups = none` 且 md 出现 `####`
- **THEN** 渲染 SHALL 在建画布前失败，错误信息包含位置与修复建议

### Requirement: 隐藏备用池分叉

渲染 SHALL 按 `hiddenPool` 选择内容行 / 分组槽的分配策略，三条策略 SHALL 共用同一分配结果结构。

| 取值 | 策略 |
|---|---|
| `reuse` | 隐藏备用槽保留为池子但不参与内容分配（见下），内容不足时克隆可见槽，超出部分删除可见槽 |
| `ignore` | 先删除全部隐藏备用槽，再按需克隆可见槽 |
| `absent` | 不存在池子，只按需克隆可见槽，多余可见槽删除 |

隐藏备用槽 SHALL NOT 被当作内容槽位写入：它的有效可见性可能来自隐藏祖先（蛋仔的 `Group 427319363` 自己是隐藏的，里面 4 条正文 `visible` 却是 true），单独把它设为可见不足以让它出现在版面上；组里还可能混有非内容节点。写进去的正文会是「看不见但占了一条」的幽灵条目——版面少一条、打标少一条，同步就会按 md 补插一条新条目。

#### Scenario: 隐藏池不进内容分配
- **WHEN** `hiddenPool = reuse`，某簇有 2 条有效可见内容行、3 条藏在隐藏组里的内容行与 3 条内容
- **THEN** 渲染 SHALL 只把 2 条可见行当槽位、再克隆 1 个可见槽，三条内容 SHALL 全部落在有效可见节点上
- **AND** 隐藏池里的 3 条 SHALL 保持隐藏、文字原样，且 SHALL NOT 参与打标清单

#### Scenario: 忽略隐藏槽
- **WHEN** `hiddenPool = ignore`
- **THEN** 渲染 SHALL 删除隐藏备用槽，且产物中不存在隐藏的残留内容行

### Requirement: 列表块行数与行槽位

列表块（`list`）SHALL 以「与行模板同父级、子级类型序列相同」的兄弟节点为行槽位——模板行常是 `Frame 2265 / 2266 / 2267`，且行内 TEXT 的图层名就是占位文案本身（各行长度不同），SHALL NOT 按名字或子级名认行。行模板没有子级时退回按名字认。

产物行数 SHALL 等于数据行数：先用现成行，不够克隆，多余删除。行模板是「小标题 + 说明」两段时，数据带标题则 SHALL 写第一段 TEXT，正文写最后一段。

#### Scenario: 模板 3 行、数据 4 段

- **WHEN** 行模板是同父级的三行 `Frame 2265/2266/2267`，md 给了 4 段需求概述
- **THEN** 产物 SHALL 恰好 4 行，标题与正文都写入，SHALL NOT 残留模板的「说明文本…」占位

#### Scenario: 模板 3 行、数据 2 段

- **WHEN** 同上模板，md 只给 2 段
- **THEN** 产物 SHALL 恰好 2 行，多出的模板行 SHALL 删除

### Requirement: 顶部块超出模板高度时撑高

顶部部件是固定高的模板块（可能是 `layoutMode: NONE` 的普通 Frame）。写完顶部所有块后，引擎 SHALL 把顶部按「子级下沿（自动布局再加 `paddingBottom`）」撑高，多出的行才不会被后面的章节压住。只在子级超出时放大，SHALL NOT 缩小。

#### Scenario: 需求概述写了 4 段、模板只容得下 3 段

- **WHEN** 顶部模板高 4327，块内子级下沿到 4817
- **THEN** 顶部 SHALL 撑到 ≥ 4817，首个章节 SHALL 排在其下方，正文 SHALL NOT 被章节盖住

### Requirement: 无图占位文案避让绝对定位说明栏

舞台被绝对定位的说明栏部分覆盖时（燕云：舞台 2400 宽、说明栏从 `x=625` 起覆盖），无图占位文案 SHALL 被收进「舞台未被覆盖的可见带」内水平居中，SHALL NOT 落在覆盖区压住簇正文；占位板本身 SHALL NOT 移动。

#### Scenario: 说明栏压在舞台上

- **WHEN** 舞台 2400 宽、说明栏从 625 起，占位文案宽 920 居中
- **THEN** 文案 SHALL 收进 0–625 的可见带（宽度按带内可用宽），竖向在舞台居中

### Requirement: 标号摆位

`badgeSlot = container` 时，渲染 SHALL 为每个簇在 `气泡` 内生成一个标号：克隆标号母版 → 写入编号 → 摆位 → 强制可见。

摆放坐标 SHALL 取自模板自带网格（第 i 个簇取第 i 个网格点，按章节内序号），或调用方提供的 `badgeAnchors`。`badgeAnchors` 的文本形式（`{text, offset}`）SHALL 在主图子树内按 TEXT 的 `characters` 匹配后换算成归一化坐标，并在主图落图之后解析。标号 SHALL 位于图区之上。

未提供任何锚点且簇数 > 0 时，渲染 SHALL 报 `V2_W_BADGE_ANCHOR_DEFAULTED`（位置仍是网格，不静默）。

主图落图 SHALL NOT 改变模板原有层序：以 `figma_instance` 资产替换主图占位时，新实例 SHALL 插回占位节点原来的兄弟索引，并 SHALL 继承占位节点的名称。

无可用母版时 SHALL 返回 `V2_RENDER_BADGE_MASTER_MISSING`，SHALL NOT 静默跳过。

#### Scenario: 按网格摆位

- **WHEN** 某章节有 3 个簇且无坐标资产
- **THEN** `气泡` 内 SHALL 有 3 个标号，编号为 1/2/3，坐标分别等于网格前 3 点

#### Scenario: 资产坐标覆盖

- **WHEN** 某章节有 3 个簇且无额外坐标来源
- **THEN** 3 个标号 SHALL 分别落在网格前 3 点，且不影响其他章节的编号

#### Scenario: 主图实例不压住标号

- **WHEN** 模板章节的 `舞台` 子节点顺序为 `[气泡, 主图占位]`，且该章资产类型为 `figma_instance`
- **THEN** 主图实例 SHALL 落在原 `主图占位` 的索引上（仍排在 `气泡` 之后），该章所有标号 SHALL 可见，SHALL NOT 需要手工提层

#### Scenario: 主图槽名保留

- **WHEN** 主图占位节点名为 `主图`，以 `figma_instance` 资产替换
- **THEN** 替换后的实例名称 SHALL 仍为 `主图`，后续打标 SHALL 能命中 `main` 槽位

### Requirement: 渲染前冲突校验

md 与模板能力冲突时，渲染 SHALL 在建立任何画布节点之前失败，错误 SHALL 同时给出 md 位置与模板原因。

需要拦截的冲突 SHALL 至少包括：簇内分级（`clusterGroups = none` 但 md 用了 `####`）。

可在产物中省略的缺口 SHALL 走软告警，SHALL NOT 阻断渲染：总览（`overview = none`，md 语法要求写总览但模板没有总览区）、配图槽缺失、`badgeSlot` 非 `container`、`numberBadge = none`、`roleAnnotation = none`。

可在产物中省略的缺口 SHALL 走软告警，SHALL NOT 阻断渲染：配图槽缺失、`badgeSlot` 非 `container`、`numberBadge = none`。

#### Scenario: 总览冲突
- **WHEN** `overview = none` 且 md 含总览段落
- **THEN** 渲染 SHALL 省略总览并返回软告警 `W_OVERVIEW_SLOTS_MISSING`，SHALL NOT 拒绝整份文档

#### Scenario: 缺口不阻断
- **WHEN** 模板无配图槽（`figure = none`）且 md 含配图资产
- **THEN** 渲染 SHALL 完成并在 `warnings` 中包含 `W_FIGURE_DROPPED`

### Requirement: 失败回滚

渲染 SHALL 在开始前写入撤销点；失败时 SHALL 触发一次撤销，并删除本次创建的文档根帧（若已创建）。

#### Scenario: 中途失败不留半成品
- **WHEN** 第 2 章填充抛错
- **THEN** 渲染 SHALL 返回失败，画布上 SHALL NOT 存在本次创建的根帧及其子节点

### Requirement: 1:14 新旧路径等价

对 `官方1.14` 模板，新路径产物与旧路径产物 SHALL 在「节点名称 / 文本内容 / 层级 / 各类数量」上等价。

允许差异 SHALL 逐条列入文档化清单并说明原因，SHALL NOT 存在未列出的差异。

#### Scenario: 等价性回归
- **WHEN** 用同一份 md 与 assetMap 分别跑旧路径与新路径
- **THEN** 结构比对 SHALL 只报出清单内的差异

### Requirement: 职能标记组件在两条渲染路径一致生效

`@职能` 条目 SHALL 在 legacy 路径与多部件（parts）路径产生完全相同的结果：一个按角色选中的 `职能标记` 组件实例，正文写入该变体「非标签」的 TEXT。

渲染入口 SHALL 只解析一次角色运行时（`roleBlock` 配置 + 变体表），并把它显式传给下游的章节 / 簇填充函数；parts 路径 SHALL NOT 因未传该运行时而在 `填充章节` 阶段抛 `V2_ROLE_BLOCK_UNAVAILABLE`。

角色变体的来源优先级 SHALL 为：`roleBlock.variantKeys`（库引用，`importComponentByKeyAsync`）优先于 `roleBlock.componentSetId`（同文件组件集，`getNodesInfo` 读变体）。两者同时配置时 SHALL 使用 `variantKeys`，SHALL NOT 读取组件集。

#### Scenario: parts 路径渲染职能实例

- **WHEN** 项目命中模板包（走 parts 路径）且 `roleBlock.variantKeys` 含 `程序` 的已发布 key，md 某簇含 `- @程序：命中后播特效`
- **THEN** 渲染 SHALL 成功，该簇内出现 `职能标记=#程序` 实例，其实例正文 SHALL 为「命中后播特效」，且 `warnings` SHALL NOT 含 `V2_ROLE_BLOCK_UNAVAILABLE`

#### Scenario: 两种来源同时配置

- **WHEN** 配置同时含 `variantKeys` 与 `componentSetId`，且 `componentSetId` 指向不存在的节点
- **THEN** 渲染 SHALL 只用 `variantKeys` 成功完成，SHALL NOT 因组件集不可读而失败或降级

### Requirement: 职能可用性在克隆模板前预检

引擎 SHALL 在解析 IR 之后、克隆或实例化模板之前，按 IR 中实际出现的角色逐个校验可用性（`variants` ∪ `variantKeys`）。缺失角色时 SHALL 直接返回错误，SHALL NOT 在画布上建立任何节点。

错误码 SHALL 为 `V2_ROLE_BLOCK_UNAVAILABLE`，并 SHALL 在 `details.missingRoles` 中列出全部缺失角色。

`roleBlock.componentSetId` 在渲染目标文件内读不到时，错误码 SHALL 为 `V2_ROLE_BLOCK_SET_NOT_IN_TARGET_FILE`，message SHALL 说明「`componentSetId` 只在渲染目标文件内解析，跨库请改用 `roleBlock.variantKeys`」。

#### Scenario: 模板克隆前拒绝

- **WHEN** md 用了 `@美术`，配置只提供 `策划` / `程序` 的变体
- **THEN** 调用 SHALL 返回 `V2_ROLE_BLOCK_UNAVAILABLE` 且 `details.missingRoles = ["美术"]`，页面上 SHALL NOT 出现新增节点

#### Scenario: 跨库组件集

- **WHEN** `roleBlock.componentSetId` 指向模板库文件里的组件集，而渲染目标文件是另一个文件
- **THEN** SHALL 返回 `V2_ROLE_BLOCK_SET_NOT_IN_TARGET_FILE`，message 含改用 `variantKeys` 的指引

### Requirement: 配图槽克隆后几何归一

引擎 SHALL 让每个渲染出来的 `配图` 槽（含由模板槽克隆出的第 2..N 张）满足几何不变式：

- 槽内 `配图占位` RECTANGLE 的**绝对**左上角与槽自身绝对左上角重合（±2px），高度大于 0；
- 槽内 `配图占位文案` TEXT 的高度不小于单行高，绝对位置在 RECTANGLE 下方；
- 槽自身高度等于「矩形高 + 间距 + 文案高」，且所有子节点 bbox 落在槽 bbox 内。

`GROUP` 的子节点坐标写在**组所在父级**的坐标系里（`rect.y = 0` 只代表「贴在父级顶」），因此归一 SHALL 以组原点（`group.x` / `group.y`）为基准平移子节点，SHALL NOT 把子节点坐标归零；`FRAME` 的子节点才是 0 基局部坐标。

归一 SHALL 先摆矩形、再按矩形的当前位置算文案的 `y`（文案原先在矩形上方时，反序会让组 bbox 顶部漂移，间距随之算错）。

间距与子节点布局 SHALL 以**克隆源槽**的相对几何为真值（`gap = hint.y - (rect.y + rect.h)`，缺省 16、上限 64），SHALL NOT 写死常量宽度或高度。

归一 SHALL 在同一次插件调用（exec）内完成坐标与尺寸写入，SHALL NOT 分成多次 RPC 再读回。

缺资产（占位灰板）与已填图两条分支 SHALL 走同一套归一逻辑。

校验 SHALL 用**绝对坐标**比对（`rect.absoluteBoundingBox - group.absoluteBoundingBox`），SHALL NOT 用局部坐标判定「不在组内原点」——`GROUP` 槽的局部坐标天然等于父级偏移，会把视觉正常的槽判成异常。

归一后仍不满足不变式时，渲染 SHALL 继续并在 `warnings` 中给出 `V2_W_FIGURE_SLOT_GEOMETRY`，message SHALL 含簇路径、槽 id 与实测尺寸；SHALL NOT 静默通过。

#### Scenario: 一簇三张配图全部缺资产

- **WHEN** 某簇的 markdown 写了 3 条 `配图：`，`assetMap` 未提供任何对应资产
- **THEN** 3 个 `配图` 槽 SHALL 各自满足：绝对左上角与组重合、`rect.h > 0`、`hint.h ≥ 单行高`、`group.h = rect.h + gap + hint.h`，且无子节点越出组框

#### Scenario: 槽的父级坐标不是原点

- **WHEN** 配图 GROUP 在父级里的坐标是 `(0, 814)`（模板槽落在说明块流里）
- **THEN** 归一后 `rect` SHALL 落在组的绝对左上角，SHALL NOT 被挪到父级顶端，且 SHALL NOT 产生「矩形不在组内原点」告警

#### Scenario: 缺资产与已填图混合

- **WHEN** 某簇第 1 张配图有 `figma_node` 资产、第 2、3 张没有
- **THEN** 第 1 个槽 SHALL 按图片比例填图并删除文案，第 2、3 个槽 SHALL 满足几何不变式且文案可读

#### Scenario: 几何不可归一

- **WHEN** 归一后实测组高与「矩形高 + 间距 + 文案高」不一致（例如槽内缺 `配图占位文案`）
- **THEN** 渲染 SHALL 完成，`warnings` SHALL 含 `V2_W_FIGURE_SLOT_GEOMETRY`，且 message SHALL 指出簇路径与实测数值

### Requirement: 渲染收尾 SHALL 对全部配图槽再归一一次

克隆期归一只覆盖「克隆那一刻」。填图、文案拉宽、外层 auto-layout 拉伸都可能再次把槽弄坏，因此渲染 SHALL 在全部填充完成后，对**文档内每个** `配图` 槽再执行一次几何归一与不变式校验。

- 归一 SHALL 批量完成（每章 / 每文档一次插件调用），SHALL NOT 逐槽单独往返；
- 已贴图但被压到个位数高度的槽，SHALL 恢复到不小于 100px 的最小可读高度；
- 每个不合格的槽 SHALL 产出 `V2_W_FIGURE_SLOT_GEOMETRY`，`context` 指向簇 + 序号；
- 返回体 `summary.figureSlotsNormalized` SHALL 给出「通过校验的槽数」，作为归一代码确实执行的凭据（为 0 而文档包含配图 ⇒ 跑的是旧 build / 旧进程）。

#### Scenario: 贴图后被压扁的槽被救回

- **WHEN** 一簇 3 张配图，第 1 张有资产、填图后矩形被压到 5px
- **THEN** 收尾归一 SHALL 把该矩形恢复到 ≥ 100px，槽通过校验，`figureSlotsNormalized` 计入它

#### Scenario: 旧 build 可被识别

- **WHEN** 文档含 39 个配图槽，但返回体里 `figureSlotsNormalized` 为 0 或字段缺失
- **THEN** 验收方 SHALL 判定所跑引擎不是本次构建，而非几何已修好

### Requirement: 章节高度 SHALL 由内容决定，不被相邻栏目拉长

多部件文档的章节根是横向自动布局。渲染 SHALL 在收尾时把章节根接回 HUG（`counterAxisAlignItems = MIN`、纵向 HUG），并把章节内的自动布局栏目设为 HUG 纵向尺寸，使「高的一栏」不能把「矮的一栏」拉成整章高。

**同步（reconcile）路径 SHALL 在全部写入之后、写文档标记之前，对每个章节执行同一次复位**（不只是检测到超限的章节）。

引擎 SHALL NOT 对自动布局章节执行「两列底边对齐」式的左列拉伸（`resizeNode(left, w, taller)`）——那会把 HUG 改成固定高，且同步会把它当既成事实越滚越大。

收尾复位 SHALL 处理绝对定位覆盖层：容器里有 `layoutPositioning = ABSOLUTE` 的子级时（燕云 `sect` 里的说明栏 `x=625` / 宽 1775），该子级不参与父级 auto-layout 的高度计算，内容变长后会被章节裁掉。复位 SHALL 自底向上把这类容器按「所有子级下沿 + `paddingBottom`」定高（`layoutSizingVertical = FIXED` 后 resize），父级 HUG 链随之撑开。

#### Scenario: 说明栏绝对定位在章节里

- **WHEN** 章节的 `sect` 是横向自动布局，舞台固定 1350，说明栏是 `ABSOLUTE` 子级且内容实测 5706
- **THEN** `sect` 高度 SHALL 被定到 ≥ 5706，章节高度 SHALL ≥ 内容下沿，说明栏内容 SHALL NOT 被裁切

#### Scenario: 左列只有一张主图

- **WHEN** 章节右列（说明栏）内容高 10873，左列只有一张 1920×1080 主图
- **THEN** 左列高度 SHALL 等于其内容高（标题 + 主图），SHALL NOT 等于章节高度

#### Scenario: create 后连续同步不放大高度

- **WHEN** 先用 create 渲染一份文档，再对同一份 markdown 连跑两次 reconcile
- **THEN** 四章的左列 SHALL 始终 `layoutSizingVertical = HUG` 且高度等于「标题高 + 主图高」，SHALL NOT 变成 `FIXED` 或等于章节高

#### Scenario: 同步复位的位置

- **WHEN** 同步过程中填充了正文并重摆了标号
- **THEN** 章节复位 SHALL 发生在这些写入之后，复位后章节高度 SHALL 等于内容高

### Requirement: 渲染返回体 SHALL 给出配图槽的健康计数

`summary` SHALL 含：

- `figureSlotsNormalized`：通过几何校验的槽数；
- `figureSlotsUnhealthy`：归一后仍不合格（含找不到 `配图占位`）的槽数，验收时应为 0；
- `chaptersNormalized`：收尾复位的章节数。

三者 SHALL 从 parts 渲染结果透传到 create 路径的返回体，SHALL NOT 因为白名单重组成新对象而丢失。

#### Scenario: 验收一眼判断

- **WHEN** 文档有 39 个配图槽且几何全部合格
- **THEN** 返回体 SHALL 给出 `figureSlotsNormalized: 39`、`figureSlotsUnhealthy: 0`、`chaptersNormalized: 4`

### Requirement: 模板能力未实现时 SHALL 告警

模板包声明了引擎尚未实现的能力取值时，引擎 SHALL 产出软告警、说明被丢弃的数据，SHALL NOT 静默降级。

当前适用：`capabilities.roleAnnotation = 'inline-suffix'`（把职能拼进标题）。该能力下若某簇有 `@职能` 条目，渲染 SHALL 发 `V2_W_ROLE_ANNOTATION_UNSUPPORTED`，message SHALL 含章节序号、簇标题与被丢弃的职能列表。

#### Scenario: 蛋仔包渲染带职能的簇

- **WHEN** 模板包 `roleAnnotation: inline-suffix`，某簇 markdown 写了 `@GUI @程序`
- **THEN** 渲染 SHALL 完成，`warnings` SHALL 含 `V2_W_ROLE_ANNOTATION_UNSUPPORTED`，message SHALL 列出 `GUI` / `程序`

#### Scenario: 组件变体包不受影响

- **WHEN** 模板包 `roleAnnotation: component-variant`
- **THEN** SHALL NOT 产生该告警

### Requirement: 章级多图竖叠

`assetMap["NN"]`（章级主图）SHALL 接受 `AssetSpec` 或 `AssetSpec[]`；单个值 SHALL 等价于长度为 1 的数组（向后兼容）。

数组长度 N > 1 时，渲染 SHALL 在章节左列竖叠 N 张图：以模板的「单张界面」原型（舞台 + 主图占位）克隆 N-1 份，逐张落图；竖叠间距 SHALL 取 `geometry.mainImage.stackGap`（缺省 20）。

克隆体 SHALL 删除标号容器与占位文案：标号容器按「与声明同名 + 与原节点同父」判据删除，删不掉时 SHALL 报软告警；占位文案只保留在第一张。

N = 1 或未给章级资产时，渲染 SHALL 走原单图 / 占位路径，SHALL NOT 新建容器或克隆节点。

#### Scenario: 一章三张图

- **WHEN** `assetMap["01"]` 是 3 个 `figma_node`，模板左列有 `界面` 竖叠列
- **THEN** 产物左列 SHALL 有 3 个 2400×1350 的界面槽，间距 20，`summary.imagesPlaced` 为 3
- **AND** 第 2、3 个槽 SHALL 不含标号容器、不含「主图占位」文案

#### Scenario: 单图不变形

- **WHEN** `assetMap["01"]` 传单个 `AssetSpec`
- **THEN** 产物 SHALL 与改造前逐节点等价（不新增节点、不 resize 占位板）

#### Scenario: 超出上限

- **WHEN** `assetMap["01"]` 传 8 张，`geometry.mainImage.maxStack = 6`
- **THEN** 只落前 6 张，`warnings` SHALL 含 `V2_W_CHAPTER_IMAGE_CLIPPED`（含章号、实际张数与上限）

#### Scenario: 模板没有竖叠列

- **WHEN** N > 1 但模板的主图槽外面没有纵向容器
- **THEN** 渲染 SHALL 只落第一张，`warnings` SHALL 含 `V2_W_CHAPTER_IMAGE_CLIPPED`，SHALL NOT 静默丢图

### Requirement: 多图不改占位板与标号基准

无图与单图时，渲染 SHALL NOT 因说明栏更高而拉伸主图占位板：占位板高度保持模板值（燕云 1350），左列下方留白由补图解决。标号锚点换算基准 SHALL 始终是模板原尺寸的主图槽。

#### Scenario: 说明栏比主图高

- **WHEN** 说明栏内容高 3181，主图占位板 1350 且本次未给章级资产
- **THEN** 占位板高度 SHALL 仍为 1350，`badgeAnchors` 落点 SHALL 与模板原尺寸一致

### Requirement: 章节 `状态说明` 槽位写入

md 给了 `statusNote` 时，渲染 SHALL 在章节子树里找 `CHAPTER_SLOTS.statusNote`（`状态说明`）并写入；md 没给时 SHALL NOT 改写模板占位（D9）；找不到槽位时 SHALL 报软告警 `V2_W_CHAPTER_STATUS_SLOT_MISSING` 并继续渲染。

#### Scenario: 写入章节状态

- **WHEN** `statusNote = '评审中'`，章节子树里有名为 `状态说明` 的 TEXT
- **THEN** 该 TEXT 的 characters SHALL 为 `评审中`

#### Scenario: 没写状态不动模板

- **WHEN** `statusNote` 为空，模板 `状态说明` 仍是占位文案
- **THEN** 渲染 SHALL NOT 改写它（D9），也不报缺槽

#### Scenario: 模板没有该槽位

- **WHEN** md 写了 `状态说明：评审中`，但章节子树里没有名为 `状态说明` 的 TEXT
- **THEN** 渲染继续，`warnings` SHALL 含 `V2_W_CHAPTER_STATUS_SLOT_MISSING`（message 含章号与槽位名）
