# 交接说明（2026-11-03）

## 新对话从这里开始（2026-12-03：0.5.7 / skill 2.6.1，全量 104 文件 / 908 测试通过）

### 一句话状态

三包（官方 1.14 / 蛋仔派对 / 燕云声明化）在 `SOP 校验沙盒` 的**渲染**与 **md 生成**两条链路都已跑通；`0.5.7` 补齐 `warmup_template_pack` 与 `Connection replaced` 重试，`skill 2.6.1` 修复 `manifest.json` 损坏并补充「全中文标点/说人话」「首次引导一并选项目包+文风」「优先引导网页端插件」（**0.5.7 / skill 2.6.1，104 文件 / 908 测试，tsc 通过**）。

## 历史快照（2026-11-26：三包沙盒渲染与 md 生成均已验通，0.5.6）

### 一句话状态

三包（官方 1.14 / 蛋仔派对 / 燕云声明化）在 `SOP 校验沙盒` 的**渲染**与 **md 生成**两条链路都已跑通：满稿 4 章 8~9 簇一次过，超时未复现（**0.5.6 / skill 2.6.1，103 文件 / 905 测试，tsc 通过**）。

### 「沙盒渲染超时」的结论（已推翻旧判断）

- 不是长稿必踩：同一份 4 章 8 簇稿，库稳定态下一次渲完，`enginePid` 全程不变。
- 旧现象（只写第 1 章 + 60s）最匹配 `CHANGELOG` 记过的**发布后库资产失效期**：跨文件 `importComponentByKeyAsync` 从 9–700ms 涨到 >5s，症状完全一致；解法是库文件重新 Publish。
- 判断口径：先 `audit_template_pack(deep:true)` 看 4 个 key 的 import 冒烟，再决定「重发布」还是「真慢」。

### 2026-11-26 修的两处（0.5.6）

1. `validate_v2_markdown` 改为**跟项目模板包走**（与渲染共用 `resolvePackWithTrace` + `parseOptsFor`），返回体带 `pack`。以前固定按官方 1:14 判：蛋仔稿 6 条假错、燕云稿 1 条假错，会把改稿引错方向。
2. `@职能` 上色抽成 `src/v2/role-paint.ts`，声明化多部件路径在 `roleBlocks === 'suffix'` 时补色（复用该簇已有扫描，不加 RPC）。真机 `253:5043`：`@GUI` = 255,145,84 / `@程序` = 58,220,255。

### 现场状态（接手先核对）

- 沙盒页 `燕云接入验收 20261113`（`159:2927`）现在是：4 张「模拟截图」素材（`242:501/503/505/507`）+ 三份终稿（`245:13550` 燕云 4 章 8 簇 / `246:14245` 官方 4 章 9 簇 / `246:14914` 蛋仔 3 章 7 簇）+ 两份更早遗留的 `技能释放与消耗提示` INSTANCE（`245:14016` / `245:14044`，待用户确认后删）。
- 三包 md 生成测试稿在 `.interaction-sop/verify/gen/`（`01-官方1.14-背包批量分解.md` / `02-蛋仔派对-组队邀请面板.md` / `03-燕云声明化-机关解谜.md`）。
- `.interaction-sop/template.json` 当前 = 燕云包，备份 `template.燕云-active.20261125.bak`；`.interaction-sop/style.config.json` 记 `defaultBaseStyle: regular`（流程测试时落的）。
- 库文件 `引擎验收 20261123` 页：`燕云模板` + 3 份演示稿（燕云/蛋仔/官方），未动过。

### 已发布 / 现行组件（key 已核对，发布后不变）

| 角色 | 组件 | 节点 | key |
|---|---|---|---|
| top | `燕云 / 顶部` | `224:39574` | `305838e9332753694c97ab0f29fdd40c0b1bd591` |
| chapter | `燕云 / 章节` | `188:38135` | `60b71f757f34be862d57da26350911d5cb14c434` |
| cluster | `燕云 / 簇 v2` | `229:34987` | `7a379478056289dff095c2123a22f55592abbd52` |
| footer | `燕云 / 结尾` | `188:38156` | `93067094973bd3b39f3dff8bd014b80e9eb9df63` |

角色变体全部用 **`官方1.14` 页的 `职能标记` 组件集**（`136:9380/83/86/89/92/95/98`）；燕云页旧变体已删。

### 本轮已完成（0.5.3 → 0.5.5，全部已提交）

1. **0.5.2**：隐藏池正文不当槽位（蛋仔单簇 ≥4 条目同步）；章节高度覆盖 `ABSOLUTE` 说明栏（燕云溢出）。
2. **0.5.3**：列表块行数/小标题（类型签名认行 → 复用/克隆/删多余）；顶部部件随内容撑高（`growToFitChildren`）；无图占位文案避让。
3. **0.5.4 / chapter-multi-image（已归档）**：`assetMap["NN"]` 支持数组 → 左列竖叠；克隆体删标号容器/文案并 `clearFills`；`summary.chapterImagesPlaced`；同步侧图数不一致记 `needs-new-node`。
4. **0.5.5 / chapter-status-note（已归档）**：md `状态说明：…`（章节标题后、首个 `###` 前）；写进 `状态说明` 槽位，缺槽报 `V2_W_CHAPTER_STATUS_SLOT_MISSING`；同步不更新（限制）。
5. **模板侧（画布，不在 git）**：章节改两栏 4600 + `界面` 竖叠列；簇 `职能标记` 改横向自动布局（间距 24）；清理历史遗留组件（清洗验证一代、旧簇、旧顶部、旧角色变体）。
6. **文档**：`docs/templates/燕云声明化.md`、`packages/skill/references/template-1-14.md`、CHANGELOG、HANDOFF 均已同步。

### 已知问题（都不阻塞，别当新 bug 查）

- **同步传 `assetMap` 会多报 `figure` 冲突**（parts 主图 stamp 没记 `asset`）→ 同步不要传 `assetMap`，章级图只在 create 用。
- **`状态说明` 不参与同步对账**（foreign 保留），改文案需重渲染。
- **蛋仔 `V2_W_TEXT_CONTRAST_LOW`**（1.36:1）属模板配色，等设计师。
- **备份组件**（`262:90004` / `262:90020`）只是画布兜底，不能替代发布。

### 不要做的事

- ❌ 不要 `git push`（未经用户确认）；不要 `--force`
- ❌ 不要改 remote（双 pushurl：GitHub + 内网 GitLab）
- ❌ 不要删 `交互SOP模板库` 页 `燕云` 上的 4 个现行件与 2 个备份
- ❌ 不要在库文件里堆验收稿（渲染一律进沙盒）
- ❌ 重编模板前先确认备份组件还在（画布改动不可从 git 恢复）

## 新对话从这里开始（2026-11-24：三包缺陷修复 + 燕云版式，0.5.3）

### 一句话状态

上一轮交接的两个已知缺陷**都已修完并真机验收**；随后拿一份完整需求稿（2 章 7 簇）真机渲染，又修掉三处版式缺陷（列表行数/小标题、顶部不随内容撑高、无图占位文案压字），并落地**章级多图**。版本 **0.5.4 / skill 2.6.1**，全量 **100 文件 / 895 测试**，`tsc` 通过，本地提交（**未 push**）。三包可用性：**官方 1.14 ✅ / 蛋仔 ✅ / 燕云 ✅**（燕云支持一章多图竖叠；剩余：蛋仔模板配色对比度待设计师确认、燕云 `状态说明` 占位是 D9 设计行为）。

### 发布与渲染约定（2026-11-24 起）

- **发布用清单（已按 key 核对，2026-11-24 清洗后）**：`燕云 / 顶部`（`224:39574`，key `305838…`，勿与同名旧件混淆）、`燕云 / 章节`（`188:38135`，`60b71f…`）、`燕云 / 簇 v2`（`229:34987`，`7a3794…`）、`燕云 / 结尾`（`188:38156`，`930670…`）。
- **已删除的历史遗留（key 在仓库内零引用，删前逐个核对）**：`燕云清洗验证20261113 / 职能运行期、顶部、章节、簇、结尾`（`5271f51b` / `34d0389d` / `4e38cd71` / `c2df8b7a` / `529bb669`）、旧簇 `燕云 / 簇`（`e7fb943a`）、旧顶部 `燕云 / 顶部`（`566bc71d`，800 高；pack 用的是 key `305838…` 那件）、旧角色变体 `职位=GUI/VX/程序注意`（`57b080` / `e21d9c` / `a6654a`）。
- **重命名**：`燕云声明化 / 顶部` → `燕云 / 顶部`（`224:39574`，key 不变）——它才是 pack 现行顶部，原名容易点错。
- **角色变体的归属（已核清）**：pack `roleBlock.variantKeys` 的 7 个 key 全部落在 **`官方1.14` 页的 `职能标记` 组件集**（`136:9380/83/86/89/92/95/98`，名字 `职能标记=#GUI` 这类）；燕云页不需要再维护角色变体。`docs/templates/燕云声明化.md` 的表已更正。
- **发布操作**：Figma 没有发布 API，只能在库文件 `交互SOP模板库`（`jQf7zj33pzOGsGKO4d73OO`）里点「Publish changes」。发布后 key 不变，pack 无需改；其它文件在组件面板「接受更新」即可拿到。
- **之后渲染统一在 `SOP 校验沙盒`（`0eoR7aPlpzIva8IdWATWkL`）里做**：`target.fileKey = 0eoR7…`，页 `159:2927`（燕云接入验收 20261113）。库文件只放组件与源稿，不再堆验收稿。
- 实测：跨文件引用库组件可用（章节 4600 / `界面` 竖叠列 / `职能标记` 自动布局均生效），无需先在沙盒粘贴副本。
- 备份组件（`262:90004` / `262:90020`）只是画布兜底，**不能替代发布**；现放在 `燕云` 页区块右侧一列。
- 库文件页面整理（2026-11-24）：`燕云` 页所有部件收进 `燕云 / 模板接入验证（未发布）` 区块，两列——
  1. 现行件（`燕云 / 顶部` → `章节` → `簇 v2` → `结尾` → `职位=GUI/VX/程序注意`，间距 400）
  2. 备份（`章节（两栏备份 20261124）`、`簇 v2（备份 20261124）`）
  删除后再次两两相交校验为空。`引擎验收 20261123` 页只剩 `燕云模板` 与 3 份演示稿。

### 「备份组件游离」排查结论（2026-11-24）

- 现象：`256:80690`（章节备份）、`261:83626`（簇备份）后来 `parent = null`、`removed = false`、不在任何页面（`loadAllPagesAsync` 后仍如此）。
- 复现实验（都不掉节点）：① 跨页 `clone()` 自动挂到当前页（parent 正常）；② 带 `figma_node` 章级多图的 create 渲染后再查，parent 仍在；③ 同稿 reconcile 同步后再查，parent 仍在。
- 代码审计：引擎所有 `deleteNodes` 都限定在渲染子树 / `__gisop_scratch__` 临时根 / 自己新建的根帧；没有任何页面级遍历删除。
- 结论：**不是引擎删的**。`parent=null + removed=false + 不在任何页面` 是画布侧删除（或撤销栈状态）后 API 仍能按 id 解析的典型表现。
- 处置：备份已重建到 `引擎验收 20261123` 页（`262:90004` / `262:90020`，显式 `page.appendChild`），并已验证渲染 + 同步后存活。备份一律显式 append 到目标页。

### 0.5.5 追加：燕云簇「职能标记」改自动布局（**画布改动**）

- `燕云 / 簇 v2`（`229:34987`）的 `职能标记` 载体原来是 `layoutMode: NONE` + 三个 `ABSOLUTE` 子级，只写 `@GUI @程序` 时中间（VX 位）留空洞。
- 改为 `HORIZONTAL` 自动布局、`itemSpacing = 24`、HUG、`counterAxisAlignItems = CENTER`，子级 `layoutPositioning = AUTO`；与源稿 `注意` 容器（519 = 164+24+131+24+176）一致。
- 备份：`燕云 / 簇 v2（备份 20261124）`（`261:83626`）。加上 `燕云 / 章节（两栏备份 20261124）`（`256:80690`），模板侧两处改动都在画布上，重编前先保住。
- 真机：`261:84013`（夜探黑风寨）标签流式、无空洞。

### 0.5.5 章节级状态说明（change `chapter-status-note` 已归档）
- md：`## NN. 名称` 之后、第一个 `###` 之前写 `状态说明：<文本>`（全角/半角冒号都认）→ `InterfaceSection.statusNote`；写在 `###` 之后不认，多行取第一行并报 `V2_W_CHAPTER_STATUS_DUPLICATED`。
- 渲染：章节子树找 `状态说明` TEXT 写入（`CHAPTER_SLOTS.statusNote`）；md 没写保持 D9；模板缺槽 + md 有值 → `V2_W_CHAPTER_STATUS_SLOT_MISSING`，渲染继续。
- **限制**：同步不更新该槽位（不参与打标，按 foreign 保留）——改状态说明要重渲染。
- 真机（`259:82562`）：01 章显示「评审中」、02 章仍是「状态说明占位」；二次同步 `changes` / `conflicts` 空。
- 归档：`openspec/changes/archive/2026-11-24-chapter-status-note/`，delta 已合入 `markdown-v2-contract` / `template-render`。

### 0.5.4 章级多图（change `chapter-multi-image` 已归档）

- `assetMap["NN"]` 支持数组，按序竖叠在章节左列（`界面` 纵向容器，间距 `stackGap`=20，上限 `maxStack`=6）；单值等价长度 1。
- 克隆体自动删标号容器与占位文案，并在落图前 `clearFills`（否则会继承第一张的图，看着成功其实是旧图）。
- `summary.imagesPlaced` = 有图的章数，`chapterImagesPlaced` = 实际张数。
- 同步：数组与画布图数不一致 → `needs-new-node`（`章级图 N→M`），不重放图。
- **已知问题**：同步时若传 `assetMap`，已置图的章节会多出 `figure` 冲突（parts 主图 stamp 没记 `asset` + 子树 hash 对比不上）。**同步不要传 `assetMap`**（章级图只在 create 用），或等后续把主图 stamp 补上 `asset`。
- 真机：`258:82084`（3 张）→ `chapterImagesPlaced: 3`，三槽 2400×1350、y=0/1370/2740、均有 IMAGE 填充；用 2 张图同步 → `conflicts` 含 `章级图 3→2`；不传 `assetMap` 同步 → `changes` / `conflicts` 空。

### 0.5.3 追加（全内容稿验证时修的）

- **列表块**（`src/v2/render/blocks/list.ts`）：行槽位按「子级类型序列」认（模板行是 `Frame 2265/2266/2267`，行内 TEXT 图层名就是占位文案、长度各异，按名字认不到）；行数 = 数据行数（先用现存行 → 不够克隆 → 多删）；「小标题 + 说明」两段行会写小标题。
- **顶部撑高**（后端 `growToFitChildren` + `fillTop` 收尾）：顶部是固定高模板块（燕云 `layoutMode: NONE`），块内行数超模板时内容溢出、被章节压住；现在写完块按子级下沿撑高。
- **占位文案避让**（`fitHintIntoVisibleBand`）：舞台被绝对定位说明栏盖住时，无图占位文案收进未覆盖的可见带。
- 真机证据：`254:79500`（燕云全内容稿）顶部 4 行完整、顶部 4327 → 4818、首章 4978 起不压字、二次同步 `changes/conflicts` 空（仅两章 `状态说明` foreign）。

### 0.5.3 追加 2：燕云章节两栏改正（**模板侧改动，画布上**）

- 库里 `燕云 / 章节`（`188:38135`）原来 2680 宽、说明栏 1775 `ABSOLUTE` 覆盖在 2400 宽的舞台上 → 主图占位板/虚线框/占位文案与簇正文重叠。
- 按「燕云模板」源稿（`254:79847`，`一段章节` 4320 = 界面 2400 + 145 + 文档 1775）改成两栏并列：`sect` 横向 4320、舞台 2400 `FIXED`、说明栏 1775 回流入内；章节 2680 → 4600，`pack.geometry.chapterWidth` 同步 4600。
- 真机 `255:80337`：文档 5400 宽、章节 4600、舞台 x=540 / 说明栏 x=3085、二次同步 `changes/conflicts` 空。
- **这是画布上的改动，不在 git 里**：已在库里留了一份备份组件 `燕云 / 章节（两栏备份 20261124）`（`255:80674`，同页 `交互SOP模板库`）；重装库 / 重编模板前先备份该组件。`docs/templates/燕云声明化.md` 已记录新几何，`bundled-yanyun-pack.spec.ts` 的断言同步改成 4600。
- **未做（留着下一步）**：
  - 章级多图：源稿左列是 `一张界面` 2400×1350 竖叠铺满（多张截图），当前模型只有单主图 → 无图时左下会留白。试过「无图时把占位板撑到与说明栏齐高」，会让归一化标号锚点漂移（`render-adaptive` / `render-badge-anchor` 两条单测抓到），已撤回。
  - 章节级 `状态说明`：模板自带占位文案，md 还没有对应键（要定语法后接进 parser + pack slot）。

### 仓库状态（接手先看）

```bat
git status -sb
git log --oneline -8
:: 全部为本地提交，origin/main 未更新；push 会一次推 GitHub + 内网 GitLab
```

- **未经用户确认不要 push**
- 归档：`openspec/changes/archive/2026-11-23-merge-dual-role-annotations/`
- 正式 specs：`markdown-v2-contract` / `capability-contract` / `render-reconcile-parts` / `template-render`（本轮改了：`hiddenPool` 分配语义、章节高度覆盖 ABSOLUTE 覆盖层、列表块行数与行槽位、顶部撑高、占位文案避让）

### 本版（0.5.2）修了什么

**P1 蛋仔「单簇 ≥4 条目」同步失败**（`V2_RECONCILE_ITEM_OUT_OF_RANGE`）

- 根因**不是** scratch 少渲染一条：渲染把第 n 条正文写进了**隐藏备用池**。
  - 蛋仔 pack `hiddenPool: reuse` → `resetHiddenPool` 不删池子；母版 `Frame 808` 里 `Group 427319363` 自己是隐藏的，组内 4 条 `正文/规则` 的 `visible` 却是 `true`。
  - `fillBlockContent` 选槽只看名字，第 4 条落进隐藏组 → 版面 3 条、打标 3 条 → 同步按 md 4 条补插 → scratch 同样只得 3 条 → 抛错。
- 修法：`src/v2/render.ts` 的 `bulletTexts` 只取**有效可见**节点（`visibleIds`，按祖先链算）；隐藏池保持隐藏、文字原样、不进打标清单。隐藏池不再参与内容分配（单条设为可见无效、组内可能混有非内容节点），spec 已同步改写。
- 顺带解释掉 0.5.0 那轮「正文多宿主」的真身：第二个宿主就是那个隐藏组，组内 4 条本来就不该算槽位。

**P2 燕云长稿章节内容溢出**

- `燕云 / 章节` 的说明栏是 `sect` 里 `layoutPositioning = ABSOLUTE` 的子级（`x=625`、宽 1775），不参与父级 auto-layout 高度计算，簇内容变多后整章被裁。
- 修法：`src/server/figmaConsoleBackend.ts` 的 `normalizeChapterLayout` 收尾新增「自底向上补齐」——容器含 ABSOLUTE 子级时按「所有子级下沿 + paddingBottom」定高（`layoutSizingVertical = FIXED` 后 resize），父级 HUG 链随之撑开。渲染与同步收尾都走这段，所以同步后不反弹。

### 真机证据（库 `jQf7zj33pzOGsGKO4d73OO`，页 `引擎验收 20261123` / `241:768`）

| 包 | root | 结果 |
|---|---|---|
| 蛋仔 4 条目 | `248:65082` | 4 条正文全部可见；二次同步 `changes/conflicts` 空（仅 `底部留白` foreign）；改一条只出 `01/1/#4:update` |
| 燕云 10 簇长稿 | `247:62620` | `sect` 1350 → 5706、章节 6539、END 完整可见；二次同步 `changes/conflicts` 空（仅 `状态说明` foreign），同步后高度不回退 |
| 官方 1.14 双写法（上轮） | `243:15075` | 三空 |
| 蛋仔 6 条目（上轮） | `245:18250` | 同步零变更 |
| 蛋仔 4 条目（**旧缺陷现场**） | `246:22562` | 保留作对照：第 4 条仍在隐藏组里，可用作复现样本 |

### 待办

#### P3 — 蛋仔模板配色（低优先，待设计师确认）

`V2_W_TEXT_CONTRAST_LOW`：文字 `#000000` 压在背景 `#232429` 上，层名 `#Number`。不是渲染失败，是模板本身配色问题。

#### 其余建议

1. 确认后 push（本地提交，双远端）。
2. 三包「完美可用」验收清单（全内容稿渲染 / 同稿二次同步三空 / 改一条只出 1 条 update / 长内容不溢出）已在 0.5.2 全过；官方 1.14 的全内容 9 簇稿（`241:929`）如要重跑，记得先切 `default` pack。

### 环境事实（踩过的坑）

- **改完代码必须重启 MCP**：运行中的 worker 不重载 `dist`。重启后返回体里 `engineVersion` 应为 `0.5.2`
- **跨文件 import 组件会超时**（`Execution timed out after 5000ms`）。渲染/验证要落在**库文件内**（`jQf7zj33pzOGsGKO4d73OO`）
- 渲染长稿时 MCP 宿主可能超时（60s），但**引擎可能仍在跑**——先在画布上数节点，再决定是否重试
- `figma_execute` 返回体里带函数会报 `TypeError: not a function`，只返回纯数据
- `.interaction-sop/template.json` 当前是**燕云 pack**（切换前的备份 `template.燕云-active.bak`；切包前务必先备份）

### 关键代码位置

| 位置 | 作用 |
|---|---|
| `src/v2/parser.ts` | md 解析与硬校验（角色行豁免在 `parseClusters`） |
| `src/v2/capability-contract.ts` | 8 项能力唯一事实来源（改取值必须补表，否则 `tsc` 报错） |
| `src/v2/render.ts` | `fillCluster` / `fillBlockContent`（正文槽位与隐藏池判定就在 `fillBlockContent` 开头） |
| `src/v2/render/parts/index.ts` | 多部件渲染主流程（章节/簇/职能载体/几何归一） |
| `src/v2/render/parts/stamp-parts.ts` | 打标（`clusterItems` 决定哪些节点算条目、`visibleIds` 算有效可见性） |
| `src/v2/render/parts/geometry.ts` | `fitChapterHeight` / `stretchLeftColumn`（非自动布局章节的老路径） |
| `src/server/figmaConsoleBackend.ts` | Figma 桥后端（`readStampedTree` 下降规则、`normalizeChapterLayout` 含本轮 ABSOLUTE 补齐） |
| `src/v2/reconcile/snapshot.ts` / `plan.ts` | 快照与对账计划（`text()` 的 W/M/F 三值判定） |
| `assets/packs/*.json` | 三份模板包（default / 蛋仔派对 / 燕云接入验收20261113） |
| `docs/templates/燕云声明化.md` | 燕云资产与限制 |
| `packages/skill/references/template-1-14.md` | 官方 1.14 节点映射 + 两种职能写法对照 |

### 不要做的事

- ❌ 不要 `git push`（未经用户确认）；不要 `--force`
- ❌ 不要改 remote（`origin` 配了两条 pushurl：GitHub + 内网 GitLab）
- ❌ 不要提交 `node_modules/` / `dist/` / `coverage/`
- ❌ 不要提交 `.interaction-sop/`（已 gitignore）
- ❌ 不要在项目目录外执行 git
- ❌ 不要手写组件 key（库重新发布会换 key，用 `figma_compile_template` 重取）

## 新对话从这里开始（2026-11-24：接手「三个包都能完美用」，0.5.1）

### 一句话状态

`merge-dual-role-annotations`（职能双写法合并）已完成、归档、真机验收通过。版本 **0.5.1 / skill 2.6.1**，全量 **99 文件 / 890 测试**，`tsc` 通过。本地已提交（**未 push**）。三包可用性：**官方 1.14 ✅ / 蛋仔 ✅（除「单簇 ≥4 条目」同步缺陷）/ 燕云 ❌（章节内容溢出）**。

**下一个对话的目标：让三个包都能完美用。** 两个已知缺陷见下方「待办」，按优先级排好了。

### 仓库状态（接手先看）

```bat
git status -sb
git log --oneline -8
:: 全部为本地提交，origin/main 未更新；push 会一次推 GitHub + 内网 GitLab
```

- **未经用户确认不要 push**（用户明确说「先不推送」）
- 归档：`openspec/changes/archive/2026-11-23-merge-dual-role-annotations/`
- 正式 specs 已合入 delta：`markdown-v2-contract` / `capability-contract` / `render-reconcile-parts` / `template-render`

### 本版（0.5.1）做了什么

官方 1.14 有两种职能写法，语义不同，现在**可同簇并存**：

| 写法 | 语义 | 产物 |
|---|---|---|
| 簇首 `@GUI @程序` 独立行 | 本条涉及的职能（参与方） | 簇内 `职能标记` 容器的彩色文字标签 |
| `- @策划：需要输出配表` 条目 | 该职能要交付的内容 | `职能标记=#策划` 组件实例（彩色块） |

实现要点：

- 簇内含职能条目时，簇首 `@角色` 行可省略（`ParseV2Opts.roleLineOptionalWithRoleBullets`）
- 正文 TEXT 按模板包 `roleBlock.labelTextName` 定位，不再靠图层名
- 新增软告警 `V2_W_ROLE_BODY_AMBIGUOUS`
- 修掉「同步把职能实例全判 `hand-edit`」：根因是 `readStampedTree` 对 `INSTANCE` **不下降**，
  正文 TEXT 不在快照树里。现在额外采集一层 `instanceTexts`（树结构不变）

### 真机证据（库文件 `jQf7zj33pzOGsGKO4d73OO`，页 `引擎验收 20261123` / `241:768`）

| 稿 | root | 结果 |
|---|---|---|
| 官方 1.14 双写法 | `243:15075` | 渲染正确；二次同步 `changes/conflicts/preserved` **三空** |
| 燕云声明化（短稿） | `244:15463` | 同步零变更（仅 `状态说明` foreign，历史一致），但**长稿溢出** |
| 蛋仔（6 条目） | `245:18250` | 同步零变更（仅 `底部留白` foreign，历史一致） |
| 蛋仔（**4 条目**） | `246:22562` | 渲染 OK，**同步失败** → 见待办 P1 |
| 官方 1.14 全内容（9 簇） | `241:929` | 早期全量稿，含配图占位 |
| 蛋仔全内容（9 簇） | `242:7686` | 早期全量稿 |

### 待办

#### P1 — 蛋仔「单簇 ≥4 条目」同步失败（0.5.1 复测仍在）

复现（`246:22562`，md 4 条 bullet，一簇一章）：

```json
{ "code": "V2_RECONCILE_ITEM_OUT_OF_RANGE",
  "message": "scratch 条目 {\"s\":0,\"c\":0,\"i\":3,\"part\":\"item\"} 在临时文档里找不到（该簇实测 3 条，ref 指向第 4 条）" }
```

- 画布产物正确（4 条都在）；只有 scratch 临时文档路径少一条
- 3 条目时正常，4 条目必炸 → 边界在条目数
- 入口：`src/v2/reconcile/index.ts:645`（抛错点）；需查 scratch 渲染 + `PartsDocLayout` 条目收集为何少一条
- 怀疑与蛋仔「正文/规则」多宿主有关（6 个在主框 `Frame 808`、4 个在嵌套组 `Group 427319363`），
  也可能是 `clusterItems` 的可见性/顺序过滤

#### P2 — 燕云章节内容溢出（P1 修完后最重要）

现象：长簇内容超出章节框被裁切，「1.3 蹲伏影响」以下看不见。

根因（已在库里验证）：

- `燕云 / 章节`（`188:38135`）的 `sect` 是 **HORIZONTAL** auto-layout，`舞台` FIXED 1350
- `Text` 框（说明栏）是 `layoutPositioning: ABSOLUTE`、`x=625`、宽 1775，**绝对定位不参与父级高度计算**
- 于是章节高度只按 `舞台` 撑到 2183，`Text` 内容（实测 4104）溢出框外

已验证的两种修法：

1. **把 `Text` 改 AUTO**：高度能撑开（章节 4937），但宽度变 4215，变成并排而非覆盖 → **不可用**
2. **渲染后按 `Text` 实际高度回写章节高度**（改引擎）→ 推荐，尚未实施

已做的库改动（**不在 git 里，下个对话必须知道**）：

- `燕云 / 簇 v2`（`229:34987`）的 `layoutSizingVertical` 已由 `FIXED` 改为 `HUG`
  （不改的话簇实例内容变多时不长高）。这是库文件里的真实改动，**未重新发布 key**

#### P3 — 蛋仔模板配色（低优先，待设计师确认）

`V2_W_TEXT_CONTRAST_LOW`：文字 `#000000` 压在背景 `#232429` 上，对比度 1.36:1，层名 `#Number`。
不是渲染失败，是模板本身配色问题。

### 三包验收清单（「完美可用」的定义）

每包都要过这四条，缺一条不算完：

```bat
set "PATH=C:\Program Files\nodejs;%PATH%"
cd packages\figma-mcp-server
npx tsc -p tsconfig.json
npx vitest run --no-file-parallelism    :: 必须串行，并行会撞 Windows 临时文件锁
```

1. **全内容稿渲染** `ok:true`，章节/簇/块数量与 md 一致，无内容缺失
2. **同 md 二次同步** `changes: []` / `conflicts: []` / `preserved` 只有模板自身占位（`状态说明` / `底部留白` 这类）
3. **改一条正文再同步** → 只出 1 条 update
4. **长内容不溢出**（尤其燕云，2680 宽 + 1776 说明栏覆盖布局）

