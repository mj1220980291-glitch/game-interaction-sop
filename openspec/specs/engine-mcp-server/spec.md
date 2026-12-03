# engine-mcp-server Specification

## Purpose
TBD - created by archiving change proxy-figma-console-tools-from-engine. Update Purpose after archive.
## Requirements

### Requirement: readPaints SHALL 避开实例后代异步直查挂起

readPaints 对 `I<root>;...` SHALL 查询根实例并在其子树按完整 ID 精确匹配，不调用完整实例后代 ID 的 getNodeByIdAsync。遍历 SHALL 最多访问 20000 节点，超预算明确失败。普通 ID 保留异步查询，缺失节点跳过；mixed/非 SOLID 不返回颜色。只返回 nodeId 与可选 hex fill/stroke，绑定文件及原始错误上下文保留；无网络、重试或写入。

#### Scenario: 完整实例后代 ID 查询永久 pending
- **WHEN** 根实例可读且子树存在该后代，而完整 ID 的异步查询不返回
- **THEN** readPaints SHALL 从子树读得真实 fill/stroke，不等待或调用挂起入口，不以重启作为修复

#### Scenario: 预算与合法缺色
- **WHEN** 子树超出预算，或填充为 mixed/隐藏/非 SOLID
- **THEN** 前者明确失败，后者正常省略颜色；不得混为成功的假空结果

### Requirement: verify 错误 SHALL 标明阶段与绑定文件

verify SHALL 区分 smoke、geometry、spacing；backend execute 失败 SHALL 附实际绑定 fileKey，导入与实例化 SHALL 附组件 key 与脚本内阶段，保留原始错误和 code，不输出脚本、环境或 token。仅明确组件不存在 SHALL 分类 stale；连接措辞或超时 SHALL NOT 推断未发布或 key 失效。

#### Scenario: 四 key 导入成功后失败
- **WHEN** 沙盒四原子 smoke 成功，随后库实例化或源几何读取失败
- **THEN** 错误 SHALL 定位 geometry 及实际文件；实例化失败 SHALL 带 chapter key 和 import/create/parent/serialize 阶段，不归为 smoke 或笼统桥断连

#### Scenario: 临时实例创建后失败
- **WHEN** 实例创建后序列化/挂载失败，或几何采集后的清理失败
- **THEN** 脚本 SHALL 清理本轮实例；几何清理失败 SHALL 记录含实例 ID 的 gap，不静默宣称清理成功


### Requirement: 共享桥状态 SHALL 反映最近执行证据

proxy 与 backend SHALL 使用同一 MCP client；withFileKey SHALL 保持逐调用文件定向，不改变活动文件。backend 成功 execute SHALL 刷新 pluginConnected=true 与往返耗时；明确桥不可连接错误 SHALL 置 false。插件脚本中的导入网络错误 SHALL NOT 被当作桥断连证据。get_skill_requirements SHALL 保持只读快照，不主动导入或重连。

#### Scenario: 启动探活失败后插件恢复
- **WHEN** 启动缓存为 false，之后内部 probe 成功返回目标文件数据
- **THEN** 快照 SHALL 更新为 true；外部 execute 与内部请求 SHALL 到达同一 client，多个文件绑定 SHALL 互不串线

#### Scenario: 执行失败与健康结果判定
- **WHEN** MCP 返回 isError、success=false 或无 _mcp 的 error envelope
- **THEN** backend SHALL 抛出原始错误，不把错误对象当成功结果；healthCheck SHALL 仅接受 return 1 的真实结果
- **AND** importComponentByKeyAsync 的 “Unable to establish connection” 错误 SHALL NOT 抹掉已确认的桥成功往返


### Requirement: 章节空壳编译 SHALL 优先识别明确槽位

章节编译 SHALL 在章根或一层横向布局中定位 `Text` 与 `舞台` / `rec组` / `主图占位`，不得用状态 TEXT 或整段 sect 的尺寸代替两列。重复或不完整明确槽位 SHALL 报错；没有明确槽位的旧直接两列 SHALL 保留兼容构造，候选排除 TEXT 与标题。

#### Scenario: 完整卡片与既有直接两列

- **WHEN** 输入包含标题、状态与嵌套横排舞台/Text
- **THEN** SHALL 保留外壳宽度、底色、圆角、内边距、标题/状态顺序及横排容器，右列只生成空壳，主图替换为同尺寸中性占位，保留气泡与隐藏母版
- **AND** 副本文本 SHALL 使用 Noto Sans SC，源只读；已有 #Name 时不得重复插入另传标题
- **AND** 既有直接两列的外置标题 SHALL 仍位于左列，不能成为第三列；写入成功不代替截图/导入/渲染验收

#### Scenario: ABSOLUTE 气泡重挂自由布局舞台

