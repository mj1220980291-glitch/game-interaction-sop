/**
 * 引擎包内「燕云声明化」基线包：结构、声明与契约的一致性。
 *
 * 资产说明：docs/templates/燕云声明化.md
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parseTemplatePack } from '../../src/v2/template/schema.js';
import { validateLayout } from '../../src/v2/template/layout-schema.js';
import { buildMdContract } from '../../src/v2/compile/md-contract.js';
import { resolvePackWithTrace } from '../../src/v2/template-config.js';

const here = dirname(fileURLToPath(import.meta.url));
const packsDir = resolve(here, '../../assets/packs');
const packPath = resolve(packsDir, '燕云接入验收20261113.json');
const md = (text: string) => resolve(packsDir, text);

function loadPack() {
  const parsed = parseTemplatePack(JSON.parse(readFileSync(packPath, 'utf8')));
  if (!parsed.ok) throw new Error(parsed.errors.join('; '));
  return parsed.pack;
}

describe('燕云声明化基线包', () => {
  it('可被 parseTemplatePack 加载，声明自检通过', () => {
    const pack = loadPack();
    expect(pack.schema_version).toBe(2);
    expect(pack.layout).toBeDefined();
    expect(validateLayout(pack.layout!)).toEqual({ ok: true, errors: [] });
    expect(pack.layout!.blocks.map((b) => b.id)).toEqual([
      'top-header',
      'top-followers',
      'top-revisions',
      'top-review',
      'top-overview-notes',
      'chapter',
      'cluster'
    ]);
  });

  it('形态：序号实例 / 职能标记= 七变体 / 4600 两栏章节', () => {
    const pack = loadPack();
    const cluster = pack.layout!.blocks.find((b) => b.id === 'cluster')!;
    expect(cluster.badge).toEqual({ mode: 'instance', labelSlot: '序号' });
    expect(cluster.numbering).toBe('per-section');
    // 角色变体取官方 1.14 页的「职能标记」组件集（七个彩色标签）。
    // 2026-11-26 前这里是燕云页自建的 `职位=GUI/VX/程序` 三个草稿变体，
    // 那批组件 2026-11-24 已从库里删除，pack 没跟上 → 用到 策划/音频/美术
    // 的条目直接 V2_ROLE_BLOCK_UNAVAILABLE。
    expect(cluster.roles?.variantPrefix).toBe('职能标记=');
    expect(Object.keys(cluster.roles?.variants ?? {}).sort()).toEqual([
      'GUI',
      '动效',
      '拼接',
      '程序',
      '策划',
      '美术',
      '音频'
    ]);
    expect(pack.roleBlock?.variantPrefix).toBe('职能标记=');
    expect(Object.keys(pack.roleBlock?.variantKeys ?? {}).sort()).toEqual([
      'GUI',
      '动效',
      '拼接',
      '程序',
      '策划',
      '美术',
      '音频'
    ]);
    // 4600 = 内容 4320（界面 2400 + 间距 145 + 说明栏 1775）+ 左右 140 内边距；
    // 两栏并列不重叠（2026-11-24 按源稿改正，此前是 2680 宽 + 说明栏 ABSOLUTE 覆盖）。
    expect(pack.geometry?.chapterWidth).toBe(4600);
    // 章级多图：竖叠间距与上限（schema_version 2 的 mainImage 扩展）
    expect(pack.geometry?.mainImage?.stackGap).toBe(20);
    expect(pack.geometry?.mainImage?.maxStack).toBe(6);
    expect(pack.capabilities.clusterGroups).toBe('slot-run');
  });

  it('按项目名命中 bundled-project', () => {
    const resolution = resolvePackWithTrace({
      cwd: resolve(packsDir, '../../../../tmp-no-cwd'),
      home: resolve(packsDir, '../../../../tmp-no-home'),
      bundledDir: packsDir,
      env: { GISOP_PROJECT: '燕云接入验收20261113' }
    });
    expect(resolution.hit?.origin).toBe('bundled-project');
    expect(resolution.hit?.path.endsWith('燕云接入验收20261113.json')).toBe(true);
  });

  it('契约文案能生成，并包含新段写法', () => {
    const content = buildMdContract(loadPack()).content;
    expect(content).toContain('## 跟进人');
    expect(content).toContain('## 修订记录');
    expect(content).toContain('`修订日期 / 修订人 / 修订内容 / 修订原因`');
    expect(md('default.json').length).toBeGreaterThan(0);
  });
});