### 环境事实（踩过的坑）

- **改完代码必须重启 MCP**：运行中的 worker 不重载 `dist`。重启后返回体里 `engineVersion` 应为 `0.5.1`
- **跨文件 import 组件会超时**（`Execution timed out after 5000ms`）。所以渲染/验证要落在**库文件内**
  （`jQf7zj33pzOGsGKO4d73OO`），不要在沙盒文件里试
- 沙盒文件 `0eoR7aPlpzIva8IdWATWkL` 的页 `159:2927` 已空（旧 7 份稿被清）
- 渲染长稿时 MCP 宿主可能超时（60s），但**引擎可能仍在跑**——先在画布上数节点，再决定是否重试
- `figma_execute` 返回体里带函数会报 `TypeError: not a function`，只返回纯数据
- `图省事用 CLI`：`node scripts/dev/figma-call.mjs call <tool> <args.json>`，但**宿主占着 9223 时会退到 9224 连不上插件**

### 关键代码位置

| 位置 | 作用 |
|---|---|
| `src/v2/parser.ts` | md 解析与硬校验（角色行豁免在 `parseClusters`） |
| `src/v2/capability-contract.ts` | 8 项能力唯一事实来源（改取值必须补表，否则 `tsc` 报错） |
| `src/v2/render/parts/index.ts` | 多部件渲染主流程（章节/簇/职能载体/几何归一） |
| `src/v2/render/parts/stamp-parts.ts` | 打标（`clusterItems` 决定哪些节点算条目） |
| `src/v2/reconcile/snapshot.ts` | 快照（`roleBodyNode` / `instanceTexts`） |
| `src/v2/reconcile/plan.ts` | 对账计划（`text()` 的 W/M/F 三值判定） |
| `src/server/figmaConsoleBackend.ts` | Figma 桥后端（`readStampedTree` 的下降规则、`normalizeChapterLayout`） |
| `assets/packs/*.json` | 三份模板包（default / 蛋仔派对 / 燕云接入验收20261113） |
| `docs/templates/燕云声明化.md` | 燕云资产与限制 |
| `packages/skill/references/template-1-14.md` | 官方 1.14 节点映射 + 两种职能写法对照 |

### 不要做的事

- ❌ 不要 `git push`（未经用户确认）；不要 `--force`
- ❌ 不要改 remote（`origin` 配了两条 pushurl：GitHub + 内网 GitLab）
- ❌ 不要提交 `node_modules/` / `dist/` / `coverage/`
- ❌ 不要提交 `.interaction-sop/`（已 gitignore；当前 `template.json` = 燕云声明化包）
- ❌ 不要在项目目录外执行 git
- ❌ 不要手写组件 key（库重新发布会换 key，用 `figma_compile_template` 重取）

## 新对话从这里开始（2026-11-23：职能双写法合并，0.5.1）

**一句话状态**：`merge-dual-role-annotations` 阶段 1–5 完成并真机验收通过，已归档。版本 **0.5.1 / skill 2.6.1**，全量 **99 文件 / 890 测试**。

**这一版解决什么**：官方 1.14 里两种职能写法语义不同，现在可同簇并存——
簇首 `@GUI @程序` = 本条涉及的职能（参与方）；`- @策划：需要输出配表` = 该职能要交付的内容（彩色块组件）。

- 簇内已有职能条目时，簇首 `@角色` 行可省略（`roleLineOptionalWithRoleBullets`）
- 正文 TEXT 按模板包 `roleBlock.labelTextName` 定位，不再靠图层名
- 新增 `V2_W_ROLE_BODY_AMBIGUOUS`
- 修掉「同步把职能实例全判 `hand-edit`」：根因是 `readStampedTree` 对 INSTANCE 不下降，
  现在额外采集一层子 TEXT（`instanceTexts`）

**真机证据**（库文件 `jQf7zj33pzOGsGKO4d73OO`，页 `引擎验收 20261123` / `241:768`）：

| 包 | root | 结果 |
|---|---|---|
| 官方 1.14 双写法 | `243:15075` | 两簇混合渲染正确；二次同步 `changes/conflicts/preserved` 三空 |
| 燕云声明化 | `244:15463` | 同步零变更（仅 `状态说明` foreign，历史一致） |
| 蛋仔派对 | `245:18250` | 同步零变更（仅 `底部留白` foreign，历史一致） |

**仍未解决**：燕云章节内容溢出——`燕云 / 章节` 的 `Text` 是 `layoutPositioning: ABSOLUTE`，
不参与父级 auto-layout，簇内容变多后溢出章节框（`229:34987` 的 `layoutSizingVertical`
已从 FIXED 改成 HUG，根因仍在章节侧）。

## 新对话从这里开始（2026-11-23：交接，本地提交未推送）

**一句话状态**：`declare-template-structure` 阶段 0–8 完成并归档；三项遗留（章节宽度 / 跟进人数据源 / 沙盒清理）、「燕云声明化包入库」、三份真实场景测试稿与复验均已完成。版本 **0.5.0 / skill 2.6.0**，全量 **99 文件 / 885 测试**。工作区干净，本地 **ahead 6**，**未 push**。唯一已知缺陷：蛋仔「单簇 ≥4 条目」同步失败（见下方待办）。

### 仓库状态（接手先看）

```bat
git log --oneline -6
:: 全部为本地提交（origin/main 未更新）
```

- push 会一次推 GitHub + 内网 GitLab；**未经用户确认不要 push**
- 归档：`openspec/changes/archive/2026-11-22-declare-template-structure/`
- 正式 specs：`template-structure-declaration`（新）/ `template-render` / `render-reconcile` / `template-contract` / `markdown-v2-contract`

### 引擎能力（本版新增，全部有测试）

- pack `layout.blocks`（`schema_version: 2`）；v1 老包由 `generateLayout()` 补等价声明，零迁移。
- 渲染 / 同步 / 契约文案读声明；槽位名不写死。
- md 可选段：`## 需求概述` / `## 修订记录`（四列表格）/ `## 审核情况` / `## 跟进人`；数据缺失零写入、保留模板占位。
- 标号：`badge.mode = container | instance | none`；`instance` = 每簇复用标题行 `序号`；`numbering: per-section | global`。
- 角色：簇级 `@角色` → `roleBlock.variantPrefix`（如 `职位=`）+ `variantKeys` 实例化；簇组件里预置分离帧变体亦可（按名字显隐）。
- 编译 `phase=verify` 生成 `draft: true` 草案（四块识别 + gap）；`figma_confirm_template_layout` 确认后写回。

### 燕云声明化资产（沙盒/库文件里已就绪）

| 资产 | id / key | 位置 |
|---|---|---|
| pack（v2） | `.interaction-sop/template.燕云声明化.json`（当前 `template.json` 即它） | 仓库 |
| 原 v1 燕云 pack | `template.燕云.json` | 仓库 |
| `燕云声明化 / 顶部` | `305838e9…1bd591`（node `224:39574`） | 库 `燕云` 页 |
| `燕云 / 章节` | `60b71f…`（node `188:38135`）：2680 宽，舞台 2400，说明栏 1775 @ `x=625` | 同上 |
| `燕云 / 簇 v2` | `7a37947…`（node `229:34987`）：序号 + #Title_Main + 职能标记（3 个分离帧）+ #Title + 正文/规则 ×2（无序）+ 配图 | 同上 |
| 角色变体（本地） | GUI `57b080…` / VX `e21d9c…` / 程序 `a6654a…` | 同上 |

真机证据（沙盒页 `159:2927`，文件 `0eoR7aPlpzIva8IdWATWkL`，当前只保留 7 份稿）：

- 四套 v1 pack：官方 `203:1320` / 蛋仔 `203:1577` / 旧稿清洗 `203:2797`（已废弃清理） / 燕云 v1 `204:2995`
- 燕云 v2：`218:1386`（两簇+序号+标签+分组）、`221:1196`（跟进人 + 2680 章节）、`223:3415`（小样）
- 2026-11-23 三份测试稿（`samples/templates/`）：

| 项目包 | 稿 | root | 结果 |
|---|---|---|---|
| 官方 1.14 | `官方1.14-技能释放.md`（2 章 3 簇） | `227:2696` | ✅ 渲染 + 两次同步零变更 |
| 蛋仔派对 | `蛋仔派对-快捷栏拾取.md`（含 4 条目簇） | `228:1628` | 渲染 ✅ / 同步 ❌（`ITEM_OUT_OF_RANGE`） |
| 蛋仔派对（边界） | 三条目版 | `231:5490` | ✅ 渲染 + 同步零变更 |
| 燕云声明化 | `燕云声明化-潜入暗杀.md`（2 章 3 簇 + 四块顶部） | `231:5138` | ✅ 渲染 + 两次同步零变更 |

### 复跑步骤

1. 项目根 `.interaction-sop/template.json` 放目标 pack（切包前先备份；燕云原件 `template.燕云.json`）
2. MCP 工具 `render_v2_markdown_to_figma`（首次可能 60s 超时，重试即可）
3. 同 md + `target.rootId` 再跑两次，看 `changes` / `conflicts` 是否为空
4. 改代码后：`npx tsc -p tsconfig.json --noEmit` → `npx vitest run --no-file-parallelism` → `npm run build` → 请用户重启 MCP

### 真机踩过的坑（已修，留档）

- 沙盒文件导入**远程**库组件 key 会超时（5s 上限）——角色变体用本库 key 或组件内预置实例/分离帧。
- 组件内嵌库实例会让 `importComponentByKeyAsync` 变慢甚至超时——载体里的变体改为分离帧后恢复。
- `decideRoleKeepDelete` 原按 `@角色` 文本匹配，会误删变体实例；现在只对 `@` 开头的 TEXT 生效。
- `syncRoleCarriers` 原会清空「保留」实例的 `文本`，单段标签会变空色块；现在只在「标签 + 正文」两段式时清。
- 正文模板不能继承有序列表，否则克隆条目变成 `2. …`（簇 v2 已改 UNORDERED）。
- 单次 `remove()` 大文档会超插件 5s 并卡住插件——清理要逐个删、必要时重开插件。
- 构建后首调用常 MCP 60s 超时（worker 换人）：超时不代表失败，先看画布是否已写入。
- **库资产会整体失效**：表现为 `importComponentByKeyAsync` >5s、渲染无产物、MCP 60s 超时。解法是让用户在库文件里**重新发布全部相关组件**，之后 import 回到 9–700ms。2026-11-23 官方/蛋仔/燕云都遇到过。
- 失败渲染会在页面上留**孤立章节/簇**（名字 `界面说明1` / `说明一`）；堆积多了插件内存吃紧，先清页面再重试。

### 待办 / 建议

1. **确认后 push**（本地 6 个提交，双远端）。
2. **修蛋仔「单簇 ≥4 条目」同步缺陷**（确定性）：
   - 现象：`V2_RECONCILE_ITEM_OUT_OF_RANGE`，scratch 实测 3 条、计划指向第 4 条
   - 画布产物本身正确（4 条都在），只有同步的临时文档路径少一条
   - 边界已验证：3 条/簇正常；推测与蛋仔「正文多宿主」（6+4 个 `正文/规则` 分布在两层）有关
   - 入口：`src/v2/reconcile/index.ts` 的 scratch 渲染与 `PartsDocLayout` 条目收集
3. ~~燕云 v2 资产入库~~ **已完成**：`assets/packs/燕云接入验收20261113.json` + `docs/templates/燕云声明化.md`，4 条校验用例随包回归。
4. 跟进人块按 md 键名严格映射；新增键只需在 pack 声明里加 `owner.<键>`。

## 上一轮快照（2026-11-18：只写了 spec）

**要做的事**：把模板方案从「按写死槽位名渲染 + 编译改造模板」改成「**pack 声明结构，引擎按声明执行**」。spec 已写完，**代码一行没动**，开发在新对话进行。

- change 目录：`openspec/changes/declare-template-structure/`（proposal / design / specs / tasks）
- 已拍板的 7 个决定：①全量声明化（含顶部/章节/簇/组件形态）②声明由编译期生成草案并写回 pack、人工确认 ③md 新增 `需求概述 / 修订记录（Markdown 表格）/ 审核情况` 三段 ④老 pack 与老文档**永久兼容**（无声明的 pack 由默认声明生成器补）⑤声明只管结构与槽位，不管样式几何 ⑥角色标签与标号的组件形态**直接写进声明** ⑦修订记录用 Markdown 表格
- **开发第一步是 `tasks.md` 的 0.1**：design.md「待讨论」5 项要先和你拍板再动手（块缺失隐藏 vs 占位、表格行增删策略、同部件复用、编号策略、草案确认流程）
- 验收不能少：等价性测试（显式声明 vs 生成器生成，逐节点一致）+ 四套模板真机「渲染 + 两次同步零变更」+ 燕云专项（四块补齐、`职位=…注意` 标签、`序号` 实例、正文列宽）

### 起因（2026-11-18 燕云真机对比）

渲染稿 `201:4247` vs 原稿 `201:5487`：顶部 4 块（跟进人 / 修订记录 / 审核情况 / 需求概述）在编译期就丢了；角色标签用了 `职能标记=` 而不是 `职位=GUI注意`；标号用了 `气泡` 母版而不是标题行的 `序号` 实例；正文列宽按 `chapterWidth` 推偏。根因是**模板结构知识只存在于引擎代码里**。

## 换对话先读（2026-11-18：能力契约 change 已归档）

### 一句话状态

`unify-capability-contract` 阶段 1–7 全部完成并归档到 `openspec/changes/archive/2026-11-18-unify-capability-contract/`；delta 已合入正式 specs（新建 `openspec/specs/capability-contract/spec.md`，`markdown-v2-contract` 的总览/角色行要求改为由能力推导）。基线 **90 文件 / 800 测试**。

### 立刻要做的下一步

1. 4.6 剩余三项（`numberBadge` 删编号、`readBadges` 的 manual、`findFigure` 探测策略）仍按取值判断，收口要先扩 `RenderRule` + 改 spec
2. ~~把蛋仔模板那 4 条嵌套正文拍平~~ —— **2026-11-18 决定不做**。原因：改的是库组件本体，所有蛋仔文档实例会立即跟着变（布局可能变、实例文案覆盖可能被重置），而引擎现在已能兜住多宿主（渲染 + 同步零变更）。真要做，必须按「复制组件 → 副本拍平 → 测试 pack + 样张截图比对 → 再决定替换或另建新 key」走，不要直接改线上组件。
3. 其他活跃 change（`add-legacy-template-cleaning` 等）按各自 tasks 继续

### 阶段 7 真机结果（2026-11-18 复测完成）

- 前提：`GISOP_BRIDGE_HOST=1`（已写入 `~/.codemaker/mcps.json` 的引擎条目 env，备份 `mcps.json.bak-2026-11-17T14-15-12-510Z`）。不开这个开关，宿主每次调用换 supervisor → 新桥等不到插件回连 → `V2_BRIDGE_DOWN`，与代码无关
- 旧稿清洗 `roleAnnotation=none`：pack 由库页 `206:49735` 的三个发布 key（top `e2112768…`、chapter `ad871654…`、cluster `a5231020…`）+ `~/.game-interaction-sop/templates/燕云旧稿清洗20261116.geometry.json` 组装，存 `.interaction-sop/template.旧稿清洗.json`。不带 `@角色` 的 md 渲染 `ok:true`（root `194:2941`）→ 同步 `changes: []` / `conflicts: []`
- 官方 1.14：root `194:803` → 同步 `changes: []` / `conflicts: []`
- 燕云（`.interaction-sop/template.json`，2026-11-18 补测）：root `200:3933` 渲染 `ok:true`（职能解析到 3 个变体 GUI/程序/拼接）→ 同步 `changes: []` / `conflicts: []`（`状态说明` 按 foreign preserved）
- 环境坑：跨文件 `importComponentByKeyAsync` 会整段卡住（连昨天导入过的旧稿 key 也卡），表现为渲染/`audit_template_pack(deep)` 超时且画布无残留；库文件内部导入 0–3ms。重新发布/等待库同步后恢复，与本仓库代码无关
- 蛋仔：2026-11-17 首次复测报 `V2_TEMPLATE_STRUCTURE_INVALID`（正文分两个宿主：`Frame 808` × 6 + `Group 427319363` × 4）。已修 —— 渲染端在不需要克隆、无内联图/职能条目时就地顺序填；`figure=none` 时 parts 层先摘 `配图：` 条目；编译端新增 `bulletHostGap` 提前记账。2026-11-18 复测 root `195:3385` 渲染 `ok:true` + 同步 `changes: []` / `conflicts: []`
- 两次真机都是同一 worker（`63308` / `3944`），`pluginConnected: true`
- `.interaction-sop/template.json` 已还原为燕云 pack

### 阶段 7 已做什么（2026-11-17）

- 全量：`tsc` 通过，90 文件 / 795 测试（起点 88 / 744）
- 沙盒：`npm run sandbox:newuser` 与基线 `20261112-144031` 断言逐条相同（27/27），报告 `docs/pilot/reports/20261117-165621.{md,json}`
- CHANGELOG 的阶段 7 条目只记了回归与沙盒，**没有**写真机结论

### 阶段 6 已做什么（2026-11-17）

- 新增 `tests/v2/capability-matrix.spec.ts`：44 条遍历用例 + 2 条覆盖清单用例。三面口径：
  - `parse`：`overview` / `roleAnnotation` 的契约松紧 ⟺ `parseV2` 实际行为
  - `render`：`EXPECTED_RENDER` 写死「枚举名 → 渲染规则」映射；再断言规则 ⟺ 契约文案 / 禁写清单 / 最小骨架（如 `roleBlocks === 'insert'` ⟺ 骨架里有 `@GUI`）
  - `text`：每段契约文案逐字出现在 `buildMdContract` 输出
- `REQUIRED_COVERAGE` 是唯一需要人工维护的清单：枚举与清单双向比对，新增取值漏登记即失败；`coverageIssues` 有「假取值」自证用例。
- 类型闸门实测：`CAPABILITY_VALUES` 单加值 → `tsc` 报 `TS2741`（`capability-contract.ts` 缺该键）；补表即通过。

### 阶段 5 已做什么（2026-11-17）

- `capability-contract.ts` 新增 `capabilityContractMismatches(caps, observed)` / `checkCapabilityContract(pack, observed)`：比对三条不变式 —— 总览槽位 ⟺ 解析是否要求总览；`roleBlocks` ⟺ 角色行可选/忽略；丢弃或拒绝 ⟺ 契约里有禁写条目；另检查 7 段契约文案非空。
- `render.ts` 在 `parseV2` 之后 `unshift` 自检告警（解析失败路径也带出）；`audit_template_pack` 把自检并进 `warnings`。
- 修表值矛盾：`hiddenPool.absent` → `delete`（对齐 spec `template-render`「不存在池子」与实现），`resetHiddenPool` 改读表，行为不变。
- 新增 `tests/v2/capability-selfcheck.spec.ts`：用旧路径产物当部件源，验证「正常 pack 零告警」「表上抹掉一段契约文案后只警告、渲染仍 `ok:true`」。

### 阶段 4 已做什么（2026-11-17）

消费点全部改读 `ruleOf/ruleFor(...).render.*`，零行为变化；签名与告警文案保留原值（`badgeSlot = ${badges}` 不变）：

| 文件 | 切了哪些判定 |
|---|---|
| `v2/render/parts/index.ts` | `bubbleCount`（badgeCount）、冲突校验（overviewSlots/subgroup）、`fillTop` 两处（overviewSlots）、配图丢弃（figureSlots）、职能载体与行内后缀（roleBlocks）、分组前缀（subgroup）、隐藏池（hiddenPool） |
| `v2/render/parts/geometry.ts` | `placeBadges` 是否摆放（badgeCount）、`readBadges` 数量自检口径（badgeCount） |
| `v2/compile/normalize-slots.ts` | 分组槽缺口（subgroup）、配图槽丢弃（figureSlots） |
| `v2/compile/slim-parts.ts` | 顶部残留清理（overviewSlots）、簇媒体清理（figureSlots） |
| `v2/compile/index.ts` | 干跑 run 预检（subgroup） |
| `v2/reconcile/index.ts` | `inlineRoles`（roleBlocks === 'suffix'） |

**4.6 还剩三项未切（表里没有对应字段，保留原写法并已加注释）**：

- `numberBadge = none` 删簇编号 —— 表只有 `contract` 段，没有 render 段
- `readBadges` 的 `badgeSlot === 'none'` 早退 —— `manual` 仍要照读画布（设计师手工摆的标号），`badgeCount` 把 manual/none 合并了
- `findFigure` 的 `figure === 'named-group'` —— 名字探测（找不到就不认）与 first-non-text 是两条算法，`figureSlots` 只有 consume/drop

补这三项前要先改 design + delta spec（扩 `RenderRule` 字段），不要直接在消费点写回枚举分支后又忘了表。阶段 6 的遍历测试未覆盖这三项（只覆盖表内可表达的判定）。

### 已完成（新对话不要重做）

- **阶段 1**：新增 `packages/figma-mcp-server/src/v2/capability-contract.ts` —— 8 项能力 × 全取值，每项 `parse` / `contract` / `render` 三段规则；表按枚举穷尽（`Record<CapabilityKey, Record<ValueOf<K>, Rule>>`），加值不补表即 `tsc` 报错。6 条 characterization 测试。88 文件 / 743 测试。
- **阶段 2**：`render.ts` 的 parse 开关改 `parseOptsFor(packCaps ?? DEFAULT_CAPABILITIES)`；修复 `roleAnnotation = none` 强制 `@角色` 的漏判（现在可选，写了给 `V2_W_ROLE_LINE_IGNORED` 软警告）。88 / 744。
- **阶段 3**：`md-contract.ts` 的 8 段文案 + 禁写清单改读 `contract.*`；最小骨架判定改读 `render.overviewSlots / roleBlocks`。文本逐字节未变。88 / 744。
- **阶段 4**：渲染/编译/对账切表（见上表），零行为变化，88 / 744。
- **阶段 5**：`checkCapabilityContract` 上线并接入 `render.ts` + `audit_template_pack`；修 `hiddenPool.absent` 表值并让 `resetHiddenPool` 读表；新增 5 条自检用例。89 / 749。
- **阶段 6**：`capability-matrix.spec` 表驱动 44 条 + 覆盖清单 2 条；「枚举加值不补表」的 `tsc` 闸门实测过。90 / 795。
- **阶段 7（部分）**：全量 90 / 795 全绿；`sandbox:newuser` 与基线 `20261112-144031` 断言逐条相同；真机旧稿清洗（`roleAnnotation=none`，不写 `@角色`）与官方 1.14 均渲染 + 同步零变更；蛋仔撞既有结构缺陷。归档未做。

### 另一条线：旧稿清洗（`add-legacy-template-cleaning`）

- 清洗副本 `205:42223`（源 `173:15935` 未动，生成区 `204:32206` 于 `_staging` `3:10`）
- 编译产出：top `207:49788` / chapter `207:49798` / cluster `207:49809`（用户已人工发布；库页 `206:49735`），`Tag` 收编为 `Number`
- 全链已过：verify（`write:false`，gaps 空）→ pack deep 3/3 ok → 渲染 `191:289`（沙盒 `159:2927`，2 章 3 簇）→ 同步两次 `changes/conflicts` 均空 → 改单条只 `02/1/#1`
- 回执与坑：`docs/pilot/reports/legacy-clean-receipt-20261116.md`（第 6 节编译坑、第 7 节全链结果、第 8 节环境注记）＋ `legacy-template-identification-20261116.md`
- 遗留优先级：① 契约矛盾（已由阶段 2 修）② 旧稿→四部件显式拆分 + 头部 5 槽新建 + 编号从实例取 ③ 标号容器按旧稿生成（现借燕云 `188:38122`，标号落主图区）④ 章节外层留白 / 无结尾块 ⑤ 7.x 回归与文档

### 必读

1. 本节 + 下方 2026-11-16 生命周期诊断（结论仍有效，别再重复排查）
2. `openspec/specs/capability-contract/spec.md`（表的正式规范）＋ `openspec/changes/archive/2026-11-18-unify-capability-contract/`（迁移过程：D1–D6、tasks 1–7 全勾、4.6 是表缺字段的遗留清单）
3. `openspec/changes/add-legacy-template-cleaning/` 与两份 `docs/pilot/reports/legacy-*.md`
4. `packages/figma-mcp-server/src/v2/capability-contract.ts`（表本身，就是规格）

### 环境事实（省时间）

- node/npm 用绝对路径；`vitest` 必须 `--no-file-parallelism`（见 AGENTS.md）
- **宿主会周期性整轮重启 MCP**（2026-11-16 至少 6 次）。冷启动窗口里首次 Figma 调用会报 `Cannot connect`，先 `figma_get_status(probe:true)` 确认桥通再重试；`figma_execute` 报错**不代表脚本没执行**（可能执行了一半），重试前先读回状态
- 截图要求**目标文件在前台**：先 `figma_navigate(url, lock:true)`，否则报 `Unable to establish connection after 10 seconds`（不是桥断）
- 运行中的 worker **不会**自动加载新 `dist`（多次实测）；要验证新代码必须请用户重启 MCP
- 资产：库 `jQf7zj33pzOGsGKO4d73OO`；沙盒 `0eoR7aPlpzIva8IdWATWkL` / page `159:2927`；清洗生成区 `204:32206`；清洗库页 `206:49735`
- `.interaction-sop/template.json` 当前是**燕云 pack**（备份 `template.燕云.json`）；渲染别的项目要临时替换并**还原**

### 不要做

- 不要 `git push --force` / 改 remote / 提交 `dist`、`node_modules`
- 不要自行杀进程、开新 worker 抢 9223、改 MCP 配置或凭据
- 不要把「能力取值判定」写回消费点；不要用 `default` 兜底绕过穷尽检查
- 没跑全量串行测试前不要声明完成

### 历史：2026-11-16 生命周期诊断（结论仍有效，勿重复排查）

#### 2026-11-16 生命周期诊断结论（只读复核版，已推翻上一轮的因果判断）

- **确认的事实**
  - 整个服务被替换（不只是 worker）：supervisor 56408 由 Code.exe 36616 于 10:54:05 拉起，worker 31560 10:54:06，`supervisor.lock` startedAt `02:54:06.328Z`；旧对 56344/48852 已不存在。
  - 不是本地动作触发：10:52:54.192（最后一次成功 execute 0.012s）到 10:54:14.763 之间没有任何 terminal/edit 调用；`dist/server/*.js` 仍是 11-14 20:53，排除 supervisor 的 fs.watch 换 worker；Windows Application/System 日志无崩溃、无休眠事件。
  - **dispatch 不等就绪**：新 bridge 子进程 10:54:07、figma-console 10:54:09，四个 import 10:54:09.9 就派发；两插件 `connectedAt` 都是 `02:54:13.578Z/13.598Z`。启动就绪只有一次 `healthCheck('return 1')`（5s），失败仅写 stderr。
  - 两次 verify 的错误都是 `figma_execute failed: Cannot connect to Figma Desktop.`，带我们自己的 `[importComponentByKey key=… file=0eoR…]` 前缀、**没有插件侧 `stage=` 标记**；verify#1 文本里是 56344/48852，verify#2 文本里是 31560/56408。
  - 插件在 verify#1 之前就已在连（`connectedAt` 1794795369830 ≈ 02:15:53Z，由 10:47:00 的 `figma_list_open_files` 反算），不是「当时没开插件」。
  - figma-console-mcp **1.46.0** 语义（读 npx 缓存 dist）：`getDesktopConnector()` 在 `isClientConnected()` 为 false 时**立即抛错**；`isClientConnected()` 还要求 `lastPongAt < 90s`；心跳 30s，错过 pong 会被 terminate。所以 `Cannot connect` = 按该规则没有活客户端，属于**快路径，不是等待**。
  - 2026-11-16 14:20 现场复探：`figma_get_status(probe:true)` 8ms，绑定 `0eoR7aPlpzIva8IdWATWkL` 的只读 execute 约 2ms。桥现在是好的。
  - 环境漂移：插件 `pluginVersion=1.39.0`，`bundledPluginVersion=1.41.5`，`pluginUpdateAvailable=true`。
- **未证实（不要当结论写）**
  - supervisor 为何在 10:54:05 退出。宿主没有 MCP 生命周期日志（`BrainMaker Cowork.log` 无相关行，`mcp-proxy.log` 停在 11-13），所以「宿主 60s 请求超时 → self-heal」只是 59.8s 偏移推出来的**假设**。
  - 该假设无法解释 verify#1：它也花了 64.166s，却由旧 worker 应答（错误文本 56344/48852），且旧引擎在 10:49:32.418Z 仍活着（探活 0.029s 刷新了 checkedAt）。
  - 两次 verify 内部那 ~64s 到底花在哪。既然 figma-console 的 no-client 是快路径，「4 × ~16s」说不通；当前无 per-dispatch 时间戳、无 figma-console 文件日志，无法拆分。
- **已推翻**
  - 「每部件 ~16s 是 figma-console 等回连」——错，无客户端时它立即抛错。
  - 「插件在 import 期间沉默」——只能说 figma-console 判定没有活客户端；「插件忙 / socket 陈旧 / 被心跳 terminate」三者当前证据分不开。

#### 历史：2026-11-16 当时的进展与下一步（已被上方 2026-11-17 交接取代，仅作证据索引）