- **WHEN** 源气泡使用 ABSOLUTE，章节编译将其克隆到 `layoutMode=NONE` 的舞台
- **THEN** SHALL 仅在目标父节点启用自动布局时写入 `layoutPositioning`；自由布局 SHALL 直接保留 x/y，不写入不合法的 ABSOLUTE
- **AND** 自动布局父级下的 ABSOLUTE SHALL 保留；实际插件脚本 mock SHALL 拒绝无父级或 NONE 父级下的 ABSOLUTE 赋值

### Requirement: validate_v2_markdown 的模板包口径

`validate_v2_markdown` SHALL 与渲染使用同一套模板包查找顺序定位项目包，并把该包的 `capabilities` 作为解析期开关（`parseOptsFor`）：包声明 `overview: none` 时 SHALL NOT 要求 `## 设计总览`；`roleAnnotation` 为 `inline-suffix` / `none` 时 SHALL NOT 要求簇首 `@角色` 行。

命中包时返回体 SHALL 带 `pack{path,origin,capabilities}`；未命中时 SHALL 保持官方 1:14 的严格口径，SHALL NOT 因包缺失而放宽。

#### Scenario: 蛋仔项目校验句尾职能稿

- **WHEN** 项目包 `capabilities.overview = none`、`roleAnnotation = inline-suffix`，md 无设计总览、职能写在条目句尾
- **THEN** 返回 `ok: true`，`pack.capabilities.roleAnnotation` 为 `inline-suffix`

#### Scenario: 未命中包保持严格口径

- **WHEN** 机器上没有任何模板包，md 缺 `## 设计总览`
- **THEN** 返回 `V2_O1_OVERVIEW_MISSING`

### Requirement: 引擎对外工具集

MCP Server `figma-interaction-doc-engine` SHALL 只暴露 v2 Markdown 管道所需的原生工具，外加从 figma-console-mcp 代理转发的全部工具。

原生工具集 SHALL 恰好为：

| 工具 | 是否需要 Figma 后端 | 用途 |
|---|---|---|
| `validate_v2_markdown` | 否 | 校验 v2 Markdown，返回 `ok/errors/warnings/ir` |
| `render_v2_markdown_to_figma` | 是 | 按 v2 Markdown 填充模板 1:14 |
| `figma_probe_template` | 是（只读） | 渲染前体检项目模板结构，产出契约草案 |
| `figma_compile_template` | 是（`write: true` 才写） | 把项目模板编译成库里的 4 个原子组件并回填 key |
| `get_skill_requirements` | 否 | 返回 `{ requiredSkillVersion, engineVersion }`，供 skill Preflight 版本自检 |
| `warmup_template_pack` | 是 | 预热模板包的库组件 key（4 部件 + 角色变体），把冷导入从渲染链路里摘出去 |

已废弃的一代 YAML DSL 工具（`validate_dsl`、`dry_run_layout`、`generate_interaction_doc`、`replay_from_checkpoint`）SHALL NOT 出现在工具列表中。

### Requirement: warmup_template_pack 预热库组件

`warmup_template_pack` SHALL 按渲染同一套顺序定位模板包（支持显式 `path` / `project`），逐个导入其 `components`（存在的部件）与 `roleBlock.variantKeys` 的全部 key，并返回每个 key 的耗时与结果。

跨文件导入冷态可达 8–20s+、热态毫秒级（插件会话内缓存）；本工具用于把这段冷成本从渲染调用里前移，避免长稿渲染撞宿主请求窗口。

单 key 失败 SHALL NOT 中断其余 key 的导入；有失败时返回 `ok: false` 并给出处置建议（重新发布 / 检查插件挂载文件）。

#### Scenario: 冷导入前先预热

- **WHEN** 项目包 4 个部件与 7 个角色变体均可用，插件会话尚未导入过它们
- **THEN** 返回 `warmed` 覆盖全部 key，且 `cold` 大于 0

#### Scenario: 缺后端时明确报错

- **WHEN** 未配置 v2Backend
- **THEN** 返回 `V2_BACKEND_UNAVAILABLE`，SHALL NOT 假装预热成功

#### Scenario: tools/list 只返回原生工具

- **WHEN** 客户端请求 `tools/list` 且未配置任何 proxyTools
- **THEN** 返回的工具名集合 SHALL 恰好为 `{validate_v2_markdown, render_v2_markdown_to_figma, figma_probe_template, figma_compile_template, get_skill_requirements}`

#### Scenario: 调用已移除的一代工具返回未知工具错误

- **WHEN** 客户端调用 `tools/call` 且 `name` 为 `generate_interaction_doc`
- **THEN** 服务端 SHALL 返回未知工具错误，且 SHALL NOT 尝试转发给 proxyClient

#### Scenario: 代理工具与原生工具的命名冲突守卫仍生效

- **WHEN** proxyTools 中存在名为 `validate_v2_markdown` 的工具
- **THEN** 服务端 SHALL 在 stderr 输出含 `tool name collision` 与该工具名的诊断信息，并以退出码 1 终止进程

### Requirement: Single MCP server for Figma operations

