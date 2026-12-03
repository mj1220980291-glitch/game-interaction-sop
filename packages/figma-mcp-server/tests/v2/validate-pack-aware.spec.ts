/**
 * validate_v2_markdown 的硬校验口径必须跟项目模板包走。
 *
 * Spec: engine-mcp-server「validate_v2_markdown 的模板包口径」
 * 以前固定按官方 1:14 判，蛋仔稿（无总览、职能写句尾）会被报一堆假错。
 */

import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildNativeTools } from '../../src/server/createServer.js';

const DANZI_PACK = fileURLToPath(new URL('../../assets/packs/蛋仔派对.json', import.meta.url));

const DANZI_MD = [
  '# 组队邀请面板交互',
  '',
  '跟进UI：苗儿',
  '需求组：社交体验',
  '易协作链接：#待补充',
  '最后更新时间：2026.11.25',
  '',
  '## 01. 组队邀请面板',
  '',
  '### 邀请列表',
  '',
  '- @GUI：面板纵向列出最近组队过的玩家',
  '- @程序：超过 8 人时列表内部滚动',
  ''
].join('\n');

interface ToolResult {
  content: Array<{ type: string; text: string }>;
}

const originalCwd = process.cwd();
const originalPackEnv = process.env.GISOP_TEMPLATE_PACK;
const tempDirs: string[] = [];

/**
 * vitest 全局把 `GISOP_TEMPLATE_PACK` 设成 `off`（避免读开发者本机配置），
 * 这组用例要真的查包，必须先解掉它；`afterAll` 原样恢复。
 */
function enablePackLookup(): void {
  delete process.env.GISOP_TEMPLATE_PACK;
}

function makeProject(withPack: boolean): string {
  const dir = mkdtempSync(join(tmpdir(), 'gisop-validate-'));
  tempDirs.push(dir);
  if (withPack) {
    mkdirSync(join(dir, '.interaction-sop'), { recursive: true });
    copyFileSync(DANZI_PACK, join(dir, '.interaction-sop', 'template.json'));
  }
  return dir;
}

async function validate(markdown: string): Promise<any> {
  const def = buildNativeTools().find((d) => d.tool.name === 'validate_v2_markdown');
  if (!def) throw new Error('validate_v2_markdown not registered');
  const result = (await def.handler({ markdown })) as ToolResult;
  return JSON.parse(result.content[0]!.text);
}

afterAll(() => {
  process.chdir(originalCwd);
  if (originalPackEnv === undefined) delete process.env.GISOP_TEMPLATE_PACK;
  else process.env.GISOP_TEMPLATE_PACK = originalPackEnv;
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

describe('validate_v2_markdown 按模板包判定', () => {
  it('蛋仔包：无设计总览、独立 @职能 条目 → ok', async () => {
    enablePackLookup();
    process.chdir(makeProject(true));
    const r = await validate(DANZI_MD);
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual([]);
    expect(r.pack.capabilities.roleAnnotation).toBe('component-variant');
    expect(r.pack.origin).toBe('cwd');
  });

  it('没有项目包（回落官方基线）：同样的稿缺总览 → 硬错', async () => {
    enablePackLookup();
    process.chdir(makeProject(false));
    const r = await validate(DANZI_MD);
    expect(r.ok).toBe(false);
    expect(r.errors.map((e: { code: string }) => e.code)).toContain('V2_O1_OVERVIEW_MISSING');
    expect(r.pack.capabilities.overview).toBe('two-frames');
  });
});