- **观测已落地（8.22，D9）**：import 冒烟逐部件记 `{part, key, startedAt, elapsedMs, errorKind}` 并进错误 `details`；`errorKind` 分 `no-client`/`no-reply`/`busy`/`not-published`/`other`；桥级失败短路并列未尝试部件；失败信息附只读桥快照；`phase=verify` 前有 `verify.bridge` 有界探活（`return 1`，5s）；worker 启动追加 `~/.game-interaction-sop/worker-lifecycle.log`。tsc + 全量串行 87 文件 / 734 测试通过。未操作 Figma。
- **真机已通过（8.23）**：重启 MCP 后新构建生效（supervisor 32572 / worker 19624，`worker-lifecycle.log` 首条即 boot `probe failed`，插件 10–20s 后重连）。两文件重开插件后一次 `phase=verify`（`write:false`）全过：四原子真实 import、geometry、spacing，gaps/diffs 空，宿主 cost **3.72s**。插件上报版本仍是 1.39.0（磁盘 code.js 已是 1.41.5，Figma 侧加载缓存），另查。
- **pack / 渲染 / 同步已留证（8.9e 部分）**：pack 在 `f:\vibecoding\game-interaction-sop\.interaction-sop\template.json`（origin=cwd，deep 4 key ok，roleBlock 三角色）；渲染 root `182:625`（2 章 3 簇、图 1 + 占位 1）；同步两次 `changes: []`；改单条正文只 1 处 update。
- **职能行问题已闭环（8.24–8.26）**：新建 `187:2759` 视觉只留标注角色（01/1 只 GUI、01/2 无、02/1 程序+拼接）；同步两次均 `changes: []` 且 `conflicts: []`；改单条正文只 1 处 update、冲突 0；两章 状态说明按 foreign 保留。修复点在 `render/parts/index.ts` 的 `syncRoleCarriers`（D10）+ `reconcile/plan.ts`（parts 且 md 无职能子弹时把 role 条目剔出序列）。
- **根因改造 `unify-capability-contract`（已归档 2026-11-18）**：8 项能力原先在 10 个文件、约 36 处 `=== 'x'` 分支各自解释，导致「契约这么写、引擎不接受」（`roleAnnotation=none` 撞上强制 `@角色`）。改造后：单表 `capability-contract.ts` + 穷尽类型 + 表驱动一致性测试 + pack 加载自检（`V2_W_CAPABILITY_CONTRACT_MISMATCH`）。规范见 `openspec/specs/capability-contract/spec.md`。
- **旧稿清洗路径已首次跑通（`add-legacy-template-cleaning` 6.x）**：清洗副本 `205:42223` → 编译出 top `207:49788` / chapter `207:49798` / cluster `207:49809`（最小 top + 章节结构对齐 + 借用燕云气泡 `188:38122`）→ 人工发布 → `verify(write:false)` 通过 → pack deep 3/3 ok → 渲染 `191:289` 2 章 3 簇 → 同步两次 `changes/conflicts` 均空 → 改单条只 `02/1/#1`。回执 `docs/pilot/reports/legacy-clean-receipt-20261116.md`。
- **下一步（仍未做的坑，按优先级）**：① 契约矛盾：`mdContract` 说「不写 @职能」但解析器要求每簇 `@角色`（`V2_C2_ROLE_LINE_MISSING`）；② 旧稿→四部件显式拆分 + 头部 5 槽新建 + 编号从实例里取；③ 标号容器按旧稿生成（当前借燕云导致标号落主图区）；④ 章节外层留白与结尾块；⑤ 7.x 回归与文档。以上都属「后续统一优化」，不改今天的验收结论。
- 另：宿主在空闲后会整轮重启 MCP（今日多次：10:54 / 14:50 / 16:32 / 16:49 / 16:54 / 16:55），冷启动窗口内首次 Figma 调用会被 `V2_BRIDGE_DOWN` 挡住；lifecycle 文件已记录每次启动，重试前先 `figma_get_status(probe:true)` 确认桥通即可。
- 另：期间宿主又整轮替换过 MCP（32572→55500），冷启动时渲染被新 `V2_BRIDGE_DOWN` 预检挡住、未误报四键；两次启动均在 lifecycle 文件里。readPaints 修复已在该次 verify 的 geometry 阶段真实走到；不扩全局重试、不延长超时、不加 worker、不动配置/凭据。

#### 资产与输入（先现场确认仍在）

| 项 | 位置 |
|---|---|
| 库 fileKey | `jQf7zj33pzOGsGKO4d73OO` |
| 项目Page「燕云」 | `188:38085`；后续library.pageId/partsPageId都用它，不用_staging |
| 当前隔离Section / 预览 | `185:6265` / `185:6266` |
| staged top / chapter / cluster / footer | `185:6268` / `185:6291` / `185:6499` / `185:6532` |
| 已发布四组件 top / chapter / cluster / footer | `188:38114` / `188:38135` / `188:38152` / `188:38156` |
| 职能set；程序 / GUI / 拼接 | `185:37833`；`185:37824` / `185:37827` / `185:37830` |
| sectionSourceId / badgeSourceId | `185:6291` / `185:37811`（气泡容器） |
| 沙盒fileKey | `0eoR7aPlpzIva8IdWATWkL` |
| 沙盒专页 / 旧四导入证据Section | `159:2927` / `159:2928`，保护原证据，不改其他Page |
| 旧原稿与正规模板 | 库_staging `173:15842` / `176:48625`，不修改 |

keys以回执和现场已发布组件读取为准，不凭记忆重抄。verify显式能力：overview=none、clusterGroups=none、badgeSlot=container、numberBadge=text、roleAnnotation=component-variant、figure=named-group、hiddenPool=ignore、column=right；docBackground `#e0e0e0`；verifyFileKey=沙盒。**CCS=拼接（用户确认，仅项目映射）**。职能运行期组件为规范变体、直接子级标签TEXT「文本」+正文TEXT「正文」，不要倒退用纯标签组件。

#### 已完成的修复与边界

- 嵌套完整章节识别/外壳保留、ABSOLUTE父级约束、状态误命名Text：已有真机验证。
- 嵌套正文/职能/配图顺序、打标与同步规划：已补代码和测试，尚未真实整篇渲染及applyOps验收。
- 编译排列只限本轮新资产：已有真机既有Section坐标尺寸零变化证据。
- 桥状态缓存失真：已修且有真机更新true证据；不是两套client分离，不用旧false反复归因。
- readPaints直接查询活实例后代ID挂起：已现场复现，根实例遍历替代路径成功，已修后端；**完整verify尚未越过smoke，不能说修复已全链路通过**。
- 最近实际全量基线 **87文件/725测试通过、tsc通过**；最新两轮只更新回执/交接，没有重跑测试。版本沿用engine0.4.11/skill2.5.1。未commit/push；工作区多轮改动需保留，不重置。
- 用户多次重启未解决全链路，下一会话先分析根因，不再重复“请重启再试”。MCP如暂不可发现，应区分会话工具接入与Bridge连接，不能混为一谈。REST凭据曾过期，未证实与插件import超时相关，勿输出或改密钥。

以下为逐轮历史证据，最新状态以上述指南和2026-11-16快照为准。


### 2026-11-16 接续一次有界 verify：smoke 失败，失败现场 worker 已换，随后被动连接恢复

- 最新结果：JSON `postReadPaintsReloadAcceptance.latestBoundedVerify`；旧字段留作历史。先读最新 JSON/本快照，再只读显式库文件核对四原子 keys，全部匹配。requirements 前读仍为 worker56344/supervisor48852、bridge=true/3ms，checkedAt02:49:32.418Z；这是历史缓存，不是本轮新内部 roundtrip。库 proxy execute 本轮成功。
- **本轮 verify 恰好一次**，完整原输入、四实时keys、caps、source185:6266/librarypage188:38085/section185:6291/badge185:37811、沙盒verifyFileKey、write=false。原始 `V2_COMPILE_VERIFY_UNAVAILABLE` / `[verify.smoke]`，四 key 均为绑定沙盒的 `[importComponentByKey key=… file=0eoR7aPlpzIva8IdWATWkL] figma_execute failed: Cannot connect to Figma Desktop.`。错误内 worker **31560/supervisor56408**，不同于前读；无 import/create/actualFile 成功阶段返回。四错误来自一次verify聚合，非调用者循环。
- 失败后立即只读requirements：checkedAt **2026-11-16T02:54:09.872Z**、bridge=false、worker31560/supervisor56408、9223/fallback=false。随后仅一次 `status(probe:false)`：两文件已连接，沙盒connectedAt **02:54:13.578Z**、库 **02:54:13.598Z**，均晚于失败快照约3.7秒。未新发roundtrip/import/verify。证据支持新worker烟测dispatch时无插件会话、稍后连接出现；**worker为何更换未知**，不能断言具体宿主生命周期根因，亦不能用后续连接覆盖失败现场。没有逐dispatch时间戳/socket trace。
- **geometry/readPaints/spacing 均未到**；根实例遍历修复仍未完整真机验收，725 tests仅历史。pack未生成；render/sync/局部更新未跑，newSection/root/packPath均null。未截图；没有调用者沙盒场景写入，159:2927/159:2928不动；本轮未重测其bounds，不能声称前后几何复核通过。
- 仅更新既有JSON与本快照，无代码/测试/发布/原稿/配置凭据/进程操作/重启/新增worker/commit/push。一次有界verify及精确stage结束条件已满足，**主代理不要重复任何Figma调用**。不因随后被动恢复追加verify，不请求重启；后续另轮需稳定同worker dispatch证据，不能自动循环。

### 2026-11-16 readPaints 加载后验收：一次 verify 停在 smoke，随后同 worker 内部只读成功

- 先读 AGENTS/本快照/JSON readPaintsFocusedFix；schema 后只 list 一次，两文件均在线。显式库读取八个组件/set 节点，四原子与三职能 keys 全匹配既有回执。沙盒专页159:2927已选中并锁定目标；保留159:2928四导入证据，调用前后页面子级、Section bounds及四实例ID/位置/尺寸完全一致。
- 截图本次成功：159:2928 运行时 PNG，6200×5857，scale0.2529032258，78418bytes；图像随调用返回，无本地路径。仅旧四导入证据截图，不是新文档视觉通过。
- **verify仅一次**，原输入/显式caps/#e0e0e0/沙盒verifyFileKey/write=false。返回 `V2_COMPILE_VERIFY_UNAVAILABLE`、`[verify.smoke]`；四原子各报绑定沙盒的 `[importComponentByKey key=… file=0eoR7aPlpzIva8IdWATWkL] figma_execute failed: Cannot connect to Figma Desktop.`，worker56344/supervisor48852。四错由一次verify聚合，未调用三职能import。**geometry/readPaints/spacing均未到；不能声称readPaints修复已真机验收，也不是上轮geometry错误复发。**
- 失败后仅一次有界内部只读probe：沙盒159:2927/maxNodes2返回真实页名及截断扫描（non-conformant不用于判模板）。随后requirements同worker56344记录bridge=true、3ms、checkedAt2026-11-16T02:49:32.418Z、9223/fallback=false。故不能断言持续内部断连、分离client、端口争抢、旧缓存或凭据根因；失败瞬间dispatch连接状态仍未知。没有重复verify/import/旧节点诊断，不按工具错误内泛化提示再次重启。
- 无新Section/root/pack/样例；真实render/两次sync/局部更新未执行。无场景半成品需清理。仅更新既有JSON `postReadPaintsReloadAcceptance` 与本快照；未改代码/测试/发布/原稿/配置凭据/进程/worker/commit/push，725 tests仅历史基线。
- 最少下一步：沿用已有成功内部roundtrip的同worker，不再加载/重启。下一次有界验收按已核验keys执行verify一次；若smoke再现，留失败瞬间dispatch/连接证据，不循环import。geometry/readPaints/spacing通过后才持久化真pack并显式选用，再在专页新命名Section真实渲染。职能导入根因仍未知。

### 2026-11-13 readPaints focused：活实例 ID 查询挂起已复现，最小行为修复完成

- 本轮先读 AGENTS/HANDOFF/JSON；显式库定向，两文件在线。截图库 Page 后创建临时命名 Section `195:38281`（x0/y20517）和章节实例 `195:38282`，源组件只读。**未查旧194节点、未重复 verify/三职能 import**。
- 同一活后代 `I195:38282;188:38121`：原 readPaints 脚本精确复现 `Unable to establish connection to Figma after 10 seconds`；getNode-only 5000ms 超时。根实例查询/树内定位同 ID 成功，fills Array、mixed=false、SOLID .9599999785，stroke .75，JSON copy 成功。用运行时 child.id 再查，1500ms Promise.race 得 timedOut=true。根查询+树内精确匹配+hex 成功返回 #F5F5F5/#BFBFBF；actualFile 全程库。证据已定位到实例后代 getNodeByIdAsync pending，早于 paints/return，不是 mixed/structuredClone/JSON 或错误 file target；readPaints 无网络 API。**Figma 内部为何挂起仍未知，不把兼容修复说成修好了 Figma 内核。**
- 先补 sharing D8/delta/正式 spec；最小只改 readPaints：实例后代解析根 ID，异步查根 + 子树按完整 ID 匹配，20000 节点预算，超限明确报错；普通 ID/缺失/hex 契约不变，无重试/网络/写入。未扩到全局 API 查询。
- 新增4测试，执行真实生成脚本并令实例后代直查永久 pending；覆盖嵌套精确匹配、mixed/隐藏/非SOLID、普通/缺失、预算内最后节点/超预算和文件原错上下文。tsc 通过，全量串行 **87/87 文件、725/725 测试（33.79s）**。dist 已构建，真机替代路径成功；**新 backend 完整调用与全局 verify 尚未验收**，运行中进程未证明热加载，正式验收前需加载新构建，不是重启治疗。
- 临时 Section 截图后，在最后诊断脚本 finally remove，返回 sectionRemoved=true；随后页面树确认 probe 名与两ID残留均空。一次合并查询已删普通 ID 的cleanup核查10000ms超时，后改页面树核查成功，不能拿已删ID重试。沙盒159:2928无调用/写入，原证据不动。未发布/改原稿/配置凭据/杀进程/开worker/版本/commit/push。新详情 JSON `readPaintsFocusedFix`。

### 2026-11-13 重启后新诊断实测：一次 verify，精确阻塞 geometry.readPaints

- 已接受主代理现场 status(probe:true) 3ms、双文件在线事实，没有重复连接排查。激活 schema 后只读沙盒 Page `159:2927` / Section `159:2928`；原四实例完整。截图尝试一次失败，原文 `Unable to establish connection to Figma after 10 seconds. Please check your internet connection.`；截图工具无 fileKey，不能据此判定显式绑定文件断连，未保存图片。
- **verify 仅一次**，使用既有四 key/caps/staged/source 输入、verifyFileKey=沙盒、write=false。新诊断已现场生效，原错完整保存在 JSON `liveStageDiagnosticVerify.verify.error`：`[verify.geometry library=jQf7zj33pzOGsGKO4d73OO chapterKey=60b71f757f34be862d57da26350911d5cb14c434] [readPaints nodes=I194:38266;188:38121 file=jQf7zj33pzOGsGKO4d73OO] figma_execute failed: Error: Unable to establish connection to Figma after 10 seconds. Please check your internet connection.`，code=INTERNAL_ERROR。
- 调用链证据：四原子 smoke 已越过 → 库章节临时实例 `194:38266` 创建/读取及 subtree scan → `geometry.ts:187` 对主图实例子节点 `I194:38266;188:38121` 调 readPaints → 错误 → finally 删除。spacing 未到；三个职能 key 未消费/未重试。这不是 smoke 导入失败，也不能再笼统报桥断连或凭据根因。
- 针对性只读：首次合读临时实例/子节点/本地主图/章节 5s 超时，无逐节点结果，不能指认某个 ID（临时实例已被 finally 删除，亦非原现场复现）。随后独立读取本地主图 `188:38121` RECTANGLE 与章节 `188:38135` 成功，主图 SOLID #F5F5F5，四 key 现场匹配。库 Page 无 `__geometry_probe__` 残留。沙盒调用前后 Page 子级、Section bounds、四实例 ID/位置/尺寸零变化。
- **未知仍保留**：readPaints 当前只有外层上下文，无脚本内部阶段；尚不能区分 dispatch、活实例 descendant 的 getNodeByIdAsync、paint 返回/序列化。没有证据支持最小行为修复；本轮未冒险改代码。真实 pack/render/sync 未执行，新 Page/root/pack 均无。仅更新既有 JSON/HANDOFF；未跑 tsc/tests（721 是前轮基线），未发布/改配置凭据/杀进程/commit/push。verify 自身库临时实例写入已由引擎清理，无额外手动库写入。
- 最少下一步：不重启、不循环 verify/import。若继续改诊断，先补 design/spec，再为 readPaints 加内部 dispatch/getNode/paint/return 与 actualFile 证据，保留原错，测试+tsc；复现原活实例需要库临时写入，应先确认权限，或先设计把几何量测迁到沙盒而源读取仍绑库。截图仍未验收，不能宣称视觉通过。

### 2026-11-13 用户确认重启后的接续：当前会话缺 Figma MCP，未执行 verify

- 已读本快照与既有 JSON 的 `stageDiagnosticPass`。先检索 `figma_list_open_files figma_compile_template`、`+figma_execute` schema，返回仅无关 gcp/Chrome 工具，未发现可调用的 Figma 引擎/代理工具；因此无法 list 连接、读取现场 key、截图或确认新诊断已加载。**工具不可用不等于插件断连**，用户确认重启也不等于本会话已证明加载。
- 本次 verify 调用 **0 次**；没有新的 smoke/geometry/spacing/file/key 原始错误，不能据历史错误判定本次具体阶段。保留沙盒 Page `159:2927` / 证据 Section `159:2928`，无 Figma 操作；root/pack 仍无。历史 721 tests 仅沿用已记录基线，本次未跑测试。
- 未用 `scripts/dev/figma-call.mjs` 绕行：它会启动额外 worker，并循环探活，与本轮不得擅自重启/新增重试边界不符。未改配置/凭据、未杀进程、未 commit/push；仅更新既有 JSON `resumedStageDiagnosticAttempt` 与本快照。
- 最少下一步：将已重启的现有 Figma 引擎 MCP 暴露给当前会话（不是再次重启治疗）。拿到 schema 后只 list 一次两文件；齐全才检查并截图旧证据、现场读 keys、执行一次 verify。失败按新 stage/file/key 定位；成功再 genuine pack 与真实引擎渲染。本次未达到「verify 成功或具体阶段可行动根因」，阻塞在调用工具之前。

### 2026-11-13 deeper focused：verify 可定位诊断已构建，待一次加载

- 以回执 postCacheFixAcceptance 为当前事实：桥缓存修复已真机 true，四原子沙盒 remote import 3–5ms；三个职能独立超时未知，本轮不重试。verify 只循环四原子 keys，不导入职能。`backfill.ts` 聚合所有 smoke 异常为 VERIFY_UNAVAILABLE；历史裸 INTERNAL_ERROR 没有聚合前缀，代码证据更指向 smoke 后的 geometry/spacing，尚不能指定哪次调用。
- 文件绑定已逐层核对：createServer 将 verify 后端绑沙盒；withFileKey 复用同 client，geometry 重新绑库，source 重新绑源（本次同库）。geometry 仍 import chapter → createInstance → serialize → getNodeInfo/祖先链/readPaints/scanSubtree → finally delete；这比四 key 直接导入多了库内实例化与源数据读取，不能混为同一实验。instantiate 旧 catch 把所有错误都标 stale，清理失败旧版静默，均已收窄。
- 本轮只读现场：职能 set `185:37833` 的真实 key `5271f51b070b67b81af49fa017cbb58635dbfff2`，三个变体 keys 与回执一致，variantProperties 为 #程序/#GUI/#拼接，均本地 remote=false（不是未发布证据）。REST 发布详情查询返回 **401 Token has expired**，故发布快照/变体 key 是否匹配仍未知；不是插件导入根因。源/章节/气泡祖先链可读；库 Page 没有 __geometry_probe__ 残留。本轮无 Figma 写入，原四实例证据未动。
- 先补 sharing D7/delta/正式 spec，再增加 verify.smoke/geometry/spacing 前缀；backend 错误附绑定文件与读节点，import/instantiate 含 key 与脚本 import/create/parent/serialize/actualFile；保留 code/原错，不输出 token/脚本。创建后失败删除本轮实例；几何清理失败记 gap。未扩展重试，未发布/改配置/杀进程/改版本/commit/push。
- 新增 7 回归；tsc 通过，最终全量串行 **87/87 文件，721/721 测试通过（33.33s）**。两轮中间失败分别是明确 stale 缺旧重取提示、smoke 文案断言；已保留兼容提示修正，无放宽测试。dist 已更新。
- 构建后只读状态仍 worker `50256` / supervisor `56640`，checkedAt `10:06:14.735Z`，未自动加载新诊断。不在旧快照重复 verify。**最少用户动作：仅重启引擎一次加载新构建，两文件插件保持开着；不是治疗桥断连。** 加载后沙盒截取原 Section `159:2928`，一次 verify 使用原回执输入；报错应含 verify.smoke/geometry/spacing + 实际绑定 file/key。若成功再持久化 genuine pack；若失败按单个 stage 排查，不循环职能导入。REST 发布详情如需继续，另由用户更新过期凭据（本轮不改 mcps）。

### 2026-11-13 17:57 deeper focused：桥状态缓存修复，导入阻塞尚未归因

- 关键纠正：不是已证实的「外部桥正常、内部 backend 断连」。同一 worker 7908 的内部 `figma_probe_template(fileKey=沙盒,nodeId=0:0,maxNodes=2)` 已返回真实 `SOP 校验沙盒` 名称；外部 execute 对库/沙盒亦成功。9223 owner 29376 的父链为 56536→29572→24684→7908→32108；worker.ts 将同一 client 传给 proxy 与 backend，没有证据支持隔离 client/端口争抢/插件版本根因。
- 已证实根因：get_skill_requirements.bridge 只读启动探活缓存，checkedAt 一直是 09:39:44.830Z（早于 status 显示插件 09:39:46 重连）；backend 普通 execute 成功不刷新状态，故内部 probe 成功后仍报 false。verify 的脚本调用 importComponentByKeyAsync；其 “Unable to establish connection to Figma after 10 seconds” 不能证明桥无客户端。实际导入网络/库状态原因仍未知，本轮未重跑 verify/import 或修改 Figma。
- 先补 sharing D6 与 delta/正式 spec，再最小修复：每次成功内部 execute 更新状态；明确 Cannot connect 才置 false；脚本错误保留最近成功证据；兼容无 _mcp 的 success/error 与 MCP isError；healthCheck 必须返回 1，不凭超时猜已连接。外部代理保持原样透传，不添加自动重连/进程处置。
- 新增 7 测试，覆盖缓存恢复、导入错误不误报桥断连、error envelope、isError、空探活、同 client 外部/内部并发双文件与重绑定隔离；旧超时测试改为无证据不推断 true。tsc 通过，全量串行 **87/87 文件、714/714 测试通过（38.96s）**。首轮 713/714 的一项失败是旧超时断言要求凭超时置 true，已按证据契约修正。
- 构建已更新，但现有 7908/32108 读取快照仍旧，未确认自动重载；未杀进程/另起 worker/改 mcps.json/改版本/commit/push。**需用户仅重启引擎一次**，保持两文件插件打开；主代理先分别对两文件做只读内部 probe，再确认 bridge=true 与 checkedAt 更新。随后独立沙盒 verify 一次；若仍导入报错，应查具体组件导入/库网络状态，不再循环重启或把它归因桥断连。发布/render/同步仍未验收。

### 2026-11-13 17:20 排列修复真机验证与发布闸门

- 燕云Page `188:38085` 使用项目名「燕云」重编：top `188:38114`、chapter `188:38135`、cluster `188:38152`、footer `188:38156`。作为下一轮待发布候选，勿误选旧「燕云清洗验证20261113」组件。
- 编译前后既有Section `185:6265` x/y/width/height对比零变化；新四组件排在其下方，无重叠。本次真机证明排列白名单修复生效。
- 编译入口已有可见标号1，回执不再报缺标号/N或顶部四字段；产物保留隐藏标号母版，真实点位/几何仍须verify回填。剩余gaps为大尺寸职能实例跳过收编及能力未实测；实际三实例依赖都指向本库自有程序/GUI/拼接组件，不是未知外部资产。
- 章节截图4694×2183、状态与右列正确。簇透明底截图不可读，已加白底验收预览 `188:38166`（本库实例，不需发布）截图，正文/三职能长文无重叠；配图槽视觉很淡，仍须后续真实资产渲染验证。
- 人工发布清单：四原子组件 `188:38114/188:38135/188:38152/188:38156` + 运行期职能set `185:37833` 下三变体 `185:37824/185:37827/185:37830`；不要全选发布旧实验组件。原稿/staged/预览无需发布。
- 发布后需用户打开独立校验沙盒文件并启动Bridge，才可跨文件verify和渲染；当前未执行发布/import/Markdown渲染/同步，不能认定完整接入成功。

### 2026-11-13 编译排列副作用修复（代码完成，未操作 Figma）

- 已先补 sharing design 与 template-compile 规范，再最小实现：compile 只传本轮 built/adopted/set ID，按 Page 合并去重；后端只排直属 COMPONENT / COMPONENT_SET，空/缺失白名单零写入，嵌套成员不提升祖先。新产物排既有根节点包围区下方；新建收编变体集内部另排并撑开尺寸。没有按名字猜项目，也没有因燕云迁到 `188:38085` 就视为修复。
- 新增 6 回归，实际执行生成插件脚本，比较源稿/旧组件/旧 Section/嵌套资产的 x/y/width/height/parent 快照；同页合并一次、异页分开、空/未知/嵌套 ID 和换行均覆盖，原收编用例增加内部变体坐标断言。tsc 通过；相关 **3/3 文件、33/33 测试**；全量串行 **87/87 文件、707/707 测试通过（37.12s）**，历史基线 701 + 本轮 6。
- 未操作 Figma、未删除用户资产、未 commit/push、未改远端/版本（仍 0.4.11 / 2.5.1）。tsc 已更新 dist，**需重启引擎加载本次修复**。主代理仅做发布前只读审计，不重复代码调查；本轮快照证明来自脚本回归，不等于真机编译/发布/同步验收。

### 2026-11-13 16:52 项目页面结构纠正（用户要求）

- 库按项目独立 Page 管理，燕云产物不应长期放 `_staging`。已创建并切到 Page「燕云」`188:38085`；将完整验证 Section `185:6265` 移入，位置归零，改名「燕云 / 模板接入验证（未发布）」。所有预览、staged、自有职能 set、四编译组件随迁，原节点 ID/组件引用保留。
- 后续燕云编译的 `library.pageId` / `partsPageId` 应使用 `188:38085`，不能继续写 `3:10`。原始参考稿 `燕云正文` 和 `燕云模板` 仍留 `_staging`，与既有项目 staging/项目产物分离口径一致；其他项目未移动。
- 已截图新页全景及预览 `185:6266`：分区无重叠；预览标题→状态→左主图/右正文职能配图→END 顺序正常，卡片/内边距保留，文本可读。这仅证明迁移后结构与预览未损坏，不等于真实引擎 Markdown 渲染/发布/同步验收。

### 2026-11-13 14:20 重建验证区（用户确认旧区已清理，允许重建）

- 旧 178/179/181/183 验证节点已不存在，切勿继续引用。原稿 `173:15842` 与正规模板 `176:48625` 仍在。
- 新 Section `185:6265`（x6600/y26490，22000×14000）；预览 `185:6266`，staged 区 `185:6267`。staged top/chapter/cluster/footer：`185:6268` / `185:6291` / `185:6499` / `185:6532`。
- 新编译四组件 `186:38023` / `186:38039` / `186:38056` / `186:38060`。独立职能 set `185:37833`，程序/GUI/拼接组件 `185:37824` / `185:37827` / `185:37830`，规范变体名职能标记=#角色；标签 TEXT 名文本、正文 TEXT 名正文，二者均直接子级。CCS视觉保留，映射拼接。均未发布，本地key不代表可跨文件import。
- 截图/结构：章节4694×2183，状态未误命名，唯一Text为FRAME；配图GROUP内矩形+提示；统一Noto Sans SC Regular/Bold。已知业务词/邮箱/文本链接清理，IMAGE仅logo与基础操作图标。长职能正文两行可撑高。
- 新发现副作用：compile触发页面根自动排列，移动既有七个根资产；已按调用前快照恢复全部原始位置并核对尺寸。不能宣称过程未触碰源位置。再次同页compile前先修复排列范围，避免重犯。
- 首轮缺标号/N，随后向staged/预览补可见标号1（staged `186:38070`），母版正文改#Number；尚未重编重采bubbleGrid，旧gap不应删。18个大职能实例未被收编，但实际引用本轮自有运行期组件；需发布四原子组件+三个职能组件。
- 下一步：先定位自动排列副作用并最小修复，再决定重编；人工发布后独立沙盒verify、2章3簇图文职能长文渲染、两次同步与单条更新仍未执行。清洗功能自动化尚未交付。

### 2026-11-13 嵌套 none 簇渲染支持（本轮代码完成，真机待验）

