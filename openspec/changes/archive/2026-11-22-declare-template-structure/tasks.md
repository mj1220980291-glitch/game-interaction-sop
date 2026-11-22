## 0. 开工前确认（开发对话第一步，先讨论再动手）

- [x] 0.1 design.md「待讨论」5 项逐条拍板（2026-11-19 完成）：①缺失 → 不写入、保留模板源文案（D9）②表格 → 克隆/删除行（D10）③同部件复用 → 允许但槽位不得重叠（D11）④编号 → 支持 `numbering: per-section | global`，默认 `per-section`（实施时按现状纠正，D12）⑤草案确认 → 新增 `figma_confirm_template_layout` 工具（D13）
- [x] 0.2 确认本轮不改样式/几何；声明 schema 只上「结构 + 槽位 + 四类块 + 组件形态」（2026-11-19 确认：仅追加 `numbering` 一个枚举字段，不涉及样式几何）
- [x] 0.3 记录基线：`npx tsc` + 全量串行测试数（2026-11-19 实测：tsc OK、90 文件 / 800 测试）

## 1. 声明 schema 与默认生成器（不改行为）

- [x] 1.1 新增 `src/v2/template/layout-schema.ts`：`BlockDecl` / `SlotDecl` / `LayoutDecl` 类型 + `validateLayout()`（part 枚举、id 唯一、每 block 至少一类内容、槽位 name/nodeId 二选一、`numbering` 仅 `repeat: clusters` 可用、跨 block 槽位不得重叠 → `V2_E_TEMPLATE_LAYOUT_SLOT_CONFLICT`）
- [x] 1.2 新增 `src/v2/template/default-layout.ts`：`generateLayout(capabilities, roleBlock?)` 把 8 项能力翻译成等价声明（字段与现有 `TOP_SLOTS` / `CLUSTER_SLOTS` / `CHAPTER_SLOTS` 一一对应；`column` 属几何不进声明）
- [x] 1.3 用例：`tests/v2/layout-schema.spec.ts`（15 条：合法 / 空 blocks / 重复 id / 未知枚举 / 空块 / name+nodeId / 空 source / 槽位冲突 / 复用合法 / numbering 位置 / table / roles / badge）+ `tests/v2/default-layout.spec.ts`（10 条：官方 1.14 inline snapshot、蛋仔、燕云、旧稿清洗差异断言、roleBlock 透传、四套全部校验通过）
- [x] 1.4 `tsc` + 全量串行全绿，本阶段零行为变化（92 文件 / 825 测试，基线 90 / 800）

## 2. md 三段新内容

- [x] 2.1 `parser.ts`：`## 需求概述`（`### 小标题` + 正文段落）、`## 修订记录`（Markdown 表格，四列校验）、`## 审核情况`（键值行）；IR 新增 `overviewNotes` / `revisions` / `review`（先摘段置空再解析，保证行号不错位）
- [x] 2.2 硬错误码：`V2_R1_REVISION_TABLE_INVALID`（无表头 / 缺分隔行 / 行列数不一致）、`V2_R2_REVISION_COLUMNS_INVALID`（缺列 / 未知名列 / 重复列）；软警告 `V2_W_REVIEW_KEY_UNMAPPED`（`knownReviewKeys` 由声明提供，不给则零新增告警）
- [x] 2.3 `md-contract.ts` 增补第 9 节「顶部补充段（可选）」写法与示例（禁写清单 / 骨架顺延为 10 / 11；6.1 再改为由声明生成）
- [x] 2.4 用例 `tests/v2/parser-optional-sections.spec.ts` 14 条：三段齐全 / 全缺 / 只缺其一 / 不污染章节 / 概述无 ### / 缺列 / 未知列 / 缺分隔行 / 列数不匹配 / 空行与列序可变 / 仅表头 / 未知键告警 / 不给清单不告警 / 英文冒号
- [x] 2.5 全量串行全绿（93 文件 / 839 测试）

## 3. 渲染切到声明驱动