The `figma-interaction-doc-engine` MCP server SHALL be the sole MCP entry point for Figma operations. It MUST expose both its native v2-rendering tools and all tools provided by its internal child `figma-console-mcp` process to the upstream MCP host (e.g. CodeMaker), eliminating the need for a separately configured `figma-console` MCP server.

#### Scenario: CodeMaker only configures figma-interaction-doc-engine

- **WHEN** CodeMaker starts with only `figma-interaction-doc-engine` configured in its MCP server list
- **THEN** the host MUST see the union of native engine tools (`render_v2_markdown_to_figma`, `validate_v2_markdown`) AND every tool exposed by the child `figma-console-mcp` (`figma_execute`, `figma_capture_screenshot`, `figma_get_selection`, `figma_get_status`, etc.) in a single `tools/list` response

#### Scenario: User invokes a proxied tool

- **WHEN** the host calls a proxied tool (e.g. `figma_capture_screenshot`) on the engine MCP server
- **THEN** the engine MUST forward the call verbatim to the child via MCP `tools/call`, return the child's response unchanged, and MUST NOT modify `name`, `arguments`, or the resulting `content` / `isError` fields

### Requirement: Native and proxied tools share the same dispatch

The engine SHALL register native tools and proxied tools through a single lower-level `Server.setRequestHandler(ListToolsRequestSchema, ...)` and `Server.setRequestHandler(CallToolRequestSchema, ...)` pair, and MUST NOT use `McpServer.registerTool` for any tool in this server.

#### Scenario: tools/list returns native and proxied tools together

- **WHEN** the host issues `tools/list`
- **THEN** the response MUST be the concatenation of `NATIVE_TOOLS` and `PROXY_TOOLS`, in any stable order, with proxied tools' `inputSchema` preserved as the raw JSON Schema returned by the child without any zod conversion

#### Scenario: tools/call routes by name

- **WHEN** the host issues `tools/call` with a `name`
- **THEN** the dispatcher MUST look up `name` first in `NATIVE_TOOLS_BY_NAME` and invoke that handler if found
- **AND** otherwise look up in `PROXY_TOOLS_BY_NAME` and forward via `client.callTool({ name, arguments })`
- **AND** otherwise return an MCP standard "tool not found" error

### Requirement: Tool name uniqueness across native and proxied sources

On startup, the engine MUST detect any name collision between `NATIVE_TOOLS` and the child's `tools/list` response. If at least one collision exists, the engine MUST refuse to bind its stdio transport, write a clear error message to stderr listing the colliding names, and `process.exit(1)`.

#### Scenario: No collision

- **WHEN** native tool names and child tool names are disjoint
- **THEN** the engine starts normally and `tools/list` returns the union

#### Scenario: Collision detected

- **WHEN** any native tool name equals a child-provided tool name
- **THEN** the engine writes `[figma-interaction-doc-engine] tool name collision: <name1>, <name2>, ...` to stderr and exits with code 1 before binding its server transport

### Requirement: Child process lifecycle is fail-fast

If the engine's stdio MCP client to the child `figma-console-mcp` enters a closed or errored state during runtime, the engine SHALL terminate its own process with exit code 1 rather than attempt to restart the child or continue serving requests.

#### Scenario: Child process exits unexpectedly

- **WHEN** the engine's `StdioClientTransport` to the child fires `onclose` or `onerror`
- **THEN** the engine logs the reason to stderr and calls `process.exit(1)` so the host (CodeMaker) can lazy-spawn a fresh engine on the next tool call

#### Scenario: Engine startup waits for child readiness

- **WHEN** `main()` is invoked with `FIGMA_BACKEND=figma-console`
- **THEN** the engine MUST complete `client.connect()` and `client.listTools()` BEFORE binding its own stdio server transport
- **AND** any host `tools/list` or `tools/call` request received after binding MUST see the proxied tool list already populated

### Requirement: 启动时回收被孤儿占用的 Bridge 端口

引擎 SHALL 在 spawn 自己的 `figma-console-mcp` 子进程**之前**，扫描
`<tmpdir>/figma-console-mcp-{port}.json` 广告文件，对其中仍存活的进程判定是否孤儿，
并终止孤儿及其子树、删除对应广告文件。

孤儿的判据 SHALL 是「直接父进程已不在进程表中」（POSIX 上另含 ppid 为 0/1）。父进程
仍存活的实例 SHALL 被保留——那是用户另行配置的第二个 figma-console MCP，杀掉它会破坏
别人的服务。

不在死亡时清理，是因为死亡时无法清理：Windows 上无窗口的控制台进程没有优雅终止通道
（实测 `taskkill` 不带 `/F` 被直接拒绝），MCP host 只能强杀引擎，而强杀不执行任何
`exit` / 信号钩子。子链 `npx → cmd.exe → local.js` 随 stdin 逐级 EOF 而死，唯独
`local.js` 不响应 EOF，于是活着、继续占用 9223、继续刷新广告文件；下一个引擎只能退到
9224，而 Figma 插件仍连在旧端口上——用户看到的现象是「重启后 Bridge 坏了」。