- 用户选择保留 Number FRAME + text FRAME，不扁平化样板；章节已真机通过，本轮未改章节编译。先补 sharing design/delta，再改渲染。
- `fillBlockContent` 在正文唯一宿主内复用 appendBulletsInOrder，无图/多正文/职能/多配图均按 IR 顺序；清掉旧正文、旧配图与模板职能标签，承载正文/标题的职能同名容器受保护。多正文宿主明确 V2_TEMPLATE_STRUCTURE_INVALID。扁平与 slot-run 兼容，无 caps none 降级，CCS 不加全局别名。
- 深挖发现第二处同步缺口：parts clusterItems 只记正文/配图，漏职能；scanSubtree 是 BFS，深度不同会错序。现按父子树 DFS 收集，职能实例记录规范 role 与独立正文；规划只对已有职能 item 的 parts 启用职能对账，旧未打标文档保持兼容。嵌套无图也 flush 已标记原图种子，扁平 loose 语义不变。mock instantiateByKey 修为真实 INSTANCE 类型。
- 新增 10 回归：单/多正文、长文、图文交错、图开头、GUI/程序/拼接交错、同名宿主保护、多宿主拒绝、缺变体失败、打标后同稿两次规划零 changes/conflicts + 职能正文修改仅一条更新。tsc 通过；最终全量串行 **87/87 文件、701/701 测试通过（35.42s）**。首次全量 1 项失败为旧 clusterItems 夹具省略 parentId，已兼容无 parentId 视作直接子级后全绿。
- 版本维持引擎 0.4.11 / skill 2.5.1；未操作 Figma、未 commit/push、未改远端。已更新 dist，**需重启引擎加载**。运行期职能组件由主代理另做，须标签 TEXT + 独立正文 TEXT，variantKeys 映射 GUI/程序/拼接；不把纯标签当正文。
- 未完成：发布、独立沙盒跨文件导入、2章3簇长文视觉、真实两次同步及局部更新。自动测试仅证明渲染/打标/规划，未验证实际 applyOps；完整清洗功能、推广试点仍未交付。正文与配图共同宿主之外的跨容器编排不在本轮支持范围。

### 2026-11-13 10:28 职能语义确认

- 用户明确：燕云「CCS」就是规范职能「拼接」。项目标签 `CCS注意 / ccs注意` 映射到 `拼接`，保留源稿视觉名称，不将此项目标签擅自推广为所有项目的全局规则。
- 后续职能样板按 程序 / GUI / 拼接 验证，CCS 不再是待澄清项。仍需补齐职能条目正文载体及嵌套正文消费问题；仅标签变体可收编，不代表职能条目可渲染。

### 2026-11-13 10:15 真机复验：状态槽修复通过，未发布

- 最新 compile 项目名「燕云清洗槽位复验」，四部件 top `183:6194`、chapter `183:6210`、cluster `183:6229`、footer `183:6233`，自有零件集 `183:6252`；均移入隔离 Section `178:56735` 下方，原稿未动。
- renamed 不再包含状态说明；结构实测唯一 `Text` 为 sect 内 FRAME `183:6209`。状态 TEXT 保留「状态说明」，卡片 4694×2183；截图确认标题/状态/主图区域与圆角外壳正常。主图无业务资产且右栏为空是组件母版预期，不是整篇渲染验收。
- 簇保留两条嵌套正文、职能实例，配图已是 GROUP（矩形+占位文案）。职能当前变体仍为「职位=程序注意 / GUI注意 / ccs注意」，不等于引擎规范职能条目组件；CCS 语义未确认，不能擅自映射。
- 仍有明确 gaps：隐藏标号母版存在，但无可见标号/N；顶部缺设计师/需求组/工单/更新时间槽；多项能力沿用输入而非实测。尚未人工发布/跨文件 verify/渲染。下一步先查职能条目的实际组件契约及标号母版消费方式，再补齐可验收部件，不以 written:true 代表完整通过。

### 重启后真机 compile 成功，normalize 状态误改名（历史修复记录）

- 主代理反馈：章节 `181:6124` 为 4694×2183，外壳/标题/状态/舞台/气泡均保留，说明栏为空属组件正常。normalize 却将状态 TEXT `181:6113` 从「状态说明」改为 `Text`；真实右列是 sect 横排内的 `Text` FRAME（1974×1）。
- 根因：normalizeChapter 只在根直接子级找明确 Text，未找到嵌套右列；图区被识别为整个 sect 后，剩余唯一状态 TEXT 被当说明栏。最小修复：结构遍历优先唯一明确 Text 容器（FRAME/GROUP/COMPONENT/INSTANCE），以其父级定位图区；回退候选同样限定容器，绝不选 TEXT。旧直接两列与空右列继续兼容。
- 新增 5 项回归：状态更高/更宽、同名 Text 叶节点、嵌套 FRAME/GROUP 空右列、旧模板唯一空右列、只有状态而无右列明确拒绝。相关 **13/13**；tsc 通过；全量串行 **87/87 文件、691/691 测试通过**（33.25s）。更新 template-compile 规范与 CHANGELOG，版本保持 0.4.11 / 2.5.1。
- 本轮未操作 Figma、未 commit/push、未改远端。tsc 已更新构建产物，仍需再次重启引擎加载本次修复，再由主代理隔离编译验证 renamed 不包含状态、右列仍在 sect 内；不把单测通过当作真机验收。
- 待验证（本轮不扩改）：gaps 称无可用标号/N，但隐藏「标号/母版」确存在，需核对识别口径与能力判定。

### 重启后真机 compile 失败：ABSOLUTE 父布局约束（上轮已修）

- 用户已重启引擎，嵌套章节 compile 报 `INTERNAL_ERROR: [buildParts] figma_execute failed: Error: in set_layoutPositioning: Can only set layoutPositioning = ABSOLUTE if the parent node has layoutMode !== NONE`。顶部 `180:6070`、章节 `180:6071` 已由主代理清理，本轮未操作 Figma。
- 根因：`buildChapterShell` 新路径先把舞台设成 NONE，再将源气泡 clone 重挂舞台；`copyPosition` 无条件重写源 ABSOLUTE，违反目标父布局约束。不是重启未生效；此前 683 全绿源于插件 mock 缺少 layoutPositioning setter，漏检。
- 最小修复只改 copyPosition：仅目标父级启用自动布局时写 layoutPositioning，随后恢复 x/y；自由布局靠坐标定位，不写非法 ABSOLUTE。自动布局下 ABSOLUTE 仍保留，不改变源节点。
- 测试执行实际生成脚本；mock 新增 Figma setter 约束、clone 同级挂载与稳定 children 快照语义。新增 3 项：嵌套/直接两列 ABSOLUTE 气泡、mock 约束自校验。先跑修前 **18 通过 / 2 失败**，同款报错位于 copyPosition → addGraphic；修后 tsc 通过，全量串行 **87/87 文件、686/686 测试通过**（32.88s）。
- 已更新规范与 CHANGELOG；版本仍 0.4.11 / 2.5.1，未 commit/push、未改远端。本次 tsc 已更新构建产物；正在运行的引擎需再次重启加载本次修复（除非确认已启用自动重启且已重载），之后由主代理真机重试并截图验收，单测通过不等于 Figma 验收。

### 章节编译代码修复（上轮，尚未 Figma 验收）

- 已先补 sharing design/delta，再修改 `buildChapterShell`：章根/一层横排中的明确 Text+舞台/主图槽位优先；歧义/不完整报错；旧直接左右列保留尺寸回退，排除 TEXT/标题。
- 完整卡片保留外壳、标题与状态、sect、列宽/内边距/圆角/底色；舞台保留气泡及隐藏母版，仅主图改等尺寸占位，Text 不克隆业务簇。内置 #Name 不重复；外置标题仍进左列。副本统一 Noto Sans SC，原稿只读。版本不升级（0.4.11 / 2.5.1）。
- tsc 通过；相关 compile-backend/compile-parts/compile-slim-parts/chapter-left-column 共 4 文件/41 测试通过。全量串行首次 85/87 文件、678/682 测试通过；reconcile-adopt 1 项、reconcile-scratch-parts 3 项报 V2_PACK_MISMATCH。
- 四项已隔离归因并最小修复：从仓库根运行 Vitest（即使传 `--root packages/figma-mcp-server`）仍以仓库根为 `process.cwd()`，缺包夹具删除 `GISOP_TEMPLATE_PACK` 后命中本地 `.interaction-sop/template.json`，指纹 `921154b0410ea209`；仅关闭 bundled 包不足以隔离 cwd/用户包。同一代码改从包目录运行，两文件 10/10 通过，证明非章节代码回归。两测试文件的缺包分支改为显式 `GISOP_TEMPLATE_PACK=off`，生产校验与 reconcile 代码未改。
- 修复后从仓库根执行 `node node_modules/typescript/bin/tsc -p packages/figma-mcp-server/tsconfig.json` 通过；`node node_modules/vitest/vitest.mjs run --root packages/figma-mcp-server --no-file-parallelism` 全量 **87/87 文件、683/683 测试通过**（34.67s）。本轮未新增测试，仅修夹具；683 为当前工作区实际全量数。Figma 连接、编译视觉与下游仍由主代理实测，不把单测全绿当作 Figma 验收。
- 未操作 Figma、未提交/push。下轮以 chapter `178:56760` 完整卡片（非 sect）与 cluster `178:56969` 编译至新隔离区，保留失败 `179:57123`；验证标题/状态/主图/气泡/右列及 4694 宽，不以 written:true 宣布成功。正规模板另测，之后才发布/跨文件导入/渲染。完整清洗功能与端到端仍未完成。

### 真编译实证（2026-11-12 18:40，失败，不可发布）

- 已从旧稿组件集复制自有职能样式 `179:57062`（保留源的职位变体），副本三枚标签换成指向新组件的实例；恢复气泡容器 `179:57083` 和隐藏标号母版 `179:57084`。CCS 的规范角色映射仍未确定，不能擅自改成其他角色。
- 真编译需 `partsPageId`；补 `3:10` 后调用返回 written:true，但产物不合格。四组件 top `179:57116`、chapter `179:57123`、cluster `179:57142`、footer `179:57146`，收编集 `179:57165`。
- 章节截图是一条 **8828×115** 的横条，丢标题、图区、气泡。根因定位到 `src/server/figmaConsoleBackend.ts:1592`：buildChapterShell 把源直接子节点中最高者当说明列、另一最宽者当图区；本次输入完整卡片直接子节点为标题/状态/sect，算法把 sect 当说明列、状态文本当主图。不能用 written:true 或簇 run checks 通过宣布成功。
- 本轮产物已搬入隔离 Section `178:56735` 下方，Section 名更新为「燕云 / 清洗实证 v2（编译未验收）」；保留失败证据，未发布，未修改原稿。
- 下一步需先调整设计/实现边界：编译应识别有明确槽位的嵌套章节结构，或明确分离完整视觉外壳与编译用的两列骨架，同时保留标题、状态和外壳几何。不能直接再换节点碰运气。簇嵌套正文、配图重复命名及职能渲染也仍待后续验收。

### 目标与边界（用户已确认）

引擎 `0.4.11` / skill `2.5.1`（沿用上次交接，本轮未改代码）。总目标仍是「能推广给其他设计团队」，但必须同时支持两种真实起点：

| 起点 | 必须跑通的路径 |
|---|---|
| 有正规交互模板 | 只读体检 → 确认部件与能力 → 编译 → 人工发布 → 独立沙盒 verify → 渲染验收 |
| 复制旧交互文档当模板 | 识别骨架 → 隔离副本抽取与清洗 → 干净模板体检 → 同一套编译、发布、验证与渲染验收 |

**正式稿转干净模板不是临时绕路，也不能因找到正规模板而取消。** 正规燕云模板可作对照基准，不要求抽取结果逐像素复刻它；正式稿可能包含另一套有效样式。

推广证据：既有安装/渲染与新用户沙盒 8/8 是已有基线；双路径外部模板接入、真人独立试用仍待证明。本轮未重跑基线。

### 本轮实证与纠正（不要重复错误）

- 库文件 `jQf7zj33pzOGsGKO4d73OO`，`_staging` 页 `3:10`；旧燕云正式稿根 `173:15842`。
- AI 已结合局部层级、重复结构与截图自主挑选：顶部 `173:15844`、章节内部 `sect` `173:15940`、章节标题 `173:15936`、说明簇 `173:15972`、结尾 `173:16291`。
- **`cell_comment` 确实是交互说明簇，不是因为名字含 comment 就应排除的评论。** 之前探针选中的隐藏 `活动1` 不适合作章节；不要把两者一概认定为误选。
- 第一次干跑未传能力，默认 `clusterGroups:slot-run`，报「没有 #Title 分组标题」。按当前候选结构显式传 `clusterGroups:none` 后，原始候选也能通过入口检查。其余能力传值仅为当前实验假设，未完成全链路验证；不能把默认能力或 `gaps:[]` 当实测证据。
- 已在原稿右侧建立 Section `燕云 / 抽取验证（未发布）` `176:48948`；副本 staged：top `176:48949`、chapter `176:48972`、chapterTitle `176:49046`、cluster `176:49048`、footer `176:49085`。只复制并改部分槽位名，未真编译、未发布。
- **整体截图验收失败**：标题被放在章节内容下方；只抽内部 sect 丢了浅灰圆角外壳/内边距/状态标题关系；章节残留两张旧图、四个旧簇，下方还重复摆了独立簇；人员、旧需求、旧配图未清洗。现有 Section 只是失败实验素材，不能当干净模板或合格产物。
- 单簇透明底截图黑字难辨；之前仅凭单簇截图宣称外观无问题，证据不足。后续必须整体验收 + 可读底色的局部验收。
- 用户已找到正规燕云模板，但尚未提供本轮可用的链接/根节点；不要把旧正式稿当成正规模板。

### 持续推进实录（2026-11-12 16:27）

- 已发现正规模板：同库同页 `176:48625`（5400×15289），旧稿现在名为 `燕云正文`。正规模板章节 `176:48717`、簇 `176:48724`；局部结构与章节截图已对照，sharing 8.3 完成。
- 已补 proposal 最新范围、design D0 与 engine-mcp-server delta 清洗要求/场景，8.4 完成（尚未执行 OpenSpec validate）。正规模板黄色方编号/1775 宽簇与旧稿红色定位编号/1974 宽嵌套簇是合法风格差异，不能混搭。
- 清洗实证 v2 尝试超时：脚本在逐个加载原字体并修改混合字体正文期间执行 20s 超时。随后只读确认只生成顶部和章节的半成品；已删除本轮 Section `177:56463`，原稿和旧实验区未动。8.6–8.9 不能勾选。
- 字体决策已更新（2026-11-12 16:55，用户确认）：清洗副本统一用引擎通用 `Noto Sans SC`，不必沿用项目字体，也不再先排查/加载原稿的 Noto Sans Symbols。先验证通用字体加载，再在副本归一化后改文案；保留字号/字重层级/颜色，检查换行与布局变化，原稿不改。
- OpenSpec CLI 要用 `npx --package @fission-ai/openspec openspec ...`；裸 `npx openspec` 误命中 npm 的 `openspec@0.0.0`，没有可执行入口。

### 清洗实证 v2（2026-11-12 17:00）

- `Noto Sans SC` Regular/Bold 已单独加载成功；在副本直接设 fontName 后替换文字，避免加载旧混合字体，操作成功。
- 新隔离 Section `178:56735`，整篇预览 `178:56736`，位于 x=26000。部件：top `178:56737`、完整章节外壳 `178:56760`、簇 `178:56969`、footer `178:57021`。原稿未改，旧失败区保留。
- 已替换业务标题/状态/正文、主图、配图；移除人员与联系信息、多余状态/旧簇/隐藏旧标签。保留 logo 与基础操作图标，扫描剩余 IMAGE 仅这三项；已知旧业务词节点名为空。仍需完整链接及非文本元数据审计，不将已知词扫描视为通用清洗证明。
- 章节外壳保持 4694 宽，修正自动布局拉伸为 5400 的问题；整篇和卡片截图确认标题在前、浅灰圆角/内边距保留、正文占位可读。编号重置为 1。配图 GROUP `179:57061` 含矩形与占位文案。
- 为清理项目字体依赖，本轮副本实例已 detach；因此职能标签只剩视觉，**不能宣称 component-variant 能力仍成立**。也尚未保留图上标号母版。干跑显式用 roleAnnotation:none / badgeSlot:none 仅验证入口，不满足最终完整能力验收；下一步恢复自有职能组件及标号载体，不可用 none 降级冒充接入成功。
- 原簇是 Number + 嵌套 text，正文不是直接子节点；仍待真编译/渲染验证，不因截图通过就视为可用。
- `openspec validate sop-sharing-readiness --strict` 已通过；本轮未真编译、未发布、未改引擎代码。手动样板成功不等于 8.10 可重复清洗功能已实现。

### 下一步计划（顺序与完成条件）

1. **收集双样本并只读对照**：取得正规模板位置，保留旧正式稿样本。AI 按命名、层级、重复结构和截图建立部件/样式/槽位映射；只对真实歧义请用户确认，不要求用户先手选一章一簇。
2. **先定义清洗契约再实现**：在现有 sharing change 补齐抽取边界、保留/替换/移除规则、能力依据、歧义与验收场景；如需改引擎，先补设计与规格，不直接编码。工具名称与是否拆成推荐/抽取两个工具尚未决定。
3. **在隔离区修正最小样板**：保留章节外壳、标题/状态标题关系、布局、编号和职能样式；去掉旧图、具体需求、个人信息、审核记录和无关隐藏历史内容，以明确占位替换。保留需要的隐藏样式母版，不盲删全部隐藏节点。独立部件与整篇预览分区，避免重复簇被误认为文档内容；原稿不动。
4. **先视觉验收，再真编译**：整篇与局部截图可读，标题顺序、卡片、留白正确；显式确认能力后干跑，再在确认的目标区真编译。干跑只验入口，不能证明嵌套正文、配图 FRAME 或职能变体能用。失败重试清理本轮半成品，不删除原稿或用户资产。
5. **两条路径分别留证，共用下游**：人工发布后在独立沙盒 verify（不在库内自证）；深审计、模板包和最小 2 章/3 簇渲染，覆盖正文、职能条目、配图与长短内容。连续同步两次应无变更，再改单条正文验证局部更新；记录所有差异，不把不同合法风格强行统一。
6. **固化可重复能力与推广验收**：把手工实证沉淀为可重复的正式稿清洗功能（仅推荐 nodeId 不算完成），补测试、使用说明与回执；回归既有包和新用户沙盒，再找真人独立试用。

**干净模板完成标准**：原稿未变；可复用视觉与完整结构保留；业务数据被占位替换；槽位/能力有依据；歧义可见；真实编译、跨文件导入和渲染通过。推荐候选、改名或干跑通过均不算完成。

### 库存资产（直接能用，别重造）

```bat
:: 新用户沙盒（8 步，可重复；报告落 docs/pilot/reports/）
npm run sandbox:newuser
npm run sandbox:newuser -- --keep            :: 复用代码副本，HOME/TEMP 仍重置
npm run sandbox:newuser -- --path-mode no-node

:: 临时调 Figma（本会话重写了三次的那个脚本，已固化）
npm run figma -- status                      :: 已连的文件
npm run figma -- sel <fileKey>               :: 当前选区
npm run figma -- exec <file.js> [fileKey]    :: 执行 JS
npm run figma -- call <tool> <args.json> [fileKey]
```

`npm run figma` 前先 `node scripts/cleanup-orphan-mcp.mjs --force`，否则引擎抢不到 9223。

### 关键事实（省你两小时）

| 事 | 结论 |
|---|---|
| 端口的坑 | CodeMaker 里**已禁用**的独立 `figma-console` 条目可能仍在跑，占着 9223 → 引擎退 9224 → 插件连的却是旧的 → 一律 `Cannot connect`。删条目 + `cleanup-orphan-mcp.mjs --force` |
| 跨文件 import 卡 30s | 在**渲染目标文件**里 `Assets → Libraries` 关开一次「交互SOP模板库」 |
| `@GUI` 不变彩色 | 只认 `- @GUI：文本` 条目写法；独立一行 `@GUI` 只是普通文字（本次样例就是这种，所以这条链路**没真机验证过**） |
| 构建/测试 | `npx tsc -p tsconfig.json`；`npx vitest run --no-file-parallelism`（并行会撞 Windows 临时文件锁） |
| node/npm 不在 PATH | 一律用绝对路径：`C:\Program Files\nodejs\node.exe`、`node <nodeDir>\node_modules\npm\bin\npm-cli.js`（直接 `spawn npm.cmd` 在 Windows 上抛 `EINVAL`） |
| 版本三处一致 | `package.json` / `src/v2/version.ts` / `packages/skill/manifest.json`（skill 仍 `2.5.1`，引擎 `0.4.11`） |

### 已完成（本轮，按提交）

| 提交 | 内容 |
|---|---|
| `476fc60` | 已知限制落文档（左列 HUG / badgeAnchors / 重试退避）+ 新增 `docs/onboarding.md` + 分享前自查 |
| `2dcef3d` | 蛋仔基线包随仓库分发（key `110:74/86/114/119`）+ verify 采几何修透传（0.4.9） |
| `76d61a8` | 蛋仔包补 `docPadding`/`rootGap`/`footerGap`（60/60/200） |
| `e76f9ef` | 编译期自动采文档级留白 + `roleBlock` 随包分发（0.4.10） |
| `710686c` | 归档 `pack-doc-geometry-and-roleblock` |
| `6fc2ed7` | 新用户沙盒 + `contract` 不再要求 Figma 后端（0.4.11） |
| `95bb15a` | 归档 `add-newuser-sandbox` |
| `dc4d16c` | 记录燕云首轮探针结论 |

### 未完成清单

- **sharing 8.x**：外部模板接入（当前卡点，见上）
- **sharing 6.1–6.3**：找真人独立走一遍（唯一还缺的「真人证据」）
- **sharing 1.3**：在 PATH 无 node 的**另一台机器**上验安装片段（沙盒只验了本机 `no-node` 模式）
- **sharing 4**：LICENSE / THIRD-PARTY-NOTICE —— 用户明确决定跳过（内部使用）
- 沙盒 `--with-figma` 模式写了但没真机跑过

### 工作区与远端

干净，`main` 与 `origin/main` 同步；`git push` 一次推 GitHub + 内网 GitLab 两个仓库。



## 换对话先读（2026-11-11 晚：模板「包外数据」补齐，引擎 0.4.10）

**状态**：引擎 `0.4.10`、skill `2.5.1`。

本轮把「模板里画在部件之外、以前没人记录」的东西补齐；change 已归档到
`openspec/changes/archive/2026-11-12-pack-doc-geometry-and-roleblock/`：

| 项 | 之前 | 现在 |
|---|---|---|
| `docPadding` / `rootGap` / `footerGap` | schema 有字段、compile **一行采集都没有** | `captureDocSpacing` 编译期自动量；量不到写 gaps |
| 观感告警 | 蛋仔型（黑边在文档根）每次渲染误报 `sectionShell` | `docPadding` 非全 0 就不报；蛋仔包 `findings: []` |
| 职能标签 7 个 key | 只在 `~/.game-interaction-sop/template.json` | 进包，解析 **包 > 用户配置**；两套包都带 |
| 书写契约 | 人工落盘，蛋仔那份已丢 | 从包派生，`phase=contract` 随时重建 |
| `placeholder` / `bubbleGrid` | 被当成「缺失待补」 | 明确不采，理由写进契约 |

**遗留真机项**（tasks 6.2 / 6.3）：已补完（2026-11-12）。蛋仔渲染 `ok:true` 根 `142:6379`、
1.14 渲染 `ok:true` 根 `142:8254`，两者均不再出现 `V2_W_PACK_GEOMETRY_DEFAULTED`。
注：样例 md `buzhong.md` 的职能写法是「`@程序 @GUI` 独立行」，不构成 `- @角色：文本`，
所以这一次渲染没有产生职能标签实例——`roleBlock` 的包优先逻辑由单测覆盖，真机未触发。


## 换对话先读（2026-11-11 交接：准备对外分享）

**状态**：引擎 `0.4.8`、skill `2.5.1`。变色龙项目 0.4.7 已验收通过并确认为交付基线
（回执十三节：缺 geometry 四条判据全中、正常态 `CONTRAST_LOW=0`）；0.4.8 只加重试退避。

**本轮的活都在 `openspec/changes/sop-sharing-readiness/`**（proposal / design / tasks），
目标不是加功能，是把「别人装不起来 / 装起来不像」的静默失败逐个变成显式可用。按 tasks 顺序做：

| 序 | 事项 | 依赖 | 状态 |
|---|---|---|---|
| 1 | 安装片段改 node 绝对路径（脚本 + SETUP） | 无 | **已做**，真机待验（tasks 1.3） |
| 2 | 两套基线包重编（官方 1.14 补 4 字段 + 蛋仔新建）+ `captureGeometryFromKeys` 透传 | **Figma 真机** | 蛋仔**已产出**（0.4.9，库内 key 直接生成 + 沙盒渲染验证）；官方 1.14 的 4 个缺值仍待补（2.2） |
| 3 | 已知限制写进文档（左列 HUG / badgeAnchors 手工 / 10s 抖动会自愈）+ `docs/onboarding.md` | 无 | **已做**（2026-11-11） |
| 4 | LICENSE + THIRD-PARTY-NOTICE（vendor 里 figma-console-mcp 1.23.0 是 MIT） | 无 | **用户决定跳过**（内部使用，不做） |
| 5 | 分享前自查（token / 私有 key / 教程与架构图仍是未提交 WIP） | 无 | 5.1 / 5.2 **已做**；5.3（提交 `docs/`）待定 |
| 6 | 找人按接入文档独立走一遍（真正的验收） | 1–5 | 未做 |

**2026-11-11 / 蛋仔基线包（0.4.9）**：

- 根因：`~/.game-interaction-sop/templates/蛋仔派对.json` 丢了（模板包从不进仓库），
  文档静默回落官方 1.14 基线；而「按 key 生成包」这条路采不到章节外框、标号网格也读不到
  （`inside` 误用库文件后端）
- 修：`sectionSourceId` / `badgeSourceId` 透传 + 改用源文件后端 + 缺 id 写 `gaps` +
  verify 不再吞几何 gaps；`smokePackKeys` 独立成函数
- 产出 `assets/packs/蛋仔派对.json`：key `110:74/86/114/119`（4/4 import 通过）、
  底色 `#232429`、章节宽 `2209`、主图 `1200×719`、占位 `#F5F5F5`/`#BFBFBF`、标号母版 `63×63`、
  `docPadding` 左右 60 / `rootGap` 60 / `footerGap` 200；
  `sectionShell` 有意为空（黑边在文档根，左右各 60）
- 三条留白是第一轮渲染后补的：缺省全 0 → 内容贴边、块贴块、结尾前不留白
- 顶部部件已删「需求组」栏（用户决定）；蛋仔项目 md **不写** `需求组` 行，
  写了只出 `V2_W_HEADER_SLOT_MISSING` 软告警。契约未改，其它项目仍必填
- 已知结构差异（**决定不改**）：说明栏顶端跟「章节标题」齐平，原稿是跟「主图」齐平——
  因为章节部件是「左列 = 标题 + 主图」。要改得动部件分层与渲染分栏，两份模板都受影响
- 真机：沙盒 `0eoR7aPlpzIva8IdWATWkL` 渲染 `buzhong.md` → `ok:true`、根 `139:3179`、
  2 章 / 3 簇 / 3 标号、无 `CONTRAST_LOW`；根宽 `2329`（2205 + 左右 60）、块间距 60、结尾前 200
- 环境坑（复现两次）：CodeMaker 里**已禁用**的独立 `figma-console` 条目仍在跑，
  引擎退到 9224 → `Cannot connect`。`node scripts/cleanup-orphan-mcp.mjs --force` 清理后可跑
- 尚未：官方 1.14 的 `placeholder` / `bubbleGrid` / `docPadding` / `footerGap`（tasks 2.2）

**2026-11-11 / 3 + 5 落地明细**：- `template-contract.md` 新增「三·六、章节几何：左列只到「标题 + 主图」高」
- `INSTALL.md` 新增「看起来像 bug、其实是设计」表（左列 HUG / 标号网格 / 10s 抖动）
- `phase4-figma.md`：`badgeAnchors` 未传时**只补表走同步、不动版面**（两处）；`V2_W_RENDER_RETRIED`
  的「上限 2 次」更正为 0.4.8 的「3 次、退避 3s / 9s」
- 新增 `docs/onboarding.md`（四步接入 + 三条限制 + demo 用 `tests/v2/fixtures/buzhong.md` + 卡点分流）
- 清掉 4 处个人路径；`scripts/test-parse-level-system.mjs` 改 argv 入参；
  `assets/packs/README.md` 标注 `default.json` 的 key 属公司内库、团队外需自备

**三条已知限制**（写文档时别漏）：左列只到「标题+主图」高，剩余空白是卡片底色（设计如此）；
`badgeAnchors` 未传时标号走模板网格并告警；偶发 `Unable to establish connection … 10 seconds`
是 figma-console 自身重连预算，0.4.8 起整轮重试 3 次、退避 3s/9s。

**不在本轮**：模板包切换 UX（用户已确认后置）、`suggest_badge_anchors` 草稿工具、
`deep` 的 fingerprint 比对，以及各 change 里零散的真机待验项（见 `openspec/changes/*/tasks.md` 未勾选项）。

## 产品汇报图补充（2026-11-06）

新增 `docs/architecture/leadership.html`，与原有架构海报分开，主图固定 16:9，面向管理者解释使用流程、后台协作和经验复用。术语采用「AI 协作助手 / 规则化内容中枢 / 文档自动生产」，不在主图展示工程标识。附讲解备注、全屏与高清导出，配套预览和 4K 图片。内容依据当前 SOP 阶段文件及渲染、校验、同步实现；保留人工确认、冲突处理和知识维护的能力边界，不涉及功能和版本变更。对应规范：`openspec/specs/leadership-architecture/spec.md`。

## 当前状态快照（2026-11-04 10:57，换对话先读这一节）

**一句话**：回执 E1–E7 / S1–S5 与 0.4.1 验收不通过项（B/P1/P2/P3）**全部关闭并签收**。引擎 `0.4.8`、skill `2.5.1`、`requiredSkillVersion 2.4.0`。

