/**
 * Map a freshly rendered document back onto its IR, by position.
 *
 * Right after a create-mode render the canvas is exactly what the renderer
 * built: sections in IR order, one 说明块 per cluster, and inside each block
 * the 正文/规则 · 配图 · #Title children in document order. So a single read
 * of the tree is enough to know which node holds which markdown line, and to
 * stamp them all in one batch at the end — without threading node ids through
 * every fill function.
 */

import type { DocIR, SemanticCluster } from '../ir.js';
import { inlineRoleSuffix } from '../role-suffix.js';
import { toAssetList, type AssetMap } from '../render.js';
import type { FigmaBackend, StampEntry } from '../figma-client.js';
import { SECTION_CHILD_NAMES } from '../template-map.js';
import { isFigure } from '../template/runs.js';
import { isRoleFrame as isRoleFrameName } from '../template-slots.js';
import { DEFAULT_VARIANT_PREFIX } from '../template-config.js';
import { parseRoleBullet } from '../role-block.js';
import { Tree, type TNode } from './tree.js';
import {
  HEADER_KEYS,
  OVERVIEW_KEYS,
  STAMP_VERSION,
  isDeclaredNoFigureBullet,
  isImageBullet,
  newId,
  normalizeBulletText,
  stripImageBulletPrefix,
  stripIndexPrefix,
  type ClusterStamp,
  type DocStamp,
  type HeaderKey,
  type ItemStamp,
  type ItemType,
  type OverviewKey,
  type SectionStamp,
  type SlotStamp
} from './stamp.js';

export interface ExpectedItem {
  t: ItemType;
  /** The exact characters the renderer writes (figure: the description). */
  text: string;
  /** figure only: K in the `"NN/C/K"` asset key. */
  ordinal?: number;
  /** role only: the 职能 the component variant is chosen by. */
  role?: string;
}

/**
 * A cluster's items in document order, as the renderer lays them out.
 *
 * `includeRoles: false` drops `- @职能：…` bullets. Multi-part documents render
 * them as component instances that the stamp does not track as items, so the
 * planner must not treat them as text rows — otherwise an idempotent sync keeps
 * "inserting" a duplicate plain-text row for every role bullet.
 *
 * `includeSubtitles: false` drops the `####` sub-headings for the same reason:
 * parts documents stamp only `正文/规则` + `配图` as items (`clusterItems`), so
 * counting the headings would shift every `ref.i` and run off the end of the
 * scratch layout.
 */
export function expectedItems(
  cluster: SemanticCluster,
  opts: { includeRoles?: boolean; includeSubtitles?: boolean; inlineRoles?: boolean } = {}
): ExpectedItem[] {
  const includeRoles = opts.includeRoles !== false;
  const includeSubtitles = opts.includeSubtitles !== false;
  const flat =
    cluster.groups.length <= 1 && (cluster.groups[0]?.title ?? null) === null;
  const out: ExpectedItem[] = [];
  // `inline-suffix`：职能拼在第一条普通正文的句尾（与渲染同一套拼装逻辑）。
  const suffix = opts.inlineRoles === true ? inlineRoleSuffix(cluster.roles) : '';
  let suffixed = suffix === '';
  let ordinal = 0;
  for (const g of cluster.groups) {
    if (!flat && includeSubtitles && g.title !== null) out.push({ t: 'subtitle', text: g.title });
    for (const b of g.bullets) {
      const role = parseRoleBullet(b);
      if (role) {
        if (includeRoles) out.push({ t: 'role', text: role.text, role: role.role });
      } else if (isImageBullet(b)) {
        if (isDeclaredNoFigureBullet(b)) continue;
        out.push({ t: 'figure', text: stripImageBulletPrefix(b), ordinal: ++ordinal });
      } else {
        const text = normalizeBulletText(b);
        if (!suffixed) {
          suffixed = true;
          out.push({ t: 'rule', text: `${text} ${suffix}` });
        } else {
          out.push({ t: 'rule', text });
        }
      }
    }
  }
  return out;
}

export const HEADER_NODE_NAMES: Record<HeaderKey, string> = {
  title: '文档标题',
  owner: '设计师名称',
  group: '需求组名称',
  ticketLink: '易协作单号链接',
  lastUpdate: '更新时间'
};

const OVERVIEW_FRAME_NAMES: Record<OverviewKey, string> = {
  background: '功能背景',
  coreInteraction: '核心交互'
};

