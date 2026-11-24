## ADDED Requirements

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
