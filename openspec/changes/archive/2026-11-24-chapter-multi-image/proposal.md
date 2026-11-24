## Why

燕云章节是「左图右文」两栏：源稿左列是**多张 `一张界面` 2400×1350 竖叠铺满**，右列是 1775 宽的说明栏。当前模型只有「一章一张主图」（`assetMap["NN"]` 单个 `AssetSpec`），所以：

- 真实需求稿一章往往配 2–4 张截图，现在只能放 1 张，其余手工贴；
- 无图时占位板固定 1350 高，说明栏一长左列下面就空一大片（真机 `255:80337`：章高 3181、左列空 1831）。

试过的替代方案「无图时把占位板撑到与说明栏齐高」被否决：它改变归一化标号锚点的换算基准（`render-adaptive` / `render-badge-anchor` 两条单测直接抓到标号漂移、章节 HUG 链被 resize 打断），说明**铺满左列必须靠「多张图竖叠」，不能靠拉高占位板**。

## What Changes

- `assetMap["NN"]` 支持数组：`AssetSpec | AssetSpec[]`。数组按序竖叠在章节左列；单个值等价于长度 1 的数组（向后兼容）。
- 章节左列改为竖叠容器（`界面`，纵向自动布局、`itemSpacing` 20、宽度跟随舞台、高度 HUG）：渲染按图数克隆「单张界面」原型（舞台 + 主图占位），克隆体里删掉标号容器与占位文案，避免标号重复。
- 单图 / 无图路径保持现状（不建容器、不克隆），旧模板与旧 pack 行为不变。
- 多图只在**渲染（create）**生效；同步阶段若 `assetMap["NN"]` 的图数与画布不符，记为 `needs-new-node` 冲突并提示重渲染（不在同步里增删图槽，避免动到标号锚点）。
- 章节 `summary` 增加 `chapterImagesPlaced`（章级图张数），`imagesPlaced` 语义保持「章级成功落图张数」，不破坏既有对账。
- 软告警：数组里某项写入失败 → `V2_W_MAIN_SLOT_MISSING`（沿用）；数组长度 > 模板允许上限（默认 6）→ `V2_W_CHAPTER_IMAGE_CLIPPED`。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `template-render`: 新增「章级多图竖叠」要求与 `assetMap["NN"]` 数组形态
- `render-reconcile-parts`: 同步遇到章级图数变化时的处理（记 `needs-new-node`，不静默）

## Impact

- `packages/figma-mcp-server/src/v2/render.ts`：`AssetSpec` 类型扩展（`AssetSpecList`）、`applyAsset` 调用方归一
- `packages/figma-mcp-server/src/v2/render/parts/index.ts`：`fillChapter` 的 `ctx.asset` → `ctx.assets`，新增 `stackChapterImages()`
- 模板（画布）：`燕云 / 章节` 增加 `界面` 竖叠列包住 `舞台`（备份组件 `255:80674` 同步更新）
- `packages/figma-mcp-server/assets/packs/燕云接入验收20261113.json`：`geometry.mainImage` 增加 `stackGap: 20`、`maxStack: 6`
- 测试：`tests/v2/render-parts-*.spec.ts` 新增多图用例；`tests/v2/bundled-yanyun-pack.spec.ts` 补 stackGap
- 文档：`docs/templates/燕云声明化.md`（多图写法）、`packages/skill/references/template-1-14.md`（assetMap 数组）、`CHANGELOG.md`