启动时回收不需要垂死进程的任何配合，因而同样能自愈崩溃、断电与 `kill -9`。
整个过程 SHALL 为 best-effort：广告文件不可读、进程表拿不到、kill 失败，均 SHALL
降级为「保持原样」并继续启动。

#### Scenario: 上一个引擎留下的孤儿占着首选端口

- **WHEN** 广告文件记录 pid=P 占用 9223，且 P 存活但其父进程已退出
- **THEN** 引擎 SHALL 终止 P 及其子树、删除该广告文件，并在 stderr 记录 `reclaimed Bridge port 9223 from orphaned figma-console-mcp pid=P`
- **AND** 随后 spawn 的子进程 SHALL 绑定到首选端口 9223

#### Scenario: 用户另配的实例不被误杀

- **WHEN** 广告文件记录的 pid 其父进程仍然存活
- **THEN** 引擎 SHALL NOT 终止它，只记录 `left figma-console-mcp pid=… running: has a live parent`

### Requirement: Detect and warn about extra figma-console-mcp instances

引擎 SHALL 在启动时检查 `<tmpdir>/figma-console-mcp-{port}.json` 广告文件，对任何
早于本引擎启动的实例发出 stderr WARNING（含 port / pid / startedAt 与清理命令）。
该警告 SHALL NOT 阻塞启动。

判定「是不是我们自己的子进程」SHALL NOT 使用 PID 比对：SDK spawn 的是 `cmd.exe`，
而写广告文件、绑定端口的是它下面两层的 `local.js`，两个 PID 永远不相等，用 PID 比对
会把引擎自己的子进程在每一次启动时都误报为外部实例。改用启动时刻比较——我们的子进程
必然晚于引擎启动。

#### Scenario: 只有引擎自己的子进程在广告

- **WHEN** 所有广告文件的 `startedAt` 都晚于引擎启动时刻
- **THEN** 引擎静默启动，不发警告

#### Scenario: 检测到早于引擎的实例

- **WHEN** 某广告文件的 `startedAt` 早于引擎启动时刻
- **THEN** 引擎 SHALL 输出含 port / pid / startedAt / 广告文件路径与 `taskkill /F /T /PID <pid>` 的 WARNING
- **AND** 继续启动

### Requirement: Backward compatibility removed for dual-MCP configuration

CodeMaker (and any other MCP host) MUST NOT be configured with both a standalone `figma-console` MCP server and `figma-interaction-doc-engine` simultaneously. This is a BREAKING change from the previous deployment model.

#### Scenario: Migration documented

- **WHEN** the user reads the engine README / release notes
- **THEN** the migration steps MUST instruct: (1) remove the standalone `figma-console` MCP entry from CodeMaker MCP settings, (2) ensure only `figma-interaction-doc-engine` remains, (3) restart CodeMaker so lazy-spawn rebuilds the process chain, (4) reload the Figma Desktop Bridge plugin

### Requirement: 批量文本写入按字体去重加载

`setMultipleTextContents` 在单次 `figma_execute` 内 SHALL 对所有目标 TEXT 的字体按 `family + style` 去重，每种字体 SHALL 只调用一次 `figma.loadFontAsync`，全部加载完成后再写入 `characters`。节点不存在或非 TEXT 的条目 SHALL 静默跳过（与原行为一致）。

理由：Figma 对短时间内连续的 `loadFontAsync` 调用节流（实测第 7 次起每次约 1000ms），逐节点加载会使数十条文本的批量写入超过插件 30s 单次执行上限。

#### Scenario: 同字体大批量写入不超时

- **WHEN** 一次 `setMultipleTextContents` 写入 47 个均为同一字体的 TEXT
- **THEN** 插件端 SHALL 只调用 1 次 `loadFontAsync`，该次执行 SHALL 在 30s 上限内完成

#### Scenario: 混合字体

- **WHEN** 批量中的 TEXT 共涉及 3 种不同字体（含单个 TEXT 内的混合字体）
- **THEN** 插件端 SHALL 恰好调用 3 次 `loadFontAsync`，再写入全部 `characters`

#### Scenario: 无效节点跳过

- **WHEN** 批量中某个 `nodeId` 不存在或不是 TEXT
- **THEN** 该条 SHALL 被跳过，其余条目正常写入，不抛错

### Requirement: render 工具 assetMap 支持配图键与裁剪区域

`render_v2_markdown_to_figma` 的 `assetMap` 输入 schema SHALL 接受两类键：

- 章节键 `"NN"`：值为 `image` / `figma_node` / `skip`（含义不变）
- 配图键 `"NN/C/K"`：值为 `figma_node` / `skip`

