## ADDED Requirements

### Requirement: 章节 `状态说明` 槽位写入

md 给了 `statusNote` 时，渲染 SHALL 在章节子树里找 `CHAPTER_SLOTS.statusNote`（`状态说明`）并写入；md 没给时 SHALL NOT 改写模板占位（D9）；找不到槽位时 SHALL 报软告警 `V2_W_CHAPTER_STATUS_SLOT_MISSING` 并继续渲染。

#### Scenario: 写入章节状态

- **WHEN** `statusNote = '评审中'`，章节子树里有名为 `状态说明` 的 TEXT
- **THEN** 该 TEXT 的 characters SHALL 为 `评审中`

#### Scenario: 没写状态不动模板

- **WHEN** `statusNote` 为空，模板 `状态说明` 仍是占位文案
- **THEN** 渲染 SHALL NOT 改写它（D9），也不报缺槽

#### Scenario: 模板没有该槽位

- **WHEN** md 写了 `状态说明：评审中`，但章节子树里没有名为 `状态说明` 的 TEXT
- **THEN** 渲染继续，`warnings` SHALL 含 `V2_W_CHAPTER_STATUS_SLOT_MISSING`（message 含章号与槽位名）
