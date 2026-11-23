## MODIFIED Requirements

### Requirement: 簇内结构与 markdown 契约

每个 `## NN.` SHALL 至少包含一个 H3 `### [簇名]`；除"设计总览"两个固定子段外，当模板 `roleAnnotation` 为 `component-variant` 时，每个 H3 簇 SHALL 在其下一行包含 `@角色1 @角色2 …` 行（至少 1 个 `@角色`，空格分隔），**除非该簇含至少一条 `- @角色：正文` 职能条目**——此时簇首角色行 SHALL 可省略。取值为 `inline-suffix` 或 `none` 时该行 SHALL 可选（见「解析期硬校验 SHALL 由模板能力决定」）。

两种写法语义不同，SHALL 可并存于同一簇：

- 簇首 `@角色` 行 = **本条涉及的职能**（参与方清单），渲染为簇内职能载体的彩色文字标签
- `- @角色：正文` 条目 = **该职能需要重点关注的内容**（交付物 / 资源 / 开发要求），渲染为一个职能组件实例

#### Scenario: component-variant 缺角色行

- **WHEN** 模板 `roleAnnotation = component-variant`，簇首不是 `@角色`，且该簇不含任何 `- @角色：正文` 条目
- **THEN** `parseV2` SHALL 报硬错误 `V2_C2_ROLE_LINE_MISSING`

#### Scenario: 只有职能条目的簇

- **WHEN** 模板 `roleAnnotation = component-variant`，簇首不是 `@角色`，但该簇含 `- @策划：需要输出配表`
- **THEN** `parseV2` SHALL 通过，SHALL NOT 报 `V2_C2_ROLE_LINE_MISSING`

#### Scenario: 两种写法并存

- **WHEN** 某簇首行是 `@GUI @程序`，且簇内含 `- @策划：需要输出配表` 与普通正文条目
- **THEN** `parseV2` SHALL 把簇首角色记为簇级参与方，把职能条目记为条目级交付要求，两者 SHALL NOT 相互覆盖

### Requirement: 解析期硬校验由模板能力决定

`parseV2` 的总览要求、角色行要求、簇内分组与配图条目限制 SHALL 由模板能力推导，SHALL NOT 硬编码单一模板形状（官方 1.14 的两段总览 + 簇首行角色）。当 `roleAnnotation` 为 `inline-suffix` 或 `none` 时，SHALL NOT 要求簇首行 `@角色`；当 `overview` 为 `single-block` 或 `none` 时，SHALL NOT 要求两段总览。角色行要求在 `component-variant` 下 SHALL 按「簇内是否含职能条目」条件判定（见「簇内结构与 markdown 契约」）。允许写法、契约文案与渲染行为 SHALL 统一取自 `capability-contract`（见 capability-contract 规范）。

#### Scenario: roleAnnotation=none 不写角色行

- **WHEN** 模板 `roleAnnotation = none`，md 的簇首行直接是条目
- **THEN** `parseV2` SHALL 不报错

#### Scenario: roleAnnotation=none 写了角色行

- **WHEN** 模板 `roleAnnotation = none`，md 仍然写了 `@角色` 行
- **THEN** `parseV2` SHALL 仅给软警告 `W_ROLE_LINE_IGNORED`，SHALL NOT 阻塞

#### Scenario: component-variant 有职能条目时省略角色行

- **WHEN** 模板 `roleAnnotation = component-variant`，簇首无 `@角色` 行但含 `- @程序：实时计算…`
- **THEN** `parseV2` SHALL 不报错