**0.4.8（2026-11-11）**：0.4.7 验收 13.3 的 `[fill.chapter1] … Unable to establish connection … 10 seconds` 连续两次失败——`fill.*` **本来就在重试范围**（判据看整轮 message，阶段前缀不参与），真实原因是「首轮 + 默认 1 次重试」用尽。改：尝试上限 2→3、退避 5s 固定 → 3s/9s 递增。10s 是 figma-console 自身重连预算，不调。回归：`render-call-surface` 新增 2 条（退避 `[3000,9000]`、三次都失败才报错）。**0.4.7 已被验收方确认为交付基线**（回执十三：四条判据全中、正常态 `CONTRAST_LOW=0`）。

**0.4.7（2026-11-11，0.4.6 验收返工）**：0.4.6 背景继承已正确（缺 geometry 时 `#FFFFFF`），但**文字样本取错层** — 审计取章节里第一个 TEXT（标题 `#FFFFFF`），报「文字 #FFFFFF / 背景 #FFFFFF / 1.00:1」，而正文实测 `#EEEEEE`（应约 1.15:1）。修法：只统计正文层（`bodyNames` 默认 `正文/规则`），标题/标号不计入正文条数、单列 `otherLowContrast`；认不出正文层时退回全部文本并标 `basis:'all-text'`；message 附样本层名。顺带：`V2_BRIDGE_DOWN` 附端口持有者（pid + 命令行，`describePortHolders`）。回归 84 files / 661 tests。0.4.6 验收已确认截图告警消失（回执 9.5.2 关闭）。

**0.4.6（2026-11-06，0.4.5 验收返工）**：0.4.5 修完假阳性后**过量跳过** — 审计从章节节点起走，章节上方的根帧（默认白）与章节外框（#161616）不在子树里，章节自身 `fills=[]`，于是「无实心祖先」整章跳过；恰好把 11-04 白底浅字事故屏蔽掉（验收用例 B 第二条判据不可达）。修法：`auditTextContrast` 新增 `inheritedBackground`（章节外框内层 fill → docBackground → #FFFFFF），脚本以它作起始背景，章节内实心底仍优先。顺带：截图 `retryTransient` 3×3s（真机两次 `Unable to establish connection … 10 seconds`）；文档写清 `V2_W_RENDER_RETRIED` = 已自动重试成功无需干预、`V2_W_SCREENSHOT_FAILED` = 画布是好的别重渲染。回归 84 files / 659 tests。

**0.4.5（2026-11-06，验收返工）**：0.4.4 验收打出**假阳性** — 正常配置下 3 章 98 条 `W_TEXT_CONTRAST_LOW`，数据恒为「文字 #FFFFFF / 背景 #FFFFFF / 1.00:1」。根因：`buildContrastAuditScript` 把 TEXT 自己的填充当成背景传下去，`ratio(fill, fill)` 恒等于 1；与 `geometry` 在不在无关，正好解释「缺不缺数值一样」。修法：`nextBg` 只由非 TEXT 节点决定、比值一律用祖先 `bg`、无实心祖先计 skipped；脚本提成可单测的 `buildContrastAuditScript` + 7 条真脚本回归（假 figma 树）。回归 84 files / 657 tests。**待验收**：0.4.5 重跑，正常配置应为 0 条对比度告警，缺 geometry 时应报「`#EEEEEE` / `#FFFFFF` / 约 1.1:1」。遗留：9.5.1 bridge 快照缓存、9.5.2 截图 10s 连接超时（`V2_W_SCREENSHOT_FAILED`，非渲染失败）。

**0.4.4 / skill 2.4.3（2026-11-05）**：`template-pack-baseline-and-audit` 代码线落地 — 六級查找（第 5/6 级为随引擎分发的基线包 `assets/packs/default.json`，官方 1.14）、`V2_TEMPLATE_KEY_STALE`、观感自检（`W_PACK_GEOMETRY_DEFAULTED` / `W_TEXT_CONTRAST_LOW`）、只读工具 `audit_template_pack`。0.4.4 验收：用例 1/3/5/6 通过，用例 2/4 因对比度假阳性阻塞 → 0.4.5 修掉。**仍待办**：两套基线包重编（官方1.14 补 placeholder/bubbleGrid/docPadding/footerGap；蛋仔缺包）+ `captureGeometryFromKeys` 透传 `sectionSourceId` + `deep` 的 fingerprint 比对。

**0.4.3 / skill 2.4.2（2026-11-04，已实施待真机）**：`fail-fast-bridge-liveness` 的 P0 全部落地。现场：变色龙项目渲染恒报 `V2_RENDER_RUNTIME_ERROR / Cannot connect`、`enginePid` 每调都变。日志真相是宿主 60.000s 请求超时 → `self-heal triggered … -32001` → 重启整个 MCP；触发原因是「插件 socket 在、sandbox 假死」。修法：活链判定改为插件回环往返（`pluginConnected` / `lastRoundtripMs`）、渲染探活默认开（`GISOP_PREFLIGHT=0` 才关）、单次 exec 客户端上限 `插件 timeout + 5s` 返回 `V2_BRIDGE_NO_REPLY`、诊断补第三态、返回体带 `bridge` 快照、worker boot 探活不阻塞。回归 80 files / 631 tests 全绿。**待真机**：假死机上确认 20s 内拿到 `V2_BRIDGE_NO_REPLY` 且宿主日志无 `self-heal triggered`。

**验收凭据（M1/M2/M3，enginePid 40712，bridge 9223）**：

| 项 | 观测 |
|---|---|
| B adopt 真跑 | `knfkg9iz` ok:true、无 `SCRATCH_MISMATCH`；5 条 `needs-new-node` + `V2_W_RECONCILE_NO_CREATE`（降级通过）；画布 949→949、标号 18→18、preserved 全在 |
| dryRun 一致性 | `y4yalzov` changes `[]`、conflicts 7 条与真跑逐 path/kind 相同 |
| 幂等 | `lp1aor57` `changes: []`；M2 `72g666bt` → `9nr3vchu` 同 |
| P1 清单 | reconcile 带 `bubbles`：M1 18（4/6/4/4）、M2 9（3/6）、M3 16（6/7/3），40/40 nodeId 画布复核一致 |
| P2 | 旧文案只剩单路径（`V2_TEMPLATE_FILE_UNREACHABLE`）；5 次同步无 `packMissing` |
| P3 | 锚点文案命中「adopt 模式跳过标号重排」；`02/2/#12` 三次同步无二次 `FIGURE_IMAGE_LOST` |

**关键修复记忆点**：`dryRun` 不跑 scratch、真跑才跑 → adopt（无包）时计划过、真跑炸。现在 `planReconcile({canCreate})` 在**计划阶段**判定能不能建节点，不能建就记 `conflicts[kind=needs-new-node]`，两种模式结论一致。这条已写进 `docs/figma-mcp-pitfalls.md` 陷阱 8。

**遗留（不阻断）**：
1. M1 的 5 处 `needs-new-node` 待模板包配回后重跑补齐：`02/1/#3`、`02/2/#6`、`02/2/#12`、`02/5/#5`、`04/1/#3`
2. 环境侧：验收机 git/npm 不在 PATH，构建走绝对路径 `node + npm-cli.js`（非引擎缺陷）；同一台机器的 `PATH` 还缺 `C:\Program Files\nodejs`，裸 shell 下 worker `spawn npx` 会 ENOENT
3. 环境侧：host 若同时配独立 `figma-console` MCP 条目，它常驻占 9223 → 引擎子进程退到 9224 → 3 次 boot 后 `fatal`，表现为「引擎 MCP 连接失败」（工具全不在列表里）。排障见 `packages/figma-mcp-server/docs/INSTALL.md`「引擎 MCP 在 host 里连接失败」
4. 删图恢复不丢图、`####` 自动降级、worker↔bridge 解耦、parts 同步 harness —— 仍为旧遗留

**代码状态**：build ✓；`npx vitest run --no-file-parallelism` 79 files / 621 tests 全绿（并行会被 Windows 临时文件锁吃掉 7 个文件，必须串行）。

---

## 上一轮快照（2026-11-03 14:45）

**一句话**：`inline-suffix` 职能实现完成（引擎 `0.4.0`）：职能拼在**第一条普通正文句尾**并上色，同步侧同口径。新 change `implement-inline-role-suffix` 待真机验收。

**实现要点**（用户澄清后修正的认知）：蛋仔这类模板**没有职能组件位**，职能以 `@GUI @程序` 跟在条目后面、且带色；机制早就有一半（`paintRoleTokens` 上色），缺的是「拼上去」这一步。

- `v2/role-suffix.ts`：`withInlineRoleSuffix` 跳过配图与 `@职能` 条目，只拼第一条普通正文
- `expectedItems({inlineRoles})` + `PlanOptions.inlineRoles`：同步按同一文本比对，否则幂等会来回重写
- `V2_W_ROLE_ANNOTATION_UNSUPPORTED` 停止发射（能力已实现）

**待验**：蛋仔包渲染 → 首条正文以 ` @GUI @程序` 结尾且带色；同 md 两次同步 `changes: []`；改一条正文只更新那一条且后缀仍在。

**其余遗留不变**：删图恢复不丢图（stamp schema）、`####` 自动降级、worker↔bridge 解耦、parts 同步 harness。


**一句话**：主串联联调收口。`fix-figure-slot-geometry-and-item-index`（0.3.6 签收）与 `fix-reconcile-fill-and-role-fallback`（0.3.9 复验）**两个 change 都已归档**；同步补图链路打通，M1 配图 20/39。引擎 `0.3.9`，已推送 `fbc22e9`。

**P1 真因（值得记住）**：不是对象被冻，而是 `PARTS_PROFILE.figureSlot` 写死 `'rect'` —— `named-group` 模板的配图条目是 `GROUP`，同步把它当裸矩形，`rectId = group.id`；GROUP 没有 `fills`，赋值抛 `object is not extensible`，退化路径拿同一 id 同错。修法：`figureSlotShape(nodeType, profile)` 按节点类型判，档案只兜底。

**本轮新增能力（都真机验过）**：
- 同步补图可用（0.3.9：两图落上、`errors/warnings` 空、二次幂等、引擎图 vs 手工图区分正确）
- 删除带图配图 → `V2_W_FIGURE_IMAGE_LOST`（0.3.8 验过）
- `inline-suffix` 职能丢失 → `V2_W_ROLE_ANNOTATION_UNSUPPORTED`（0.3.7 验过）
- 章节左列 HUG / 配图槽绝对坐标归一 / 同步条目序号 / Bridge 端口所有权（0.3.6 基线）

**遗留（明确未做，等决策）**：
1. `inline-suffix` **实现**（拼进 `#Title_Main` 还是新增一行）——需设计确认，蛋仔投产前必须定
2. 「删图→恢复不丢图」——要 stamp schema 存 `{assetKey, imageHash}`，或改「删除即隐藏保留像素」
3. `####` 在 `clusterGroups: none` 上自动降级展平——需先定语义
4. worker 与 bridge 生命周期解耦
5. parts 同步的进程内 harness（技术债）

**代码状态**：build ✓，`npm test` 72 files / 573 tests 全绿，`openspec validate --all --strict` 22/22。

---

## 上一轮快照（2026-11-03 13:40）

**一句话**：0.3.6 已签收归档并推送（`0086553`）。0.3.7 回执：P3 ✅、P1/P2 ❌ → 已定位 P1 真因并修（填图脚本把「落图」和「改布局属性」写在同一个 try，`layoutSizingHorizontal` 在非 auto-layout 父级下抛 `object is not extensible`，整张图跟着丢）；P2 告警点前移到**删除时**。引擎 `0.3.8`。

**本轮两条**：

1. 填图拆成「落图（硬失败）」+「收尾（`soft()` 逐步吞错，记 `softFails`）」；`layoutSizingHorizontal` 只在父级真 auto-layout 时设；裁剪导出失败退整图导出；`softFails` 非空 → `V2_W_FIGURE_FILL_FALLBACK`；两条路都挂才报 `FILL_FAILED`（message 带两层错误）
2. `V2_W_FIGURE_IMAGE_LOST` 前移到删除带 `imageHash` 的配图条目时；重插若仍有留痕再发一次

**回归口径**：39 槽 39/39、组高 323、告警 0、四章 1200 HUG、两次同 md `changes: []` —— 这些是已签收基线，改填图脚本后必须仍然成立。

**技术债（未做）**：`####` 在 `clusterGroups: none` 上自动降级展平（需先定语义）；worker 与 bridge 生命周期解耦；parts 同步进程内 harness。

**代码状态**：build ✓，`npm test` 72 files / 569 tests 全绿，`openspec validate --all --strict` 22/22。

---

## 上一轮快照（2026-11-03 13:20）

**一句话**：`fix-figure-slot-geometry-and-item-index` **0.3.6 真机签收通过并已归档**（specs +7）；剩余三条遗留（reconcile 填图必挂 / 重插配图槽丢图 / `inline-suffix` 静默丢职能）落在新 change `fix-reconcile-fill-and-role-fallback`，引擎 `0.3.7`。

**签收证据**（用户回执）：39 槽绝对坐标 39/39、占位组高统一 323、几何告警 0；create + reconcile ×3 四章左列恒 1200 HUG / 行 MIN；两次同 md `changes: []`；端口 `fallback:false` 且 3 次 render 无需 taskkill。

**新 change 已做（未真机验）**：

1. reconcile 槽级填图失败 → 退化 `rasterizeNodeToImageFill`（图不丢）+ `V2_W_FIGURE_FILL_FALLBACK` —— 解开「旧文档补图只能重渲」
2. 重插配图槽原本有图但无资产 → `V2_W_FIGURE_IMAGE_LOST`（`Plan.warnings` 新通道）
3. `roleAnnotation: inline-suffix` → `V2_W_ROLE_ANNOTATION_UNSUPPORTED`（蛋仔包投产前必须决定「拼标题 vs 新增一行」，只告警不实现）

**代码状态**：`npm run build` ✓，`npm test` **72 files / 569 tests** 全绿，`openspec validate --all --strict`（归档后待复跑）。工作区待提交。

**下一步**：提交本轮（含归档）；用户侧装 0.3.7 验 ①补图 ②删图恢复告警 ③蛋仔包告警。

**技术债**：parts 同步的进程内 harness 仍缺（条目序号/重插丢图只能真机验）；worker 与 bridge 生命周期解耦仍未做。

---

## 上一轮快照（2026-11-03 12:45）

**一句话**：0.3.5 验收基本全绿（Bug 1 / Bug 2 / 端口层 / create 路径 Bug 3），只剩一个真缺陷：**reconcile 路径没复位左列 HUG**（create 后 1200，4 次同步后 6716 / 10917 FIXED）。已修，引擎 `0.3.5` → `0.3.6`。

**本轮两处**：

1. `stretchLeftColumn`（两列底边对齐）对**自动布局章节直接跳过** —— 它就是 `resizeNode(left, w, taller)` 把 HUG 改成固定高的元凶；reconcile 收尾对**每章**跑 `normalizeChapterLayout`，排在全部写入之后、写文档标记之前
2. `summary.figureSlotsUnhealthy`：归一后仍不合格的槽数（应为 0），验收不用写脚本

**判据修订**（用户侧提的）：整篇高度不再要求「2 万量级」——39 槽 × 323 ≈ 12.6k 是硬下限；改为「占位槽组高统一 323 + 章节高 = 内容高」。

**代码状态**：`npm run build` ✓，`npm test` **71 files / 567 tests** 全绿，`openspec validate --all --strict` 22/22 ✓。工作区未提交。

**下一步**：用户侧装 0.3.6，跑「create → reconcile ×2」，四章左列恒 HUG 且高 = 标题 + 主图 → 签收，归档 change。

**已知未做**：worker 重启时 bridge 子进程与 worker 生命周期解耦（两次回执都提过，值得单独立项）。

---

## 上一轮快照（2026-11-03 12:20）

**一句话**：0.3.4 验收回执：端口 ✓、Bug 3（左列 HUG）✓；Bug 1 根因换成 **GROUP 子节点坐标写在父级坐标系**（不是 auto-layout）；另抓出 0.3.4 的 `gap` 未定义崩溃 + summary 丢两个凭据字段。已全部修，引擎 `0.3.4` → `0.3.5`。

**本轮四条**：

1. 归一以**组原点**为基准平移子节点：`GROUP` → `rect.x = group.x / rect.y = group.y`；`FRAME` 才用 0 基局部坐标。顺序固定「先矩形、再文案」
2. 校验改用**绝对坐标**：`rectAbs - groupAbs ≈ (0,0)`、`hintAbs.y ≥ rectAbs.bottom`、`groupAbs.h ≈ 内容高` —— 0.3.4 的 60 条告警正是拿局部坐标判「不在组内原点」造成的误报
3. 修 `gap is not defined`：两份插件脚本（单槽/批量）合并成 `figureNormalizeScript`，从根上消掉漂移；`render.ts` 的 summary 白名单补 `figureSlotsNormalized` / `chaptersNormalized`
4. 假后端补 GROUP 父级坐标语义 + 新增「槽的父级坐标不是原点（y=814）」用例

**代码状态**：`npm run build` ✓，`npm test` **70 files / 564 tests** 全绿，`openspec validate --all --strict` 22/22 ✓。工作区未提交。

**下一步**：用户侧装 0.3.5 → 先看 `get_skill_requirements().bridge.fallback === false` → 再验 `figureSlotsNormalized` 与几何、整篇高度（应回 2 万量级）、同步两次幂等且章节高度不变。

**已知未做**：worker 重启时 bridge 子进程与 worker 生命周期解耦（回执 §1 建议）；parts 同步的进程内 harness。

---

## 上一轮快照（2026-11-03 11:30）

**一句话**：第三份反馈是 Bridge 端口 9223 所有权竞争（render 间歇 `Cannot connect`、插件被迫手连、双活 supervisor 制造「升级无效」）。已修：端口回退自动自愈（清占用者 + 重拉子进程 + 轮询回正）、`E_BRIDGE_PORT_CONFLICT` 可读错误、`get_skill_requirements` 回 `bridge` 诊断、supervisor pid 单例。引擎 `0.3.3` → `0.3.4`。

**本轮关掉的三条**（回执 §2/§3）：

1. 子进程退到 9224 时以前只写一行 stderr → 现在 worker 探测到 `portFallbackUsed` 就结束同类占用者、**重拉子进程**、3×2s 轮询回正；回正不了也不让 worker 退（自我放大循环的源头）
2. 报错只有 `Cannot connect` → 现在 `E_BRIDGE_PORT_CONFLICT`，`details.bridge` 带 `port / holderPid / enginePid / supervisorPid / recovery` + 两平台清理命令
3. 双活 supervisor → `~/.game-interaction-sop/supervisor.lock`，第二份让位 exit 0

**明确未做**：桥进程与 proxy 的 lock 复用（`GISOP_BRIDGE_HOST=1` 仍实验）、插件侧退避重连（在 Figma 插件仓库）。

**上一轮的两条仍等真机复验**（被端口问题阻塞）：配图槽收尾批量归一 + 章节高度自愈。凭据字段 `summary.figureSlotsNormalized` / `chaptersNormalized`。

**代码状态**：`npm run build` 通过，`npm test` **70 files / 563 tests** 全绿，`openspec validate --all --strict` 22/22 通过。工作区未提交。

**下一步**：让用户侧装 0.3.4 → 确认 `get_skill_requirements().bridge.fallback === false` → 再跑几何验收。

---

## 上一轮快照（2026-11-03 11:00）

**一句话**：用户侧 0.3.2 验收回执：Bug 2（同步条目越界）通过；Bug 1（配图几何）**未修好**且零告警；另报新 Bug 3（左列被拉成整章高）。
已按回执做第二轮：克隆期归一只覆盖「克隆那一刻」，改为**渲染收尾批量再归一**；新增章节高度自愈；新增 `summary.figureSlotsNormalized` 作为「新 build 真在跑」的凭据。引擎 `0.3.2` → `0.3.3`。

**二轮三条改动**：

1. `normalizeFigureSlots`（后端，一次 exec 批量 39 槽）：矩形回原点、文案贴下方、组高随内容；**已填图被压到个位数高度的槽恢复到 ≥100px**。渲染 `layout` 之后对全篇每个 `配图` 槽执行，逐槽校验 → `V2_W_FIGURE_SLOT_GEOMETRY`（带簇 + `#序号`）
2. `normalizeChapterLayout`：章节根 `counterAxisAlignItems=MIN` + 纵向 HUG，栏目 `AUTO/HUG/layoutGrow=0` —— 修左列 `1920×10873`
3. 可观测：`summary.figureSlotsNormalized` / `chaptersNormalized`。**回执里 `warnings` 全空的可疑点**：0.3.2 的告警只在克隆期发，且旧 server 进程（PID 49544）可能仍在服务；这两个计数为 0 而文档有配图 ⇒ 连的是旧 build / 旧进程

**Bug 2（已通过，随本次归档）**：`expectedItems` 加 `includeSubtitles`，parts 传 `false`；越界报 `V2_RECONCILE_ITEM_OUT_OF_RANGE`。回执确认幂等 `changes: []`、无 `scratch node not found`。

**明确未修**（回执 P1/P2）：端口 9223 竞争与旧进程残留（→ 另开 `E_BRIDGE_PORT_CONFLICT` change）；parts 同步的进程内 harness 仍缺。

**代码状态**：`npm run build` 通过，`npm test` **69 files / 552 tests** 全绿，`openspec validate --all --strict` 22/22 通过。工作区未提交。

**下一步**：让用户侧按新提示词验收（先看 `figureSlotsNormalized`），绿了再归档本 change。

---

## 上一轮快照（2026-11-03 02:20）

**一句话**：处理用户反馈 #3（引擎 bug 报告：一簇多配图塌陷 + `####` 簇同步必崩）——两条同源缺陷已修，单测锁死，真机验收未跑。

**两条真因**：

1. 配图槽克隆后**从不归一几何**：全仓只有 `fillFigurePlaceholder`（有资产时）会调尺寸，缺资产分支只刷灰板 → 第 2 张起 rect 漂到 y=814/1987、h=27/37、文案压成 1~6px，零告警。修法：新后端方法 `normalizeFigureSlot`（单次 exec，间距真值从克隆源量），克隆 / 占位 / 文案拉宽三处统一走它；归一后仍不合格 → `V2_W_FIGURE_SLOT_GEOMETRY`。
2. parts 同步**条目序号错位**：打标清单不含 `####` 子标题（`stamp-parts.ts:85`），计划侧 `expectedItems` 却把标题算一条（`layout.ts:69`）→ `ref.i` 越界，dryRun 过、真跑崩。修法：`expectedItems` 加 `includeSubtitles`，parts 传 `false`；越界改报 `V2_RECONCILE_ITEM_OUT_OF_RANGE`。

**顺带修掉**：parts 路径从不 `imageSeed.flush`，每簇多留一个模板原生空 `配图` 框。

**代码状态**：`npm run build` 通过，`npm test` **69 files / 552 tests** 全绿，`openspec validate --all --strict` **22/22** 通过。版本引擎 `0.3.2`。工作区未提交（含上一轮 `fix-role-block-and-badge-layering` 的归档移动）。

**下一步**：真机重渲 M1 到 `4216:41110`，逐槽核几何；对新稿 `4356:21777` / `4356:24493` 或旧稿 `4221:51589` 跑同步验条目序号；再归档本 change。

---

## 上一轮快照（2026-11-02 20:30）

**一句话**：处理用户反馈 #2（`引擎问题反馈-角色组件与标号.md`）——修完「parts 路径不认职能组件」「主图实例压住标号」「配置问题无法对账」三个缺陷，真机用真实配图验收通过并推送。配套修了同步的两个连带问题（`@职能` 重复插入、主图换 id 后 stamp 丢失）。

**代码状态**：`npm run build` 通过，`npm test` **68 files / 542 tests** 全绿，`openspec validate --all --strict` **22/22** 通过（活跃 change 5 个）。最近提交 **`8696f7e`**（fix(render)，30 files +1186/-116），本地 = GitHub = GitLab `main`。工作区干净。

**版本**：skill `2.3.3` / 引擎 `0.3.1` / `manifest.engineVersion ^0.3.0`（semver 已覆盖 0.3.1）。

**本会话（11-02 下午）做完的事**：

1. 建 `fix-role-block-and-badge-layering`（proposal / design / specs 3 份 / tasks 30 项），全部实现并验收
2. **P0-1 真因**：`render/parts/index.ts` 调 `fillCluster` 时把 `roleBlocks` 写死 `undefined`，parts 模式从不认 `variantKeys` / `componentSetId`；报错前缀走兜底值 `职能标记=`，把用户引向「配置没生效」
3. 角色运行时结构化：`loadRoleBlocks` 返回 `ok/failure`（`not-in-target-file` / `no-variants` / `no-valid-roles`），错误码分流 `V2_ROLE_BLOCK_SET_NOT_IN_TARGET_FILE` vs `V2_ROLE_BLOCK_UNAVAILABLE`；克隆前按 IR 角色预检，`details.missingRoles`，失败不落节点
4. 返回体新增 `resolvedRoleBlock{mode,source,componentSetId,variantPrefix,labelTextName,roles}` + `configPath`（env 来源 `env:<path>`）+ `enginePid`
5. **P1-3 真因**：`placeInstance` 用 `appendChild` 放主图实例 → 跑到父级末尾压住 `气泡`。改为 `insertChild(原索引)` + `inst.name = ph.name`（槽名保留），脚本抽成 `buildPlaceInstanceScript` 便于测试
6. `applyAsset` 返回是否真的落图；parts 的 `imagesPlaced` 改用它；`summary` 优先用 parts 结果（此前被 legacy `summarize` 覆盖成 0）；新软告警 `V2_W_MAIN_SLOT_MISSING`
7. **同步连带修复**：①parts 的 `@职能` 不再参与文本对齐（`expectedItems({includeRoles:false})`），否则幂等同步每轮重复 `insert` ②主图实例替换后 stamp 写到新节点，否则下轮报 foreign + 缺 main 槽 ③`describeAsset` 支持 `figma_instance`
8. 文档：tool description、`template-contract.md` 新增「职能标记组件调用规则」、`phase3` 锚点取值建议、`phase4` 多实例排查 + 同步不支持改写成 `@职能`、CHANGELOG

**真机验收（`kiroro主串联` / 页「11月版本草稿」`4294:13387`）**：

| 项 | 结果 |
|---|---|
| 验收文档 | `4341:17968`（**仍留在文件里**，用户可打开复查；不需要时让下一轮删掉） |
| 结构 | 3 章 / 9 簇 / 9 标号，标号全部默认可见 |
| 主图 | 3 章全部真实组件实例，实例名保留 `主图占位`，层级在 `气泡` 之前 |
| 配图 | `figuresPlaced 19 / figuresPlaceholder 0`（用用户选中的 3 个 1920×1080 设计组件 + 按锚点裁切） |
| 职能 | `职能标记=程序`、`职能标记=策划` 各 1 个，正文正确 |
| 返回体 | `resolvedRoleBlock.mode="set"`、7 角色、`configPath` 指向 `~/.game-interaction-sop/template.json` |
| 幂等同步 | `@职能` 不再产生 insert；`preserved` 为空 |
| 锚点 | 9 个标号坐标与 `badgeAnchors` 换算值逐项一致（误差 0） |

**已知遗留 / 风险**：

1. **parts 主图槽 stamp 没记 `asset`** → 带 `assetMap` 的同步每轮多一条 `01/#main asset` 计划，画面不变。修法：`stampPartsDoc` 接收 `assetMap` 并在 main slot stamp 记 `asset` + `captureHash`
2. `01/1` 锚点 `(0.5,0.5)` 压在菜单第二行 `Global Settings` 上，建议 `y≈0.42` 或 `x≈0.44`（内容问题，非引擎）
3. **多实例仍在**：`figma_get_status` 实测 3 个引擎（9223/9226/9227，端口漂移），截图曾连续失败；`enginePid` / `configPath` 已可用于排查
4. 锚点跨 md 版本复用错位（上一轮遗留，未处理）
5. 例外判定散在四处的债务（上一轮遗留，未处理）

**讨论过但未启动**：把「组件库更新 → 引擎规范同步」固化成流程。结论：能，但只能半自动（Figma 无发布 API）。三档：①只做库变更体检（约 1 天）②契约进模板包 + 指纹扩到槽位/变体/几何 + 3 份样板门禁（约 3–5 天，推荐）③设计系统同源（更久，不划算）。用户当时选择**先不做**。

**升级提醒**：引擎行为有改动，已安装方需重跑 `npm run install-mcp` 或重启 MCP；skill 文档也改了，需重跑 `npm run install-skill`。

**下一步建议**：
1. 用户复查 `4341:17968`，确认无问题后执行 `/opsx:archive fix-role-block-and-badge-layering`
2. 处理遗留 1（主图 asset stamp），否则每次带图同步都会多算一次
3. 若决定做库同步规范，直接从「方案 2」开 change，方案 1 作为第一步

---

## 历史快照（2026-11-02 18:56）

**一句话**：交互文档 SOP 的三件事全部交付并归档——①设计稿优先 + 每簇默认配图 + 渲染后配图审计（skill `2.3.0`）；②标号锚点 `badgeAnchors` 及其同步修复（`2.3.1`）；③开场上线 `Preflight` 版本自检 + 引擎工具 `get_skill_requirements`（`2.3.2`，引擎升到 `0.3.0`）。代码与 spec 已对齐，两仓同步。

**代码状态**：`npm run build` 通过，`npm test` **66 files / 526 tests** 全绿，`openspec validate --all --strict` **21/21** 通过（活跃 change 4 个）。最近提交 **`cc4991f`**（test(server)：工具集断言 + engine spec drift 同步），本地 = GitHub = GitLab `main`。工作区干净。

**版本**：skill `2.3.2` / 引擎 `0.3.0` / `manifest.engineVersion ^0.3.0`。