- [x] 3.1 新增 `src/v2/render/blocks/`：`text.ts`（槽位写文字 + 空值零写入 + 节点定位）、`list.ts`（行模板克隆 + 顺序写）、`table.ts`（列映射 + 按 md 行数克隆/删多余行）、`repeat.ts`（章节 / 簇循环 + `numbering` 计数）、`roles.ts`（声明 → insert/suffix/strip）、`badge.ts`（container / instance / none + 序号实例写数字）、`plan.ts`（声明 → 渲染计划）
- [x] 3.2 `render.ts` / `render/parts/index.ts`：parts 入口改为 `buildLayoutPlan(pack.layout ?? generateLayout(caps, roleBlock))` 后遍历计划；`fillTop` / `fillChapter` 内的 `TOP_SLOTS` / `CHAPTER_SLOTS` 查找已移除（拓扑常量只留作模板残留清理与草案生成），legacy 路径未动
- [x] 3.3 等价性测试 `tests/v2/layout-equivalence.spec.ts`：显式声明 vs 生成器声明逐节点快照一致；另覆盖「删掉槽位 = 模板原文保留」「校验失败拒绝渲染」「顶部新增块：修订表克隆行 / 审核槽位 / 概述列表」「三段无数据零写入」
- [x] 3.4 块级诊断：新增 `V2_W_TEMPLATE_LAYOUT_SLOT_MISSING` / `BLOCK_HIDDEN` / `DRAFT_UNCONFIRMED`；`W_HEADER_SLOT_MISSING` 改为同值兼容别名；顶部缺槽、块缺槽、总览无声明统一走 `V2_W_TEMPLATE_LAYOUT_*`
- [x] 3.5 全量串行全绿（94 文件 / 844 测试，基线 90 / 800）

## 4. 同步对账切到声明标识

- [x] 4.1 新增 `src/v2/reconcile/layout-identity.ts`：`blockId/slotId[#行序]` 格式化 / 解析、`sameScope`、老名字路径归一化（`正文/规则`→`bullet` 等）、`detectAmbiguousIdentities`
- [x] 4.2 `stamp-parts.ts` / `snapshot.ts` / `plan.ts`：章节 / 簇 / 条目 stamp 新增 `lid` 并在同步写回时原样透传；快照读回 `lid`，同容器重复即 `V2_W_TEMPLATE_LAYOUT_IDENTITY_AMBIGUOUS`。配对键经实测保留「文本 + 类型」（md 侧没有行序身份，纯身份配对会把插入判成整批修改），`lid` 用于寻址 / 归属 / 歧义；delta spec 已记录原因
- [x] 4.3 用例：`tests/v2/layout-identity.spec.ts` 8 条（格式化 / 解析 / 同域 / 老名字归一化 / 歧义告警）+ `layout-equivalence` 新增「打标带 lid、快照读回、两次规划零变更」
- [x] 4.4 燕云多块文档同步零变更：v2 渲染稿 `218:1386`（四块 + 2 簇）两次同步均 `changes: []` / `conflicts: []`，无无主条目删除。注：老稿 `201:4247` 未再复测，以新稿为准

## 5. 编译期生成声明草案与校验

- [x] 5.1 声明草案生成：`compile/layout-draft.ts` 以 `generateLayout()` 为基线并全部标 `draft: true`；挂在 `verifyPhase`（compilePhase 不产 pack，与原计划的阶段位置不同），`buildTemplatePack` 收 `layout` 时升 `schema_version: 2`
- [x] 5.2 结构外块识别：按顶部块名 + 块内文本名生成 `top-revisions`（table）/ `top-overview-notes`（list）/ `top-review`（`review.<键>` 槽位）；「跟进人」识别到但数据来源不明确 → gap 不生成块
- [x] 5.3 校验：`checkSlots()` 检查顶部声明槽位是否存在 → gap；修订表缺列 → gap 不生成块；`validateLayout()` / `parseTemplatePack()` 失败 → 抛 `V2_COMPILE_CAPABILITY_UNEXPRESSIBLE`
- [x] 5.4 用例 `tests/v2/layout-draft.spec.ts` 6 条：无节点基线 / 四块识别 / 缺列 gap / 跟进人 gap / 槽位缺失 gap / pack 版本升级
- [x] 5.6 新增 MCP 工具 `figma_confirm_template_layout`：`accept` / `setSlot`（含 remove）/ `setPart` / `removeBlock` / `addBlock`；清 draft 后写回 `template.json`（只改 `schema_version` + `layout`，未知字段保留）；基线包（bundled）拒绝写
- [x] 5.7 用例 `tests/v2/confirm-layout-tool.spec.ts` 6 条：accept / setSlot 改删 / 槽位冲突拒绝且文件不变 / 未知块 / addBlock+setPart+removeBlock / 无 layout 提示先 verify
- [x] 5.5 全量串行全绿（97 文件 / 866 测试，基线 90 / 800）

