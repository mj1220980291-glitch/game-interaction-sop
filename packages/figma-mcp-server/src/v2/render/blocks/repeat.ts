/**
 * 重复块（`repeat`）：章节 / 簇的循环来源与标号计数。
 *
 * 章节循环读 `ir.sections`，簇循环读 `section.clusters`；`none` 表示单次块。
 * 标号计数按 `numbering`：`per-section`（默认）每章从 1 重启，
 * `global` 跨章连续（用 offset 承接前面章节的簇数）。
 */

import type { InterfaceSection, SemanticCluster } from '../../ir.js';
import type { BlockDecl } from '../../template/layout-schema.js';

export type Numbering = 'per-section' | 'global';

export function numberingOf(block?: BlockDecl): Numbering {
  return block?.numbering ?? 'per-section';
}

export function sectionsOf(sections: InterfaceSection[]): InterfaceSection[] {
  return sections;
}

export function clustersOf(section: InterfaceSection): SemanticCluster[] {
  return section.clusters;
}

/** 第 `index`（0-based）个簇在本章内的标号。 */
export function clusterNumber(
  numbering: Numbering,
  index: number,
  clustersBeforeThisSection: number
): number {
  return numbering === 'global' ? clustersBeforeThisSection + index + 1 : index + 1;
}