`figma_node` 值 SHALL 支持可选字段 `crop: { x: number, y: number, width: number (>0), height: number (>0) }` 与 `scale: number (>0)`。工具描述 SHALL 写明配图键格式、K 的计数规则（簇内文档顺序、跨 `####` 连续）与 `crop` 坐标系（相对源节点左上角）。

源节点 SHALL 位于渲染目标文件内；工具描述 SHALL 注明这一约束。

#### Scenario: 配图键 schema 校验通过

- **WHEN** 客户端传入 `assetMap = { "01": { type: "skip" }, "01/2/1": { type: "figma_node", fileKey: "f", nodeId: "1:2", crop: { x: 10, y: 20, width: 300, height: 200 } } }`
- **THEN** 服务端 SHALL 接受该输入并把配图键原样传给渲染器

#### Scenario: crop 尺寸非法

- **WHEN** `crop.width` 为 0 或负数
- **THEN** 服务端 SHALL 以 schema 校验错误拒绝该调用

### Requirement: render 工具支持同步模式参数

`render_v2_markdown_to_figma` 的输入 schema SHALL 新增：

- `target.rootId: string`：已渲染文档的 root 节点 ID，传入即进入同步模式
- `scope: string`：须匹配 `^\d{2}(\/\d+)?$`
- `dryRun: boolean`

没有 `target.rootId` 时如果传了 `scope` 或 `dryRun`，服务端 SHALL 返回 `INVALID_INPUT`，并且 SHALL NOT 调用渲染器。

输出 SHALL 新增 `mode: 'create' | 'reconcile'`。同步模式下 SHALL 额外返回 `changes`、`conflicts`、`preserved` 三个数组。

`conflicts[].kind` SHALL 包含 `needs-new-node`：adopt 模式（无模板包）下无法新建节点的那批路径。出现时 SHALL 同时返回 `V2_W_RECONCILE_NO_CREATE`，其余改动照常写入；`dryRun` 与真跑的同批参数 SHALL 得出相同的 `changes` / `conflicts`。

返回体 SHALL 含 `engineVersion`（与 `get_skill_requirements` 同源）与 `runId`，用于判定「跑的是不是新 build」与超时后对账。同步模式 SHALL NOT 返回 `packMissing` / `packCandidates`。

工具描述 SHALL 写明：重新渲染已有文档时应传 `rootId`；冲突不会被自动覆盖；`dryRun` 可用于预览。

新增工具 SHALL NOT 改动 `validate_v2_markdown` / `render_v2_markdown_to_figma` 已有的名称与入参契约。

#### Scenario: 无 rootId 时传 scope
- **WHEN** 客户端传 `{ markdown, scope: "03" }`，没有 `target.rootId`
- **THEN** 服务端 SHALL 返回 `INVALID_INPUT`

#### Scenario: scope 格式非法
- **WHEN** 客户端传 `scope: "3"`
- **THEN** 服务端 SHALL 返回 `INVALID_INPUT`

#### Scenario: 同步模式返回冲突清单
- **WHEN** 客户端带 `target.rootId` 调用，且存在双方都改过的条目
- **THEN** 返回值 SHALL 含 `mode:'reconcile'` 和非空的 `conflicts`

### Requirement: 只读模板探针工具

引擎 MCP server SHALL 提供工具 `figma_probe_template`，用于在渲染前体检一个项目模板。

工具 SHALL 接受 `nodeId`（必填）与 `fileKey`（可选，缺省当前连接文件），SHALL 返回上节定义的探针结果结构。

工具 SHALL 被归类为只读工具：SHALL NOT 写入画布，SHALL NOT 要求任何确认提示。

#### Scenario: 工具注册
- **WHEN** MCP server 启动
- **THEN** 工具列表中 SHALL 出现 `figma_probe_template`，且其描述明确写出「只读，不修改文件」

#### Scenario: 缺参数
- **WHEN** 调用时未提供 `nodeId`
- **THEN** 工具 SHALL 返回参数错误，SHALL NOT 退化为扫描当前页

### Requirement: 探针结果可直接落盘

`figma_probe_template` 返回的 `draft` SHALL 是合法 `template.json` 的内容（`components` 为 `null` 占位），调用方 SHALL 能原样写入 `<项目根>/.interaction-sop/template.json` 而不需改写结构。

#### Scenario: 草案可解析
- **WHEN** 把 `draft` 原样写入 `template.json` 后再由引擎解析
- **THEN** 解析 SHALL 成功，能力项与探针输出逐字段一致

### Requirement: 模板编译工具

引擎 MCP server SHALL 提供写入类工具 `figma_compile_template`，用于把项目模板编译成库文件里的 4 个原子组件并回填组件 key。

工具 SHALL 接受：`phase`（`compile` | `verify`，必填）、`source`（`{ fileKey?, nodeId }`，必填）、`library`（`{ fileKey, pageId? }`，必填）、`project`（必填）、`samples`（可选，0~3 个节点 id）、`parts`（可选，缺省四个部件全量）、`write`（可选，缺省 `false`）。