**本会话（11-01 → 11-02）做完的事**：

1. 归档 `resolve-sections-under-shell`，delta spec 并入 `render-reconcile-parts`
2. 实现 `skill-design-first-and-figure-audit`（skill `2.3.0`）并归档：Phase 1 开场先要设计稿、Phase 2 每簇默认配图（例外写法 `配图：无（理由：…）`）、Phase 4 截图配图审计 + 缺图提醒。经**三轮外部验收**返工，共修 4+2+1 条 CRITICAL（细节见下方历史段落）
3. 引擎配合改为「声明式无配图」：`isDeclaredNoFigureBullet` / `isFigureSlotBullet`，不建槽、不画灰板、不计 `figuresPlaceholder`、不占 `NN/C/K` 的 K 号
4. 标号锚点 `badgeAnchors`（远程提交 `023751e` 起的特性）+ 本地补修：md 没改时同步也按锚点重摆、已有标号给锚点就移动（不给则保留设计师坐标），归档为 `add-badge-anchors`
5. 拉入远程 `de62111`（`v2.3.2`：`style-default.md` frontmatter、`SKILL.md` Preflight、引擎 `get_skill_requirements`），并修掉它带着的红测试与 spec drift（工具集 2 → 5）

**遗留待办（4 个活跃 change，全部需要人为制造条件或更细的 mock）**：

| change | 剩什么 | 怎么验 |
|---|---|---|
| `make-pack-resolution-observable` | 1/22 | 把 `GISOP_TEMPLATE_PACK` 指到坏文件（要改 MCP 环境变量后重启），看 `V2_TEMPLATE_PACK_MISSING` 是否列全 4 路径 |
| `figure-slot-lifecycle` | 4/27 | ①同步删槽后的几何重算断言 ②HEIGHT 自适应的章节总高断言 ③legacy 路径三态计数 |
| `sanitize-inherited-style` | 2/19 | ①清描边失败降级为 `W_FILL_STROKE_RESIDUAL`（现在会直接抛错）②HEIGHT 高度断言 |
| `render-call-surface` | 1/21 | 渲染途中重启 Desktop Bridge，看是否自动重试并回 `V2_W_RENDER_RETRIED` |

**已知风险 / 债务（本轮明确不做）**：

1. 例外判定散在 render / stamp / reconcile / parts 四处各自调 `isFigureSlotBullet`，应收敛到 `parser.ts` 生成 IR 时分流
2. **锚点文件跨 md 版本复用会错位**：`.interaction-sop/anchors/<需求名>.json` 在 md 增删簇后键整体平移，老键仍能匹配到新簇 → 标号静默指错控件、无任何告警。当前只靠 Phase 4 截图审计兜。备选修法：锚点条目记簇标题比对 / 文件头存簇结构指纹（倾向前者）
3. `parseBadgeAnchors` 对非法键与非法值静默丢弃（`badge-anchor.ts:52-72` 注释承诺的「空对象告警」未实现）；键由 agent 生成、非用户输入，故优先级低
4. 旧文档迁移：用 `3f2aa21` 及更早渲染的文档含「例外灰板」，升级后首次同步干净则 delete、手改过则进 `conflicts`（`kind: figure`），属正常

**用户待验收（我这侧做不了）**：
1. 手改一条正文 + 换一张配图 → 同步 → 文字/图不被覆盖，`preserved` 出现两条 `hand-edit`
2. md 加一条规则、删一条 `配图：` → 同步 → 位置正确、下方内容跟着移动、不留空洞，`changes` 有 `insert`/`delete`
3. 真跑一轮需求，验证「开场先要设计稿」话术与「配图审计清单」在真机上可读

**Figma 现场（11-01 起未变）**：`kiroro主串联` `32LjMNqRsQOFEwbx3k3iQ3` 页「SOP引擎验收 1031」`4231:55123` 只剩 M1 `4233:58395`（`(0,0)`，高 18773）。设计稿源节点：`4216:41127/41128/41130/41131/41132/41133/41134`。M1/M2 md 在 `F:\vibecoding\kiroro\主串联\`。

**升级提醒**：引擎行为有改动（声明式无配图、锚点同步），已安装的需重跑 `npm run install-mcp` 或重启 MCP；skill 需重跑 `npm run install-skill`。

---

## 历史快照（2026-11-01 17:50）

**一句话**：M1 真实文档（4 章 18 簇 18 图）真机全链路跑通并验收；10-30 那份「引擎问题反馈」11 条 + 2 条新发现的隐藏 bug 已修完并推送；遗留只剩 7 条「需要人为制造条件」的真机项。

**代码状态**：`npm run build` 通过，`npm test` **65 files / 517 tests** 全绿，`openspec validate --all --strict` **22/22** 通过。最近提交 **`b926ec4`**（fix(render,sync)：56 files，+3089/-125），已推送 GitLab + GitHub。工作区干净。

**本会话（10-31 → 11-01）做完的事**：

1. 把 `引擎问题反馈.md` 的 11 条拆成 5 个 change（P0 合并、P1 按修复面拆），逐个实现 + 单测 + 真机验收
2. **模板包可观测**：`resolvePackWithTrace`（4 候选带 `missing/invalid/incomplete/hit` 轨迹）；返回 `pack{path,origin,project,components,capabilities}`；`$GISOP_TEMPLATE_PACK` 坏路径 → `V2_TEMPLATE_PACK_MISSING`；`template.*` 与 pack 无关时给 `W_TEMPLATE_ARG_IGNORED`
3. **配图槽三态**：filled / placeholder / hidden；`loose` 从「按条目顺序」改成「子树配图组 − 已认领」求差集——真机 27 个空框就是这么漏的；新增 `W_FIGURE_ASSET_MISSING` + `summary.figuresPlaceholder`
4. **样式归一化**：正文写入带 `align=LEFT` + `autoResize=HEIGHT`（一次 exec）；新增后端 `clearStrokes`，主图填图后清 `strokes`/`dashPattern`
5. **调用面**：`position` / `autoPlace` 落点；`renderWithRetry`（撤销点移进 try）；报错 message 一行 + `details`
6. **发现并修掉两个反馈里没有的 bug**（见坑 29 / 30）：正文被 `growHintTexts` 当占位文案处理；`sectionShell` 下同步认不到章节
7. 同步语义定稿：新增条目走 scratch 新建槽、删除未手改整组删、手改报冲突、只改描述不重建节点（都是既有行为，补规范 + 4 条测试锁定）
8. `vitest.config.ts` 注入 `GISOP_TEMPLATE_PACK=off`：机上的 `default.json` 不再把老测试带进 parts 路径

**真机验收结果（`kiroro主串联` / page「SOP引擎验收 1031」`4231:55123`）**：

| 项 | 结果 |
|---|---|
| M1 全量渲染 `4233:58395` | 4 章 / 18 簇 / 18 图 / `figuresPlaceholder 0` / warnings 空 |
| 正文对齐 | **71/71 LEFT**（修复前 71/71 CENTER） |
| 空配图槽 | 36 个 `配图` 组 → 18 个 `visible=false` |
| 主图描边 | 4/4 `strokes` 与 `dashPattern` 全空 |
| 打标 | 176 stamp / 4 section；`章节外框` 带 `{kind:slot,role:template}` |
| 同步幂等 | dryRun 与正式同步均 `changes:[] preserved:[]`（修复前报 4 条 `designer-deleted`） |
| 落点 | `position{0,8000}` 精确；`autoPlace:below` = 页面底 + **100**（rootGap 默认） |

**遗留待办（7 条，全部需要人为制造条件或更细的 mock）**：

| change | 剩什么 | 怎么验 |
|---|---|---|
| `make-pack-resolution-observable` | 1/22 | 把 `GISOP_TEMPLATE_PACK` 指到坏文件（要改 MCP 环境变量后重启），看 `V2_TEMPLATE_PACK_MISSING` 是否列全 4 路径 |
| `figure-slot-lifecycle` | 4/27 | ①同步删槽后的几何重算断言 ②HEIGHT 自适应的章节总高断言 ③legacy 路径三态计数 |
| `sanitize-inherited-style` | 2/19 | ①清描边失败降级为 `W_FILL_STROKE_RESIDUAL`（现在会直接抛错）②HEIGHT 高度断言 |
| `render-call-surface` | 1/21 | 渲染途中重启 Desktop Bridge，看是否自动重试并回 `V2_W_RENDER_RETRIED` |

`resolve-sections-under-shell` 已归档（`openspec/changes/archive/2026-11-01-resolve-sections-under-shell`），delta spec 已并入主 spec `render-reconcile-parts`。

`skill-design-first-and-figure-audit` 已归档（`openspec/changes/archive/2026-11-01-skill-design-first-and-figure-audit`），delta spec 已并入主 spec `skill-sop-workflow`（新增 Phase 1 设计稿优先 / Phase 2 每簇默认配图 / Phase 4 配图审计，并改写了 Phase 3 配图定位要求）。

- 第一轮外部验收提的 4 条 CRITICAL（Phase 1 双模板对冲、Phase 2 例外清单反向冲销、opt-out 两阶段口径不一致、Phase 2 无 opt-out 出口）+ 6 条 WARNING 已修完
- 第二轮外部验收提的 2 CRITICAL + 2 WARNING：①`配图：无（理由：…）` 引擎侧无落地路径 → 选了改引擎（A 方案），`reconcile/stamp.ts` 新增 `isDeclaredNoFigureBullet` / `isFigureSlotBullet`，legacy 与 parts 两条渲染路径都不再为该条建槽 / 画灰板 / 计 `figuresPlaceholder` / 抛 `V2_W_FIGURE_ASSET_MISSING`，也不占 `NN/C/K` 的 K 号；单测 `tests/v2/render-figure-assets.spec.ts`「声明式无配图」用例锁定 ②opt-out 只豁免审计、没豁免 warnings 逐条说明 → `phase4-figma.md:173` 加短路 ③CHANGELOG 三处与实现相反已按现状重写 ④W3 未收录「配图：本界面主图，<区域>」→ `markdown-v2-spec.md` 与 `phase3-asset.md` 补该形态与映射规则
- **引擎已改，不再是纯文档 change**：升级安装后需重跑 `npm run install-mcp`（或重启 MCP）才会生效；旧版引擎遇到例外写法仍会画一块「配图占位：无（理由…）」灰板并报缺图
- 第三轮外部验收（`3ecf773` 之后）又发现 3 条，均已修（见 `tasks.md` 第 9 节）：①例外条目在 legacy 非嵌套路径被写进正文（`render.ts` 的 `visibleBullets` 只在 `nestedShell` 时过滤）②例外判定把正文含「理由：」的正常描述误判成例外（`配图：失败提示（理由：网络断开）` 会静默丢图）③裸 `- 配图：无` 仍按图槽处理
- **已知债务（本轮不做）**：例外判定目前散在 render / stamp / reconcile / parts 四侧各自调 `isFigureSlotBullet`，第三轮就是"漏一处"。后续应在 `parser.ts` 生成 `SemanticCluster` 时就把声明式无配图分流出去，让三侧天然一致
- **旧文档迁移**：用 `3f2aa21` 及更早渲染的文档里存在例外灰板。升级后首次同步会把该条目按 `itemClean` 判定——干净则 delete（灰板消失），手改过则进 `conflicts`（`kind: figure`）。**首次同步报一条 figure 冲突属正常**，按冲突处理走即可
- 仍待实际跑一轮需求验证话术与审计输出

**标号锚点（2026-11-02，`add-badge-anchors` 已归档）**：`render_v2_markdown_to_figma` 新增可选入参 `badgeAnchors`（`"NN/C"` → 主图归一化 `{x,y}`），标号不再固定按网格斜排。同时修了两个漏：①md 没改时同步直接返回 `changes:[]`、锚点不生效（现在有锚点就放行并重摆）②`placeBadges` 对已存在标号只复用不移动（现在给锚点就移动，没给锚点保持设计师手拖坐标）。skill 侧 `phase3-asset.md` 第 5 步逐簇确认、落盘 `.interaction-sop/anchors/<需求名>.json`，`phase4-figma.md` 渲染前读入并并入入参。主 spec 已同步 `engine-mcp-server` 与 `render-reconcile-parts`。

**用户待验收（我这侧做不了）**：
1. 手改一条正文 + 换一张配图 → 同步 → 文字/图不被覆盖，`preserved` 出现两条 `hand-edit`
2. md 加一条规则、删一条 `配图：` → 同步 → 位置正确、下方内容跟着移动、不留空洞，`changes` 有 `insert`/`delete`

**Figma 现场（本轮新增）**：`kiroro主串联` `32LjMNqRsQOFEwbx3k3iQ3` 页「SOP引擎验收 1031」`4231:55123` 只剩 M1 `4233:58395`（`(0,0)`，高 18773），5 个探针已删。设计稿源节点仍在：`4216:41127/41128/41130/41131/41132/41133/41134`。M1/M2 md 在 `F:\vibecoding\kiroro\主串联\`。

**历史快照（2026-10-30 22:50）**：蛋仔包全链路打通、库按项目分页、同步真机验证完成、4 个 change 归档；当时新踩坑 27（模板包缺失静默回落），已在 10-31 修掉。


**本会话（10-30）做完的事**：
1. 蛋仔包发布 → 回填（新 keys + `rootGap`/`docPadding`/`footerGap`/`bubbleGrid`/`badgeSize`）→ 真机对齐原稿
2. 占位文案：颜色跟灰板亮度 + 框拉到板宽居中（parts 与 legacy 两条路径）3. 图上标号：章节补 `气泡`（`121:9337`）+ `标号/母版`（`121:9338`），`badgeSlot: container`；母版必须 `clipsContent=false`
4. 模板库按项目分页：`官方1.14` `125:9364` / `蛋仔派对` `125:9365`，旧 `部件/零件` 页删除，**所有 key 未变**
5. 蛋仔顶部补 `需求组` 行（值文本命名 `需求组名称`），渲染实测写入 `局内交互`
6. 同步真机验证：插入章节、`foreign` 保留、`hand-edit` 保留、`conflicts` 报出
7. `reconcileWithRetry`（中途掉线整轮重试一次）；探活保留但默认关闭
8. 归档 4 个 change（engine-multi / slim-parts / adaptive-shell / geometry-capture）
9. 端口退让自检（坑 26）
10. 常驻桥宿主（`GISOP_BRIDGE_HOST=1`，默认关）：真机跑通但边角未清（见待办）
11. **补 `~/.game-interaction-sop/templates/default.json`**（= 官方1.14 包）：任何没配置的项目现在默认走库模式，不再要求打开模板文件（坑 27）

| 类别 | 内容 |
|---|---|
| shared 规则 | `src/v2/template/runs.ts`：`splitRuns()` 唯一边界规则，编译 / 渲染 / 同步共用 |
| 编译瘦身 | 保留第一个完整 run，其余连根删；正文条数保持模板原样；孤儿职能帧随 run 删除 |
| 配图归一 | 产物配图一律 GROUP（矩形 + 占位文案）；截图实例先换同尺寸矩形再包壳——**一次 exec 完成**（`groupFigure`） |
| 几何采集 | 主图尺寸 / 占位色从**产物**量；标号点位从**原稿**量（`geometry.badgeSourceId`） |
| 章节外框 | `geometry.sectionShell`（padding + fill），渲染按层套回 |
| **文档外边距** | 新增 `geometry.docPadding`：根帧内边距 + 宽度含左右边距（蛋仔 `0/60/0/60`，总宽 2329） |
| **结尾前留白** | 新增 `geometry.footerGap`：结尾前插一块同宽透明帧（蛋仔 200）。根帧只有一种 `itemSpacing`，表达不了单处大空隙 |
| **章节间距** | `geometry.rootGap`（蛋仔 60）——字段早有，这次才填上 |
| 填图 | 主图 / 配图都真机验过；填图后文案删除、槽 GROUP 高度跟随、未用槽隐藏 |
| **占位文案** | 颜色按灰板亮度推导（`placeholderHintPaint`，深板 `#ABABAB`）；框拉到板宽并水平+垂直居中（`centerHint`），legacy 路径的 `growHintTexts` 同步居中；新增后端 `setTextAlign` |
| **标号** | 蛋仔章节补了 `气泡`（`121:9337`）+ `标号/母版`（`121:9338`，黄三角 63×63 + `#Number`）；母版必须 `clipsContent = false`，否则三角被裁只剩一角 |
| 端口 | worker spawn 前抢回 `9223` + 等端口真能 bind；supervisor 监听 dist 变化换 worker（`touch` 任一 `dist/**/*.js` 就能自愈，不必让用户重启） |
| 官方1.14 | 顶部 `103:297` / 章节 `103:306` / 簇 `103:342`（keys `105c8a75…` / `96173277…` / `76c4ed91…`） |

**Figma 现场（接手先核对）**：

| 位置 | 现状 |
|---|---|
| `交互SOP模板库` `jQf7zj33pzOGsGKO4d73OO` | **已按项目分页**：`_staging` `3:10` / `官方1.14` `125:9364` / `蛋仔派对` `125:9365`；旧的 `部件 0:1`、`零件 3:9` 已删 |
| `官方1.14` 页 | 顶部 `103:297` / 章节 `103:306` / 簇 `103:342` |
| `蛋仔派对` 页 | 顶部 `110:74` / 章节 `110:86` / 簇 `110:114` / 结尾 `110:119` + 零件 3 个（`-完成` / `标签` / `num`） |
| `_staging` `3:10` | 官方1.14 原稿 `94:3500` + 蛋仔原稿 `5:5495`（顶部 `5:5497` / 标题 `5:5501` / 文档说明 `5:5524` / 章节 `5:5778` / 章节标题 `5:5533` / 簇 `5:5784` / 结尾 `5:5987`） |
| `SOP 校验沙盒` `0eoR7aPlpzIva8IdWATWkL` | 素材占位 `63:59`、HUD 验稿 `90:2985`（23 个配图文案已手工居中）、用户原稿副本 `99:4230`、蛋仔终版 `116:4219`（含 `03` 章节 + 手改/冲突验证痕迹）、`122:2760`（需求组槽位验证）。**`模板` 组件 `85:1494` 已丢失**（用户明确不重建） |
| `~/.game-interaction-sop/templates/官方1.14.json` | `103:*` keys + geometry（含 `sectionShell`）；备份 `.bak-20261029` |
| `~/.game-interaction-sop/templates/蛋仔派对.json` | `110:*` keys + geometry（`rootGap 60` / `docPadding` / `footerGap 200` / `bubbleGrid` 三点 / `badgeSize 63`），`badgeSlot: container`；备份 `.bak-20261030` |
| `.interaction-sop/template.json` | 当前为 `官方1.14`（临时切项目时改它，验证完记得切回） |
| `~/.game-interaction-sop/template.json` | **legacy 用**（`resolveTemplateConfig`），本次新建了一份 = 官方1.14；模板包查找**不看**这个文件（见坑 27） |
| `~/.game-interaction-sop/templates/default.json` | **本次新建**：= 官方1.14 包。任何没有本地配置的项目都会走库模式（不再要求打开模板文件） |
| 多窗口现场（22:50 观测） | 三个桥：9223 `39504`、9224 `33496`、9225（当前会话，`portFallbackUsed: true`）；插件连在 9225 的 `kiroro主串联` |

**坑位（累积）**：1（端口，已修）/ 2（`phase=verify` 不可用）/ 3（发布后 import 假死，沙盒要去 `Assets → Libraries` 关开一次）/ 4（大图截图用 `exportAsync`）/ 5（补标号容器要扫产物）/ 6（`overview.*` 标在 `#Content`）/ 7（模板空槽标 `template`）/ 8（配图按填充类型判断）/ 9（簇级改动两种路径）/ 10（标号网格按 1920×1080 定义）/ 11–14（run、归一化、配图判定、badgeSlot 传参）/ 15（verify + 截图要切 active file）/ 16–18（外框、标题间距、文案框）/ 19（编译要库文件 active）/ 20–21（配图实例一次 exec、几何来源）/ 22（端口，已修）/ **23（母版 frame 默认裁剪：三角/数字落在框外会被裁掉，母版必须 `clipsContent = false`）** / **24（改库后不发布 → 跨文件 import 挂 30s；发布 + Libraries 关开才能好）** / **25（手工改 `.interaction-sop/template.json` 时不重拷就会用旧副本，`bubbleGrid` 曾因此不生效）** / **26（worker 重启后旧 bridge child 不死：新旧 child 分占 9223 / 9224，插件只连其中一个 → 渲染报 `Cannot connect`，而代理的 `figma_execute` 正常。判定方法：看报错里的端口号与 `figma_get_status` 的端口是否一致；处理：杀掉所有 `figma-console-mcp` 子进程再 `touch dist` 换 worker。**已加自检（`36431bd`）**：worker 起来后异步读一次子进程端口，退端口就清掉占位者并留一条可搜的 `WARNING: bridge child fell back`——不自动重启子进程，实测抢不回端口还拖慢启动）** / **27（找不到模板包会**静默**退回「克隆模板文件里的 `1:14`」老路，于是报「请打开模板文件插件」，让人误以为组件库没生效。模板包查找顺序：`$GISOP_TEMPLATE_PACK` → `<cwd>/.interaction-sop/template.json` → `~/.game-interaction-sop/templates/<项目名>.json` → `templates/default.json`；**注意 `~/.game-interaction-sop/template.json` 不在这个顺序里**（那是给 legacy 的 `resolveTemplateConfig` 用的）。已补 `templates/default.json`，但代码仍是静默降级，未改成显式报错）** / **27-fix（2026-10-31，`make-pack-resolution-observable`）：模板包查找改为带轨迹（`resolvePackWithTrace`，4 个候选各记 `missing` / `invalid` / `incomplete` / `hit`）；渲染返回 `pack{path,origin,project,components,capabilities}`，缺包时 `packMissing:true` + `packCandidates`；`$GISOP_TEMPLATE_PACK` 显式路径坏掉 → `V2_TEMPLATE_PACK_MISSING`（不再被 `default.json` 顶上）；`template.fileKey/nodeId` 与 pack 查找无关，命中时传了给 `V2_W_TEMPLATE_ARG_IGNORED`。**另外 vitest 里加了 `GISOP_TEMPLATE_PACK=off`**，机上的 `default.json` 不再污染老测试（以前「用完必须删」的注意事项作废））** / **28（多开 CodeMaker 窗口 = 多套引擎 = 多个 figma-console 子进程，各自占 9223/9224/9225；插件只会连其中一个，于是「我这边的工具调用」可能连不到你正在看的文件。判定：`figma_get_status` 里 `otherInstances` 非空、`portFallbackUsed: true`。临时处理：只留一个窗口跑图，或杀掉全部 `figma-console-mcp` 再重启当前窗口的 MCP）** / **29（`growHintTexts` 被喂了正文 id：`finishBlockFigures` 收尾时传的是 `updates.map(nodeId)`，正文被拉宽到 ≥480、设 `HEIGHT`、**设 `CENTER`**、还按组居中挪位。真机「102 条正文全居中」的真凶是它，不是样式继承。已修：只传占位文案 id（`hintUpdateIds`）。2026-10-31）** / **30（多部件 + `sectionShell` 时同步恒为空却报成功：`snapshot.ts` 只扫容器直属子级、`layout.ts` 用「第一个章节的父级」推容器，而每章各有一层「章节外框」。症状是 `ok:true, changes:[]` + 所有章节 `designer-deleted` + 每层壳 `foreign`。已修：章节按 stamp 全树收集、结构层不进 foreign、渲染期给壳补 `template` 标（`resolve-sections-under-shell`）。2026-10-31）**

**接入 / 推广清单（给其他团队装的时候照着走）**：

前提认知：**开插件的是「目标文件」（要写进去的那份文档），不是模板文件**。组件库按 key 导入，不需要打开库文件或模板源文件。

| # | 步骤 | 怎么验 | 漏了会怎样 |
|---|---|---|---|
| 1 | 装 MCP（`figma-interaction-doc-engine`），`FIGMA_BACKEND=figma-console` + `FIGMA_ACCESS_TOKEN` | `figma_get_status` 返回 connected | 所有 figma_* 工具不可用 |
| 2 | 放模板包：`~/.game-interaction-sop/templates/default.json`（含本团队库的组件 key），或项目内 `<项目>/.interaction-sop/template.json` | 渲染 warnings 里没有模板包相关告警 | **静默退回克隆 `1:14`，然后要求打开模板文件（坑 27）** |
| 3 | **库权限**：`交互SOP模板库`（`jQf7zj33pzOGsGKO4d73OO`）分享给使用者，或让他们复制组件到自己库并生成自己的 key | 目标文件里 `importComponentByKeyAsync('<chapter key>')` 成功 | key 解析失败 / import 挂 30s |
| 4 | 改库后必须**发布**，使用方文件 `Assets → Libraries` 关开一次 | 渲染 warnings 为空 | 跨文件 import 假死（坑 3） |
| 5 | 打开**目标文件**的 Desktop Bridge 插件 | `figma_get_status.connectedFiles` 里有目标文件 | 渲染报 `Cannot connect` |
| 6 | 冒烟：渲染一份 3 行示例 md | `sectionCount` / `clusterCount` 正常、无 warning | — |

**推广时的两个隐性坑**：
- 库 key 指向**你的**库文件；对方没权限就什么都拉不到（步骤 3）
- 对方同时开多个 CodeMaker 窗口会出现多个桥抢端口（坑 28），表现为「插件明明开着却说连不上」

**待办清单（按优先级）**：

- [x] **把「找不到模板包」从静默降级改成显式告警/错误**（2026-10-31，`make-pack-resolution-observable`）：返回值带 `pack` 摘要 / `packMissing` + `packCandidates`；`$GISOP_TEMPLATE_PACK` 指向坏文件 → `V2_TEMPLATE_PACK_MISSING`
- [ ] 常驻桥继续做的前提：先解决「child 抖动时 worker 退出」与「supervisor 重试耗尽后整个服务消失」；否则保持 `GISOP_BRIDGE_HOST` 关闭
- [ ] 用真实需求 md（7 章 / 20+ 簇 / 多配图）跑一遍完整渲染 + 同步，验证长文案换行、标号数量、配图排版、同步耗时
- [x] **同步（reconcile）真机验证**（2026-10-30 15:25，`116:4219`）：dryRun 计划正确；插入新章节 `03` 成功（章节标题 / 标号 / 簇全带上）；`底部留白` 作为 foreign 保留；设计师手改 → `preserved: hand-edit` 且画布不被覆盖；md 与画布都改 → `conflicts` 列出、画布保留。**已知坑：桥中途掉线时同步会在 `fill.chapterN` 报 `Unable to establish connection to Figma after 10 seconds`，重试即可（不是同步逻辑问题）**
- [x] **桥抖动两道防线**：同步中途掉线整轮重试一次（`reconcileWithRetry`，只对瞬时连接错误，5s 间隔，3 条测试覆盖）；开写前探活代码保留但**默认关闭**（`GISOP_PREFLIGHT=1` 才开）——真机上出现过「探活报 Cannot connect、直连 figma_execute 正常」的假阴性
- [x] **Worker 重启后旧 bridge 子进程不死**（本会话耗掉约 1 小时）：已加端口自检 `36431bd`——起来后异步读子进程端口，退到 9224 就清掉占位者并打 `WARNING: bridge child fell back`；不自动重启子进程（实测抢不回端口、还拖慢启动）
- [x] **蛋仔顶部 `需求组名称` 槽位**：在库组件里补（克隆 `策划` 行，标签 `需求组` + 值 `需求组名称`），渲染 `122:2760` 实测写入 `局内交互`，warning 消失
- [x] **`官方1.14 / 顶部` 的总览槽位**：复查发现早已齐（`功能背景` / `核心交互` 各带 `#Title` + `#Content`），渲染 warnings 为空，无需重编
- [ ] figma-console 常驻 sidecar：**已写但默认关闭**（`GISOP_BRIDGE_HOST=1` 才启用，代码在 `src/server/bridgeHost.ts` + `bridgeSocketTransport.ts`，5 条测试）。真机跑通了一轮（宿主 → 子进程占 9223 → MCP 握手成功），但暴露四个新边角：① 固定中转端口会被别的软件占（豆包占过 9222）→ 改临时端口 + 端口公告文件；② Windows 上 `spawn('npx')` 必须 `shell: true`；③ child 一抖 worker 就 exit，宿主重启 child 造成抖动；④ supervisor 重试耗尽后整个 MCP 消失。要继续做，先解决 ③（宿主 child 退出时不要一刀切掉客户端 socket）和 ④（supervisor 起不来时保底仍能服务）
- [ ] 职能标签做成模板那种「彩色 chip」（现渲染是彩色文字；用户看过实际效果后认为已足够像模板，**暂不做**）
- [ ] 可选：蛋仔图上标号 63px 偏小（用户确认**不改**）
- [x] **4 个 change 已归档**（2026-10-30）：`engine-multi-part-template-render` / `template-compile-slim-parts` / `template-adaptive-shell` / `template-geometry-capture` → `openspec/changes/archive/2026-10-30-*`；主 spec +21 增 / ~2 改。归档时把 geometry-capture 的 MODIFIED 头从「配置文件形状」改成主 spec 里实际存在的「项目模板包」，否则合并失败

**门槛**：`npm run build` + `npm test`（484）+ `openspec validate --all --strict`（17）

## 上一轮快照（2026-10-29 20:10）

**一句话**：簇的 run 契约已落地并真机验收——编译保留**一个完整 run**（正文不裁、配图 GROUP 保住矩形+占位文案、孤儿职能帧清零），渲染未使用的配图槽**整组隐藏**；`官方1.14` 已重编、发布、回填 key，沙盒渲染 `87:583` 结构正确。

