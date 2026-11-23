## Context

官方 1.14 模板的簇结构（库文件 `jQf7zj33pzOGsGKO4d73OO`，组件 `103:342`）：

```
官方1.14 / 簇
├── 标题
│   ├── 序号 → 交互说明标记 (Base + Number)
│   └── #Title_Main
├── #Title
├── 职能标记 (FRAME)              ← 簇级参与方
│   ├── 职能标签/完整 "@GUI"      ← 7 个纯 TEXT，按 md 显隐
│   ├── 职能标签/完整 "@程序"
│   ├── …（拼接 / 动效 / 美术 / 策划 / 音频）
├── 正文/规则
├── 正文/规则
└── 配图
```

另有独立的组件集 `职能标记`（`136:9379`，7 个变体）：

```
职能标记=#策划  → [标签 TEXT "文本"] + [正文 TEXT "队友距离变化触发箭头的阈值…"]
职能标记=#GUI   → [标签 TEXT "文本"] + [正文 TEXT "三队色块为红心橙、梅花绿…"]
```

两者语义不同（见 proposal 的对照表），必须并存。真机 `242:14487` 已验证渲染侧并存可行：

```markdown
### 双写法并存

@GUI @程序                                  ← 参与方

- 这是一条普通正文
- 这一条还要带职能块
- @策划：需要输出配表，注意字段顺序           ← 交付要求
- @动效：需要制作 3 个特效资源
- 尾巴还有一条普通正文
```

产物顺序、块内容、簇级标签全部正确。同一份 md 二次同步返回 `changes: []` / `conflicts: []`，但 `preserved` 有 4 条 `hand-edit`——即四个职能实例被静默跳过对账。

## Goals / Non-Goals

**Goals:**

- 两种职能写法在同一簇内并存时，语义清晰、渲染与同步都正确
- 只有交付要求、没有参与方的簇不再被迫写假 `@角色`
- 职能实例的正文节点识别不依赖图层名，模板重编不会静默失效
- 幂等同步的 `preserved` 只包含真正的外来 / 手改节点

**Non-Goals:**

- 不改 8 项能力枚举，不加新能力值
- 不改模板部件本身（编译侧不动）
- 不支持 `inline-suffix` 模板（蛋仔）使用组件块——那套模板没有职能载体
- 不做「簇首独立行 + 条目块」之间的交叉校验（如独立行写了 `@策划` 但该角色没有条目块，属于合法：只是参与不交付）

## Decisions

### D1：解析闸门的豁免条件

现状（`parser.ts:641`）：

```ts
const hasRoleLine = firstNonEmpty 是 @角色 行
if (!hasRoleLine && !opts.roleLineOptional) → V2_C2_ROLE_LINE_MISSING
```

改为：`component-variant` 下，`!hasRoleLine` 时再检查该簇 bullets 里是否有 `parseRoleBullet` 命中的条目：

- 有 → 通过（参与方由条目块隐含：块本身就是该职能的内容）
- 无 → 仍报 `V2_C2_ROLE_LINE_MISSING`

判据放在 parser，不放 capability-contract —— `roleLineOptional` 是**能力级**常量，而这里的豁免是**簇级**条件。capability-contract 的 `parse` 规则改为描述这个条件（`roleLineOptional: 'when-role-bullets-present'` 或等价形式），契约文案同步。

替代方案：把 `@角色` 行改成永远可选。否决——模板里 `职能标记` 载体要么显示要么全隐藏，没有参与方信息时整行空白会让簇标题下留一段空高，且读者会以为漏写。

### D2：正文节点识别改为契约驱动

现状（`snapshot.ts:507`）：

```ts
function roleBodyNode(tree, instance) {
  return tree.find(instance.id, n => n.type === 'TEXT' && n.name !== DEFAULT_LABEL_TEXT_NAME)
      ?? tree.find(instance.id, n => n.type === 'TEXT');
}
```

`DEFAULT_LABEL_TEXT_NAME` 是常量 `'文本'`，与模板实际 label 名脱钩。

改为：

1. 用 `roleBlocks.config.labelTextName`（来自模板包，官方 `文本`）排除标签 TEXT
2. 剩余 TEXT 中取文档序第一个
3. 剩余 TEXT 数量 > 1 时推一条 `W_ROLE_BODY_AMBIGUOUS`（message 带实例名与候选数），不中断

`plan.ts:767` 已通过 `it.bodyNode` 间接使用它，无需改动调用方；`itemClean`（`:927`）同理。