#### Scenario: 工具注册
- **WHEN** MCP server 启动
- **THEN** 工具列表中 SHALL 出现 `figma_compile_template`，且描述明确写出「会写入库文件，需 `write: true`」

#### Scenario: 缺必填参数
- **WHEN** 调用时未提供 `library.fileKey` 或 `source.nodeId`
- **THEN** 工具 SHALL 返回参数错误，SHALL NOT 退化为使用当前打开文件

#### Scenario: write 缺省为干跑
- **WHEN** 调用时未提供 `write`
- **THEN** 工具 SHALL 按干跑执行，SHALL NOT 写入任何节点

### Requirement: 写入前确认与撤销点

工具在 `write: true` 且 `phase: compile` 时 SHALL 先创建撤销检查点，再开始写入。

工具 SHALL NOT 在未获显式 `write: true` 的情况下写入库文件。

#### Scenario: 写入前有撤销点
- **WHEN** 以 `write: true` 执行 `compile`
- **THEN** 写入序列开始前 SHALL 已创建一次撤销检查点

### Requirement: verify 阶段只读库文件

`phase: verify` SHALL 只读库文件中的组件 key，SHALL NOT 修改任何画布节点。

`verify` 的输出 SHALL 用于回填 `<项目根>/.interaction-sop/template.json`。

#### Scenario: verify 不改画布
- **WHEN** 执行 `phase: verify`
- **THEN** 库文件的节点树 SHALL 与执行前一致

### Requirement: 编译工具的契约生成阶段

`figma_compile_template` SHALL 接受 `phase: "compile" | "verify" | "contract"`。

`phase = "contract"` SHALL 只读已登记模板包，返回 `md-contract.md` 正文与建议路径，SHALL NOT 连接 Figma、SHALL NOT 写入任何节点或配置文件。

`phase = "verify"` 的报告 SHALL 除组件 key 外同时返回 `mdContract: { path, content }`。

#### Scenario: 只读生成契约
- **WHEN** 以 `phase = "contract"` 调用且项目已登记模板包
- **THEN** 返回结果 SHALL 含契约正文，且后端 SHALL 记录到零次调用

#### Scenario: 未登记项目
- **WHEN** 以 `phase = "contract"` 调用但该项目没有模板包
- **THEN** 工具 SHALL 返回明确错误并提示先编译，SHALL NOT 编造模板能力

### Requirement: render_v2_markdown_to_figma 支持标号锚点 badgeAnchors

`render_v2_markdown_to_figma` SHALL 接受可选入参 `badgeAnchors`：键为 `"NN/C"`（章序号 / 簇序号，均从 1 起）。值 SHALL 支持两种写法：

1. 坐标锚点 `{ x, y }`（主图归一化 0–1，左上原点），可带仅供人读的 `note`；
2. 文本锚点 `{ text, offset?, occurrence? }`：引擎 SHALL 在主图子树内按 TEXT 节点的 `characters` 匹配（空白折叠、大小写不敏感），把标号摆到「命中控件左上角 + `offset`」并按主图实际矩形归一化。命中多个同名文本时 SHALL 取第 `occurrence`（缺省 1）个，未给 `occurrence` 时 SHALL 报 `V2_W_BADGE_ANCHOR_TEXT_AMBIGUOUS`。

文本锚点 SHALL 在每次摆放时重新解析（主图资产落位之后），以便主图被 `figma_instance` 替换后仍然成立。文本匹配不到时 SHALL 退回模板网格并报 `V2_W_BADGE_ANCHOR_TEXT_NOT_FOUND`。

命中锚点的簇 SHALL 把标号摆到锚点换算出的位置；该簇没有锚点且传了 `badgeAnchors` 时 SHALL 退回模板网格并报 `V2_W_BADGE_ANCHOR_MISSING`；坐标越界 SHALL 夹取到主图内并报 `V2_W_BADGE_ANCHOR_OUT_OF_RANGE`。

完全不传 `badgeAnchors` 且文档簇数 > 0 时，仍 SHALL 全部按网格摆放，但 SHALL 报一条 `V2_W_BADGE_ANCHOR_DEFAULTED`（不再静默）。

#### Scenario: 按坐标锚点摆放

- **WHEN** 1 章 2 簇的文档传入 `badgeAnchors: {"01/1": {x:0.25, y:0.4}, "01/2": {x:0.5, y:0.6}}`，主图 1200×745
- **THEN** 标号 1 / 2 SHALL 落在 `(300, 298)` / `(600, 447)`，且 SHALL NOT 出现锚点相关告警

#### Scenario: 按控件文本自动锚定

- **WHEN** 主图内有一个 `characters = "Click to input"` 的 TEXT（bbox 左上 `(100, 50)`），主图 1200×745，传入 `{"01/1": {text: "Click to input", offset: [-24, -24]}}`
- **THEN** 标号 SHALL 落在 `(76, 26)`，且不产生锚点告警

#### Scenario: 文本找不到退回网格

