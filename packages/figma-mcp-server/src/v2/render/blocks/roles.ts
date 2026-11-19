/**
 * 角色标签形态：声明 → 渲染模式。
 *
 * 与 `RenderRule.roleBlocks` 一一对应，是引擎里唯一的映射点
 * （不再内置 `职能标记=` 前缀或组件集假设，D3）。
 */

import type { RolesDecl } from '../../template/layout-schema.js';

/** insert = 插组件实例；suffix = 拼在句尾；strip = 删掉旧载体。 */
export type RolesRenderMode = 'insert' | 'suffix' | 'strip';

export function rolesRenderMode(roles?: RolesDecl): RolesRenderMode {
  switch (roles?.mode) {
    case 'component':
      return 'insert';
    case 'suffix':
      return 'suffix';
    default:
      return 'strip';
  }
}
