/**
 * v2 Markdown parser + validator.
 *
 * Single entry point: `parseV2(markdown) -> ParseResult`.
 * Pure function, no IO.
 *
 * Spec:
 *   skills/game-interaction-sop/references/markdown-v2-spec.md
 *
 * Strategy:
 *   1. Split into lines, normalize CR/LF.
 *   2. Walk linearly, accumulating into a draft IR.
 *   3. Run hard validations on the draft → errors[].
 *   4. Run soft validations → warnings[].
 *   5. Return { ok, ir, errors, warnings }.
 *
 * Hard-error codes are the contract with the renderer; do not change them
 * without bumping a version marker in markdown-v2-spec.md.
 */

import {
  HARD_ERROR_CODES,
  ROLE_NAMES,
  SOFT_WARNING_CODES,
  type BulletGroup,
  type DocHeader,
  type DocIR,
  type DesignOverview,
  type HardError,
  type InterfaceSection,
  type OverviewNote,
  type ParseResult,
  type ReviewEntry,
  type RevisionEntry,
  type SemanticCluster,
  type SoftWarning
} from './ir.js';
import { isImageBullet, normalizeBulletText } from './reconcile/stamp.js';
import { parseRoleBullet } from './role-block.js';
import { isLegacyStatePrefix, parseStateLine } from './state-line.js';

// --- Header field labels -------------------------------------------------

const HEADER_FIELDS: Array<{ key: keyof Omit<DocHeader, 'title'>; label: string }> = [
  { key: 'owner', label: '跟进UI' },
  { key: 'group', label: '需求组' },
  { key: 'ticketLink', label: '易协作链接' },
  { key: 'lastUpdate', label: '最后更新时间' }
];

// --- Dead-category cluster names (W2) ------------------------------------

const DEAD_CATEGORY_NAMES = new Set([
  '功能定位',
  '显示规则',
  '操作规则',
  '反馈表现',
  '异常与边界',
  '配图说明',
  '注意事项',
  '待确认'
]);

// --- Public entry --------------------------------------------------------

export function parseV2(markdown: string, opts?: ParseV2Opts): ParseResult {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const errors: HardError[] = [];
  const warnings: SoftWarning[] = [];

  // 0) 可选顶部段：先摘掉，避免它们混进章节 scope（行号保持不变）
  const optional = extractOptionalSections(lines, errors, warnings, opts);

  // 1) Header
  const header = parseHeader(optional.lines, errors);

  // 2) Overview
  const overview = parseOverview(optional.lines, errors, opts);

  // 3) Sections
  const sections = parseSections(optional.lines, errors, warnings, opts);

  const ir: DocIR | undefined =
    header && overview && sections
      ? {
          header,
          overview,
          sections,
          overviewNotes: optional.overviewNotes,
          revisions: optional.revisions,
          review: optional.review,
          owners: optional.owners
        }
      : undefined;

  return {
    ok: errors.length === 0,
    ir,
    errors,
    warnings
  };
}

// --- 可选顶部段（需求概述 / 修订记录 / 审核情况） ---------------------------

const OPTIONAL_SECTION_RE = /^##\s+(需求概述|修订记录|审核情况|跟进人)\s*$/;

const REVISION_COLUMNS = ['修订日期', '修订人', '修订内容', '修订原因'] as const;

type RevisionColumn = (typeof REVISION_COLUMNS)[number];

interface OptionalSections {
  /** 三段内容已置空后的行数组，行号与原文一致。 */
  lines: string[];
  overviewNotes: OverviewNote[];
  revisions: RevisionEntry[];
  review: ReviewEntry[];
  owners: ReviewEntry[];
}

/**
 * 摘出三段可选内容，并把它们在原文里的行置空。
 *
 * 置空而不是删除：`parseHeader` / `parseSections` 都按行号报错，删行会让
 * 错误行号整体错位。
 */