- **WHEN** 文本锚点的 `text` 在主图子树里不存在
- **THEN** 该簇标号退回网格，并报一条 `V2_W_BADGE_ANCHOR_TEXT_NOT_FOUND`（`context: "NN/C"`）

#### Scenario: 缺锚点退回网格

- **WHEN** 只给 `"01/2"` 一个锚点
- **THEN** 标号 2 按锚点摆放，标号 1 退回网格并报一条 `V2_W_BADGE_ANCHOR_MISSING`（`context: "01/1"`）

#### Scenario: 越界夹取

- **WHEN** 传入 `{x: -0.5, y: 2}`
- **THEN** 标号夹到主图左上/下边界，并报一条 `V2_W_BADGE_ANCHOR_OUT_OF_RANGE`

#### Scenario: 不传锚点不再静默

- **WHEN** 文档有簇但调用方不传 `badgeAnchors`
- **THEN** 标号位置与旧版本一致（全部按网格），并 SHALL 报一条 `V2_W_BADGE_ANCHOR_DEFAULTED`

### Requirement: 标号数量自检与气泡清单

摆放标号后引擎 SHALL 重新读取标号容器并核对可见标号数：

- 数量等于该章簇数 → 无告警；
- 不等 → SHALL 报 `V2_W_BADGE_COUNT_MISMATCH`，message 含应有数、实际数与缺失编号。

`render_v2_markdown_to_figma` 的返回体 SHALL 含 `bubbles`（数组，每项 `{ section, cluster, nodeId }`），供调用方逐章对账。create 模式下 `bubbles.length` SHALL 等于 `summary.bubbleCount`；reconcile 模式下 SHALL 从画布逐章读回实际标号（`dryRun` 读现状），数量与簇数不符时 SHALL 报 `V2_W_BADGE_COUNT_MISMATCH`。

标签容器内的旧标号 SHALL 在**新标号补齐之后**才清理（先补齐、后删除），以免克隆失败时整章标号被清空。

#### Scenario: 标号丢失可被发现

- **WHEN** 某章应有 3 个标号、容器里只有 2 个
- **THEN** 返回一条 `V2_W_BADGE_COUNT_MISMATCH`，message 指出缺 3 号

### Requirement: Phase 1 完成声明门禁

`render_v2_markdown_to_figma` 与 `validate_v2_markdown` SHALL 接受可选入参 `phase1Signoff`（Phase 1 需求挖掘完成声明）：

- `schema_version` SHALL 为 `1`；
- `unresolved_conflicts` / `pending_questions` SHALL 为空数组；
- `dimensions` 的 `params` / `diff_areas` / `business` / `conflicts` SHALL 均为 `true`。

传入但不满足时，引擎 SHALL 返回 `ok: false` 且不写画布，错误码分别为 `V2_SIGNOFF_INVALID` / `V2_SIGNOFF_CONFLICTS_OPEN` / `V2_SIGNOFF_PENDING_QUESTIONS` / `V2_SIGNOFF_DIMENSIONS_INCOMPLETE`。不传时 SHALL 照常渲染，但 SHALL 报 `V2_W_PHASE1_SIGNOFF_MISSING`（保持对老调用方的向后兼容）。

新增只读工具 `validate_phase1_signoff`：接受内联 `signoff` 对象或 `path`（缺省 `<cwd>/.interaction-sop/phase1-signoff.json`），返回 `ok/errors/warnings/source`；文件不可读时返回 `V2_SIGNOFF_FILE_MISSING`。

#### Scenario: 未决冲突未清零

- **WHEN** `phase1Signoff.unresolved_conflicts` 非空
- **THEN** 渲染 SHALL 返回 `ok:false` + `V2_SIGNOFF_CONFLICTS_OPEN`，且画布不变

#### Scenario: 不传声明

- **WHEN** 完全不传 `phase1Signoff`
- **THEN** 渲染照常完成，`warnings` 含 `V2_W_PHASE1_SIGNOFF_MISSING`

### Requirement: render_v2_markdown_to_figma 回显解析后的角色配置

`render_v2_markdown_to_figma` 的成功返回 SHALL 含 `resolvedRoleBlock`，用于一次调用即可对账配置是否生效：

- `mode`：`"keys"`（库引用）或 `"set"`（同文件组件集）
- `source`：配置文件绝对路径；来自 env 时 SHALL 标注来源为 `env`
- `componentSetId` / `variantPrefix` / `labelTextName`（有则给）
- `roles`：最终解析出的规范角色名数组

未配置 `roleBlock` 时 SHALL 省略该字段，SHALL NOT 返回空对象。

返回 SHALL 同时含 `enginePid`（当前回答该调用的进程 id）与 `configPath`（模板配置来源路径），用于多实例排查。

#### Scenario: 库引用模式回显