**代码状态**：`npm run build` + `npm test` **454/454** 通过，`openspec validate --all --strict` **18/18** 通过。`slot-run-contract` 已实现、真机验收并归档（`openspec/changes/archive/2026-10-29-slot-run-contract`），提交 `6b87c9b`。

| 类别 | 内容 |
|---|---|
| 共享规则 | 新增 `src/v2/template/runs.ts`：`splitRuns()` 唯一边界规则 + `isCompleteRun` / `firstCompleteRun` / `runMemberIds` / `isFigure`；编译 / 渲染 / 同步三端共用 |
| 编译瘦身 | `slimParts` 按 run 保留第一个完整 run，其余连根删；取消「正文裁到 1 条 / `#Title` 裁到 1 个」 |
| 配图归一 | 产物里的 `配图` 一律 GROUP（矩形 + 占位文案）；新增后端 `groupNodes` / `createText`，裸矩形包壳；删掉 `replaceWithPlaceholder` |
| 探针 | `compile/run-contract.ts` 两段：写画布前预检原稿、瘦身后校验产物；违反 → `V2_COMPILE_RUN_CONTRACT_BROKEN`（瘦身后失败会留下已建组件，报告列 id） |
| 渲染 | `fillGroupSlots` 用共享规则；未使用的配图槽按「矩形 IMAGE 填充 + 占位文案对账」判定后**整组隐藏**（只藏矩形会留下「配图占位：待手动替换」） |
| 官方1.14 | 顶部 `103:297` / 章节 `103:306` / 簇 `103:342`，keys `105c8a75…` / `96173277…` / `76c4ed91…`，已回填 `官方1.14.json` 与 `.interaction-sop/template.json`（无 BOM）；`94:*` / `100:*` / `102:*` 三组旧组件已删除 |
| 章节外框 | 模板的「黑色边距 + 卡片底色」来自两层外框（`Comp_1` pad 64 / `#000000`，`需求目标` pad 64 / `#161616`）。`TemplateGeometry.sectionShell` 采集 padding + 填充，渲染按层建框并刷色（3690 → 3562 → 3382，左右 128/180，上下各 128，段间 256）；无采集值的老包不受影响 |
| 标题间距 | `buildChapterShell` 的 `左列 itemSpacing`：标题在章节内时按「主图顶 − 标题底」算（官方1.14 = 40），不再写死 24 |
| 渲染实测 | 真机文档 `变色龙通用HUD规范` → 沙盒 `90:2985`：1 章 7 簇、16 个配图占位（与 md `配图：` 数一致）、2 个无图簇的空槽全隐藏、标号 1–7 不重叠、主图占位文案在位 |
| 配图文案 | 占位文案框从定宽单行改成「组宽 − 40 + `textAutoResize = HEIGHT`」，长描述不再被省略号截断（`setTextAutoResize` 是新增后端方法） |

**Figma 现场（接手先核对）**：

| 位置 | 现状 |
|---|---|
| `交互SOP模板库` / `部件` `0:1` | `官方1.14` 新三件（`100:*`，published）+ 三个 `94:*（旧）` 回滚点 |
| `交互SOP模板库` / `_staging` `3:10` | `官方1.14 模板（_staging）` `94:3500`（标题 `94:3501` / 总览 `94:3518` / 界面说明1 `94:3530` / 说明块01 `94:3532` / 章节标题 `94:3608` / 气泡 `94:3599`）+ 蛋仔原稿 `5:5495` + 蛋仔模板 `6:8172` |
| `SOP 校验沙盒` `0eoR7aPlpzIva8IdWATWkL` / `Page 1` | 素材占位 `63:59`、真机验收稿 `90:2985`（其余实验产物已删） |
| `~/.game-interaction-sop/templates/官方1.14.json` | 新 keys + geometry；上一版备份 `官方1.14.json.bak-20261029` |
| `.interaction-sop/template.json` | 当前为 `官方1.14`（本轮已从蛋仔切过来） |

**本轮新增坑（都踩过）**：

11. `cloneSlimPart` 在插件里还有一份「按名字裁簇」的旧逻辑（`bullets.slice(1)` / `#Title slice(1)`），会在引擎瘦身之前先把 run 裁坏 → 已删掉该分支，簇只由 `slimParts` 处理
12. 归一化的「内容行」判定只排除**第一个**配图槽，第二段 run 的 `配图占位文案` 会被改名成 `正文/规则` → 现在排除全部 `配图` 子树
13. 配图槽的「用没用上」不能读 GROUP 的 fills（组恒为空），也不能只按序号 → 用「组内 `配图占位` 矩形 `hasImageFill`」+「占位文案是否等于 `配图占位：<md 描述>`」对账
14. 编译给「散落标号」模板补容器时，能力值必须传 `badgeSlot: manual` + `badgeContainerSourceId`，传 `container` 会跳过补容器并留下 `V2_RENDER_BADGE_MASTER_MISSING`
15. `phase=verify` 仍不可用（坑 2），本轮用「沙盒 import 三个 key + 手写 pack」；`figma_capture_screenshot` 要先把 active file 切到沙盒（`figma_navigate`），否则报 `Node not found`
16. 「章节没有黑色边距」的根因不是渲染丢了 padding，而是**编译只产出了最里层 `界面说明1`**，外面两层带 padding 的框（`Comp_1` / `需求目标`）没被带出来；修法是把这条 padding 链采进 `geometry.sectionPadding`，渲染套回
17. `buildChapterShell` 里标题与主图的间距旧公式只在「标题在章节外」时成立（`src.y - titleBottom`），标题本来就在章节内时会算成负数并回落到写死的 24 → 现在补了「主图顶 − 标题底」分支（官方1.14 = 40）
18. 配图占位文案的框是模板给的定宽单行，长描述会被省略号截掉；写入后要 `resizeNode` 到组宽并 `textAutoResize = HEIGHT`，否则「配图占位：准备阶段与猎人…」这种一眼看不到关键信息
19. 编译必须在**库文件为 active file** 时跑：active 在沙盒时 `staged` 节点会全部报「在库文件里找不到」（节点其实还在）；渲染则相反，要切回目标文件
20. 原稿的配图位常常是**截图实例**（蛋仔 872×490），实例不能当填图目标；而且「换矩形 → 包 GROUP → 摆文案」分三次 RPC 做会读到没结算的坐标，文案必错位（真机连踩两次）。已收成一个后端方法 `groupFigure`，一次 exec 内完成
21. 几何采集别用原稿当唯一测量源：原稿没有统一槽位名时 `主图占位` 找不到 → 主图尺寸/占位色从**产物**量，标号点位从**原稿**量（`badgeSourceId`）
22. ~~端口不稳：同时存在两个 worker 时 probe 说「已连 9224」但 execute 去 9223~~ **已修**：见坑 1；启动日志会打印 `reclaimed preferred port 9223 from pid=<pid>`，出现 `left as-is` 时说明占用者不是 figma-console 进程

**待办清单（按优先级）**：

- [ ] 小变更 `bridge-port-stability`：`npm run build` 换 worker 时旧进程仍占着 9223，新服务退到 9224 → 插件（只认 9223）永久失联，只能人工重开插件。目标：新 worker 启动前清掉占端口的旧进程 / 固定 9223，让插件自动重连
- [ ] figma-console 改成常驻 sidecar（脱离 worker 存活），免掉「build 后重开插件」这一步
- [ ] 蛋仔派对：新产物 `110:74 / 110:86 / 110:114 / 110:119` 已编译（结构自检通过：配图 GROUP 872×490 + 占位文案在位），**待人工发布 4 个 → 回填 `蛋仔派对.json`（badgeSlot 写 `manual`，没有气泡容器）→ 渲染验证深色底与 GROUP 配图**
- [ ] 蛋仔缺标号容器：`17:1535`（原 1:14 气泡来源）已失效且查询会超时；要修需重新提供气泡或改用 94:3599
- [ ] 职能标签做成模板那种「彩色 chip」（现渲染是彩色文字）
- [ ] `template-geometry-capture` 变更收尾：tasks 4.2–4.4，然后 archive

**门槛**：`npm run build` + `npm test`（454）+ `openspec validate --all --strict`（18）

## 上一轮快照（2026-10-29 18:00）

**一句话**：parts 文档的**同步**（上一轮）与**几何/色彩采集**（这一轮）都已跑通真机；`官方1.14` 已按新流程重编并发布，渲染出来的底色 / 占位色 / 标号点位与模板一致。**卡住的下一块**是「簇的 run 结构」：编译瘦身把模板里的 run 拆坏了，渲染因此拿不到「小标题组 + 职能标签 + 正文 + 配图」的包裹关系。

**代码状态**：`npm run build` + `npm test` **437/437** 通过，`openspec validate --all --strict` 17/17 通过。最新提交 `db7d912`。

**这一轮做完的（都已提交）**：

| 类别 | 内容 |
|---|---|
| 同步（上一轮归档） | `parts-doc-reconcile-sync` 已 archive：parts 文档可 `target.rootId` 同步，手改保留 / 只改变化 / `V2_PACK_MISMATCH` 全验过 |
| 几何采集 | 新变更 `template-geometry-capture`（未归档）：`pack.geometry` 存 `docBackground` / `chapterWidth` / `mainImage` / `placeholder` / `bubbleGrid`（比例）/ `badgeSize` / `rootGap`；编译期实测 + sidecar 传给 verify 写 pack；渲染优先用、缺项回落旧常量 |
| 官方1.14 重编 | 顶部 `94:3785` / 章节 `94:3793` / 簇 `94:3829`，keys 已回填 `官方1.14.json`（旧包 `.bak`，旧组件改名带「（旧）」保留） |
| 编译修正 | 标号容器改为**扫产物**判断（造壳会丢 `气泡`）；`overview.*` 标打在 `#Content` 正文而非外层框 |
| 渲染修正 | 根帧 `counterAlign: CENTER`（部件宽度不同时不再贴左）；未使用的 `配图` 槽按**填充类型**判断后隐藏（有 IMAGE 的绝不能被藏）；总览 / 正文去掉 md 项目符号，避免「· - 文本」 |
| 渲染实测 | `85:1372`：底色 `#1E1E1E`、主图与配图占位 `#454545`、标号落模板点位 (761,164)/(636,267)、章节宽 3382 |

**下一个对话的第一件事：开变更 `slot-run-contract`（用户已同意方向，代码未动）**

已确认的缺陷（对比 `Agent草稿 / 1:44 说明块01` 与编译产物 `94:3829`）：

1. **`配图` GROUP 被拍平成 RECTANGLE**，`配图占位文案` 丢失 → 渲染没有占位文案、结构不符
2. **run 内正文从 ×2 变 ×1**：瘦身按「一条」收，没按 run 长度
3. **第二个职能帧 `Frame 427319721` 既没改名也没删**（孤儿节点）
4. **第二组的 `#Title` / 配图全删**，但不是按「保留一个完整 run、删整个多余 run」的方式

根因：`run` 概念只存在于渲染端的私有函数 `splitSlotRuns`（`render.ts`），编译端的 `slimParts` 完全不知道它。

提议的方案（写进新变更）：

- 新增共享模块 `src/v2/template/runs.ts`：`splitRuns(children)` 作为**唯一**边界规则
  - run 起始 `#Title`，内容 `职能标记` + `正文/规则`(≥1) + 可选 `配图`(GROUP)
  - `clusterGroups=none` → 整簇一个 run；`inline-subtitle` → `#Title` 当正文首行前缀，不产生 run
- 编译瘦身：**保留第一个完整 run**，其余整个 run 连根删；run 内条目数量保持模板原样；`配图` 必须保 GROUP + 占位文案
- 渲染填充：档数 = md `####` 组数，不够克隆 run、多了删 run
- 探针拦截：识别不出 run / run 内无正文 / 配图被拍平 → `phase=compile` 直接报 gap，不产出半截组件
- 测试固化：把 `1:14` 的两 run 形状做成 fixture（同 `danzi-shapes.ts` 套路），断言编译后=一个完整 run、渲染两档=两个 run、配图 GROUP 不被拍平

**做这个变更要付出的手工步骤**：改完 `slimParts` / 新增 `runs.ts` 后，需要**重编 `官方1.14` → 用户在 Assets 面板发布一次 → 回填新 key**（`phase=verify` 工具当前不可用，见坑 12，改用「key 在沙盒 import 冒烟 + 手写 pack」）。

**Figma 现场（接手先核对）**：

| 位置 | 现状 |
|---|---|
| `交互SOP模板库` / `部件` `0:1` | `官方1.14 / 顶部|章节|簇`（新，published）+ 三个带「（旧）」的旧组件 |
| `交互SOP模板库` / `_staging` `3:10` | `官方1.14 模板（_staging）` `94:3500`（含 标题组件 `94:3501` / 设计总览组件 `94:3518` / 说明说明1 `94:3530` / 说明块01 `94:3532` / 章节标题 `94:3608` / 气泡 `94:3599`）+ 蛋仔原稿 `5:5495` + 蛋仔模板 `6:8172` |
| `SOP 校验沙盒` `0eoR7aPlpzIva8IdWATWkL` / `Page 1` | `素材占位（验收用）` `63:59`（assetMap 用的假图源）+ 最近一次渲染 `85:1372` |
| `~/.game-interaction-sop/templates/官方1.14.json` | 新 keys + `geometry` 段（这是本轮的可见成果） |
| `.interaction-sop/template.json` | 当前指向**蛋仔**；做官方1.14 相关实验前先换过去（改完记得换回，且**不能带 BOM**） |

**已知坑（这一轮新增的，都踩过）**：

1. ~~`npm run build` 后 worker 换新，Bridge 常掉线~~ **已修（`bridge-port-stability`）**：worker 在 spawn 前抢回 9223（`reclaimPreferredPort`）并等到端口真能 bind（`waitUntilPortBindable`，避 TIME_WAIT），新服务固定落在 9223，不会再退回 9224。**边界**：worker 换人时子进程退出、插件 socket 必断，插件不自动重连，所以 build 之后仍需重开一次插件——但现在重开一定连对，也不会再出现「probe 说 9224、execute 打 9223」。彻底免掉重开需把 figma-console 做成常驻 sidecar（另开变更）
2. **`phase=verify` 走 worker 连接，插件重连后必报 `Cannot connect`**；等价做法：拿 key 在沙盒 `importComponentByKeyAsync` 冒烟 + 手写 pack
3. 发布后库同步期 `importComponentByKeyAsync` 会假死；沙盒看不到新库版本时，用户需在 `Assets → Libraries` 刷新或关标签页重开
4. `figma_capture_screenshot` / `exportNodeImage` 对整篇大图经常 10s 超时；可靠做法是 `figma_execute` 里 `exportAsync`（缩到 ≤1200px），输出会被持久化成文件，再用 PowerShell 解码成 PNG
5. 编译「补标号容器」不能按能力表判断，要扫产物（造壳会丢 `气泡`）
6. `overview.*` 必须标在 `#Content` 正文 TEXT 上，标到外层框 → 每次同步都报 `preserved: hand-edit`
7. 模板常驻空槽（配图 / 隐藏标号 / 主图占位文案）一律标 `template`，打成 `item` 会让同步每轮生成空 `delete` 或报 foreign
8. 判断「哪个配图槽放了图」必须按**填充类型**，按序号猜会藏掉真图
9. 簇级改动路径两种形态：插入 `01/3`、删除 `01/-簇四`
10. 标号网格是 1920×1080 定义的（第 3 个在 1700,280），缩放后 (1063,186) 是**正常值**

**待办清单（按优先级）**：

- [ ] 开 `slot-run-contract` 变更并实现（run 语法 + 共享 `splitRuns` + 瘦身按 run 裁剪 + 探针拦截 + fixture 测试）
- [ ] 重编 `官方1.14` → 发布 → 回填 key → 渲染对比（配图 GROUP、两档 run、职能 chip）
- [ ] 职能标签做成模板那种「彩色 chip」：现渲染是彩色文字，模板是带底色的标签（可加圆角背景填充，或回填 `roleBlock` 组件变体）
- [ ] 蛋仔包补 `geometry`（它的原稿标号被收口，量不到点位，其余项可采）
- [ ] `官方1.14` 的三个「（旧）」组件确认无回滚需求后删除
- [ ] `template-geometry-capture` 变更收尾：tasks 4.2–4.4，然后 archive

**门槛**：`npm run build` + `npm test`（437）+ `openspec validate --all --strict`（17）

## 旧快照（2026-10-29 04:00）

**一句话**：parts 文档现在**能同步了**（`target.rootId` 不再一律被 `V2_NOT_STAMPED` 拒），链路 A 全段真机跑通：渲染 → 手改一句 → 同步 → `preserved` 保住手改、`changes` 只含 md 改动的条目；模板重编后同步被 `V2_PACK_MISMATCH` 拒。

**代码状态**：进行中的变更是 `openspec/changes/parts-doc-reconcile-sync`（proposal/design/specs/tasks 齐，代码已落，`npm run build` + `npm test` **431/431** 通过）。

**这一轮做完的**：

| 类别 | 内容 |
|---|---|
| 打标 | parts 渲染结束调 `stampPartsDoc`：`doc` 带 `structure:'parts'` + `parts.packHash`；章节 / 簇 / 条目 / 槽位（顶部 header.*、说明栏 column、`#Title_Main`、主图、气泡、标号、母版 template）全打 |
| 结构档案 | `reconcile/structure.ts`：`LEGACY_PROFILE` / `PARTS_PROFILE`；`figureSlot` 区分「GROUP 包矩形」与「单层矩形」 |
| 入口 | 按 `doc.structure` 分派；`packHash` 不一致 → `V2_PACK_MISMATCH`；无标记仍 `V2_NOT_STAMPED`（不实现 adopt） |
| 快照 | parts 的条目在内容层里（`Group 1253` / `Frame 808`），按子孙遍历取条目；插入 / 移动落到 `itemsParent`；「有引擎子孙的外壳」不再算 foreign |
| scratch | 新增界面 / 簇时用 parts 管线造临时文档并打标，不引 `1:14` |
| 几何 | `parts/geometry.ts` 抽出章节高度、左列贴合、标号摆放；同步后对受影响章节重算，簇集合变了再 `relayoutBadges`（只重摆本次新增的标号，设计师挪过的不动） |
| 稳定性 | 冷启动首次进子树（scan / 删隐藏池）会超 Bridge 10s → 读操作套 `retryTransient`；隐藏池逐个删、删不掉只记 `V2_W_HIDDEN_POOL_LEFT` 软告警，不再整篇失败 |

**本轮真机验收（2026-10-29 午间，沙盒 `0eoR7…`，文档 `69:269`）**：
| 场景 | 期望 | 实测 |
|---|---|---|
| 打标对位 | 2 章 3 簇 4 条目 | `structure:parts` / `packHash` / section×2 / cluster×3 / item×4 ✓ |
| 无变化同步 | `changes: []` | ✓ |
| 手改保留 | `preserved: hand-edit` | ✓ |
| 改文字 | `update` 只动那一条 | ✓ |
| 换图 | `asset`，哈希 9d800e→a9785d，描边清空 | ✓ |
| 删条不重建 | `designer-deleted` 且跨多次同步粘住 | ✓ |
| 新增簇 | `01/3 insert`，标号 +1 在网格位 | ✓ |
| 删除簇 | 标号随之减少 | ✓ |
| 拖动标号 | 后续同步坐标不变 | ✓ |
| 包指纹变化 | `V2_PACK_MISMATCH` | ✓ |

**已知小尾巴（不影响验收）**：
- 标号 1/2 落在同一列（默认 8 气泡网格按 1920×1080 定义，缩到 1200×719 后会挤）—— 属网格数据，未动
- `需求组名称` 槽位蛋仔模板本身没有，渲染会出软告警（`V2_W_HEADER_SLOT_MISSING`）
- 顶部 `-未开始` 在零件实例内部，不可编辑，保持模板原样
- 同步时画布上的 `标号/母版` 会被报成 foreign（新渲染的文档已把母版标成 `template`，旧文档重渲一次即消失）

**链路 B 半程（2026-10-29 14:00，用 `官方1.14` 现成包，未重编）**：

| 项 | 实测 |
|---|---|
| 包切换 | `.interaction-sop/template.json` 换成 `官方1.14.json`（注意去 BOM）后 `loadPartsPack()` 正确识别 |
| 渲染 | `74:468`，2 簇 2 标号；`overview=two-frames` / `roleAnnotation=component-variant` 走通 |
| 幂等同步 | `changes: []`、`preserved: []`（修完三条后零噪音） |
| 手改保留 + 只改变化 | `preserved: hand-edit` + `changes: [01/2/#1 update]` ✓ |

**链路 B 逮到的问题（已修 2 条）**：

1. **模板常驻的空 `配图` 组被当成条目**：官方1.14 的簇带一个空配图槽，md 没写 `配图：` 时它还在；打标记成 `figure` 条目 → 每次同步都生成一条空的 `delete`。修法：未与 `配图：` 配对的配图槽标 `template`
2. **隐藏的残留标号 / 主图占位文案被报 foreign**：都是模板残留，改为标 `template`
3. **（未修，属编译输入缺失）** `官方1.14 / 顶部` 只有 9 个文本槽，**没有「功能背景 / 核心交互」**：编译时 `staged.topIntro`（源模板里的 `设计总览组件` `1:32`）没给，所以 `overview=two-frames` 与部件不符，渲染报 `V2_W_OVERVIEW_SLOTS_MISSING` 且总览内容丢失。要修就得把 `1:32` 一起粘到 `_staging` 后重编

**链路 B 全量重编（2026-10-29 15:20，官方1.14）**：

| 项 | 结果 |
|---|---|
| 重编输入 | `_staging` 上新粘的 `官方1.14 模板（_staging）` `94:3500`；staged = 标题组件 `94:3501` / 设计总览组件 `94:3518` / 界面说明1 `94:3530` / 说明块01 `94:3532` / 章节标题 `94:3608` / 气泡 `94:3599` |
| 产物 | 顶部 `94:3785`（`c0909c9f…`）、章节 `94:3793`（`87069e71…`）、簇 `94:3829`（`6f30cd0d…`）；旧的三件已改名带「（旧）」，未删 |
| 修复 1 | 章节走「造壳」后 `气泡` 不会跟着搬，而 `alreadyHasContainer` 按能力表判断说"有" → 现在改成**按产物实测**有没有容器 |
| 修复 2 | 总览槽 `overview.*` 的标必须打在 `#Content` **正文 TEXT** 上（旧路径如此）；打在框上会让每次同步都判成手改 |
| 渲染 | `80:436`：**总览回来了**（`1.功能背景 / 2.核心交互` + 正文）、职能标记 2 个组件变体、标号 (960,60)/(960,180) |
| 同步 | 幂等 `changes: []`；手改保留 `preserved: hand-edit`；md 只改总览一句 → `changes: [overview.coreInteraction update]` |
| 回填 | `phase=verify` 工具侧报 worker 连接失效，改用等价流程：新 key 在沙盒 import 冒烟通过 → 手写 `官方1.14.json`（旧包存 `.bak`） |

**下一步（下一个人从这里接）**：

- **进行中变更 `template-geometry-capture`**：schema/采集/渲染已落地并提交，真机验收只差蛋仔侧（它的原稿标号被收口成母版，量不到点位，仍走默认网格）
- **几何数据现状（2026-10-29 17:20）**：`官方1.14` 包已带 `geometry`——底色 `#1E1E1E`、主图/配图占位 `#454545`、标号落模板点位 (761,164)/(636,267)、章节宽 3382；蛋仔包仍无 `geometry`，行为同前
- **还需一块**：职能标记（`@GUI` 等）渲染成彩色组件变体要靠 `roleBlock` 回填；现在 `官方1.14` 渲染出来是纯文字
- `官方1.14` 的 `（旧）` 三件确认无回滚需求后可删
- 每次改动前的门槛：`npm run build` + `npm test`（437）+ `openspec validate --all --strict`

**这一轮新增的坑（别重踩）**：

1. **`template.json` 带 BOM 会静默失效**：`loadTemplatePack` 读不出 → 回落 legacy 路径，报的是「缺少设计总览 / 缺 @角色 行」这类无关错误。改配置文件用不会加 BOM 的方式写
2. 冷启动簇 key 后，第一次 `scanSubtree` / `deleteNodes` 会卡满 Bridge 10s；只重试读操作不够，**可重放的删除也要重试**（克隆重放会多一份，不能重试）
3. `npm run build` 后 worker 换新，Bridge 常需 10~20s 重连（端口还会在 9223/9224 之间跳）；渲染前先 `figma_get_status` probe 一次
4. 同步的 `place` 找不到锚点，多半是**条目容器层选错**：parts 的条目不在簇根节点下，插入要落到 `itemsParent`
5. 部件计数 / 指纹类判断错了症状最隐蔽：不报错，而是把引擎自己的节点当成「设计师删掉了」记进 `preserved.designer-deleted`
6. 配图 `item` 标必须 `captureHash`：不记 `imageHash` 的话，换图每次都被判成 conflict
7. 簇级改动路径有两种形态：插入 `01/3`、删除 `01/-簇四`；判定「簇集合变了」要用 `^\d{2}\/[^/]+$`，只认 `NN/N` 会漏掉删除
8. 标号网格是 1920×1080 定义的（第 3 个在 1700,280），换算到 1200 宽主图后是 (1063,186)——**不是** bug，别当缺陷改
9. **模板常驻的空槽不是条目**：配图槽、隐藏标号、主图占位文案都是「引擎自己的东西」，打标一律 `template`；打成 `item` 会让同步每轮都想去删一条空条目、或把它们报成 foreign
10. **`overview.*` 标的是正文 TEXT（`#Content`），不是外层框**：标到框上 → 每次同步都报 `preserved: hand-edit`
11. 编译的「补标号容器」不能按能力表判断「已有」，要**扫产物**：章节走造壳路径时 `气泡` 不会搬过来，能力表却说 container
12. `figma_compile_template` 的 `phase=verify` 走 worker 连接，插件重连后会报 `Cannot connect`（父进程 probe 正常）；等价做法是拿 key 在目标文件 `importComponentByKeyAsync` 冒烟 + 手写 pack

**旧快照（2026-10-28 23:30，仅作历史参考）**：

**一句话**：蛋仔这套模板已经**跑通完整链路**（编译 → 发布 → 刷库 → verify 回填 → 渲染 → 截图逐项目视），并修完了那一轮返工暴露的全部结构问题；三项「防返工」改进也做完了。下一步是端到端验收（见文末「验收剧本」）。

**代码状态**：最新提交 `0a04fb9`，`npm run build` + `npm test` **419/419** 通过。

**这一轮修掉的（都已在真机验证）**：

| 类别 | 内容 |
|---|---|
| 编译·空壳化 | 簇里的原稿媒体（3 张截图 + 小图）收成 **1 个 `配图` 槽**；`figure=none` 时全删 |
| 编译·顶部 | `策划 / UX` 行保留、值写 `/待补充`；槽位文本一律占位（`文档标题`/`YYYY.MM.DD`/`簇标题`/`正文占位`/`#单号`）；`文档说明` 里的区块标题（含「界面说明」）**拆平实例并保住文字** |
| 编译·章节 | 说明栏空壳高度归零；标题与图间距按原稿反推（蛋仔 60）；`气泡` 缩到主图尺寸（1200×719） |
| 编译·簇 | 标题让位给编号；角标与标题**中线对齐**、水平仍靠左 |
| 编译·顶部居中 | 「职能注意 + 标签行」整行居中，且**避让同行右侧块**（审核者） |
| 归一化 | `文档说明` 里的长单号认作 `易协作单号链接`；文档标题取标题行里那块大字 |
| 能力重算 | 说明栏被清空后，`figure / hiddenPool / numberBadge` 不再被误判成 none |
| 渲染 | 深色模板根帧用 `docBackground`（蛋仔 `#232429`）；主图占位按底色取灰阶；`@GUI` 等职能按 `ROLE_COLORS` 上色；嵌套空壳的配图就地填、多余槽删掉 |
| 契约 | 校验按模板能力放宽（`overview=none` 免总览、`roleAnnotation=inline-suffix` 免 `@角色` 行） |
| 工程 | **父进程常驻 + 可替换 worker**：`npm run build` 自动换 worker，不用再人工重启；渲染默认返回整篇截图；发布后 import 假死自动重试 |

**三项改进（防返工）**：`tests/v2/fixtures/danzi-shapes.ts` 固化蛋仔形状 + `tests/v2/danzi-shapes.spec.ts` 7 条断言；渲染默认出图；`src/server/workerLoop.ts` + `worker.ts` 免重启。

**已知小尾巴（不影响验收）**：
- 标号 1/2 落在同一列（默认 8 气泡网格按 1920×1080 定义，缩到 1200×719 后会挤）—— 属网格数据，未动
- `需求组名称` 槽位蛋仔模板本身没有，渲染会出软告警（`V2_W_HEADER_SLOT_MISSING`）
- 顶部 `-未开始` 在零件实例内部，不可编辑，保持模板原样

**下一步（下一个人从这里接）——两条端到端验收，都还没跑**：

- **链路 A · 日常使用（建议先跑）**：按 `~/.game-interaction-sop/templates/蛋仔派对.md-contract.md` 写一份真实 md（2~3 章、职能句尾、1~2 处 `配图：`）→ `render_v2_markdown_to_figma`（**默认回整篇截图**）→ 逐项看图（底色/占位/标号/标题/重叠/职能色）→ `assetMap` 指真实节点验配图 → 让用户在 Figma 手改一句 → 传 `target.rootId` 同步一次，验「手改保留 / 只改变化 / conflicts」
- **链路 B · 新项目生成模板**：建议拿 **官方1.14** 当被测（已有包，重编不破坏旧能力，风险最低）：重粘 `_staging` → 干跑看缺口 → 实跑 → 人工发布 → 刷库 → `verify` 回填 → 写配置 → 渲染 → 与重编前对比（总览 / 组件化职能 / 分组不能被改坏）
- 每次改动前的门槛：`npm run build` + `npm test`（419）+ `openspec validate --all --strict`（15）