**【补记，2026-11-23 真机）上面这套改完 4 条 `hand-edit` 仍在**。真机根因是另一处：

`figmaConsoleBackend.readStampedTree`（`:2362`）对 `INSTANCE` **不下降**：

```js
const descend = 'children' in n && n.type !== 'INSTANCE';
```

职能实例的正文 TEXT 于是在快照树里根本不存在 → `roleBodyNode` 恒返回 `undefined` →
`plan.ts:767` 回落成 `it.node`（INSTANCE，`characters` 为 `null`）→
`null !== W` → 每个职能条目都被判「设计师手改过」。

修法：`readStampedTree` 对 INSTANCE 额外采集一层直接子 TEXT（`instanceTexts`），
树结构不变（仍不下降，避免实例内部节点被当成外来节点）；`roleBodyNode` 在树里找不到时
从 `instanceTexts` 取。单元测试用「实例 `childIds: []` + instanceTexts」复现真机形状。

替代方案：让快照树下降 INSTANCE。否决——实例内部节点没有 stamp，会被判 `foreign`，
污染 `preserved` 并可能触发误删。

替代方案：把正文 TEXT 命名为固定名（`正文`）。否决——部件是我们自己的库，但重编模板要重发布换 key，代价远高于改识别逻辑。

### D3：幂等同步的 `preserved` 必须干净

D2 落地后，role 条目的 `it.W`（stamp 里已存纯正文）与 `bodyNode.characters` 一致，`itemClean` 返回 true，`preserved` 不再出现 role 实例。

若仍有 `hand-edit`，说明正文识别取错了节点 → 由 D2 的 `W_ROLE_BODY_AMBIGUOUS` 暴露，而不是静默保留。

### D4：不改渲染侧的实例创建路径

`render.ts:2491-2523` 的 `parseRoleBullet` 分支已经正确（`flushRules` → `instantiateByKey` → 写 `findRoleBlockBody` 的返回节点）。本次不动，只保证两侧用同一套正文识别。

`findRoleBlockBody`（`role-block.ts:232`）已有 fallback（取最后一个 TEXT），与 D2 的「取文档序第一个」在单正文场景等价；多 TEXT 场景由 D2 的告警兜住。

### D5：蛋仔（`inline-suffix`）不受影响

`roleAnnotation !== component-variant` 时 `rolesRenderMode` 返回 `suffix`/`strip`，走 `deleteMatching(isRoleFrameNode)` 删载体，不创实例。本次改动全部在 `component-variant` 分支内，蛋仔行为零变化。

## Risks / Trade-offs

- [豁免条件放宽后，漏写参与方的稿子不会被发现] → 语义上「只有交付要求」是合法稿，不该报错；若团队希望强制，可在 skill 层加软提醒，不进引擎硬校验
- [`W_ROLE_BODY_AMBIGUOUS` 在多变体模板上可能频繁触发] → 官方 7 个变体都是「1 label + 1 正文」，实测零触发；触发即说明模板结构变了，值得告警
- [D2 改变 `roleBodyNode` 取节点口径，老产物可能表现变化] → 老产物若原本取错节点，现在会取对，`preserved` 里的 `hand-edit` 消失；不会新增误判
- [契约文案改动影响 skill 缓存] → `REQUIRED_SKILL_VERSION` 需同步 bump

## Migration Plan

1. parser 豁免 + 用例（阶段 1）
2. `roleBodyNode` 改契约驱动 + `W_ROLE_BODY_AMBIGUOUS`（阶段 2）
3. 契约文案与 `capability-contract` 表更新（阶段 3）
4. 真机双写法 + 二次同步验 `preserved` 为空（阶段 4）
5. 回滚：三处改动互相独立，任一可单独回退；不改 pack schema，无数据迁移

## Open Questions

- `W_ROLE_BODY_AMBIGUOUS` 的候选多于 1 时，取「文档序第一个」还是「尺寸最大那个」？前者确定性强，后者更贴近视觉预期。先按前者，真机撞到再说。
- 簇首独立行写了 `@策划`、但该簇没有 `- @策划：` 条目时，角色标签显示但无对应块——这是合法（只参与不交付），还是应提示？倾向合法，不加告警。
- `职能标记` 组件集的 `#策划` 前缀在 part 名里保留、在 label TEXT 里也是 `#策划`，是否需要统一去掉 `#`？不影响本 change，另议。