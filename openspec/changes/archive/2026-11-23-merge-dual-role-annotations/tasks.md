## 1. 解析闸门放宽

- [x] 1.1 `parser.ts`：`component-variant` 下 `!hasRoleLine` 时，检查该簇 bullets 是否有 `parseRoleBullet` 命中；有则豁免 `V2_C2_ROLE_LINE_MISSING`，无则仍报（新增 `ParseV2Opts.roleLineOptionalWithRoleBullets`）
- [x] 1.2 用例（`capability-contract.spec.ts` 新增 3 条）
- [x] 1.3 `tsc` + 全量串行测试全绿（99 文件 / 890 测试）

## 2. 正文节点识别改契约驱动

- [x] 2.1 `reconcile/snapshot.ts` `roleBodyNode`：新增 `labelTextName` 入参；`buildSnapshot` 接受可选 `labelTextName`
- [x] 2.2 新增软告警 `W_ROLE_BODY_AMBIGUOUS`（`ir.ts`）
- [x] 2.3 `reconcile/index.ts` 传 `partsPack.roleBlock.labelTextName`
- [x] 2.4 用例（`render-parts.spec.ts` 新增 2 条：长名字正文 / 实例不下降靠 instanceTexts）
- [x] 2.5 `findRoleBlockBody` 与 `roleBodyNode` 口径一致，空集兜底差异已注释
- [x] 2.6 **真机根因修补**：`readStampedTree` 对 INSTANCE 不下降 → 采集 `instanceTexts`（一层直接子 TEXT）；`StampedNodeRaw` 增字段；`roleBodyNode` 树内找不到时回落到它（见 design D2 补记）

## 3. 契约与文案

- [x] 3.1 `capability-contract.ts`：`ParseRule` 增 `roleLineOptionalWithRoleBullets`；`component-variant` 置 true
- [x] 3.2 `parseOptsFor` 透传新开关；自检不受影响
- [x] 3.3 `md-contract` 的 roles 文案改为说明两种写法语义分工（由能力表提供）
- [x] 3.4 版本 bump：0.5.1 / skill 2.6.1 / `package.json` / `manifest.json` 四处一致

## 4. 真机验证

- [x] 4.1 官方 1.14 渲染双写法：`243:15075`，两簇混合排列顺序与内容正确（第 1 簇 2 标签 + 2 正文 + 2 块 + 尾巴正文；第 2 簇载体空 + 2 块）
- [x] 4.2 同 md 二次同步：`changes: []` / `conflicts: []` / **`preserved: []`**（修前 4 条 `hand-edit`）
- [x] 4.3 只有职能条目、无独立行的簇：`243:15075` 第 2 簇渲染成功，无 `V2_C2_ROLE_LINE_MISSING`
- [x] 4.4 蛋仔（`inline-suffix`）：`245:18250` 渲染 + 同步 `changes/conflicts` 空，仅 `底部留白` foreign（历史一致）
- [x] 4.5 燕云（`component-variant` + `职位=`）：`244:15463` 渲染 + 同步 `changes/conflicts` 空，仅 `状态说明` foreign（历史一致）

## 5. 文档

- [x] 5.1 `packages/skill/references/template-1-14.md`：补两种写法对照表与语义说明
- [x] 5.2 `CHANGELOG.md` + `openspec/HANDOFF.md` 快照
- [x] 5.3 `docs/templates/燕云声明化.md` 无需改（燕云用 `职位=` 分离帧，不走条目块）

## 6. 归档

- [ ] 6.1 delta spec 合入正式 specs（`markdown-v2-contract` / `capability-contract` / `render-reconcile-parts` / `template-render`）
- [ ] 6.2 全量串行测试 + `tsc` 最终确认
- [ ] 6.3 change 移入 `openspec/changes/archive/`