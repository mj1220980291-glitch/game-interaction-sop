## MODIFIED Requirements

### Requirement: 对账标识 SHALL 由声明 id 决定

每个章节 / 簇 / 条目的 stamp SHALL 携带 `lid`（`blockId/slotId` 或 `blockId/slotId#行序`），SHALL NOT 使用名字路径作为身份。老 stamp（无 `lid`）SHALL 通过归一化层识别槽位；无法归一化时按内容比对，SHALL NOT 因此批量误删。同一容器内出现重复 `lid` 时 SHALL 报 `V2_W_TEMPLATE_LAYOUT_IDENTITY_AMBIGUOUS` 并按「保留」处理。

> 实施说明（2026-11-19）：`lid` 用于寻址、归属校验与歧义检测；「画布条目 ↔ md 条目」的配对键仍是「写回文本 + 条目类型」。原因是 md 侧没有行序身份，插入一行会让后续行序整体位移，纯身份配对会把「插入 1 行」判成「后续全部改文」。文本配对 + `lid` 归属约束是当前唯一能保证「两次同步零变更」的组合。

#### Scenario: 新文档同步
- **WHEN** 对声明化渲染产出的文档执行两次同步
- **THEN** 两次 SHALL 均为 `changes: []` / `conflicts: []`

#### Scenario: 老文档继续同步
- **WHEN** 老文档（stamp 无 `lid`）在声明化后执行同步
- **THEN** 引擎 SHALL 回落到内容比对完成对账，SHALL NOT 因标识变化产生批量误删

#### Scenario: 标识歧义
- **WHEN** 同一容器里两个条目携带相同 `lid`
- **THEN** 两条 SHALL 均保留，并 emit 一条歧义警告（含标识与上下文）

## ADDED Requirements

### Requirement: 声明驱动的条目顺序 SHALL 稳定

表格行、列表行与正文条目的对账顺序 SHALL 以声明中的槽位顺序 + 文档顺序为准；渲染与同步 SHALL 使用同一顺序来源。

#### Scenario: 表格行增删
- **WHEN** md 修订记录从 3 行改为 5 行
- **THEN** 同步 SHALL 只新增 2 行，SHALL NOT 重写已有 3 行