function extractOptionalSections(
  lines: string[],
  errors: HardError[],
  warnings: SoftWarning[],
  opts?: ParseV2Opts
): OptionalSections {
  const stripped = [...lines];
  const out: OptionalSections = {
    lines: stripped,
    overviewNotes: [],
    revisions: [],
    review: [],
    owners: []
  };

  for (let i = 0; i < lines.length; i++) {
    const m = OPTIONAL_SECTION_RE.exec((lines[i] ?? '').trim());
    if (!m) continue;
    const title = m[1] as '需求概述' | '修订记录' | '审核情况' | '跟进人';

    let end = i + 1;
    while (end < lines.length && !/^##\s+/.test(lines[end] ?? '')) end++;
    const body = lines.slice(i + 1, end);

    if (title === '需求概述') {
      out.overviewNotes.push(
        ...collectThreeHashSubsections(body).map((s) => ({ title: s.title, body: s.body }))
      );
    } else if (title === '修订记录') {
      out.revisions.push(...parseRevisionTable(body, i + 1, errors));
    } else if (title === '跟进人') {
      out.owners.push(...parseReviewLines(body, i + 1, warnings, undefined));
    } else {
      out.review.push(...parseReviewLines(body, i + 1, warnings, opts));
    }

    for (let k = i; k < end; k++) stripped[k] = '';
    i = end - 1;
  }

  return out;
}

/** `| a | b |` → `['a','b']`；行内没有竖线时返回空数组。 */
function tableCells(line: string): string[] {
  const t = line.trim();
  if (!t.includes('|')) return [];
  return t
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function isTableSeparator(cells: string[]): boolean {
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function parseRevisionTable(
  body: string[],
  sectionLine: number,
  errors: HardError[]
): RevisionEntry[] {
  const rows = body
    .map((raw, offset) => ({ cells: tableCells(raw), line: sectionLine + offset }))
    .filter((r) => r.cells.length > 0);

  if (rows.length === 0) {
    errors.push({
      code: HARD_ERROR_CODES.R1_REVISION_TABLE_INVALID,
      message: '`## 修订记录` 下必须是 Markdown 表格（首行表头，次行分隔线）',
      line: sectionLine
    });
    return [];
  }

  const header = rows[0]!;
  const columns = header.cells;
  const unknown = columns.filter((c) => !(REVISION_COLUMNS as readonly string[]).includes(c));
  const missing = REVISION_COLUMNS.filter((c) => !columns.includes(c));
  const duplicated = columns.filter((c, idx) => columns.indexOf(c) !== idx);
  if (unknown.length > 0 || missing.length > 0 || duplicated.length > 0) {
    const parts: string[] = [];
    if (missing.length > 0) parts.push(`缺少 ${missing.join(' / ')}`);
    if (unknown.length > 0) parts.push(`未知列 ${unknown.join(' / ')}`);
    if (duplicated.length > 0) parts.push(`重复列 ${duplicated.join(' / ')}`);
    errors.push({
      code: HARD_ERROR_CODES.R2_REVISION_COLUMNS_INVALID,
      message: `\`## 修订记录\` 表头必须含且仅含 ${REVISION_COLUMNS.join(' / ')}；${parts.join('；')}`,
      line: header.line
    });
    return [];
  }

  const separator = rows[1];
  if (!separator || !isTableSeparator(separator.cells)) {
    errors.push({
      code: HARD_ERROR_CODES.R1_REVISION_TABLE_INVALID,
      message: '`## 修订记录` 表头下缺少 Markdown 分隔行（如 `|---|---|---|---|`）',
      line: separator?.line ?? header.line
    });
    return [];
  }

  const indexOf = (column: RevisionColumn): number => columns.indexOf(column);
  const revisions: RevisionEntry[] = [];
  for (const row of rows.slice(2)) {
    if (isTableSeparator(row.cells)) continue;
    if (row.cells.length !== columns.length) {
      errors.push({
        code: HARD_ERROR_CODES.R1_REVISION_TABLE_INVALID,
        message: `\`## 修订记录\` 第 ${row.line} 行有 ${row.cells.length} 列，表头是 ${columns.length} 列`,
        line: row.line
      });
      continue;
    }
    revisions.push({
      date: row.cells[indexOf('修订日期')] ?? '',
      person: row.cells[indexOf('修订人')] ?? '',
      content: row.cells[indexOf('修订内容')] ?? '',
      reason: row.cells[indexOf('修订原因')] ?? ''
    });
  }
  return revisions;
}

function parseReviewLines(
  body: string[],
  sectionLine: number,
  warnings: SoftWarning[],
  opts?: ParseV2Opts
): ReviewEntry[] {
  const out: ReviewEntry[] = [];
  const known = opts?.knownReviewKeys;
  body.forEach((raw, offset) => {
    const t = raw.trim();
    if (t.length === 0) return;
    const m = /^([^：:]+)[：:]\s*(.*)$/.exec(t);
    if (!m) return;
    const key = (m[1] ?? '').trim();
    if (key.length === 0) return;
    out.push({ key, value: (m[2] ?? '').trim() });
    if (known && !known.includes(key)) {
      warnings.push({
        code: SOFT_WARNING_CODES.W_REVIEW_KEY_UNMAPPED,
        message: `\`## 审核情况\` 的键「${key}」在模板结构声明里没有对应槽位，渲染时会被忽略`,
        line: sectionLine + offset,
        context: '审核情况'
      });
    }
  });
  return out;
}

// --- Header --------------------------------------------------------------

function parseHeader(lines: string[], errors: HardError[]): DocHeader | undefined {
  // 首个非空行必须是 # [需求名称]
  let titleLineIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? '';
    const t = raw.trim();
    if (t.length === 0) continue;
    if (t.startsWith('## ') || t.startsWith('### ')) break; // hit a sub-heading first
    if (t.startsWith('# ')) {
      titleLineIdx = i;
      break;
    }
    break; // first non-empty line is not # → no title
  }
  if (titleLineIdx === -1) {
    errors.push({
      code: HARD_ERROR_CODES.H2_TITLE_MISSING,
      message: '文档必须以一级标题 `# [需求名称]` 开头'
    });
    return undefined;
  }

  const titleRaw = lines[titleLineIdx] ?? '';
  const title = titleRaw.trim().replace(/^#\s+/, '').trim();
  if (title.length === 0) {
    errors.push({
      code: HARD_ERROR_CODES.H2_TITLE_MISSING,
      message: '一级标题不能为空',
      line: titleLineIdx + 1
    });
    return undefined;
  }

  // 在 title 行之后、`## ` 之前的范围内查找 4 个字段
  const stopIdx = findNextH2(lines, titleLineIdx + 1);
  const headerScope = lines.slice(titleLineIdx + 1, stopIdx);

  const captured: Partial<DocHeader> = { title };
  let missingAny = false;
  for (const { key, label } of HEADER_FIELDS) {
    const value = findHeaderField(headerScope, label);
    if (value === undefined) {
      errors.push({
        code: HARD_ERROR_CODES.H1_HEADER_MISSING,
        message: `文件头缺失字段：${label}`,
        line: titleLineIdx + 1
      });
      missingAny = true;
    } else {
      captured[key] = value;
    }
  }
  if (missingAny) return undefined;
  return captured as DocHeader;
}

function findNextH2(lines: string[], from: number): number {
  for (let i = from; i < lines.length; i++) {
    const raw = lines[i] ?? '';
    if (/^##\s+/.test(raw)) return i;
  }
  return lines.length;
}

/**
 * 在给定的 header 范围内找形如 `Label：value` 或 `Label: value` 的字段。
 * 标签后允许全角冒号或半角冒号，前后允许空白。
 */
function findHeaderField(scope: string[], label: string): string | undefined {
  // Escape regex special chars in label (none expected in our 4 labels but be safe).
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${escaped}\\s*[：:]\\s*(.*)$`);
  for (const raw of scope) {
    const t = (raw ?? '').trim();
    const m = t.match(re);
    if (m) {
      const v = (m[1] ?? '').trim();
      return v.length > 0 ? v : undefined;
    }
  }
  return undefined;
}

// --- Overview ------------------------------------------------------------

function parseOverview(
  lines: string[],
  errors: HardError[],
  opts?: ParseV2Opts
): DesignOverview | undefined {
  // Find `## 设计总览` exactly.
  let overviewIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if ((lines[i] ?? '').trim() === '## 设计总览') {
      overviewIdx = i;
      break;
    }
  }
  // 模板没有总览区（overview = none）时，写了也没地方放、不写才是对的。
  if (overviewIdx === -1 && opts?.overviewOptional) {
    return { background: '', coreInteraction: '' };
  }
  if (overviewIdx === -1) {
    errors.push({
      code: HARD_ERROR_CODES.O1_OVERVIEW_MISSING,
      message: '缺少 `## 设计总览` 章节'
    });
    return undefined;
  }

  const stopIdx = findNextH2(lines, overviewIdx + 1);
  const scope = lines.slice(overviewIdx + 1, stopIdx);

  // 在 scope 内必须正好有 ### 功能背景 + ### 核心交互 两块（顺序固定）
  const subs = collectThreeHashSubsections(scope);
  const titles = subs.map((s) => s.title);
  if (
    subs.length !== 2 ||
    titles[0] !== '功能背景' ||
    titles[1] !== '核心交互'
  ) {
    errors.push({
      code: HARD_ERROR_CODES.O2_OVERVIEW_SUBSECTIONS_INVALID,
      message:
        '`## 设计总览` 下必须正好包含 `### 功能背景` + `### 核心交互` 两个三级标题（顺序固定）',
      line: overviewIdx + 1
    });
    return undefined;
  }

  const sub0 = subs[0];
  const sub1 = subs[1];
  if (!sub0 || !sub1) return undefined; // unreachable; appease TS

  return {
    background: sub0.body.trim(),
    coreInteraction: sub1.body.trim()
  };
}

interface H3Block {
  title: string;
  /** 标题行后到下一个 ### 或末尾之间的所有原始行（含空行，不含标题本身） */
  bodyLines: string[];
  /** 拼接后的纯文本 */
  body: string;
  /** 标题行号（1-based），用于报错 */
  line: number;
}

function collectThreeHashSubsections(scope: string[]): H3Block[] {
  const blocks: H3Block[] = [];
  let cur: H3Block | null = null;
  for (let i = 0; i < scope.length; i++) {
    const t = scope[i] ?? '';
    const m = t.match(/^###\s+(.+)$/);
    if (m) {
      if (cur) {
        cur.body = cur.bodyLines.join('\n').trim();
        blocks.push(cur);
      }
      cur = {
        title: (m[1] ?? '').trim(),
        bodyLines: [],
        body: '',
        line: i + 1
      };
    } else if (cur) {
      cur.bodyLines.push(t);
    }
    // Lines before any ### inside scope are ignored (e.g., blank lines after `## 设计总览`).
  }
  if (cur) {
    cur.body = cur.bodyLines.join('\n').trim();
    blocks.push(cur);
  }
  return blocks;
}

// --- Sections ------------------------------------------------------------

const SECTION_HEAD_RE = /^##\s+(\d{2})\.\s*(.+)$/;

function parseSections(
  lines: string[],
  errors: HardError[],
  warnings: SoftWarning[],
  opts?: ParseV2Opts
): InterfaceSection[] | undefined {
  // Collect all `## NN. xxx` heading positions.
  const sectionStarts: Array<{ idx: number; numStr: string; name: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? '';
    const m = raw.match(SECTION_HEAD_RE);
    if (m) {
      sectionStarts.push({
        idx: i,
        numStr: m[1] ?? '',
        name: (m[2] ?? '').trim()
      });
    }
  }

  if (sectionStarts.length === 0) {
    errors.push({
      code: HARD_ERROR_CODES.S1_NO_SECTIONS,
      message: '至少需要一个 `## NN. [界面名称]` 章节'
    });
    return undefined;
  }

  // Validate contiguous numbering 01, 02, 03, ...
  let contiguous = true;
  for (let i = 0; i < sectionStarts.length; i++) {
    const expected = i + 1;
    const start = sectionStarts[i];
    if (!start) continue;
    const actual = parseInt(start.numStr, 10);
    if (actual !== expected) {
      errors.push({
        code: HARD_ERROR_CODES.S2_SECTION_INDEX_NOT_CONTIGUOUS,
        message: `章节序号必须从 01 开始连续递增；第 ${
          i + 1
        } 个章节应为 \`## ${pad2(expected)}.\`，实际为 \`## ${start.numStr}.\``,
        line: start.idx + 1
      });
      contiguous = false;
    }
  }
  if (!contiguous) return undefined;

  const sections: InterfaceSection[] = [];
  for (let i = 0; i < sectionStarts.length; i++) {
    const cur = sectionStarts[i];
    if (!cur) continue;
    const nxt = sectionStarts[i + 1];
    const start = cur.idx;
    const stop = nxt ? nxt.idx : lines.length;
    const scope = lines.slice(start + 1, stop);

    // 章节标题下的 `状态说明：<文本>`：只认第一个 `###` 之前的那一段，簇里的同形行不认。
    let statusNote: string | undefined;
    for (const raw of scope) {
      if (/^###\s/.test(raw)) break;
      const m = raw.match(/^状态说明[：:]\s*(.+)$/);
      if (!m) continue;
      const value = (m[1] ?? '').trim();
      if (!value) continue;
      if (statusNote === undefined) statusNote = value;
      else {
        warnings.push({
          code: SOFT_WARNING_CODES.W_CHAPTER_STATUS_DUPLICATED,
          message: `\`## ${cur.numStr}. ${cur.name}\` 写了多行「状态说明」，取第一行「${statusNote}」`,
          line: start + 1
        });
        break;
      }
    }

    const clusters = parseClusters(scope, start + 1, errors, warnings, opts);
    if (clusters.length === 0) {
      errors.push({
        code: HARD_ERROR_CODES.C1_NO_CLUSTERS,
        message: `\`## ${cur.numStr}. ${cur.name}\` 至少需要 1 个 \`###\` 语义簇`,
        line: start + 1
      });
      continue;
    }

    sections.push({
      index: cur.numStr,
      indexNum: parseInt(cur.numStr, 10),
      name: cur.name,
      clusters,
      isGlobalSpec: isGlobalSpecName(cur.name),
      ...(statusNote ? { statusNote } : {})
    });
  }

  return sections;
}

/**
 * 判定一个章节是否为"全局规范"章节。命中任一关键词即视为 true。
 *
 * 触发词含义：
 *   - 全局 / 规范 / 组件 / 汇总：通常对应无独立主图的规范条款
 *     （例如"等级数字全局展示"、"字体规范"、"按钮组件汇总"）。
 *
 * 设计意图：让 renderer 在此类章节上跳过"主图贴图"与"气泡布点"两步，
 * 只渲染右栏说明块；避免模板里残留的空白主图占位与默认网格气泡打扰阅读。
 */
function isGlobalSpecName(name: string): boolean {
  const keywords = ['全局', '规范', '组件', '汇总'];
  return keywords.some((k) => name.includes(k));
}

/**
 * Options for parseClusters.
 *
 * stripH4:
 *   Legacy escape-hatch. Before `####` sub-grouping was implemented, this
 *   flag defaulted to true and made the parser SILENTLY DROP every `####`
 *   line — hiding "not implemented" behind "discarded". Sub-grouping is now
 *   real (see `parseClusterGroups`), so `####` lines are always consumed as
 *   group anchors and never leak into bullets.
 *
 *   `stripH4: false` restores the pre-grouping behaviour: `####` lines are
 *   pushed as plain-text bullets and no group is created. It exists only so
 *   old fixtures can assert the historical shape; do not use it in
 *   production paths.
 */
interface ParseClustersOpts {
  stripH4?: boolean;
}

/**
 * 解析期硬校验的两处「模板相关」开关。
 *
 * 校验规则原本只有官方 `1:14` 一套形状：必须有 `## 设计总览`、每个簇首行必须是
 * `@角色` 列表。蛋仔这类模板两者都没有（无总览区、职能写在条目句尾），按契约
 * 写出来的 md 反而过不了校验，等于逼设计师迁就引擎。
 */
export interface ParseV2Opts extends ParseClustersOpts {
  /** `capabilities.overview = none`：不要求 `## 设计总览`。 */
  overviewOptional?: boolean;
  /** `roleAnnotation` 为 `inline-suffix` / `none`：不要求簇首行 `@角色`。 */
  roleLineOptional?: boolean;
  /**
   * `roleAnnotation = component-variant`：簇内含 `- @角色：正文` 条目时，
   * 簇首 `@角色` 行可省略（两种写法语义不同，见 merge-dual-role-annotations）。
   */
  roleLineOptionalWithRoleBullets?: boolean;
  /** `roleAnnotation = none`：写了 `@角色` 也没有意义，只给软警告。 */
  roleLineIgnored?: boolean;
  /**
   * 结构声明里「审核情况」可映射的键名。给了才校验：不在清单里的键记
   * `V2_W_REVIEW_KEY_UNMAPPED`；不给视为未知（老调用方不产生新告警）。
   */
  knownReviewKeys?: string[];
}

function parseClusters(
  scope: string[],
  scopeStartLineNo: number,
  errors: HardError[],
  warnings: SoftWarning[],
  opts?: ParseV2Opts
): SemanticCluster[] {
  // G1: `####` appearing before any `###` belongs to the `## NN.` scope
  // directly, which has no cluster to attach to.
  for (let i = 0; i < scope.length; i++) {
    const t = (scope[i] ?? '').trim();
    if (/^###\s+/.test(t)) break; // first ### found — #### after here is fine
    if (/^####\s+/.test(t)) {
      errors.push({
        code: HARD_ERROR_CODES.H_H4_ORPHAN,
        message: '`####` 子分类标题必须出现在 `### 语义簇` 内部，不能在章节顶层',
        line: scopeStartLineNo + i + 1
      });
    }
  }

  const blocks = collectThreeHashSubsections(scope);
  const out: SemanticCluster[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (!b) continue;
    const absLine = scopeStartLineNo + b.line; // approximate

    // 第一行非空必须是 @角色...（职能写在句尾的模板不要求）
    const firstNonEmpty = b.bodyLines.find((l) => l.trim().length > 0);
    const hasRoleLine = firstNonEmpty !== undefined && /^@\S/.test(firstNonEmpty.trim());
    // `- @角色：正文` 条目本身携带职能：有它时簇首 `@角色` 行可省略。
    // 两种写法语义不同（参与方 vs 交付要求），不能相互替代，但都可以省其中一种。
    if (!hasRoleLine && opts?.roleLineOptional !== true) {
      const hasRoleBullets = b.bodyLines.some((l) => parseRoleBullet(l) !== undefined);
      if (!(opts?.roleLineOptionalWithRoleBullets === true && hasRoleBullets)) {
        errors.push({
          code: HARD_ERROR_CODES.C2_ROLE_LINE_MISSING,
          message: `\`### ${b.title}\` 下方第一行必须是 \`@角色1 @角色2 ...\``,
          line: absLine,
          context: b.title
        });
        out.push({ order: i + 1, title: b.title, roles: [], groups: [], bullets: [] });
        continue;
      }
    }
    const roleLineText = hasRoleLine ? firstNonEmpty.trim() : '';
    if (hasRoleLine && opts?.roleLineIgnored) {
      warnings.push({
        code: SOFT_WARNING_CODES.W_ROLE_LINE_IGNORED,
        message: `\`### ${b.title}\` 写了 \`@角色\`，但这份模板不表达职能，该行会被忽略`,
        context: b.title
      });
    }

    const roles = hasRoleLine ? parseRoleLine(firstNonEmpty) : [];
    // W1: unknown role
    for (const r of roles) {
      if (!ROLE_NAMES.includes(r as (typeof ROLE_NAMES)[number])) {
        warnings.push({
          code: SOFT_WARNING_CODES.W1_UNKNOWN_ROLE,
          message: `\`@${r}\` 不在 7 角色名单内（程序/GUI/拼接/美术/动效/音频/策划）`,
          line: absLine,
          context: b.title
        });
      }
    }

    // W2: dead-category cluster name
    if (DEAD_CATEGORY_NAMES.has(b.title)) {
      warnings.push({
        code: SOFT_WARNING_CODES.W2_DEAD_CATEGORY_CLUSTER_NAME,
        message: `\`### ${b.title}\` 是 v1 死分类，建议改用语义动词短语（如"入口规则"/"显示位置与切换"等）`,
        line: absLine,
        context: b.title
      });
    }

    // Split the cluster body into `####` groups. With no `####` present this
    // yields exactly one { title: null, bullets } group — the backward-
    // compatible shape the renderer's fast path keys off.
    const groups =
      opts?.stripH4 === false
        ? [{ title: null, bullets: extractBulletsLegacy(b.bodyLines, roleLineText) }]
        : parseClusterGroups(
            b.bodyLines,
            roleLineText,
            absLine,
            b.title,
            errors,
            warnings
          );

    checkBulletOrder(groups, absLine, b.title, warnings);

    out.push({
      order: i + 1,
      title: b.title,
      roles,
      groups,
      bullets: groups.flatMap((g) => g.bullets)
    });
  }

  return out;
}

// --- 簇内叙述顺序（T9）与状态行写法 -----------------------------------------

function checkBulletOrder(
  groups: BulletGroup[],
  line: number,
  clusterTitle: string,
  warnings: SoftWarning[]
): void {
  for (const g of groups) {
    const context = g.title ? `${clusterTitle} > ${g.title}` : clusterTitle;
    const items = g.bullets.map(normalizeBulletText).filter((t) => !isImageBullet(t));

    for (const t of items) {
      if (isLegacyStatePrefix(t)) {
        warnings.push({
          code: SOFT_WARNING_CODES.W_LEGACY_STATE_PREFIX,
          message: `\`${t}\` 使用了旧的 \`状态·\` 写法，请改为"xx状态：出现条件"或只写"xx状态"`,
          line,
          context
        });
      }
    }

    const stateIdx = items.flatMap((t, i) => (parseStateLine(t) ? [i] : []));
    if (stateIdx.length > 1) {
      const first = stateIdx[0]!;
      const last = stateIdx[stateIdx.length - 1]!;
      if (last - first + 1 !== stateIdx.length) {
        warnings.push({
          code: SOFT_WARNING_CODES.W_STATE_LINES_SCATTERED,
          message: `\`${context}\` 的状态行之间夹着其他规则，状态行应连续书写`,
          line,
          context
        });
      }
    }
  }
}

// --- `####` sub-group parsing --------------------------------------------

/** 分组标题最大显示宽度（≈ 12 个中文字）。 */
const GROUP_TITLE_MAX_WIDTH = 24;

/** 计算字符串的"显示宽度"：CJK 字符宽度 2，其他宽度 1。 */
function displayWidth(s: string): number {
  let w = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0) ?? 0;
    // CJK Unified Ideographs, fullwidth forms, Hangul, compatibility ideographs
    if (
      (cp >= 0x3000 && cp <= 0x9fff) ||
      (cp >= 0xac00 && cp <= 0xd7af) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0xff00 && cp <= 0xff60)
    ) {
      w += 2;
    } else {
      w += 1;
    }
  }
  return w;
}

/**
 * 从簇的 bodyLines 里解析分组。
 *
 * bodyLines 结构（角色行在最前，其余是 bullets 和可选的 #### 行）：
 *
 *   @程序 @GUI
 *
 *   - 游离bullet          ← 在任何 #### 之前 → 进 title=null 隐式分组，emit W3
 *
 *   #### 基础信息
 *   - bullet1
 *
 *   #### 升级反馈
 *   - bullet2
 */
function parseClusterGroups(
  bodyLines: string[],
  roleLineText: string,
  absLineHint: number,
  clusterTitle: string,
  errors: HardError[],
  warnings: SoftWarning[]
): BulletGroup[] {
  const afterRoleLines = linesAfterRoleLine(bodyLines, roleLineText);

  // Split by #### anchors. rawGroups[0] is always the implicit group.
  interface RawGroup {
    title: string | null;
    lines: string[];
  }
  const rawGroups: RawGroup[] = [];
  let current: RawGroup = { title: null, lines: [] };
  for (const raw of afterRoleLines) {
    const h4 = raw.trim().match(/^####\s+(.+)$/);
    if (h4) {
      rawGroups.push(current);
      current = { title: (h4[1] ?? '').trim(), lines: [] };
    } else {
      current.lines.push(raw);
    }
  }
  rawGroups.push(current);

  const hasH4 = rawGroups.length > 1;
  const freeBullets = extractBullets(rawGroups[0]?.lines ?? []);

  if (!hasH4) {
    return [{ title: null, bullets: freeBullets }];
  }

  const groups: BulletGroup[] = [];

  // W5: free bullets mixed with named groups.
  if (freeBullets.length > 0) {
    warnings.push({
      code: SOFT_WARNING_CODES.W3_CLUSTER_MIXED_FREE_BULLETS_AND_GROUPS,
      message: `\`### ${clusterTitle}\` 中 \`####\` 之前有游离 bullet，建议要么全分组、要么全不分组`,
      line: absLineHint,
      context: clusterTitle
    });
    groups.push({ title: null, bullets: freeBullets });
  }

  const seenTitles = new Set<string>();
  for (const rg of rawGroups.slice(1)) {
    if (!rg) continue;
    const gt = rg.title ?? '';

    // G2: title display width
    const width = displayWidth(gt);
    if (width > GROUP_TITLE_MAX_WIDTH) {
      errors.push({
        code: HARD_ERROR_CODES.H_GROUP_TITLE_LEN_OVERFLOW,
        message: `\`#### ${gt}\` 子分类标题过长（显示宽度 ${width} > ${GROUP_TITLE_MAX_WIDTH}），请缩短`,
        line: absLineHint,
        context: clusterTitle
      });
    }

    // G3: duplicate title within the same cluster (case-insensitive)
    const normalised = gt.toLowerCase();
    if (seenTitles.has(normalised)) {
      errors.push({
        code: HARD_ERROR_CODES.H_GROUP_TITLE_DUPLICATE,
        message: `\`### ${clusterTitle}\` 中出现重复的子分类标题 \`#### ${gt}\``,
        line: absLineHint,
        context: clusterTitle
      });
    }
    seenTitles.add(normalised);

    // W2 also applies to sub-group names.
    if (DEAD_CATEGORY_NAMES.has(gt)) {
      warnings.push({
        code: SOFT_WARNING_CODES.W2_DEAD_CATEGORY_CLUSTER_NAME,
        message: `\`#### ${gt}\` 是 v1 死分类，建议改用维度切分命名（如"基础信息"/"升级反馈"等）`,
        line: absLineHint,
        context: `${clusterTitle} > ${gt}`
      });
    }

    groups.push({ title: gt, bullets: extractBullets(rg.lines) });
  }

  return groups;
}

/** 丢掉角色行及其之前的所有内容，返回其后的原始行。 */
function linesAfterRoleLine(bodyLines: string[], roleLineText: string): string[] {
  // 没有角色行（`roleAnnotation = inline-suffix` 的模板）：整段都是正文。
  if (roleLineText.trim().length === 0) return [...bodyLines];
  const out: string[] = [];
  let pastRoleLine = false;
  for (const raw of bodyLines) {
    if (!pastRoleLine) {
      if (raw.trim().length > 0 && raw.trim() === roleLineText.trim()) {
        pastRoleLine = true;
      }
      continue;
    }
    out.push(raw);
  }
  return out;
}

/** 从行数组里提取 bullet 内容（去掉 `- ` 前缀）；非 bullet 的正文行也保留。 */
function extractBullets(lines: string[]): string[] {
  const out: string[] = [];
  for (const raw of lines) {
    const t = raw.trim();
    if (t.length === 0) continue;
    const m = t.match(/^\s*[-*]\s+(.*)$/);
    if (m) out.push((m[1] ?? '').trim());
    else out.push(t);
  }
  return out;
}

/**
 * `stripH4: false` 的历史行为：不识别分组，`####` 行原样作为 bullet 保留。
 */
function extractBulletsLegacy(bodyLines: string[], roleLineText: string): string[] {
  return extractBullets(linesAfterRoleLine(bodyLines, roleLineText));
}

/**
 * 解析 `@程序 @GUI @拼接` 这种行，按出现顺序去重，去掉 `@` 前缀。
 * 容错：允许多余空格、tab。
 */
function parseRoleLine(line: string): string[] {
  const tokens = line.trim().split(/\s+/);
  const roles: string[] = [];
  const seen = new Set<string>();
  for (const tok of tokens) {
    if (!tok.startsWith('@')) continue;
    const name = tok.slice(1).trim();
    if (name.length === 0) continue;
    if (seen.has(name)) continue;
    seen.add(name);
    roles.push(name);
  }
  return roles;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}
