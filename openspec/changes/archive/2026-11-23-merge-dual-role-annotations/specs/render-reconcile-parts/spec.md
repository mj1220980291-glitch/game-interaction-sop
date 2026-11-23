## ADDED Requirements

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

剩余 TEXT 多于一个时，SHALL 推软告警 `W_ROLE_BODY_AMBIGUOUS`（message 含实例名与候选数）并取文档序第一个，SHALL NOT 中断渲染。

#### Scenario: 正文图层名任意

- **WHEN** 职能实例内正文 TEXT 的名字是「队友距离变化触发箭头的阈值…」而非固定名
- **THEN** 渲染与同步 SHALL 均正确定位该节点，正文写入与比对 SHALL 成立

#### Scenario: 多正文触发告警

- **WHEN** 某职能变体实例内有 2 个非标签 TEXT
- **THEN** SHALL 推 `W_ROLE_BODY_AMBIGUOUS`，取文档序第一个写入，渲染 SHALL 成功

## MODIFIED Requirements

### Requirement: 同步不重复插入职能条目

多部件文档走同步时，`@职能` 条目 SHALL NOT 被当作普通正文条目参与文本对齐以外的处理：其载体是组件实例，比对 SHALL 用实例内正文节点（见「职能实例的正文节点定位」）。

幂等同步（md 与画布一致）SHALL 返回 `changes: []`，SHALL NOT 为每个 `@职能` bullet 生成 `insert`，且这些实例 SHALL NOT 出现在 `preserved` 的任何类别里（含 `hand-edit`）。

该边界 SHALL 写入文档：同步模式不支持把普通正文改写成 `@职能` 实例，需要时整篇重渲。

#### Scenario: 幂等同步

- **WHEN** 文档含 2 个 `@职能` 实例，md 一字不改再同步
- **THEN** `changes` SHALL NOT 含任何 `@职能` 文本的 `insert`，这些实例 SHALL NOT 出现在 `preserved` 的 `foreign` 或 `hand-edit` 里

#### Scenario: 新增职能条目需重渲

- **WHEN** md 新增一条 `- @程序：…` 并对旧文档同步
- **THEN** 同步 SHALL NOT 自行插入组件实例（已知限制），报告需提示重渲或手工替换