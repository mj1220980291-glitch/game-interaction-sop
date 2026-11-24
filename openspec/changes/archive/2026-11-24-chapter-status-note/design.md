## Context

`InterfaceSection` 目前只有 `index` / `indexNum` / `name` / `clusters` / `isGlobalSpec`；`parseSections` 把 `## NN. 名称` 到下一个 `##` 之间的整段交给 `parseClusters`（按 `###` 切）。章节标题下的自由行没有落点，燕云模板的 `状态说明` 槽位因此永远停在占位文案（D9）。

`CHAPTER_SLOTS` 已集中章节槽位名（`sectionTitle` / `mainImage` / `mainImageHint` / `badgeContainer` / `clusterHost`），`状态说明` 不在其中。

## Goals / Non-Goals

- **Goals**：md 能表达章节状态；渲染写进模板槽位；缺槽时可见；不改 pack schema
- **Non-Goals**：不做「状态枚举校验」（自由文本）；不把 `状态说明` 纳入同步对账（仍按 foreign 保留，见风险）；不改官方/蛋仔模板（它们没这个槽位，md 不写就完全无影响）

## Decisions

### D1 — 语法：章节标题后的 `状态说明：<文本>` 行

位置严格限定在「`## NN. 名称` 之后、第一个 `###` 之前」，避免与簇内容混淆。兼容中英文冒号与全角冒号（`：` / `:`）。

解析后进入 `InterfaceSection.statusNote`（trim 后非空才存）。

### D2 — 渲染：按名字找槽位，缺失时软告警

`fillChapter` 在章节子树里 BFS 找 `CHAPTER_SLOTS.statusNote`（`状态说明`）：

- 找到 + md 有值 → `setTextContent`
- 找到 + md 无值 → 不动（D9，模板占位保留）
- 找不到 + md 有值 → `V2_W_CHAPTER_STATUS_SLOT_MISSING`（message 含章号与槽位名），渲染继续

不引入 pack schema 字段：槽位名固定，缺槽告警本身就说明「这个模板没这行」。

### D3 — 同步：不纳入对账（记录为限制）

`状态说明` 不参与打标，同步读到它是 unstamped → 按 `foreign` 保留（与今天一致）。md 改状态说明后同步**不会**自动更新，需要重渲染；这是本轮明确不做的部分，写进限制与 HANDOFF。

## Risks / Trade-offs

- 手改过状态的稿子，重渲染会覆盖 → 与其它槽位一致（md 是事实源）
- 其它模板若恰好有同名 `状态说明` 节点但它不是标题行（概率低）会被写入 → 名字冲突由 `V2_W_CHAPTER_STATUS_SLOT_MISSING` 的反向（误写）无法检测，接受
- 同步不更新 → 已在限制里写明

## Migration

纯增量：md 不写这一行时，解析、渲染、同步行为与今天完全一致。