## 6. 契约文案与能力表降级

- [x] 6.1 `md-contract.ts` 改为按 `buildLayoutPlan(pack.layout ?? generateLayout(caps))` 生成：顶部槽位列表 / 章节标题槽位 / 有无总览 / 有无配图 / 有无标号 / 是否插角色实例都跟着声明走，`TOP_SLOTS` / `CHAPTER_SLOTS` 直接引用已删除
- [x] 6.2 能力表只作为「文案选择 + 默认声明输入」保留：`grep 'caps\.[a-zA-Z]+ ==='` 只剩 `compile/verify-capabilities.ts`（探针推断，不在渲染/同步/契约路径）。`clusterGroups` 的 slot-run / inline-subtitle / none 在声明里无法区分（都没有 group 槽位），文案仍按取值选，已在代码注释说明
- [x] 6.3 用例 `tests/v2/md-contract-from-layout.spec.ts` 8 条：章节槽位改名 / 顶部槽位删除 / 删总览块 / 删配图槽 / 无声明 pack 逐字节稳定 + 声明自检三条
- [x] 6.4 `checkCapabilityContract(pack)` 扩展声明自检：`validateLayout()` 错误、声明部件缺 component key、残留 draft → 对应软告警（`DRAFT_UNCONFIRMED`）

## 7. 回归与真机

- [x] 7.1 `npx tsc -p tsconfig.json` + `npx vitest run --no-file-parallelism` 全绿（98 文件 / 874 测试，基线 90 / 800）
- [x] 7.2 `npm run sandbox:newuser` 与基线报告（`docs/pilot/reports/20261117-165621.md`）断言逐条一致（报告 `docs/pilot/reports/20261119-162428.md`，8/8 步 pass）。首轮失败是沙盒只复制已跟踪文件，提交后复测通过
- [x] 7.3 真机四套各「渲染 + 两次同步零变更」：官方 1.14 `203:1320` / 蛋仔 `203:1577` / 旧稿清洗 `203:2797` / 燕云 `204:2995`，四套两次同步 `changes: []` / `conflicts: []`
  - 注：`配图：` 条目配 `{type:"skip"}` 时整条丢弃（既有语义），验证稿改用无配图版本
- [x] 7.4 燕云专项（完成）：v2 pack + 新 top（`305838e9…`）/ 章节（`60b71f…`，正文列 1775）/ 簇 v2（`7a37947…`）渲染 `218:1386`，两次同步 `changes: []`、`conflicts: []`
  - ✅ 四块：修订表 2 行、审核 5 槽位、需求概述正文、跟进人（md 无数据源时保留占位）
  - ✅ 角色标签：`职位=GUI/VX/程序` 三个本地变体预置在簇内，按 md 显隐（截图确认 GUI/程序 有文字、VX 隐藏）
  - ✅ 标号：每簇 `序号` 实例写 1/2（不再克隆母版），同步不再误报 badge 容器为空
  - ✅ 分组段落：`#### 1. …` → `#Title`；条目为 `·` 无序列表（`正文/规则` 改 UNORDERED）
  - ✅ 正文列宽 1775（与源稿一致）；章节居中 `x=353`
  - ⚠️ 仍保留的差异：整篇总宽 4694 vs 源稿 2400（章节组件按源稿重编才可消除，属模板工作量）
  - 期间修复：嵌套行克隆父级、表格多余行未删、概述行写错 TEXT、角色标签被清空、条目继承有序列表、簇级 @角色 无插入能力、同步按能力值误读标号
- [x] 7.5 老兼容：四套 `schema_version: 1` pack 未迁移也能渲染 + 同步零变更（即 7.3 的结果）
- [x] 7.5 老兼容：四套 `schema_version: 1` pack 未迁移也能渲染 + 同步零变更（即 7.3 的结果）

## 8. 文档与归档

- [ ] 8.1 CHANGELOG / HANDOFF 更新；`openspec/specs/template-render`、`render-reconcile`、`template-contract`、`markdown-v2-contract` 正式规范合入
- [ ] 8.2 新增 `openspec/specs/template-structure-declaration/spec.md`（归档时合入）
- [ ] 8.3 归档本 change
