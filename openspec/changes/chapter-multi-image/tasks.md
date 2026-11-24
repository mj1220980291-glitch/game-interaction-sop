## 1. 数据模型

- [x] 1.1 `render.ts`：`AssetSpec` 之上新增 `type AssetSpecList = AssetSpec | (AssetSpec | undefined)[]`、`type AssetMap = Record<string, AssetSpecList>`；`RenderInput.assetMap` / `RenderFromPartsInput.assetMap` 改用它
- [x] 1.2 新增 `toAssetList(spec)`（单值 → `[spec]`；数组 → 过滤 `undefined`），入口处归一，后续内部只面对 `AssetSpec[]`
- [x] 1.3 `assetMap` 键校验（`render.ts:2008` 附近的 `does not match any section`）对数组同样生效：数组里每个元素都必须是支持的类型，`image` 不能用于配图（连同现有规则）

## 2. 模板侧（画布，需真机）

- [x] 2.1 `燕云 / 章节`（`188:38135`）：在 `sect` 里给 `舞台` 包一层 `界面`（VERTICAL、HUG 纵向、`itemSpacing = 20`、宽度 2400、`counterAxisSizingMode = AUTO`），`舞台` 移入其中；`Text` 仍是 `sect` 的直接子级
- [x] 2.2 保持 `主图占位` / `气泡` / `主图占位文案` 的相对层级不变（pack 槽位按名字找）
- [x] 2.3 更新备份组件 `燕云 / 章节（两栏备份 20261124）`（`255:80674`）
- [x] 2.4 `pack.geometry.mainImage` 增 `stackGap: 20`、`maxStack: 6`；`bundled-yanyun-pack.spec.ts` 断言同步

## 3. 渲染

- [x] 3.1 `FillChapterCtx.asset` → `assets: AssetSpec[]`（无图时为空数组）；`renderFromParts` 侧用 `toAssetList(assetMap[section.index])`
- [x] 3.2 新增 `stackChapterImages(backend, ctx)`：定位 `界面` 列（`主图占位` 的父级的父级；缺失且 N>1 则退化 + 告警）；`batchCloneNodes` 克隆 `舞台` N-1 份；克隆体删 `气泡` / 主图占位文案
- [x] 3.3 逐张 `applyAsset`，失败单张记 `W_MAIN_SLOT_MISSING` 继续；成功张数进 `imagesPlaced`
- [x] 3.4 `超过 maxStack` → 截断 + `W_CHAPTER_IMAGE_CLIPPED`；无 `界面` 列且 N>1 → 只落第一张 + 同告警
- [x] 3.5 单图 / 无图路径不新建节点、不 resize（回归保护）

## 4. 同步

- [x] 4.1 `reconcile/plan.ts`：章级 `figure`-以外的新 conflict 分支——`assetMap["NN"]` 张数与画布 `界面` 子节点数不等时记 `needs-new-node`（detail 含 `N→M`）
- [x] 4.2 相等时不重放图（不打 stamp、不进 changes）
- [x] 4.3 二次同步仍须 `changes: []` / `conflicts: []`

## 5. 测试

- [x] 5.1 `tests/v2/render-parts-multi-image.spec.ts`：1/3 张、克隆体无 `气泡`、`界面` 高 = N×1350+(N-1)×20、单图不加容器
- [ ] 5.2 `render-adaptive` / `render-badge-anchor` 既有用例保持绿（证明锚点未漂）
- [x] 5.3 `bundled-yanyun-pack.spec.ts`：`stackGap` / `maxStack`
- [ ] 5.4 超上限、无 `界面` 列两条降级用例

## 6. 真机验收

- [x] 6.1 燕云 pack，`assetMap["01"]` 传 3 张 `figma_node`（库内三个截图节点）→ 渲染后左列 3 张竖叠、间距 20、标号位置与单图时一致
- [x] 6.2 二次同步 `changes/conflicts` 空
- [ ] 6.3 改 assetMap 为 2 张再同步 → 记 `needs-new-node`，不静默改动画布

## 7. 文档

- [ ] 7.1 `docs/templates/燕云声明化.md` 补多图写法与限制
- [x] 7.2 `packages/skill/references/template-1-14.md` 补 `assetMap["NN"]` 数组形态
- [ ] 7.3 `CHANGELOG.md` / `openspec/HANDOFF.md` / 本 change 归档
