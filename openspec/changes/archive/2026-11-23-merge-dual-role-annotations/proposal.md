## Why

官方 1.14 模板里同时存在两种职能表达，它们的**语义不同**，不是同一种写法的两种形态：

| 写法 | 语义 | 画布产物 |
|---|---|---|
| `@GUI @程序`（簇首独立行） | **本条涉及的职能**——参与方的范围声明 | 一行彩色文字（7 个 `职能标签/完整` TEXT 按 md 显隐） |
| `- @策划：需要输出配表`（条目） | **该职能需要重点关注的内容**——交付物、资源、开发要求 | `职能标记=#策划` 组件实例（带彩色块） |

真机验收（`242:14487`，md 见 `openspec/changes/merge-dual-role-annotations/design.md` 附例）证明渲染侧两者已经能并存、顺序正确、互不干扰。但暴露出三个缺陷：

1. **`component-variant` 下簇首 `@角色` 行强制必填**（`V2_C2_ROLE_LINE_MISSING`）。按语义，一个簇完全可能**只有交付要求、没有参与方**，此时被迫写一行假的 `@角色` 是噪音，且会污染「本条涉及职能」的语义。
2. **同步把职能实例全判成 `hand-edit`**。同一份 md 二次同步，`changes: []` 看着干净，但 `preserved` 里有 `01/1/#3`、`01/1/#4`、`01/2/#1`、`01/2/#2` 四条 `hand-edit`——四个职能实例全部被跳过对账。stamp 内容是对的（`text` 已是纯正文），误判发生在快照取正文节点那一步。
3. **职能实例的正文节点靠图层名启发式反查**（`snapshot.ts:507` 的「名字 ≠ `文本`」）。官方模板里正文 TEXT 的名字是**原句**（`队友距离变化触发箭头的阈值、路径残影持续时长…`），换一个变体、换一次模板重编，名字就变了，取错节点即静默误判。

## What Changes

- 解析闸门放宽：`roleAnnotation = component-variant` 时，簇首 `@角色` 行在**该簇至少含一条 `- @角色：正文` 条目**时可省略；既无独立行也无职能条目时仍报 `V2_C2_ROLE_LINE_MISSING`
- 正文节点识别改为**契约驱动**：用 `roleBlock.labelTextName`（模板声明，官方为 `文本`）排除标签，剩余 TEXT 中取唯一项；多于一个时报软告警并取文档序第一个，SHALL NOT 靠图层名启发式
- 同步侧 role 条目比对改用与渲染侧同一套正文节点识别，使幂等同步的 `preserved` 不含职能实例（`W_ROLE_BODY_AMBIGUOUS` 时降级保留，但只能是真歧义）
- 契约文案随解析闸门更新：`capability-contract` 的 `roleAnnotation.component-variant.contract.roles` 与 `md-contract` 不再宣称「独立行必写」

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `markdown-v2-contract`：`component-variant` 下簇首 `@角色` 行改为「有职能条目时可省略」
- `capability-contract`：`roleAnnotation.component-variant` 的 `parse.roleLineOptional` 不再固定为 `false`，改为「视簇内是否有职能条目」的条件判据
- `render-reconcile-parts`：新增「两种职能写法语义分工」要求；`同步不重复插入职能条目` 的幂等断言补上 `preserved` 不含 `hand-edit`
- `template-render`：新增「职能实例正文节点按 `labelTextName` 定位」要求

## Impact

- `packages/figma-mcp-server/src/v2/parser.ts`（`:641-661`）：簇级角色行校验加「簇内存在职能条目」豁免
- `packages/figma-mcp-server/src/v2/capability-contract.ts`（`:148-165`）：`roleAnnotation` 的 `parse` 规则
- `packages/figma-mcp-server/src/v2/reconcile/snapshot.ts`（`:507-519`）：`roleBodyNode` 改用 `labelTextName`
- `packages/figma-mcp-server/src/v2/reconcile/plan.ts`（`:767`）：role 条目比对走同一解析
- `packages/figma-mcp-server/src/v2/md-contract.ts`：契约文案
- `packages/skill/references/template-1-14.md`：两种写法对照表
- 测试：`tests/v2/parser-optional-sections.spec.ts`、`capability-matrix.spec.ts`、`render-parts.spec.ts`、`reconcile.spec.ts`
- 真机验证：官方 1.14 `242:14487` 二次同步 `preserved` 应为空