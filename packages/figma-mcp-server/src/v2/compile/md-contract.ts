/**
 * `md-contract.md` —— 模板的「书写契约」投影。
 *
 * `template.json` 给机器看（4 个 key + 8 项能力），本文件给写 md 的人 / agent 看：
 * 这套模板能写什么、不能写什么。正文完全由模板包推导，同一份包重复生成逐字节一致。
 *
 * 写盘不在这里做：MCP 进程不知道项目根在哪，猜路径会写错地方。
 *
 * Spec: openspec/changes/engine-multi-part-template-render (D8 / template-compile)
 */

import type { TemplatePack } from '../template/schema.js';
import { ruleFor, ruleOf } from '../capability-contract.js';
import { generateLayout } from '../template/default-layout.js';
import { buildLayoutPlan } from '../render/blocks/plan.js';

export interface MdContractOptions {
  /** 模板实际拥有的槽位；缺省以结构声明为准。 */
  slots?: { figure?: boolean; badge?: boolean; sectionTitle?: boolean };
}

export interface MdContract {
  /** 建议落盘路径（相对项目根）。 */
  path: string;
  content: string;
}

export const MD_CONTRACT_RELATIVE_PATH = '.interaction-sop/md-contract.md';

/** 槽位探针说没有标号容器时的兜底文案（能力值与实测可能不一致）。 */
const BADGE_MISSING_FORBID = '不要依赖图上标号（模板没有标号容器，标号不会生成）';

export function buildMdContract(pack: TemplatePack, opts: MdContractOptions = {}): MdContract {
  const c = pack.capabilities;
  // 槽位事实来自结构声明；老 pack 由生成器补等价声明。
  const plan = buildLayoutPlan(pack.layout ?? generateLayout(pack.capabilities, pack.roleBlock));
  const hasFigure = opts.slots?.figure ?? plan.cluster.figure !== undefined;
  const hasBadge = opts.slots?.badge ?? plan.cluster.badge?.mode === 'container';
  const hasTitle = opts.slots?.sectionTitle ?? plan.chapter.sectionTitle !== undefined;
  const sectionTitleName = plan.chapter.sectionTitle?.name ?? '';
  const hasOverview = Boolean(plan.top.overview.background ?? plan.top.overview.coreInteraction);
  const hasRoles = plan.cluster.roles?.mode === 'component';
  const headerNames = Object.values(plan.top.header)
    .map((slot) => slot?.name)
    .filter((name): name is string => typeof name === 'string');
  const project = pack.project ?? '未命名项目';

  // 文案与禁写项仍由能力表提供：`clusterGroups` 等取值的写作差异
  // （slot-run / inline-subtitle / none）在声明里没有对应字段，只能按取值选文案。
  const overviewMode = hasOverview
    ? plan.top.overview.coreInteraction
      ? 'two-frames'
      : 'single-block'
    : 'none';
  const overview = ruleFor('overview', overviewMode).contract?.overview ?? '';
  const groups = ruleOf(c, 'clusterGroups').contract?.groups ?? '';
  const roles = ruleOf(c, 'roleAnnotation').contract?.roles ?? '';
  const figure = hasFigure
    ? ruleFor('figure', 'named-group').contract?.figure ?? ''
    : ruleFor('figure', 'none').contract?.figure ?? '';
  const badge = hasBadge
    ? ruleFor('badgeSlot', 'container').contract?.badge ?? ''
    : ruleFor('badgeSlot', 'none').contract?.badge ?? '';
  const number = ruleOf(c, 'numberBadge').contract?.number ?? '';
  const column = ruleOf(c, 'column').contract?.column ?? '';

  const forbid = [
    hasOverview ? undefined : ruleFor('overview', 'none').contract?.forbid,
    ruleOf(c, 'clusterGroups').contract?.forbid,
    hasFigure ? undefined : ruleFor('figure', 'none').contract?.forbid,
    hasBadge ? undefined : ruleFor('badgeSlot', 'none').contract?.forbid ?? BADGE_MISSING_FORBID
  ].filter((f): f is string => typeof f === 'string');

  const content = [
    `# ${project} 交互文档书写契约`,
    '',
    '> 本文件由模板自动生成，请勿手改；模板重编后重新生成。',
    '',
    '## 1. 顶部字段',
    '',
    `顶部包含：${headerNames.join(' / ')}。按 \`字段：值\` 逐行书写。`,
    '',
    '## 2. 章节',
    '',
    '`## NN. 界面名称`，NN 为两位序号。',
    hasTitle ? `章节标题写入模板的 \`${sectionTitleName}\`。` : '本模板章节标题为共用块，按文档约定填写。',
    '',
    '## 3. 簇',
    '',
    '`### 簇标题`，下面接 `- ` 条目；一个簇对应图上的一处说明。',
    '',
    '## 4. 分组',
    '',
    groups,
    '',
    '## 5. 配图',
    '',
    figure,
    '',
    '## 6. 标号',
    '',
    badge,
    '',
    '## 7. 职能',
    '',
    roles,
    '',
    '## 8. 总览',
    '',
    overview,
    '',
    '## 9. 顶部补充段（可选）',
    '',
    '三段都可省略；省略时模板里对应的顶部块保持模板原文，不做任何写入。',
    '',
    '- `## 需求概述`：若干 `### 小标题` + 正文段落。',
    '- `## 修订记录`：Markdown 表格，表头必须含且仅含 `修订日期 / 修订人 / 修订内容 / 修订原因`（顺序可变）。',
    '- `## 审核情况`：若干 `键名：值` 行；键名能否写进模板由模板结构声明决定。',
    '- `## 跟进人`：若干 `键名：值` 行（`策划` / `UX` / `GUI` / `程序` …），键名同样由声明决定。',
    '',
    '```markdown',
    '## 需求概述',
    '',
    '### 小标题一',
    '',
    '正文……',
    '',
    '## 修订记录',
    '',
    '| 修订日期 | 修订人 | 修订内容 | 修订原因 |',
    '|---|---|---|---|',
    '| 2026-11-18 | 苗儿 | 初稿 | — |',
    '',
    '## 审核情况',
    '',
    '审核人：张三',
    'UI：李四',
    '',
    '## 跟进人',
    '',
    '策划：张三',
    '程序：李四',
    '```',
    '',
    '## 10. 禁写清单',
    '',
    ...(forbid.length > 0 ? forbid.map((f) => `- ${f}`) : ['- 无额外限制']),
    '',
    '## 11. 最小骨架',
    '',
    '```markdown',
    `# 需求名称`,
    '',
    `跟进UI：${'<设计师>'}`,
    `需求组：${'<需求组>'}`,
    '易协作链接：#待补充',
    '最后更新时间：YYYY.MM.DD',
    ...(hasOverview
      ? ['', '## 设计总览', '', '### 功能背景', '<一段说明>', '', '### 核心交互', '- <一条交互>']
      : []),
    '',
    '## 01. 界面名称',
    '',
    '### 簇标题',
    hasRoles ? '@GUI' : '',
    '- <一条规则>',
    ...(hasFigure ? ['- 配图：<说明>'] : []),
    '```',
    '',
    `> 列布局：${column}；${number}`,
    '',
    '> 文件头四行是契约要求的顺序；**顶部部件没有「需求组」槽位时**（如蛋仔），',
    '> 该行可省略，写了只会得到一条 `V2_W_TEMPLATE_LAYOUT_SLOT_MISSING` 软告警。'
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  return { path: MD_CONTRACT_RELATIVE_PATH, content: `${content}\n` };
}
