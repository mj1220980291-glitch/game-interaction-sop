/**
 * `figma_confirm_template_layout`：草案确认 / 槽位编辑 / 冲突拒绝 / 写回。
 *
 * Spec: openspec/changes/declare-template-structure/specs/template-structure-declaration/spec.md
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildNativeTools } from '../../src/server/createServer.js';
import { draftLayout } from '../../src/v2/compile/layout-draft.js';
import { DEFAULT_CAPABILITIES } from '../../src/v2/template/schema.js';

const TOOL = 'figma_confirm_template_layout';

function packWithDraft(): Record<string, unknown> {
  const { layout } = draftLayout({ caps: DEFAULT_CAPABILITIES });
  return {
    schema_version: 2,
    project: '确认测试',
    components: { top: 'k-top', chapter: 'k-chapter', cluster: 'k-cluster', footer: null },
    capabilities: { ...DEFAULT_CAPABILITIES },
    layout,
    // 未知字段必须原样保留
    customField: { keep: true }
  };
}

async function call(args: Record<string, unknown>) {
  const def = buildNativeTools().find((d) => d.tool.name === TOOL);
  expect(def).toBeDefined();
  const res = await def!.handler(args);
  return {
    isError: res.isError === true,
    body: JSON.parse((res.content[0] as { text: string }).text)
  };
}

describe('figma_confirm_template_layout', () => {
  let dir: string;
  let packPath: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'gisop-confirm-'));
    mkdirSync(join(dir, '.interaction-sop'), { recursive: true });
    packPath = join(dir, '.interaction-sop', 'template.json');
    writeFileSync(packPath, JSON.stringify(packWithDraft(), null, 2), 'utf8');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const read = () => JSON.parse(readFileSync(packPath, 'utf8')) as Record<string, any>;

  it('accept 清掉 draft，其它字段原样保留', async () => {
    const { isError, body } = await call({ path: packPath, accept: ['top-header'] });
    expect(isError).toBe(false);
    expect(body.ok).toBe(true);
    expect(body.diff).toEqual([{ action: 'accept', blockId: 'top-header' }]);

    const onDisk = read();
    const header = onDisk.layout.blocks.find((b: any) => b.id === 'top-header');
    expect(header.draft).toBeUndefined();
    expect(onDisk.layout.blocks.find((b: any) => b.id === 'chapter').draft).toBe(true);
    expect(onDisk.customField).toEqual({ keep: true });
    expect(onDisk.schema_version).toBe(2);
  });

  it('setSlot 改名字；之后写到不重叠的槽位', async () => {
    const { body } = await call({
      path: packPath,
      setSlot: [
        { blockId: 'chapter', slotId: 'sectionTitle', name: '界面名称' },
        { blockId: 'top-header', slotId: 'group', remove: true }
      ]
    });
    expect(body.ok).toBe(true);
    const onDisk = read();
    const chapter = onDisk.layout.blocks.find((b: any) => b.id === 'chapter');
    expect(chapter.slots.sectionTitle).toEqual({
      kind: 'text',
      name: '界面名称',
      source: 'section.name'
    });
    const header = onDisk.layout.blocks.find((b: any) => b.id === 'top-header');
    expect(header.slots.group).toBeUndefined();
  });

  it('引入槽位重叠 → 拒绝，文件不变', async () => {
    const before = readFileSync(packPath, 'utf8');
    const { body } = await call({
      path: packPath,
      setSlot: [{ blockId: 'chapter', slotId: 'sectionTitle', name: '设计师名称' }]
    });
    expect(body.ok).toBe(false);
    expect(body.code).toBe('V2_E_TEMPLATE_LAYOUT_SLOT_CONFLICT');
    expect(readFileSync(packPath, 'utf8')).toBe(before);
  });

  it('未知 block id → 明确报错', async () => {
    const { body } = await call({ path: packPath, accept: ['nope'] });
    expect(body.ok).toBe(false);
    expect(body.code).toBe('V2_E_TEMPLATE_LAYOUT_INVALID');
    expect(body.message).toContain('nope');
  });

  it('addBlock / removeBlock / setPart', async () => {
    const { body } = await call({
      path: packPath,
      addBlock: [
        {
          id: 'top-extra',
          part: 'top',
          repeat: 'none',
          slots: { note: { kind: 'text', name: '备注', source: 'review.备注' } }
        }
      ],
      setPart: [{ blockId: 'top-overview', part: 'footer' }],
      removeBlock: ['top-header']
    });
    expect(body.ok).toBe(true);
    const ids = read().layout.blocks.map((b: any) => b.id);
    expect(ids).toContain('top-extra');
    expect(ids).not.toContain('top-header');
    const overview = read().layout.blocks.find((b: any) => b.id === 'top-overview');
    expect(overview.part).toBe('footer');
    expect(overview.draft).toBeUndefined();
  });

  it('pack 没有 layout → 提示先跑 verify', async () => {
    const plain = { ...packWithDraft() };
    delete (plain as any).layout;
    (plain as any).schema_version = 1;
    writeFileSync(packPath, JSON.stringify(plain, null, 2), 'utf8');
    const { body } = await call({ path: packPath, accept: ['top-header'] });
    expect(body.ok).toBe(false);
    expect(body.message).toContain('phase=verify');
  });
});
