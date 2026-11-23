## MODIFIED Requirements

### Requirement: 能力表是唯一事实来源

`CAPABILITY_VALUES` 的每个取值 SHALL 在 `capability-contract` 表里有对应条目，条目 SHALL 声明该取值的解析要求（`parse`）、契约文案（`contract`）与渲染行为（`render`）。消费点 SHALL 读表，SHALL NOT 各自分支解释取值。

`roleAnnotation.component-variant` 的 `parse.roleLineOptional` SHALL 表达「簇内不含职能条目时必写、含职能条目时可省略」的条件，SHALL NOT 固定为 `false`（禁止）或 `true`（无条件可选）。

#### Scenario: component-variant 的条件角色行

- **WHEN** 模板包 `capabilities.roleAnnotation = component-variant`
- **THEN** 契约文案 SHALL 说明簇首 `@角色` 行与 `- @角色：正文` 条目两种写法并存及其语义分工，SHALL NOT 宣称角色行无条件必写

#### Scenario: 表驱动覆盖

- **WHEN** `roleAnnotation` 的任一取值新增或 `parse` 规则变更
- **THEN** `capability-matrix.spec.ts` 的 `REQUIRED_COVERAGE` SHALL 有对应登记，缺登记即测试失败