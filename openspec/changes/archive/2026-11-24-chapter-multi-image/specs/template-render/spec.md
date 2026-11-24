## ADDED Requirements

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
