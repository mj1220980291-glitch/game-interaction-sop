/**
 * 标号形态：声明 → 容器克隆 / 序号实例 / 不生成。
 *
 * `container` 走现成的 `placeBadges`（克隆母版 + 网格/锚点）；
 * `instance` 复用**簇标题行**里的序号实例，每个说明块写一个簇序号；
 * `none` 不生成标号。
 */

import type { FigmaBackend } from '../../figma-client.js';
import { SOFT_WARNING_CODES, type SoftWarning } from '../../ir.js';
import type { BadgeDecl } from '../../template/layout-schema.js';
import { findByName, firstTextChild } from './text.js';

export type BadgeRenderMode = 'container' | 'instance' | 'none';

export function badgeRenderMode(badge?: BadgeDecl): BadgeRenderMode {
  return badge?.mode ?? 'none';
}

/**
 * `instance` 形态：在簇里找到声明的序号节点，写数字。
 *
 * 返回是否写入成功；找不到节点只发一条 `V2_W_TEMPLATE_LAYOUT_SLOT_MISSING`。
 */
export async function writeInstanceBadge(
  backend: FigmaBackend,
  clusterNodeId: string,
  blockId: string,
  badge: BadgeDecl,
  value: number,
  warnings: SoftWarning[]
): Promise<boolean> {
  const slotName = badge.labelSlot ?? '序号';
  const node = await findByName(backend, clusterNodeId, slotName);
  const text = node ? await firstTextChild(backend, node.id) : undefined;
  if (!text) {
    warnings.push({
      code: SOFT_WARNING_CODES.W_TEMPLATE_LAYOUT_SLOT_MISSING,
      message: `块「${blockId}」的序号槽位「${slotName}」不存在，第 ${value} 个簇的标号未写入`,
      context: blockId
    });
    return false;
  }
  await backend.setTextContent(text.id, String(value));
  return true;
}