export interface ItemLayout {
  nodeId: string;
  t: ItemType;
}

export interface ClusterLayout {
  blockId: string;
  headerId?: string;
  titleId?: string;
  numberId?: string;
  roleFrameId?: string;
  bubbleId?: string;
  items: ItemLayout[];
}

export interface SectionLayout {
  nodeId: string;
  nameId?: string;
  mainId?: string;
  mainHintId?: string;
  bubbleFrameId?: string;
  columnId?: string;
  clusters: ClusterLayout[];
}

export interface DocLayout {
  rootId: string;
  header: Partial<Record<HeaderKey, string>>;
  overview: Partial<Record<OverviewKey, string>>;
  sectionsContainerId?: string;
  sections: SectionLayout[];
}

const isText = (name: string) => (n: TNode) => n.type === 'TEXT' && n.name === name;

export function itemTypeOf(n: TNode): ItemType | undefined {
  if (n.type === 'TEXT' && n.name === SECTION_CHILD_NAMES.clusterBulletText) return 'rule';
  if (n.type === 'TEXT' && n.name === SECTION_CHILD_NAMES.clusterSubTitle) return 'subtitle';
  // 配图槽的判定与编译 / 渲染共用一份：新包是 GROUP，旧包是裸矩形。
  if (isFigure(n)) return 'figure';
  if (n.type === 'INSTANCE' && n.name.startsWith(DEFAULT_VARIANT_PREFIX)) return 'role';
  return undefined;
}

export function isRoleFrame(n: TNode): boolean {
  return n.type === 'FRAME' && isRoleFrameName(n.name);
}

/** The body TEXT of an overview frame — same rule as the renderer's fillOverviewBody. */
function overviewBody(tree: Tree, frame: TNode): TNode | undefined {
  const texts = tree.children(frame.id).filter((c) => c.type === 'TEXT');
  return (
    texts.find((c) => c.name === '#Content') ??
    texts.find((c) => c.name === '#Body') ??
    texts[texts.length - 1]
  );
}

/**
 * 章节的「共同容器」：章节各自被外壳包住时取外壳的父级，否则就是章节的父级。
 *
 * 这个值只用于「新增章节插到哪里」和「容器里还有什么别的节点」两件事。
 */
function containerOfSections(
  tree: Tree,
  sectionNodes: ReadonlyArray<{ id: string; parentId?: string }>,
  rootId: string
): string | undefined {
  const parents = [...new Set(sectionNodes.map((n) => n.parentId).filter(Boolean))] as string[];
  if (parents.length === 0) return undefined;
  if (parents.length === 1) return parents[0];
  // 多个父级 = 每章各有外壳：取外壳的共同父级。
  const grandParents = [
    ...new Set(parents.map((p) => tree.get(p)?.parentId).filter(Boolean))
  ] as string[];
  return grandParents.length === 1 ? grandParents[0] : rootId;
}

export interface MapLayoutResult {
  layout: DocLayout;
  /** Places where the canvas did not line up with the IR. Those parts stay unstamped. */
  problems: string[];
}

