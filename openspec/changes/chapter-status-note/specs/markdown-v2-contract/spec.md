## ADDED Requirements

### Requirement: 章节级 `状态说明` 可选行

md SHALL 允许在 `## NN. [界面名称]` 之后、该章第一个 `###` 之前写一行 `状态说明：<文本>`（全角 `：` 或半角 `:` 均可）。该值 SHALL 解析进 `InterfaceSection.statusNote`（trim 后非空才存）。

- 该行 SHALL NOT 被当作簇内容或 bullet 解析
- 出现在第一个 `###` 之后时 SHALL NOT 被认作章节状态
- 同一章写多行时 SHALL 取第一行，并报软告警 `V2_W_CHAPTER_STATUS_DUPLICATED`
- 没写该行时 SHALL 保持 `statusNote = undefined`（不产生硬错误）

#### Scenario: 正常书写

- **WHEN** md 写 `## 01. 潜入` 后紧跟 `状态说明：评审中`，再写 `### 距离提示`
- **THEN** `sections[0].statusNote` SHALL 为 `评审中`

#### Scenario: 写在簇里不认

- **WHEN** `状态说明：评审中` 出现在 `### 距离提示` 之后
- **THEN** `statusNote` SHALL 为 `undefined`
