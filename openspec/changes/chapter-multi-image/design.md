## Context

燕云章节组件（`188:38135`）在 2026-11-24 已改成两栏：`sect`（横向 4320）= `舞台`（2400×1350，内含 `主图占位` / `气泡` / `主图占位文案`）+ 间距 145 + `Text` 说明栏（1775 流入内）。源稿（`254:79847`）的左列是 `界面`（纵向 2400 宽）里竖叠 `一张界面` 2400×1350，这是本章要多图对齐的目标形态。

`assetMap` 现在是 `Record<string, AssetSpec>`，`"NN"`（章级主图）只接受单个 `AssetSpec`；`fillChapter` 里 `ctx.asset` 也是单值，`applyAsset(backend, mainImage, asset)` 把图/实例落到 `主图占位` 上。

## Goals / Non-Goals

**Goals**

- 一章 1..N 张截图，竖叠铺满左列，间距与源稿一致（20）
- 单图 / 无图行为与今天完全一致（旧 pack、旧模板不动）
- 标号锚点、章节 HUG 链、同步打标都不因多图而漂移

**Non-Goals**

- 不做「跨章图库」「图注」「图裁剪 UI」；裁剪仍走 `crop`
- 不在同步里增删章级图槽（见 D4）

## Decisions

### D1 — `assetMap["NN"]` 接受数组，单值等价长度 1

```ts
type AssetSpecList = AssetSpec | AssetSpec[];
type AssetMap = Record<string, AssetSpecList>;
```

归一在 `render.ts` 入口做一次（`toAssetList()`），之后 `fillChapter` 只面对 `assets: AssetSpec[]`。旧的调用方（单值）零改动。

### D2 — 模板加竖叠列，渲染只负责克隆

`燕云 / 章节` 的 `sect` 改成：

```
sect (HORIZONTAL, 4320)
├─ 界面 (VERTICAL, HUG, itemSpacing 20, width 2400)
│   └─ 舞台 (2400×1350 FIXED) { 主图占位, 气泡, 主图占位文案 }
└─ Text (1775, 说明栏)
```

- 单图：只填 `舞台` 里的 `主图占位`，不克隆（与今天一致）
- N>1：从 `舞台` 克隆 N-1 份挂进 `界面`，克隆体里删除 `气泡`（标号容器，避免标号重复）与 `主图占位文案`（占位文案只留第一张）

克隆源固定是**原 `舞台`**（不是上一次的克隆体），保证每张尺寸一致。`batchCloneNodes({ sourceId, parentId: 界面, count })` 已存在，一次 RTT 拿回 N 个节点。

### D3 — 有图时不撑占位板

`applyAsset` 负责把图缩进 2400×1350，**不**改槽高。左列高度 = `界面` HUG（N×1350 + (N-1)×20）；说明栏更长时左列下方留白是预期行为（源稿同样如此，靠补图而不是拉伸解决）。

无图时保持今天的占位灰板 1350；不新增 resize 逻辑（这正是被否决的方案，见 D6）。

### D4 — 同步：图数变化记 `needs-new-node`，不在同步里建槽

章级图不参与条目打标（`clusterItems` 只看簇内），同步侧无法安全地「从 1 张变 3 张」而不动标号锚点。因此：

- 同步时读画布 `界面` 列的子节点数 `n_canvas`，与 `assets.length` 比较
- 相等 → 正常（不重放图，避免每次同步重传图字节）
- 不等 → 记 conflict `{ path: "NN", kind: "needs-new-node", detail: "章级图 N→M" }`，并给 `V2_W_RECONCILE_NO_CREATE` 同样的提示：重渲染该章

### D5 — 上限与告警

`geometry.mainImage.maxStack`（默认 6）限制单章图数；超出部分忽略并报 `V2_W_CHAPTER_IMAGE_CLIPPED`（message 含章号、实际张数、上限）。单张写入失败沿用 `V2_W_MAIN_SLOT_MISSING`，其余张继续。

### D6 — 被否决的方案（记录原因）

「无图时把占位板撑到与说明栏齐高」：主图高度参与 `badgeAnchors` 归一化换算与章节 HUG 计算，实拉高后 `render-badge-anchor`（标号 y 298→360）与 `render-adaptive`（章节 6240→900）单测直接挂，说明它会**静默改掉标号位置**。不再走这条路。

## Risks / Trade-offs

- **模板再改一次**（加 `界面` 列）：画布改动、无 git 记录 → 依赖备份组件 `255:80674`，改完同步更新备份
- **克隆体内残留**：`气泡` 若不在声明里（未来模板改名），克隆会重复标号容器 → 克隆后用「与 badge container 同名 + 同父」双重判据删除，删不掉时报软告警
- **图字节重复上传**：N 张即 N 次 `setImageFill`；大图时单章耗时上升（实测 3 张 1200×675 约 +1.5s），可接受
- **同步不补图**：用户改 md 加图后必须重渲染；已在 warnings/conflicts 明示，不会静默

## Migration

- 旧 pack（无 `maxStack`）→ 默认 6，行为不变（单图）
- 旧模板（无 `界面` 列）→ 多图请求时退化为「只落第一张 + `V2_W_CHAPTER_IMAGE_CLIPPED`」

## Open Questions

（无）
