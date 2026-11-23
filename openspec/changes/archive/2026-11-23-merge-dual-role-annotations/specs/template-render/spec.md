## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: 模板结构声明驱动渲染

渲染 SHALL 按 pack 的 `layout.blocks` 声明决定块 / 槽位 / 重复 / 角色与标号形态，槽位名 SHALL NOT 在渲染代码里写死。

角色形态 SHALL 取自声明（`roles.mode`）：`component` → 插组件实例；`suffix` → 拼句尾；`none`/缺省 → 删载体。声明缺 `roles` 时 SHALL 由 `capabilities.roleAnnotation` 推导等价形态，行为与改动前一致。

#### Scenario: 声明缺 roles 时的等价推导

- **WHEN** pack 的 `layout.blocks` 未声明 `roles`，`capabilities.roleAnnotation = component-variant`
- **THEN** 渲染 SHALL 按「插组件实例」处理，与显式声明 `roles.mode = component` 结果一致