- **WHEN** 配置里 `roleBlock.variantKeys` 含 7 个角色，渲染成功
- **THEN** 返回 `resolvedRoleBlock.mode = "keys"`，`roles` 含 7 个规范名，`source` 指向 `~/.game-interaction-sop/template.json`

#### Scenario: 未配置角色

- **WHEN** 文档不含 `@职能` 条目且配置里没有 `roleBlock`
- **THEN** 返回 SHALL NOT 含 `resolvedRoleBlock` 字段，渲染正常完成

### Requirement: 角色块失败的错误码区分

渲染因角色块失败时，错误 SHALL 使用可区分的错误码，SHALL NOT 用同一句「模板未配置组件集」覆盖所有原因：

- 组件集在渲染目标文件内解析不到 → `V2_ROLE_BLOCK_SET_NOT_IN_TARGET_FILE`
- 角色配置存在但 IR 需要的角色缺变体 → `V2_ROLE_BLOCK_UNAVAILABLE`（带 `details.missingRoles`）
- `variantKeys` 里没有任何合法角色名 → `V2_ROLE_BLOCK_UNAVAILABLE`（message 指明键名非法）

错误 SHALL 在克隆 / 实例化模板之前返回，SHALL NOT 在画布上留下节点。

#### Scenario: 缺角色不落画布

- **WHEN** IR 使用 `@动效`，变体表只有 `策划` / `程序`
- **THEN** 返回 `V2_ROLE_BLOCK_UNAVAILABLE`，`details.missingRoles = ["动效"]`，页面节点数不变

#### Scenario: 跨库组件集给出替代方案

- **WHEN** `componentSetId` 指向库文件内的组件集
- **THEN** 返回 `V2_ROLE_BLOCK_SET_NOT_IN_TARGET_FILE`，message SHALL 提到 `variantKeys`

### Requirement: Bridge 端口所有权可自愈且可读

引擎 SHALL 保证「渲染走的子进程」绑定 Figma 插件认可的端口（首选 9223）；发现子进程退到备用端口时，SHALL 主动清掉占用者并重拉子进程，而不是只写一行日志。

- 探测 SHALL 通过一次 `figma_get_status` 完成，解析 `port` / `preferredPort` / `portFallbackUsed`；
- 占用者 SHALL 只在被判定为 `figma-console` 同类进程时结束，其他程序占端口时 SHALL NOT 强杀；
- 重拉后 SHALL 最多轮询 3 次（每次 2s）确认端口回正；
- 无法回正时 SHALL 记录诊断，但 SHALL NOT 让 worker 退出（渲染失败 ≠ 进程该退）。

`figma_execute` 返回「Cannot connect」且存在端口回退时，引擎 SHALL 抛 `E_BRIDGE_PORT_CONFLICT`，message SHALL 含：实际端口、首选端口、占用者 pid、引擎 worker pid、supervisor pid、自动恢复结果、清理命令。

`get_skill_requirements` SHALL 在 `FIGMA_BACKEND=figma-console` 时返回 `bridge: { port, preferredPort, fallback, holderPid?, enginePid, supervisorPid?, recovery? }`，供验收方判断「测的是不是新进程 / 桥是否掉到备用端口」。

#### Scenario: 子进程退到备用端口

- **WHEN** worker 启动后 `figma_get_status` 报告 `portFallbackUsed: true`，端口 9224，9223 被 pid=51292 的 figma-console 占用
- **THEN** 引擎 SHALL 结束 pid=51292、重拉子进程，并在 6s 内确认端口回到 9223；期间 SHALL 在 stderr 记录 `bridge recovery`

#### Scenario: 占用者不是同类进程

- **WHEN** 9223 被其它软件监听（命令行不含 figma-console）
- **THEN** 引擎 SHALL NOT 结束该进程，`bridge.recovery` SHALL 说明「未强杀」，渲染报错 SHALL 给出清理指引

#### Scenario: 验收判断新进程

- **WHEN** 验收方调用 `get_skill_requirements`
- **THEN** 返回体 SHALL 含 `bridge.enginePid` 与 `bridge.fallback`；`fallback: true` 时验收方 SHALL 判定 render 不可用与几何修复无关

### Requirement: supervisor SHALL 单例

同一 MCP 配置 SHALL 只允许一份 supervisor。启动时若锁文件（`~/.game-interaction-sop/supervisor.lock`）里的 pid 存活且不是自己，新进程 SHALL 让位退出（exit 0），SHALL NOT 双活。

锁文件内容 SHALL 至少含 `{ pid, startedAt }`；pid 已死或文件损坏时 SHALL 直接覆盖，不阻断启动。

#### Scenario: 第二份 supervisor 让位

- **WHEN** 已有 supervisor（pid=49544）在跑，宿主又拉起一份
- **THEN** 新进程 SHALL 打印让位原因并退出，工具调用 SHALL 仍落在唯一那份上

#### Scenario: 旧锁残留

- **WHEN** 锁文件里的 pid 早已退出
- **THEN** 新进程 SHALL 覆盖锁并正常启动

