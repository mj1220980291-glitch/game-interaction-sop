## Why

燕云章节标题下有一行 `状态说明`（模板 `状态说明占位`，位于 `#Name` 之下、`sect` 之上）。它目前是**模板自带的占位文案**：md 没有对应键，渲染按 D9 零写入，所以每篇稿子都顶着一句「状态说明占位」——真机 `255:80337` / `257:81558` 都能看到。交付前只能手工改，同步还会把它当 foreign 节点。

## What Changes

- md 新增**章节级可选行**：`## NN. 章节名` 之后、第一个 `###` 之前，允许一行 `状态说明：<文本>`（全角/半角冒号都认）。
- 渲染：章节子树里找 `状态说明` 槽位（`CHAPTER_SLOTS.statusNote`），有文本就写入；md 没写则维持 D9（不动模板占位）。模板没有该槽位、md 却写了 → 软告警 `V2_W_CHAPTER_STATUS_SLOT_MISSING`（不静默）。
- 契约/文档：`docs/templates/燕云声明化.md` 与 `template-1-14.md` 补该行写法；`markdown-v2-contract` 增可选章节行说明。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `markdown-v2-contract`: 章节级可选行 `状态说明：…`
- `template-render`: 章节 `状态说明` 槽位写入与缺槽告警

## Impact

- `packages/figma-mcp-server/src/v2/ir.ts`：`InterfaceSection.statusNote?`
- `packages/figma-mcp-server/src/v2/parser.ts`：`parseSections` 在首个 `###` 之前收 `状态说明：`
- `packages/figma-mcp-server/src/v2/template-slots.ts`：`CHAPTER_SLOTS.statusNote = '状态说明'`
- `packages/figma-mcp-server/src/v2/render/parts/index.ts`：`fillChapter` 写槽位 + 缺槽告警
- 测试：`tests/v2/parser-state-lines.spec.ts`（解析）、`tests/v2/render-parts.spec.ts`（写入/不写）
- 文档：`docs/templates/燕云声明化.md`、`packages/skill/references/template-1-14.md`、`CHANGELOG.md`