export function mapLayout(tree: Tree, ir: DocIR): MapLayoutResult {
  const problems: string[] = [];
  const rootId = tree.rootId;

  const header: DocLayout['header'] = {};
  for (const k of HEADER_KEYS) {
    const n = tree.find(rootId, isText(HEADER_NODE_NAMES[k]));
    if (n) header[k] = n.id;
  }
  const overview: DocLayout['overview'] = {};
  for (const k of OVERVIEW_KEYS) {
    const frame = tree.find(rootId, (n) => n.name === OVERVIEW_FRAME_NAMES[k] && n.type !== 'TEXT');
    const body = frame ? overviewBody(tree, frame) : undefined;
    if (body) overview[k] = body.id;
  }

  /**
   * 章节按**标记里的名字**在整棵 root 子树里收集，不假设「所有章节同一个父级」。
   *
   * 多部件渲染会按 `geometry.sectionShell` 给每章各套一层「章节外框」，于是
   * 各章父级互不相同。以前用 `firstSection.parentId` 取容器再 `children()` 过滤，
   * 只能看到第一个壳里的那一章：其余章节被判「设计师删了」，同步恒为空却报成功。
   */
  const sectionNodes = tree.findAll(
    rootId,
    (n) => n.id !== rootId && n.name.startsWith('界面说明')
  );
  const containerId = containerOfSections(tree, sectionNodes, rootId);
  if (sectionNodes.length !== ir.sections.length) {
    problems.push(`sections: canvas has ${sectionNodes.length}, markdown has ${ir.sections.length}`);
  }

  const sections: SectionLayout[] = [];
  ir.sections.forEach((section, si) => {
    const node = sectionNodes[si];
    if (!node) return;
    const column = tree.find(
      node.id,
      (n) => n.type === 'FRAME' && n.name === SECTION_CHILD_NAMES.rightColumnContainer
    );
    const bubbleFrame = tree.find(
      node.id,
      (n) => n.type === 'FRAME' && n.name === SECTION_CHILD_NAMES.bubbleOverlayFrame
    );
    const blocks = column
      ? tree.children(column.id).filter((n) => n.name.startsWith(SECTION_CHILD_NAMES.clusterBlockPrefix))
      : [];
    const bubbles = bubbleFrame
      ? tree.children(bubbleFrame.id).filter((n) => n.name.startsWith(SECTION_CHILD_NAMES.bubbleNumberPrefix))
      : [];
    if (blocks.length !== section.clusters.length) {
      problems.push(`${section.index}: canvas has ${blocks.length} 说明块, markdown has ${section.clusters.length} clusters`);
    }

    const clusters: ClusterLayout[] = [];
    section.clusters.forEach((cluster, ci) => {
      const block = blocks[ci];
      if (!block) return;
      const direct = tree.children(block.id);
      const items: ItemLayout[] = [];
      for (const c of direct) {
        const t = itemTypeOf(c);
        if (t) items.push({ nodeId: c.id, t });
      }
      const want = expectedItems(cluster);
      const lined =
        items.length === want.length && items.every((it, k) => it.t === want[k]!.t);
      if (!lined) {
        problems.push(
          `${section.index}/${ci + 1}: canvas items [${items.map((i) => i.t).join(',')}] ≠ markdown [${want.map((i) => i.t).join(',')}]`
        );
      }
      clusters.push({
        blockId: block.id,
        headerId: direct.find((c) => c.type === 'GROUP' && c.name === '标题')?.id,
        titleId: tree.find(block.id, isText(SECTION_CHILD_NAMES.clusterTitle))?.id,
        numberId: tree.find(block.id, isText(SECTION_CHILD_NAMES.clusterNumberText))?.id,
        roleFrameId: direct.find(isRoleFrame)?.id,
        bubbleId: section.isGlobalSpec ? undefined : bubbles[ci]?.id,
        items: lined ? items : []
      });
    });

    sections.push({
      nodeId: node.id,
      nameId: tree.find(node.id, isText(SECTION_CHILD_NAMES.interfaceNameLabel))?.id,
      mainId: tree.find(node.id, (n) => n.name === SECTION_CHILD_NAMES.mainImagePlaceholder)?.id,
      mainHintId: tree.find(node.id, isText(SECTION_CHILD_NAMES.mainImagePlaceholderHint))?.id,
      bubbleFrameId: bubbleFrame?.id,
      columnId: column?.id,
      clusters
    });
  });

  return {
    layout: { rootId, header, overview, sectionsContainerId: containerId, sections },
    problems
  };
}

/**
 * Stamps for a freshly rendered document. Every engine-built node gets one;
 * every other direct child of a container the reconciler inspects gets a
 * `template` slot stamp, so that "unstamped" later means "added by a person".
 */
