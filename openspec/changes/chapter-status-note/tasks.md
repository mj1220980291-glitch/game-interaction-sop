## 1. 解析

- [ ] 1.1 `ir.ts`：`InterfaceSection` 增 `statusNote?: string`
- [ ] 1.2 `parser.ts`：`parseSections` 在 `scope` 里取第一个 `###` 之前的行，匹配 `^状态说明[：:]\s*(.+)$`；trim 后非空才存；多个取第一个并软告警 `V2_W_CHAPTER_STATUS_DUPLICATED`
- [ ] 1.3 解析单测：有/无该行、全角冒号、`###` 之后出现不认、重复行

## 2. 渲染

- [ ] 2.1 `template-slots.ts`：`CHAPTER_SLOTS.statusNote = '状态说明'`
- [ ] 2.2 `ir.ts`：新增软告警 `W_CHAPTER_STATUS_SLOT_MISSING`
- [ ] 2.3 `fillChapter`：BFS 找槽位，有值写入；缺槽 + 有值 → 告警
- [ ] 2.4 渲染单测：写入、md 无值不动模板文案、缺槽告警

## 3. 真机

- [ ] 3.1 燕云 pack：md 写 `状态说明：评审中` → 渲染后章节标题下显示该文案（替换「状态说明占位」）
- [ ] 3.2 不写该行 → 仍是模板占位（D9），二次同步零变更
- [ ] 3.3 官方/蛋仔 pack 渲染不受影响（无该槽位也不写 md）

## 4. 文档与归档

- [ ] 4.1 `docs/templates/燕云声明化.md` 补该行写法与「同步不更新」的限制
- [ ] 4.2 `packages/skill/references/template-1-14.md` 同补
- [ ] 4.3 `CHANGELOG.md` / `openspec/HANDOFF.md`
- [ ] 4.4 归档并合入 `markdown-v2-contract` / `template-render` 正式 specs
