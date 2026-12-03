/**
 * warmup_template_pack：把包的 4 个部件 + 角色变体 key 先导一遍。
 *
 * 动机（真机 2026-11-30）：跨文件 import 冷态 8–20s+、热态毫秒级；
 * 长稿渲染撞宿主 60s 的主因是冷导入，不是 RPC 数量。
 */

import { describe, expect, it } from 'vitest';
import { buildNativeTools } from '../../src/server/createServer.js';
import type { FigmaBackend } from '../../src/v2/figma-client.js';
import { fileURLToPath } from 'node:url';

const DEFAULT_PACK = fileURLToPath(new URL('../../assets/packs/default.json', import.meta.url));

interface ToolResult {
  content: Array<{ type: string; text: string }>;
}

function tool(backend: FigmaBackend | undefined) {
  return buildNativeTools(backend ? { v2Backend: backend } : {}).find(
    (d) => d.tool.name === 'warmup_template_pack'
  )!;
}

async function call(backend: FigmaBackend | undefined, args: unknown): Promise<any> {
  const result = (await tool(backend).handler(args)) as ToolResult;
  return JSON.parse(result.content[0]!.text);
}

describe('warmup_template_pack', () => {
  it('导入 4 个部件 + 7 个角色变体，全部成功', async () => {
    const imported: string[] = [];
    const backend = {
      async importComponentByKey(key: string) {
        imported.push(key);
        return { id: `node:${key}`, name: 'comp', type: 'COMPONENT' as const };
      }
    } as unknown as FigmaBackend;

    const r = await call(backend, { path: DEFAULT_PACK });
    expect(r.ok).toBe(true);
    expect(r.pack.project).toBe('官方1.14');
    // 官方 1.14 没有 footer 部件：3 个部件 + 7 个角色变体 = 10 个 key
    expect(r.warmed).toHaveLength(10);
    expect(imported).toHaveLength(10);
    expect(r.warmed.map((w: { label: string }) => w.label)).toContain('role:策划');
  });

  it('某个 key 导入失败时整体 ok:false，并给出处置建议', async () => {
    const backend = {
      async importComponentByKey(key: string) {
        if (key.startsWith('f8a863')) throw new Error('import timed out');
        return { id: `node:${key}`, name: 'comp', type: 'COMPONENT' as const };
      }
    } as unknown as FigmaBackend;

    const r = await call(backend, { path: DEFAULT_PACK });
    expect(r.ok).toBe(false);
    const failed = r.warmed.filter((w: { ok: boolean }) => !w.ok);
    expect(failed).toHaveLength(1);
    expect(failed[0].label).toBe('role:策划');
    expect(r.suggestion).toContain('重新发布');
  });

  it('没有 Figma 后端时报错而不是静默成功', async () => {
    const result = (await tool(undefined).handler({ path: DEFAULT_PACK })) as ToolResult & {
      isError?: boolean;
    };
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain('importComponentByKey');
  });
});