export function buildCreateStamps(
  tree: Tree,
  layout: DocLayout,
  ir: DocIR,
  assetMap: AssetMap | undefined
): StampEntry[] {
  const out = new Map<string, StampEntry>();
  const put = (nodeId: string | undefined, stamp: object, captureHash = false) => {
    if (!nodeId) return;
    out.set(nodeId, {
      nodeId,
      stamp: stamp as Record<string, unknown>,
      ...(captureHash ? { captureHash: true } : {})
    });
  };
  const slot = (nodeId: string | undefined, s: Omit<SlotStamp, 'kind'>, captureHash = false) =>
    put(nodeId, { kind: 'slot', ...s }, captureHash);
  const residue = (containerId: string | undefined) => {
    if (!containerId) return;
    for (const c of tree.children(containerId)) {
      if (!out.has(c.id)) slot(c.id, { role: 'template' });
    }
  };

  const doc: DocStamp = {
    kind: 'doc',
    v: STAMP_VERSION,
    header: {},
    overview: {},
    sections: []
  };
  for (const k of HEADER_KEYS) {
    if (layout.header[k]) {
      doc.header[k] = ir.header[k];
      slot(layout.header[k], { role: `header.${k}` });
    }
  }
  for (const k of OVERVIEW_KEYS) {
    if (layout.overview[k]) {
      doc.overview[k] = ir.overview[k];
      slot(layout.overview[k], { role: `overview.${k}` });
    }
  }
  slot(layout.sectionsContainerId, { role: 'sections' });

  layout.sections.forEach((sl, si) => {
    const section = ir.sections[si]!;
    const sec: SectionStamp = {
      kind: 'section',
      sid: newId('s'),
      name: stripIndexPrefix(section.name),
      clusters: []
    };
    doc.sections.push({ id: sec.sid, text: sec.name });

    slot(sl.nameId, { role: 'section.name' });
    if (!section.isGlobalSpec) {
      const asset = toAssetList(assetMap?.[section.index])[0];
      slot(
        sl.mainId,
        { role: 'main', ...(asset && asset.type !== 'skip' ? { asset } : {}) },
        true
      );
      slot(sl.mainHintId, { role: 'mainHint' });
      slot(sl.bubbleFrameId, { role: 'bubbleFrame' });
    }
    slot(sl.columnId, { role: 'column' });

    sl.clusters.forEach((cl, ci) => {
      const cluster = section.clusters[ci]!;
      const cs: ClusterStamp = {
        kind: 'cluster',
        cid: newId('c'),
        title: stripIndexPrefix(cluster.title),
        roles: [...cluster.roles],
        items: []
      };
      sec.clusters.push({ id: cs.cid, text: cs.title });

      slot(cl.headerId, { role: 'clusterHeader' });
      slot(cl.titleId, { role: 'clusterTitle' });
      slot(cl.numberId, { role: 'clusterNumber' });
      slot(cl.roleFrameId, { role: 'roles' });
      slot(cl.bubbleId, { role: 'bubble', cid: cs.cid });

      const want = expectedItems(cluster);
      cl.items.forEach((it, k) => {
        const exp = want[k]!;
        const item: ItemStamp = {
          kind: 'item',
          iid: newId('i'),
          t: exp.t,
          text: exp.text,
          ...(exp.role ? { role: exp.role } : {})
        };
        let capture = false;
        if (exp.t === 'figure') {
          const asset = toAssetList(assetMap?.[`${section.index}/${ci + 1}/${exp.ordinal}`])[0];
          if (asset?.type === 'figma_node') item.asset = asset;
          capture = true;
        }
        cs.items.push({ id: item.iid, t: item.t, text: item.text });
        put(it.nodeId, item, capture);
      });

      put(cl.blockId, cs);
      residue(cl.blockId);
    });

    put(sl.nodeId, sec);
    residue(sl.nodeId);
    const mainParent = sl.mainId ? tree.get(sl.mainId)?.parentId : undefined;
    if (mainParent && mainParent !== sl.nodeId && tree.isDescendantOf(mainParent, sl.nodeId)) {
      residue(mainParent);
    }
    residue(sl.bubbleFrameId);
    residue(sl.columnId);
  });

  residue(layout.sectionsContainerId);
  put(layout.rootId, doc);
  return [...out.values()];
}

export interface StampedDoc {
  layout: DocLayout;
  /** Stamp written on each node, by node id. */
  stamps: Map<string, Record<string, unknown>>;
  problems: string[];
}

/** Read a freshly rendered doc, map it to the IR and stamp it — two backend calls. */
export async function stampRenderedDoc(
  backend: FigmaBackend,
  rootId: string,
  ir: DocIR,
  assetMap: AssetMap | undefined
): Promise<StampedDoc> {
  if (!backend.readStampedTree || !backend.stampNodes) {
    throw new Error('backend lacks readStampedTree / stampNodes');
  }
  const tree = new Tree(await backend.readStampedTree(rootId), rootId);
  const { layout, problems } = mapLayout(tree, ir);
  const entries = buildCreateStamps(tree, layout, ir, assetMap);
  await backend.stampNodes(entries);
  const stamps = new Map<string, Record<string, unknown>>();
  for (const e of entries) if (e.stamp) stamps.set(e.nodeId, e.stamp);
  return { layout, stamps, problems };
}