**这一轮新增的坑（别重踩）**：

1. 渲染前复制的 `default.json` **必须用完立刻删**，否则 72 个老测试走 parts 路径全红（本轮又踩了一次）
2. 库发布后 Figma 后台同步期间，`importComponentByKeyAsync` 会**假死 30–40s** → 已加自动重试；人工排查时先等 10s 再下结论
3. 沙盒的库缓存有时 Assets→Libraries 刷不掉，需要**关掉文件标签页重开**
4. 常驻父进程**自己不能热替换**，只有 worker 能（改 `index.ts` 仍需重启一次；改其它文件不用）
5. `detachInstance` 会把实例的文字覆盖重置成组件默认值 → 拆平前后要**存/写文字**
6. 说明栏被空壳化清空后，能力重算**不能**把 `figure/hiddenPool/numberBadge` 判成 none
7. 「标签行居中」要按**可用宽度**算（避让同一行右侧块），且必须在**占位文本替换之后**算
8. 渲染的 inline 配图路径假设「正文是簇直接子级」；嵌套空壳（蛋仔 `Frame 808`）要走就地填充

**旧快照（2026-10-28 14:50，仅作历史参考）**：

**一句话**：蛋仔这套模板的自适应外壳 + 章节/顶部结构改造已经写完并 369 测试全绿，**但最后一轮重编验收没跑完**——库里蛋仔的 4 个部件被我清掉了，等下一个人重编 → 发布 → 回填 → 渲染。

**代码状态**：最新提交 `e4a2fb3`，`npm run build` + `npm test` 369/369 通过，`openspec validate --all --strict` 15/15 通过。

**Figma 现状（重要，接手先核对）**：

| 位置 | 现状 |
|---|---|
| `交互SOP模板库` / 部件 `0:1` | 只剩 `官方1.14 / 顶部|章节|簇` 三个；**蛋仔 4 个已删除** |
| `零件` 页 `3:9` | 空 |
| `_staging` 页 `3:10` | `局内相关交互` `5:5495`（蛋仔原稿副本）+ `模板 6:8172` |
| `~/.game-interaction-sop/templates/蛋仔派对.json` | **key 已失效**（指向已删除的 `50:*` 组件），等回填 |
| `~/.game-interaction-sop/templates/官方1.14.json` | 未动，仍然可用 |
| `SOP 校验沙盒` `0eoR7aPlpzIva8IdWATWkL` | 页面已清空，库里还有 `28:244` 的旧渲染垃圾可随时删 |

**下一步（按顺序，缺一步就白跑）**：

1. **重编蛋仔**（`figma_compile_template`，`write: true`）：

   ```json
   {
     "phase": "compile",
     "project": "蛋仔派对",
     "source": { "fileKey": "UYCJok3MXTWITMfeJSqEF6", "nodeId": "796:12489" },
     "library": { "fileKey": "jQf7zj33pzOGsGKO4d73OO", "pageId": "0:1" },
     "partsPageId": "3:9",
     "staged": {
       "top": "5:5501",
       "topBanner": "5:5497",
       "topIntro": "5:5524",
       "chapter": "5:5778",
       "chapterTitle": "5:5533",
       "cluster": "5:5784",
       "footer": "5:5987"
     },
     "badgeContainerSourceId": "17:1535",
     "capabilities": {
       "overview": "none", "clusterGroups": "none", "badgeSlot": "manual",
       "numberBadge": "instance", "roleAnnotation": "inline-suffix",
       "figure": "none", "hiddenPool": "ignore", "column": "right"
     },
     "write": true
   }
   ```

   注意 `badgeSlot` 必须传 `manual`（让编译补 `气泡`），补完产物会重算成 `container`；传 `container` 会跳过补容器，章节里就没有标号舞台。
   `_staging` 里原来的 `5:5538` / `5:5564` 已丢失，现用同目录的 `Group 2364`（`5:5778`）与 `Frame 1243`（`5:5784`）顶上。

2. **人工发布**：库文件 Assets 面板点一次发布（新增 4 部件 + 3 零件）。
3. **verify 回填**（`phase: "verify"`，`verifyFileKey: "0eoR7aPlpzIva8IdWATWkL"`，`components` 传刚发布的 4 个 key）。
4. **写配置**：`~/.game-interaction-sop/templates/蛋仔派对.json` 换成新 key，**`badgeSlot` 写 `container`**（产物里气泡与母版都在；探针因为气泡嵌在舞台里认不出，会保留 `manual`）。
5. **沙盒刷新**：`SOP 校验沙盒` → Bridge 插件关开 → `Assets → Libraries` 关开一次（否则跨文件 import 挂死）。
6. **渲染验收**：临时把 `蛋仔派对.json` 复制成 `default.json` → `render_v2_markdown_to_figma` → **用 `figma_capture_screenshot` 出图逐项目视** → 立刻删 `default.json`（不删会有 72 个老测试走 parts 路径而红）。
7. **清库**：`蛋仔派对 / 零件 / …` 旧变体集若残留，一并删掉再发布一次。

**这一轮改了什么（供验收对照）**：

- 章节：`左列(标题 + 舞台) | 说明栏` 的横向自动布局，根与左列都 HUG；舞台装 `主图占位`（灰底虚线）与 `气泡`（`标号/母版` 在里面）
- 顶部：`Banner + 标题行 + 文档说明` 纵向合成一个部件（新增 `staged.topBanner` / `staged.topIntro`）
- 顶部归一化：自由排版也能认（日期正则→更新时间、面积最大→文档标题、`UX/UI` 后 `/名字`→设计师）；只清「值」（`/人名`、`-状态`）和 `文档说明` 里的旧链接，标签保留
- 簇：原稿大截图（≥400×300 的实例）就地换成同尺寸 `配图占位`；编号在实例内部时，渲染按「父级是 Number 载体」结构写入，不依赖改名
- 标号：网格按主图实际矩形等比缩放（蛋仔 1200×745），不再全部落在 x=960 一列
- 根帧：纵向自动布局 + 白底；宽度建帧时一次算好，之后不再 `resizeNode`

**还没做的（决策项）**：`figure`（配图）仍然 `none`。蛋仔的配图槽是裸矩形（`43:41` 那一类），渲染端只认「GROUP 内含 `配图占位`」的形状。两条路早已对比过：A 编译期把矩形包成 GROUP（要重编+发布）；B 渲染端兼容裸矩形（约 30 行，零重编）。当时倾向 B，最后没定。

### 为什么这一轮反复返工（根因，写下来防止重犯）

1. **结构模型只来自官方1.14 一套模板**。章节=图区+说明栏、顶部=5 字段+总览、簇=平铺行，全是官方形状；蛋仔的 banner / 文档说明 / 章节标题外置 / 编号在实例里全部落在假设之外，于是每撞一条就补一次补丁。
2. **验证只到「出图成功」，没到「像不像」**。前几轮看的是 `summary`（几章几簇）和坐标不重叠，黑底、黑洞占位、标号漂成一列、顶部旧文案都是人眼看截图才发现的。
3. **缺蛋仔形状的测试**。fixture 全是官方形状，真机发现的每种新结构都是「先修代码再补测试」，测试没跑到前面。
4. **Figma 侧硬限制只能真机撞**（见下节坑清单）。

### 三项待办（优先级从高到低）

**① 把蛋仔形状写进测试矩阵**
- 目标：真机每发现一种结构差异，先在 `tests/v2/fixtures` 里有一个形状，再改代码
- 待覆盖：顶部三块合成 / 章节左列+舞台+说明栏 / 簇内大截图换占位 / 编号在实例内部 / 章节标题外置 / 气泡比主图宽 / 舞台与主图同宽
- 验收：新增 fixture 后，故意改坏对应逻辑能让测试红

**② 渲染后自动截图并逐项目视**
- 目标：渲染这类「看得见」的产物，不再只看 `summary`
- 做法：渲染完成后固定调 `figma_capture_screenshot`（节点 = rootId），把图贴进对话/交接记录；至少检查：底色、占位、标号位置、章节标题、有无重叠
- 验收：下一次渲染验收这一步不能再漏

**③ 免手动重启引擎**
- 现状：引擎进程启动时把 `dist/*.js` 读进内存，改代码必须人工重启（实测 CodeMaker **不会**自动拉起已退出的引擎，杀掉只会让工具报「服务器未连接」）
- 目标：`npm run build` 之后直接调工具就能生效
- 做法：父进程常驻持有 MCP 会话，业务子进程负责渲染/编译与 figma-console 子进程；父进程监听 `dist` 变化时换掉子进程（现有 proxy 层可复用），子进程通过内部 stdio 与父进程通信
- 已有半成品：`src/server/autoRestart.ts`（默认关闭，`GAME_SOP_AUTORESTART=1` 才启用；直接退出进程这条路已验证不可行，留着当参考）

### 本轮新增/加深的真机坑（都已写进代码）

| 现象 | 根因 | 处理 |
|---|---|---|
| 编译卡 10 秒，报 `Unable to establish connection` | 实例子层 id（`I123;456`）在 dynamic-page 下 `getNodeByIdAsync` 永不返回 | `deleteNodes` 跳过含 `;` 的 id；`normalize` 判定实例子层不改名；`slim` 候选过滤 |
| `chapter.fit` 压高度压坏 | 部件根是固定高 | 编译期上 auto layout，渲染跳过 fit |
| 章节宽度被算成 4206 | 开自动布局瞬间绝对定位子级仍参与排版 | 记原宽度、设完绝对定位再写回 |
| `layoutPositioning` 报错 | 父级未开自动布局时不允许设绝对定位 | 先开布局再设绝对定位，坐标另存再写回 |
| 根帧高度变 1 | `resizeNode` 把 HUG 翻成 FIXED | 宽度建帧时定好，之后不 resize |
| 归一化把 `气泡`/`舞台` 改名成 `主图占位` | 宽度相同/更宽，被当成图区 | 已有统一名就不再认领；`widestImageSlot` 排除气泡 |
| 顶部旧文案残留 | 自由排版认不出槽位且渲染静默跳过 | 归一化补启发式 + 只清值 + `fillTop` 出软告警 |

---

## 一句话现状（2026-10-26 的旧版本，保留作背景）


两个变更已完成并归档：**模板契约 + 只读探针**、**编译到组件库**。引擎现在能把任意 `ready` 的项目模板编译成我们库里 4 个原子组件并登记 key；**多部件渲染已实现并测试通过**（见文末「多部件渲染」一节），真机重编与验收待做。

已真机接入两套模板：`~/.game-interaction-sop/templates/蛋仔派对.json`、`官方1.14.json`。

## 关键地址（换对话后直接可用）

| 用途 | 值 |
|---|---|
| 源项目文件 | `Agent草稿` / `UYCJok3MXTWITMfeJSqEF6` |
| 模板库 | `交互SOP模板库` / `jQf7zj33pzOGsGKO4d73OO`；页：`部件` `0:1` · `零件` `3:9` · `_staging` `3:10` |
| 校验沙盒 | `SOP 校验沙盒` / `0eoR7aPlpzIva8IdWATWkL`（verify 只在这里跑） |
| 模板节点 | `796:12489` 局内相关交互（蛋仔派对）· `1:14` 模板（官方1.14） |
| 已发布组件 | 蛋仔派对 4 个 + 零件 3 个；官方1.14 3 个（无结尾） |
| 已登记配置 | `~/.game-interaction-sop/templates/{蛋仔派对,官方1.14}.json` |
| Bridge 端口 | 首选 `9223`；连不上先查僵尸进程（见下） |

当前工作区干净，最新提交 `ba44bbc`。

---

## 已完成

变更 `template-contract-and-probe` → 归档在
`openspec/changes/archive/2026-10-26-template-contract-and-probe/`

主 spec 已同步：

```
openspec/specs/template-contract/spec.md   6 条需求（新）
openspec/specs/template-probe/spec.md      6 条需求（新）
openspec/specs/engine-mcp-server/spec.md   +2 条需求（探针工具）
```

测试：`packages/figma-mcp-server` 231/231 通过；`openspec validate --all --strict` 11/11。

---

## 代码落点

```
packages/figma-mcp-server/src/v2/template/schema.ts     契约类型 + 8 能力枚举 + parseTemplatePack
packages/figma-mcp-server/src/v2/template-config.ts     四级查找 + loadTemplatePack（新增）
packages/figma-mcp-server/src/v2/probe/tree.ts          规约树 + walkStructured（INSTANCE 当叶子）
packages/figma-mcp-server/src/v2/probe/detect.ts        章节/簇/母版/能力判定（核心）
packages/figma-mcp-server/src/v2/probe/fingerprint.ts   形状指纹（不含文本）
packages/figma-mcp-server/src/v2/probe/index.ts         probeTemplate / probeFromTree / 报告
packages/figma-mcp-server/src/server/createServer.ts    注册 figma_probe_template
packages/figma-mcp-server/src/server/figmaConsoleBackend.ts  serNode 改同步 + characters 截 400
packages/skill/references/template-contract.md          契约权威文档（人/agent 读）
packages/skill/references/template-1-14.md              声明为「契约实现 #1」
packages/skill/phases/phase4-figma.md                   preflight 增加探针步骤
```

测试：

```
tests/v2/probe.spec.ts              20 例（两套真机结构 fixture + 三态 + 指纹 + badge 边界）
tests/v2/probe-readonly.spec.ts      3 例（零写入）
tests/v2/probe-tool.spec.ts          5 例（MCP 工具注册/入参/草案可落盘）
tests/v2/template-pack.spec.ts      10 例
tests/v2/template-pack-lookup.spec.ts 8 例
tests/v2/fixtures/probe-trees.ts   真机结构快照（1:14 / 798:17608）
```

---

## 契约要点（记住这四条就够）

```
1. 4 个原子部件：top / chapter / cluster / footer，各一个组件库 key
   （不用组件集+变体名，避免运行时"找不到变体"）
2. 8 项能力枚举，缺省值 = 官方 1:14：
   overview / clusterGroups / badgeSlot / numberBadge /
   roleAnnotation / figure / hiddenPool / column
3. 样式不进配置：字体/颜色/间距/标号形状靠克隆继承
4. 结构差异才进契约；新差异不能表达就拒绝，不临时加能力
```

类型 / 判定细则见 `openspec/changes/archive/2026-10-26-template-contract-and-probe/design.md` 的 **D12**（5 条真机判据）。

---

## 真机验收结果（可直接复跑）

```
figma_probe_template({nodeId:"1:14"})       ready · 1 章节 / 2 簇 · 能力全缺省
figma_probe_template({nodeId:"798:17608"})  ready · 2 章节 / 8 簇 ·
    none/none/manual/instance/inline-suffix/first-non-text/reuse/right
figma_probe_template({nodeId:"796:12489"})  ready · 3 章节 / 15 簇 · 14110 节点 · 17s
figma_probe_template({nodeId:"999:999"})    code=V2_PROBE_NODE_NOT_FOUND
```

指纹（证明只读）：`1:14 → 216c7c73…` / `798 → 8a371ee4…` / `796 → c47d41e9…`

---

## 未提交

工作区有未提交改动（12 个修改 + 12 个新增），**没有 commit**。换对话后第一件事可能需要：

```
git add -A && git commit -m "feat(template): contract v1 + read-only template probe"
```

---

## 下一个变更：`engine-multi-part-template-render`

渲染改成「导入 4 部件 → detach → append」，落地 8 项能力（含 `clusterGroups` / `hiddenPool` 两个填充算法的函数级分叉）。

开工前必须处理的三条已知债务：

1. **部件带着原稿内容**：编译是克隆母版，章节部件里仍有该项目当时的文案、截图实例与全部簇，渲染填充前必须清空
2. **标号摆位**：容器已统一（`badgeSlot=container`），但标号落点没算，渲染要做
3. **`md-contract.md`** 仍未生成（契约里只定义字段集与「模板结构为准」）

编译侧遗留（不阻塞渲染）：

- `1:14` 的部件仍依赖草稿里的组件（该模板无可收编的实例），所以 verify 只能在沙盒里跑
- 收编独立性（删源组件后不塌）未实测，已缓办

---

## 编译阶段落点（第二个变更）

```
src/v2/compile/index.ts        compileTemplate(compile|verify) 编排；含两页自动排版
src/v2/compile/parts.ts        planParts / buildParts（克隆→变组件→可见→锚点）
src/v2/compile/intake.ts       进门检查（齐全 / 类型 / 尺寸对探针 / 标号容器）
src/v2/compile/adopt.ts        adoptNestedParts（跨部件去重、变体集重组、内容闸门）
src/v2/compile/font-normalize.ts  Noto Sans SC 三档 + 字重映射
src/v2/compile/badge-container.ts 从 1:14 气泡克隆空容器
src/v2/compile/anchor.ts       三档锚点降级 + anchors 只写降级项
src/v2/compile/verify-capabilities.ts 产物能力重算（判不出的保留源值并记缺口）
src/v2/compile/preflight.ts    四条前置校验
src/v2/compile/backfill.ts     真 import 冒烟 + template.json 组装自检
src/v2/compile/errors.ts       8 个错误码
```

后端新增能力（`figmaConsoleBackend.ts`）：`createComponentFromNode`（GROUP 先套 FRAME）、
`combineAsVariants`、`setPluginData`、`renameNode`、`readComponentKey`、`importComponentByKey`、
`normalizeFontsInSubtree`、`adoptInstances`（`getMainComponentAsync`）、`createInvisibleAnchor`、
`setNodeVisible`、`arrangePageChildren`。

SOP：`packages/skill/references/template-compile.md`。

测试 304 例，全部通过。

### 编译阶段真机验收（2026-10-27）

```
蛋仔派对 796:12489  4 部件 + 收编 标签6变体/num/-完成 + 跳过 72 个内容实例
                    发布 → verify 4 key 全取到 → 登记配置
官方1.14 1:14       进门检查 3 项尺寸全对 → 3 部件（无结尾）
                    发布 → 沙盒 verify 3 key 全取到 → 登记配置
能力                numberBadge:instance / roleAnnotation:inline-suffix /
                    clusterGroups:none 均如实保留；唯一差异 badgeSlot manual→container（预期）
源模板              preflight 指纹一致，零写入
```

踩过并已修的真机坑（都写进了代码或文档）：

1. `createComponentFromNode` 拒绝 GROUP 直转 → 先套同尺寸 FRAME
2. `mainComponent` 在 dynamic-page 下必须 `getMainComponentAsync`
3. 隐藏的簇母版克隆后要强制可见，否则整簇隐形
4. 图层还嵌在 COMPONENT 里时不能转组件 → 先挪到零件页
5. 部件里看不到 `overview` / `roleAnnotation` 时不能判 `none`，要保留源值
6. 冒烟在源文件里 import 会因依赖成环超时 → 改沙盒
7. 项目名含 `:` 无法做配置文件名 → 命名闸门

---

## 已知遗留

- **项目名更正（2026-10-27）**：`796:12489` / `798:17608` 属于 **蛋仔派对**，归档变更里写的「惊魂寻宝队」是错的。归档文件不改（当作历史），现行文档与库内组件命名已改为 `蛋仔派对 / 顶部|章节|簇|结尾`、`蛋仔派对 / 零件 / …`。
- **端口漂移（2026-10-26 踩过）**：连续重启 MCP 时旧进程不退、继续占 9223–9232，新进程一路上漂（9229→9230…），插件只认 9223，表现是「重启后插件连不上 / 显示已连接但工具报 Cannot connect」。排查与清理命令见 `packages/figma-mcp-server/docs/INSTALL.md`「重启引擎后 Bridge『坏了』」。本次已一次性清掉 7 个僵尸进程。
- 14000 节点文档扫描约 17s；超时自动降级到 1/4 预算并把结论降为 `needs-anchor`（不会误判 non-conformant）
- `badgeSlot=manual` 的项目，图上标号仍需人工摆位（`796` / `798` 都是）
- 一项目一套模板；多套留到之后
- `md-contract.md` 的生成逻辑未做（契约里只定义了字段集与「模板结构为准」原则）
- `796` 的 `1:14` 判定里 `#Name` 在 `#Name/界面名称` 框内、主图在 `rec组` 内，fixture 已按真机结构重写，勿按旧文档假设改回

---

## 多部件渲染（2026-10-27，代码完成，真机待验收）

变更：`openspec/changes/engine-multi-part-template-render/`（proposal / design / specs / tasks 齐备）。

代码落点：

```
src/v2/template-slots.ts             统一槽位命名表（唯一真源）
src/v2/compile/normalize-slots.ts    编译期改名（幂等、关键槽位缺失即拒绝）
src/v2/compile/badge-container.ts    + ensureBadgeMaster（容器收口唯一隐藏母版）
src/v2/compile/md-contract.ts        md-contract.md 正文生成
src/v2/render/parts/index.ts         导入 → detach → 拼装 / 清空原稿 / 标号 / 两遍布局
src/v2/render.ts                     按模板包分派 parts|legacy（stderr 打印 render mode）
```

行为要点：

- 有模板包（top/chapter/cluster 三 key 齐全）走 parts；否则**完全回落旧路径**
- 槽位只按统一名取；缺失报 `V2_RENDER_PART_SLOT_MISSING`，不猜形状
- 冲突在建画布前拒绝：`V2_RENDER_OVERVIEW_UNSUPPORTED` / `V2_RENDER_SUBGROUP_UNSUPPORTED`
- 标号：容器内克隆隐藏母版、按 8 宫格摆位；无母版报 `V2_RENDER_BADGE_MASTER_MISSING`
- `md-contract`：`verify` 报告带 `mdContract`；新增只读 `phase: "contract"`（不连 Figma）

测试：`packages/figma-mcp-server` 334/334 通过，含 `render-parts-equivalence`（同一份 md 在 1:14 上新旧路径的槽位文本一致）。

真机待做（tasks 10.x）：

1. 沙盒里用 `官方1.14` 包渲染样例 md，新旧路径逐节点比对
2. 重编 `蛋仔派对`（改名 + 母版收口）→ 人工发布 → 沙盒 `verify` → 回填 key
3. 落盘两份 `md-contract.md`，抽查禁写清单
4. 已知限制：`badgeSlot=manual` 仍不摆标号；parts 文档暂不支持 reconcile 同步

### 真机进度（2026-10-27 晚）

已完成：

- `官方1.14` 四部件在沙盒渲染成功（root `5:501`，顶层不重叠、原稿已清空、标号 1/2 正常）
- `蛋仔派对` 重编成功并**已发布**，新 key 已回填 `~/.game-interaction-sop/templates/蛋仔派对.json`（旧配置备份 `.bak`，旧 4 个组件已从库里删除）
- 新 4 个 key 在沙盒 `importComponentByKeyAsync` 冒烟通过（8–143ms）
- 归一化实测正确：`Frame 1243 → Text`、`Slide 16:9 - 25 → 主图占位`、`序号 → #Title_Main`、`image 37964 → 配图`、`num`(+内层文本) `→ Number`、`Frame 4273… → 职能标记`
- `md-contract.md` 已生成到 `~/.game-interaction-sop/templates/蛋仔派对.md-contract.md`

卡住的点（**下次优先解决**）：

蛋仔章节部件编译后仍有 **7235 个节点**（原模板 5 个簇全带进来了）。渲染在它上面扫描/删除时插件被压垮，报
`deleteNodes(39): Unable to establish connection to Figma after 10 seconds`。

结论：**部件应该在编译期就做成空壳**，而不是让渲染去删：

| 部件 | 编译期应收口到 |
|---|---|
| `chapter` | 图区 + 空 `Text` 说明栏 + `气泡`(仅母版) — 不留任何簇 |
| `cluster` | 编号 + 标题 + 1 条 `正文/规则` + 1 个 `#Title`(若有) + 1 个 `配图`；隐藏备用池保留 |

顺带确认的坑：

- `figma_reconnect` / 引擎内部 backend 与直接 `figma_execute` 是两条通道，库文件发布会短暂让跨文件 import 挂起 → 沙盒里 Assets→Libraries 关开一次即可
- 扫描预算默认 500 会触发逐节点 BFS（几千次 RPC）；已提到 20000，删除已分批、超时 30s
- 沙盒里 `蛋仔验收` 页与半成品已清掉；`5:501`（1.14 验收产物）保留

下一步建议（新变更 `template-compile-slim-parts`）：

1. 编译期空壳化 4 部件（上表）
2. 重编蛋仔 → 发布 → 冒烟 → 回填
3. 再跑蛋仔样例渲染验收

### 2026-10-28 更新：蛋仔真机渲染已通

- 编译改为「造壳」：`buildChapterShell` 新建同尺寸外框 + 空图区矩形 + 同属性空说明栏，**不再克隆 7000 节点章节**（克隆会撞 Bridge 10s 传输上限）
- 簇改用小簇 `Frame 1245`（5:5564），归一化/空壳化都在秒级
- 蛋仔新 key（已发布 + 沙盒 import 冒烟通过）：
  - 顶部 `2756b03240e7d6135f43e540fd22ea3e23ad0c04`
  - 章节 `e815d0e4ece7fc4dc0bfcf9fc6ec4a7be29be903`
  - 簇 `2f2354780b9b2b7df7aaeeeadd059c743f35b1a7`
  - 结尾 `8727d5780ce22edb83c762f6d1bf37489b125fc6`
- 沙盒渲染成功：root `19:1123`（2209×12992，两章不重叠、3 簇、标号 1/2 按网格、原稿无残留）
- 库已清理：删掉 52 个废弃组件，只留 官方1.14×3 + 蛋仔×4 + 蛋仔零件 9
- 配置与契约已更新：`蛋仔派对.json`（`badgeSlot: container`、`figure: none`）、`蛋仔派对.md-contract.md`

尚未做：章节高度贴合内容 + 标号克隆改名（`c699e1a` 已提交，下次重启引擎生效）；`figure` 暂为 none（配图槽是裸矩形，渲染暂不填）。

---

## 当前状态快照（2026-10-28 02:00，换对话前）

### 代码

- 最新提交 `e7dd1b5`（`git log --oneline -8` 可见最近一串小提交）
- 工作区干净；`npm run build` 通过；`npm test` **342/342**；`openspec validate --all --strict` **14/14**
- 两个变更目录：
  - `openspec/changes/engine-multi-part-template-render/`（主体，tasks 仅剩 10.2/10.4 未勾）
  - `openspec/changes/template-compile-slim-parts/`（空壳化，tasks 剩 6/7 真机项）
- 关键实现：
  - `src/v2/template-slots.ts` 统一槽位名
  - `src/v2/compile/normalize-slots.ts` 编译期改名（幂等；说明栏被掏空也能认）
  - `src/v2/compile/slim-parts.ts` 空壳化
  - `src/v2/compile/parts.ts` → 章节走 `buildChapterShell`（造壳，不克隆 7000 节点），簇走 `cloneSlimPart`
  - `src/v2/render/parts/index.ts` 多部件渲染（阶段前缀 + 回滚上报 root）
  - `src/server/figmaConsoleBackend.ts`：`createFrame` / `resizeNode` / `clearFills` / `cloneSlimPart` / `buildChapterShell`；clone/createComponent 超时 60s；scan 预算 20000

### 真机

- 库 `jQf7zj33pzOGsGKO4d73OO`：只剩「官方1.14 ×3（17:1465/1547/1583）+ 蛋仔 ×4（43:24 顶部 / 43:28 章节 / 43:2869 簇 / 43:2874 结尾）+ 蛋仔零件 9 个（43:2899 起）」，废弃组件已清 52 个
- 蛋仔 pack（已回填、已发布、沙盒 import 冒烟通过）：
  - top `2756b03240e7d6135f43e540fd22ea3e23ad0c04`
  - chapter `e815d0e4ece7fc4dc0bfcf9fc6ec4a7be29be903`
  - cluster `2f2354780b9b2b7df7aaeeeadd059c743f35b1a7`
  - footer `8727d5780ce22edb83c762f6d1bf37489b125fc6`
  - capabilities：`overview none / clusterGroups none / badgeSlot container / numberBadge instance / roleAnnotation inline-suffix / figure none / hiddenPool ignore / column right`
- 沙盒 `0eoR7aPlpzIva8IdWATWkL` / Page 1：**唯一产物 `19:1123`**（蛋仔样例，两章、3 簇、标号、无残留）
- 渲染跑法（模板包查找只认 cwd/`GISOP_PROJECT`/default）：临时把 `蛋仔派对.json` 复制成 `~/.game-interaction-sop/templates/default.json` → 渲染 → **用完必须删**（否则 72 个老测试会走 parts 路径而红）

### 下一步（按优先级）

1. 插件状态恢复后重渲染蛋仔，确认 `c699e1a` 的「章节高度贴合 + 标号改名」生效（不需要重编/发布）
2. 让 `figure` 真正可用：`配图` 目前是裸矩形，渲染的 `finishBlockFigures` 期待 GROUP（含 `配图占位`）。两条路：编译期把矩形包成 GROUP，或渲染支持裸矩形
3. 归档两个变更（`openspec-archive-change`），并把 `template-render` 主 spec 同步
4. 未做：parts 文档的 reconcile 同步、跨文件自动搬运

### 真机踩坑（新增）

- Bridge 单次 `figma_execute` 超过 ~10s 就会被判「Unable to establish connection」，**后端 timeout 设多大都没用** → 大块操作必须拆小或改成「造壳」
- 库重新发布后，沙盒的库引用要 **Assets→Libraries 关开一次**，否则跨文件 import 挂死
- 扫描预算默认 500 会退化成逐节点 BFS（几千次 RPC），已提到 20000
- 多部件渲染失败必须上报 root id 才能回滚（`e7dd1b5` 已修）



