/**
 * Plan a sync: align the snapshot with the IR and decide, for every node,
 * whether to write, insert, move, delete or leave it alone.
 *
 * Pure: no backend calls. Nodes that have to come from a fresh render
 * (new sections, clusters, items, role frames) are referred to symbolically
 * (`ScratchRef`) and only resolved to ids once the scratch doc exists, so
 * `dryRun` never has to render anything.
 */

import type { DocIR, InterfaceSection, SemanticCluster, SoftWarning } from '../ir.js';
import { SOFT_WARNING_CODES } from '../ir.js';
import { toAssetList, type AssetMap, type AssetSpec } from '../render.js';
import { alignSequences, type Step } from './align.js';
import { figureSlotShape } from './structure.js';
import { expectedItems, type ExpectedItem } from './layout.js';
import { roleTexts, type DocSnapshot, type SnapCluster, type SnapItem, type SnapSection } from './snapshot.js';
import type { TNode } from './tree.js';
import {
  HEADER_KEYS,
  OVERVIEW_KEYS,
  figureHintText,
  sameAsset,
  sameRoles,
  stripIndexPrefix,
  type ClusterStamp,
  type DocStamp,
  type ItemManifestEntry,
  type ItemStamp,
  type SlotStamp
} from './stamp.js';
import { SECTION_CHILD_NAMES } from '../template-map.js';
import { stateBoldLength } from '../state-line.js';

// --- Report types ----------------------------------------------------------

export interface ReconcileChange {
  path: string;
  action: 'update' | 'insert' | 'delete' | 'move' | 'renumber' | 'asset' | 'roles';
  detail?: string;
}

export interface ReconcileConflict {
  path: string;
  /**
   * `needs-new-node`：adopt 模式（模板包不可用）下本轮不能新建节点。
   * 不是"冲突"的语义冲突，而是"想做但这次做不了"——照样报出来，不静默丢。
   */
  kind: 'text' | 'figure' | 'deleted-but-changed' | 'container-not-empty' | 'needs-new-node';
  figma?: string;
  markdown?: string;
  nodeId?: string;
}

export interface ReconcilePreserved {
  path: string;
  kind: 'hand-edit' | 'foreign' | 'designer-deleted';
  nodeId?: string;
  detail?: string;
}

// --- Plan types ------------------------------------------------------------

export interface ScratchRef {
  /** 0-based section index in the markdown. */
  s: number;
  c?: number;
  i?: number;
  part: 'section' | 'block' | 'item' | 'bubble' | 'roles';
}

export type Ref = string | ScratchRef;

export interface Resolver {
  id(ref: Ref): string;
  stampOf(ref: Ref): Record<string, unknown>;
}

export type PlanOp =
  | { op: 'setText'; nodeId: string; text: string; bold?: number }
  | { op: 'delete'; nodeId: string }
  | { op: 'place'; node: Ref; parentId: string; after: Ref | null }
  | { op: 'stamp'; node: Ref; stamp: (r: Resolver) => object };

export interface PlanBatch {
  key: string;
  ops: PlanOp[];
}

export type FillTask =
  | { kind: 'main'; path: string; nodeId: string; hintId?: string; asset: AssetSpec; stamp: SlotStamp }
  | {
      kind: 'figure';
      path: string;
      groupId: string;
      rectId?: string;
      hintId?: string;
      asset: Extract<AssetSpec, { type: 'figma_node' }>;
      maxWidth: number;
      stamp: ItemStamp;
    };

export interface Plan {
  changes: ReconcileChange[];
  conflicts: ReconcileConflict[];
  preserved: ReconcilePreserved[];
  /** 计划阶段的软告警（例如「重新插入的配图槽原本有图」）。 */
  warnings: SoftWarning[];
  /** 0-based markdown section indices the scratch render must contain. */
  scratchSections: number[];
  /** Containers' batches, innermost first; the doc stamp is NOT included. */
  batches: PlanBatch[];
  fills: FillTask[];
  /** Doc stamp to write at the end (without lock). */
  docStamp: (r: Resolver) => DocStamp;
  /** False when nothing at all needs writing. */
  hasWrites: boolean;
  /** Which batch (key) each change belongs to, so a failed run can report what landed. */
  changeBatch: Map<ReconcileChange, string>;
}

export type PlanResult =
  | { ok: true; plan: Plan }
  | { ok: false; code: string; message: string };

export interface PlanOptions {
  scope?: string;
  assetMap?: AssetMap;
  /** 模板把职能拼在正文句尾（`roleAnnotation: inline-suffix`）。 */
  inlineRoles?: boolean;
  /**
   * 本轮能否新建节点（默认 true）。adopt 模式下 parts 模板包不可用 → false，
   * 需要新节点的改动会变成 `needs-new-node` 冲突而不是在 scratch 阶段炸掉。
   */
  canCreate?: boolean;
}

const SCOPE_RE = /^(\d{2})(?:\/(\d+))?$/;
const FIGURE_MAX_WIDTH_FALLBACK = 1231;

// --- Planner ---------------------------------------------------------------

export function planReconcile(snap: DocSnapshot, ir: DocIR, opts: PlanOptions = {}): PlanResult {
  let scope: { s: number; c?: number } | undefined;
  if (opts.scope !== undefined) {
    const m = SCOPE_RE.exec(opts.scope);
    const s = m ? ir.sections.findIndex((x) => x.index === m[1]) : -1;
    if (!m || s < 0) {
      return { ok: false, code: 'V2_SCOPE_NOT_FOUND', message: `scope "${opts.scope}": no such section in the markdown` };
    }
    const c = m[2] !== undefined ? Number(m[2]) - 1 : undefined;
    if (c !== undefined && (c < 0 || c >= ir.sections[s]!.clusters.length)) {
      return { ok: false, code: 'V2_SCOPE_NOT_FOUND', message: `scope "${opts.scope}": no such cluster in the markdown` };
    }
    scope = { s, c };
  }

  const p = new Planner(snap, ir, opts.assetMap, opts.inlineRoles === true, opts.canCreate !== false);
  const err = p.run(scope);
  if (err) return { ok: false, code: 'V2_SCOPE_NOT_FOUND', message: err };
  return { ok: true, plan: p.result() };
}

interface Seq<O> {
  old: O[];
  steps: Step[];
  deleted: number[];
}

class Planner {
  private changes: ReconcileChange[] = [];
  private conflicts: ReconcileConflict[] = [];
  private preserved: ReconcilePreserved[] = [];
  private planWarnings: SoftWarning[] = [];
  private scratch = new Set<number>();
  private batches: PlanBatch[] = [];
  private fills: FillTask[] = [];
  private changeBatch = new Map<ReconcileChange, string>();
  private currentBatch = 'doc';
  private docDirty = false;
  private docStampFn: (r: Resolver) => DocStamp = () => this.snap.stamp;

  constructor(
    private snap: DocSnapshot,
    private ir: DocIR,
    private assetMap: AssetMap | undefined,
    private inlineRoles = false,
    /**
     * 本轮能不能新建节点。
     *
     * 新建节点要靠 scratch 渲染出原型：parts 文档必须有模板包才能渲染 parts
     * scratch。adopt 模式（pack 缺失）下 pack = undefined，scratch 必然失败；
     * 以前是 dryRun 通过、真跑抛 `V2_RECONCILE_SCRATCH_MISMATCH`（计划里没跑
     * scratch，看不出问题）。现在计划阶段就知道"不能建"，把这批改动记成
     * `needs-new-node` 冲突，两种模式结论一致。
     */
    private canCreate = true
  ) {}

  result(): Plan {
    const hasWrites =
      this.docDirty || this.fills.length > 0 || this.batches.some((b) => b.ops.length > 0);
    return {
      changes: this.changes,
      conflicts: this.conflicts,
      preserved: this.preserved,
      warnings: this.planWarnings,
      scratchSections: [...this.scratch].sort((a, b) => a - b),
      batches: this.batches.filter((b) => b.ops.length > 0),
      fills: this.fills,
      docStamp: this.docStampFn,
      hasWrites,
      changeBatch: this.changeBatch
    };
  }

  // --- reporting -----------------------------------------------------------

  private change(c: ReconcileChange): void {
    this.changes.push(c);
    this.changeBatch.set(c, this.currentBatch);
  }
  private conflict(c: ReconcileConflict): void {
    this.conflicts.push(c);
  }
  private keep(p: ReconcilePreserved): void {
    this.preserved.push(p);
  }
  private foreign(path: string, nodes: TNode[]): void {
    for (const n of nodes) this.keep({ path, kind: 'foreign', nodeId: n.id, detail: n.name });
  }

  /**
   * 本轮要新建节点前调用。能建 → true；不能建 → 记一条 `needs-new-node`
   * 冲突（带 markdown 文本，方便人知道差什么）并返回 false。
   */
  private mayCreate(path: string, text?: string): boolean {
    if (this.canCreate) return true;
    this.conflict({ path, kind: 'needs-new-node', ...(text ? { markdown: text } : {}) });
    return false;
  }

  /**
   * The D5 table for one text slot. Returns the new "last written" value.
   * `bold` (bullet rules only) rides along on the setText op; see
   * TextUpdate.bold. Weight is never compared — only characters are.
   */
  private text(path: string, node: TNode | undefined, W: string, M: string, ops: PlanOp[], bold?: number): string {
    if (W === M) {
      if (node && (node.characters ?? '') !== W) {
        this.keep({ path, kind: 'hand-edit', nodeId: node.id });
      }
      return W;
    }
    if (!node) {
      this.conflict({ path, kind: 'deleted-but-changed', markdown: M });
      return W;
    }
    const F = node.characters ?? '';
    if (F === W) {
      ops.push(bold === undefined ? { op: 'setText', nodeId: node.id, text: M } : { op: 'setText', nodeId: node.id, text: M, bold });
      this.change({ path, action: 'update' });
      return M;
    }
    if (F === M) return M;
    this.conflict({ path, kind: 'text', figma: F, markdown: M, nodeId: node.id });
    return W;
  }

  private align<O>(old: O[], oldKey: (o: O) => string, neu: string[], canPair?: (o: number, n: number) => boolean): Seq<O> {
    const a = alignSequences(old.map(oldKey), neu, canPair);
    return { old, steps: a.byNew, deleted: a.deleted };
  }

  // --- doc -----------------------------------------------------------------

  run(scope: { s: number; c?: number } | undefined): string | undefined {
    const { snap, ir } = this;
    const docOps: PlanOp[] = [];
    this.currentBatch = 'doc';

    const seq = this.align(
      snap.sections,
      (s) => s.W,
      ir.sections.map((s) => stripIndexPrefix(s.name))
    );

    if (scope) {
      const step = seq.steps[scope.s]!;
      const old = step.kind === 'insert' ? undefined : seq.old[step.o];
      if (!old?.node) {
        return `scope "${ir.sections[scope.s]!.index}": that section does not exist in the document yet`;
      }
      const sec = ir.sections[scope.s]!;
      this.currentBatch = `s:${old.sid}`;
      const nameW = this.text(`${sec.index}/#name`, old.nameNode, old.W, stripIndexPrefix(sec.name), docOps);
      const err = this.section(old, scope.s, scope.c, nameW, docOps);
      if (err) return err;
      if (nameW !== old.W) {
        this.docDirty = true;
        this.docStampFn = () => ({
          ...snap.stamp,
          sections: snap.stamp.sections.map((e) => (e.id === old.sid ? { ...e, text: nameW } : e))
        });
      }
      return undefined;
    }

    // Header + overview.
    const header = { ...snap.stamp.header };
    for (const k of HEADER_KEYS) {
      const W = snap.stamp.header[k];
      if (W === undefined) continue;
      header[k] = this.text(`header.${k}`, snap.header[k], W, ir.header[k], docOps);
      if (header[k] !== W) this.docDirty = true;
    }
    const overview = { ...snap.stamp.overview };
    for (const k of OVERVIEW_KEYS) {
      const W = snap.stamp.overview[k];
      if (W === undefined) continue;
      overview[k] = this.text(`overview.${k}`, snap.overview[k], W, ir.overview[k], docOps);
      if (overview[k] !== W) this.docDirty = true;
    }

    this.foreign('doc', snap.foreign);
    if (snap.sections.some((s) => s.orphan)) this.docDirty = true;

    // Sections.
    const deletes: PlanOp[] = [];
    const places: PlanOp[] = [];
    type Entry = { id: string | ScratchRef; text: string; oldIndex?: number; lid?: string };
    const entries: Entry[] = [];
    let anchor: Ref | null = null;
    const container = snap.sectionsContainer;

    seq.steps.forEach((step, n) => {
      const sec = ir.sections[n]!;
      const M = stripIndexPrefix(sec.name);
      const path = sec.index;
      if (step.kind === 'insert') {
        if (!container) return;
        if (!this.mayCreate(path, M)) return;
        this.scratch.add(n);
        const ref: ScratchRef = { s: n, part: 'section' };
        places.push({ op: 'place', node: ref, parentId: container.id, after: anchor });
        this.change({ path, action: 'insert' });
        entries.push({ id: ref, text: M });
        anchor = ref;
        this.docDirty = true;
        return;
      }
      const old = seq.old[step.o]!;
      if (!old.node) {
        if (step.kind === 'modify') this.conflict({ path, kind: 'deleted-but-changed', figma: old.W, markdown: M });
        else this.keep({ path, kind: 'designer-deleted', detail: old.W });
        entries.push({
          id: old.sid,
          text: old.W,
          oldIndex: step.o,
          ...(old.lid ? { lid: old.lid } : {})
        });
        if (step.kind === 'move') this.docDirty = true;
        return;
      }
      if (step.kind === 'move' && container) {
        places.push({ op: 'place', node: old.node.id, parentId: container.id, after: anchor });
        this.change({ path, action: 'move' });
        this.docDirty = true;
      }
      const nameOps: PlanOp[] = [];
      this.currentBatch = `s:${old.sid}`;
      const nameW = this.text(`${path}/#name`, old.nameNode, old.W, M, nameOps);
      if (nameW !== old.W) this.docDirty = true;
      this.section(old, n, undefined, nameW, nameOps);
      this.currentBatch = 'doc';
      entries.push({
        id: old.sid,
        text: nameW,
        oldIndex: step.o,
        ...(old.lid ? { lid: old.lid } : {})
      });
      anchor = old.node.id;
    });

    const kept: Entry[] = [];
    for (const o of seq.deleted) {
      const old = seq.old[o]!;
      const path = `-${old.W}`;
      if (!old.node) {
        this.docDirty = true;
        continue;
      }
      if (this.sectionClean(old)) {
        deletes.push({ op: 'delete', nodeId: old.node.id });
        this.change({ path, action: 'delete' });
        this.docDirty = true;
      } else {
        this.conflict({ path, kind: 'container-not-empty', figma: old.W, nodeId: old.node.id });
        kept.push({
          id: old.sid,
          text: old.W,
          oldIndex: o,
          ...(old.lid ? { lid: old.lid } : {})
        });
      }
    }

    this.batches.push({ key: 'doc', ops: [...deletes, ...places, ...docOps] });
    const merged = mergeKept(entries, kept);
    this.docStampFn = (r) => ({
      ...snap.stamp,
      header,
      overview,
      sections: merged.map((e) => ({
        id: typeof e.id === 'string' ? e.id : String(r.stampOf(e.id)['sid']),
        text: e.text,
        ...(e.lid ? { lid: e.lid } : {})
      }))
    });
    return undefined;
  }

  // --- section -------------------------------------------------------------

  private section(
    old: SnapSection,
    n: number,
    onlyCluster: number | undefined,
    nameW: string,
    nameOps: PlanOp[]
  ): string | undefined {
    const sec = this.ir.sections[n]!;
    const key = `s:${old.sid}`;
    const ops: PlanOp[] = [...nameOps];
    let dirty = nameW !== old.W || old.clusters.some((c) => c.orphan);
    // Batches for clusters are pushed before this section's own batch.
    const prevBatch = this.currentBatch;

    const seq = this.align(
      old.clusters,
      (c) => c.W,
      sec.clusters.map((c) => stripIndexPrefix(c.title))
    );

    if (onlyCluster !== undefined) {
      const step = seq.steps[onlyCluster]!;
      const oc = step.kind === 'insert' ? undefined : seq.old[step.o];
      if (!oc?.node) {
        return `scope "${sec.index}/${onlyCluster + 1}": that cluster does not exist in the document yet`;
      }
      const titleW = this.cluster(oc, sec, n, onlyCluster);
      this.currentBatch = key;
      if (titleW !== oc.W) dirty = true;
      if (dirty && old.node && old.stamp) {
        const base = old.stamp;
        ops.push({
          op: 'stamp',
          node: old.node.id,
          stamp: () => ({
            ...base,
            name: nameW,
            clusters: base.clusters.map((e) => (e.id === oc.cid ? { ...e, text: titleW } : e))
          })
        });
      }
      this.batches.push({ key, ops });
      this.currentBatch = prevBatch;
      return undefined;
    }

    this.foreign(sec.index, old.foreign);

    type Entry = { id: string | ScratchRef; text: string; oldIndex?: number; lid?: string };
    const entries: Entry[] = [];
    const deletes: PlanOp[] = [];
    const places: PlanOp[] = [];
    const renumber: PlanOp[] = [];
    let anchor: Ref | null = null;
    const hasBubbles = !sec.isGlobalSpec && !!old.bubbleFrame;

    seq.steps.forEach((step, k) => {
      const cl = sec.clusters[k]!;
      const M = stripIndexPrefix(cl.title);
      const path = `${sec.index}/${k + 1}`;
      if (step.kind === 'insert') {
        if (!old.column) return;
        if (!this.mayCreate(path, M)) return;
        this.scratch.add(n);
        const ref: ScratchRef = { s: n, c: k, part: 'block' };
        this.currentBatch = key;
        places.push({ op: 'place', node: ref, parentId: old.column.id, after: anchor });
        if (hasBubbles) {
          places.push({ op: 'place', node: { s: n, c: k, part: 'bubble' }, parentId: old.bubbleFrame!.id, after: null });
        }
        this.change({ path, action: 'insert' });
        entries.push({ id: ref, text: M });
        anchor = ref;
        dirty = true;
        return;
      }
      const oc = seq.old[step.o]!;
      if (!oc.node) {
        if (step.kind === 'modify') this.conflict({ path, kind: 'deleted-but-changed', figma: oc.W, markdown: M });
        else this.keep({ path, kind: 'designer-deleted', detail: oc.W });
        entries.push({
          id: oc.cid,
          text: oc.W,
          oldIndex: step.o,
          ...(oc.lid ? { lid: oc.lid } : {})
        });
        if (step.kind === 'move') dirty = true;
        return;
      }
      this.currentBatch = key;
      if (step.kind === 'move' && old.column) {
        places.push({ op: 'place', node: oc.node.id, parentId: old.column.id, after: anchor });
        this.change({ path, action: 'move' });
        dirty = true;
      }
      const titleW = this.cluster(oc, sec, n, k);
      this.currentBatch = key;
      if (titleW !== oc.W) dirty = true;
      entries.push({
        id: oc.cid,
        text: titleW,
        oldIndex: step.o,
        ...(oc.lid ? { lid: oc.lid } : {})
      });
      anchor = oc.node.id;

      const num = String(k + 1);
      let renumbered = false;
      if (oc.numberNode && (oc.numberNode.characters ?? '') !== num) {
        renumber.push({ op: 'setText', nodeId: oc.numberNode.id, text: num });
        renumbered = true;
      }
      if (hasBubbles && oc.bubbleNumber && (oc.bubbleNumber.characters ?? '') !== num) {
        renumber.push({ op: 'setText', nodeId: oc.bubbleNumber.id, text: num });
        renumbered = true;
      }
      if (renumbered) this.change({ path, action: 'renumber', detail: num });
    });

    this.currentBatch = key;
    const kept: Entry[] = [];
    for (const o of seq.deleted) {
      const oc = seq.old[o]!;
      const path = `${sec.index}/-${oc.W}`;
      if (!oc.node) {
        dirty = true;
        continue;
      }
      if (this.clusterClean(oc)) {
        deletes.push({ op: 'delete', nodeId: oc.node.id });
        if (oc.bubble) deletes.push({ op: 'delete', nodeId: oc.bubble.id });
        this.change({ path, action: 'delete' });
        dirty = true;
      } else {
        this.conflict({ path, kind: 'container-not-empty', figma: oc.W, nodeId: oc.node.id });
        kept.push({
          id: oc.cid,
          text: oc.W,
          oldIndex: o,
          ...(oc.lid ? { lid: oc.lid } : {})
        });
      }
    }

    // Main image.
    const asset = toAssetList(this.assetMap?.[sec.index])[0];
    if (!sec.isGlobalSpec && asset && asset.type !== 'skip') {
      const path = `${sec.index}/#main`;
      if (!old.main) {
        this.conflict({ path, kind: 'figure', markdown: describeAsset(asset) });
      } else if (!sameAsset(asset, old.mainStamp?.asset)) {
        const F = this.snap.tree.subtreeHash(old.main.id);
        if (F === (old.mainStamp?.imageHash ?? null)) {
          this.fills.push({
            kind: 'main',
            path,
            nodeId: old.main.id,
            hintId: old.mainHint?.id,
            asset,
            stamp: old.mainStamp ?? { kind: 'slot', role: 'main' }
          });
          this.currentBatch = 'fills';
          this.change({ path, action: 'asset', detail: describeAsset(asset) });
          this.currentBatch = key;
        } else {
          this.conflict({ path, kind: 'figure', markdown: describeAsset(asset), nodeId: old.main.id });
        }
      }
    }

    ops.push(...deletes, ...places, ...renumber);
    if (dirty && old.node && old.stamp) {
      const base = old.stamp;
      const merged = mergeKept(entries, kept);
      ops.push({
        op: 'stamp',
        node: old.node.id,
        stamp: (r) => ({
          ...base,
          name: nameW,
          clusters: merged.map((e) => ({
            id: typeof e.id === 'string' ? e.id : String(r.stampOf(e.id)['cid']),
            text: e.text,
            ...(e.lid ? { lid: e.lid } : {})
          }))
        })
      });
    }
    this.batches.push({ key, ops });
    this.currentBatch = prevBatch;
    return undefined;
  }

  // --- cluster -------------------------------------------------------------

  /** Plans one present cluster; pushes its batch; returns the new title W. */
  private cluster(oc: SnapCluster, sec: InterfaceSection, n: number, k: number): string {
    const cl: SemanticCluster = sec.clusters[k]!;
    const key = `c:${oc.cid}`;
    this.currentBatch = key;
    const base = `${sec.index}/${k + 1}`;
    const pre: PlanOp[] = [];
    const roleOps: PlanOp[] = [];
    const seqOps: PlanOp[] = [];
    const post: PlanOp[] = [];
    let dirty = oc.items.some((it) => it.orphan);

    this.foreign(base, oc.foreign);

    const titleW = this.text(`${base}/#title`, oc.titleNode, oc.W, stripIndexPrefix(cl.title), seqOps);
    if (titleW !== oc.W) dirty = true;

    // Roles.
    const rolesW = oc.stamp?.roles ?? [];
    let roles = rolesW;
    let head: Ref | null = oc.headAnchorId ?? null;
    if (!sameRoles(rolesW, cl.roles)) {
      const path = `${base}/@roles`;
      const F = oc.roleFrame ? roleTexts(this.snap.tree, oc.roleFrame) : undefined;
      if (F && sameRoles(F, rolesW)) {
        // 角色行换不了（要新建变体实例）时保留旧行：记 needs-new-node，本轮跳过。
        if (this.mayCreate(path, cl.roles.join(' '))) {
          this.scratch.add(n);
          const ref: ScratchRef = { s: n, c: k, part: 'roles' };
          roleOps.push(
            { op: 'place', node: ref, parentId: oc.node!.id, after: oc.roleFrame!.id },
            { op: 'delete', nodeId: oc.roleFrame!.id }
          );
          if (head === oc.roleFrame!.id) head = ref;
          this.change({ path, action: 'roles', detail: cl.roles.join(' ') });
          roles = [...cl.roles];
          dirty = true;
        }
      } else if (F && sameRoles(F, cl.roles)) {
        roles = [...cl.roles];
        dirty = true;
      } else {
        this.conflict({
          path,
          kind: F ? 'text' : 'deleted-but-changed',
          figma: F?.join(' '),
          markdown: cl.roles.join(' '),
          nodeId: oc.roleFrame?.id
        });
      }
    }

    // 新 parts 渲染会给职能实例打 item 标记；旧文档未打标时保持历史兼容，
    // 避免向旧产物重复插入职能。已有职能条目必须参与对账，否则同稿同步会删掉实例。
    const isParts = this.snap.profile.id === 'parts';
    const want = expectedItems(cl, {
      includeRoles: !isParts || oc.items.some((it) => it.t === 'role'),
      includeSubtitles: !isParts,
      inlineRoles: this.inlineRoles
    });
    // parts 文档里职能有两种写法：`- @角色：正文` 是条目（按序列对账），簇级 `@GUI`
    // 注记不是——它只落成占位正文为空的实例。后者若混进序列，正文不同会产生多条
    // conflicts，正文清空则被当成多余条目删掉（真机 2026-11-16 首轮 3 个 delete，
    // 标注行消失）。所以只在 md 没有职能子弹时，把这类条目从序列里剔除。
    const oldItems = isParts && !want.some((w) => w.t === 'role')
      ? oc.items.filter((it) => it.t !== 'role')
      : oc.items;
    const seq = this.align(
      oldItems,
      (it) => `${it.t}:${it.W}`,
      want.map((w) => `${w.t}:${w.text}`),
      (o, ni) => {
        const old = oldItems[o]!;
        const next = want[ni]!;
        if (old.t !== next.t) return false;
        if (next.t !== 'role') return true;
        return (old.stamp?.role ?? '') === (next.role ?? '');
      }
    );

    type Entry = {
      id: string | ScratchRef;
      t: ExpectedItem['t'];
      text: string;
      oldIndex?: number;
      lid?: string;
    };
    const entries: Entry[] = [];
    let anchor: Ref | null = head;
    let ordinal = 0;
    /** 条目落到哪一层：legacy 是簇节点，多部件是簇里的内容层。 */
    const itemsParentId = oc.itemsParent?.id ?? oc.node!.id;

    seq.steps.forEach((step, i) => {
      const w = want[i]!;
      if (w.t === 'figure') ordinal++;
      const path = `${base}/#${i + 1}`;
      if (step.kind === 'insert') {
        if (!this.mayCreate(path, w.text)) return;
        this.scratch.add(n);
        const ref: ScratchRef = { s: n, c: k, i, part: 'item' };
        seqOps.push({ op: 'place', node: ref, parentId: itemsParentId, after: anchor });
        this.change({ path, action: 'insert', detail: w.text });
        entries.push({ id: ref, t: w.t, text: w.text });
        anchor = ref;
        dirty = true;
        // 配图槽是新建的空槽：原来那一条带图（stamp 里有 imageHash）而这次没给资产时，
        // 旧图不会自己回来——以前是无声丢图（真机：删两条 `配图：` 再加回来 = 图没了）。
        if (w.t === 'figure') {
          const assetKey = `${sec.index}/${k + 1}/${ordinal}`;
          const hadImage = seq.old.some(
            (o) => o.t === 'figure' && (o.stamp?.imageHash ?? null) !== null && o.stamp?.imageHash !== ''
          );
          if (hadImage && this.assetMap?.[assetKey] === undefined) {
            this.planWarnings.push({
              code: SOFT_WARNING_CODES.W_FIGURE_IMAGE_LOST,
              message:
                `${path}: 重新插入的配图槽原本有图（标记里记过 imageHash），本次未给 assetMap["${assetKey}"]，` +
                '新槽是空的——补一条资产会重新填图，或手工贴图',
              context: path
            });
          }
        }
        return;
      }
      const it = seq.old[step.o]!;
      if (!it.node) {
        if (step.kind === 'modify') {
          this.conflict({ path, kind: 'deleted-but-changed', figma: it.W, markdown: w.text });
        } else {
          this.keep({ path, kind: 'designer-deleted', detail: it.W });
        }
        entries.push({
          id: it.iid,
          t: it.t,
          text: it.W,
          oldIndex: step.o,
          ...(it.lid ? { lid: it.lid } : {})
        });
        if (step.kind === 'move') dirty = true;
        return;
      }
      if (step.kind === 'move') {
        seqOps.push({ op: 'place', node: it.node.id, parentId: itemsParentId, after: anchor });
        this.change({ path, action: 'move' });
        dirty = true;
      }
      const textNode = it.t === 'role' ? (it.bodyNode ?? it.node) : it.node;
      const newW =
        it.t === 'figure'
          ? this.figure(path, it, w, `${sec.index}/${k + 1}/${ordinal}`, oc, seqOps)
          : this.text(path, textNode, it.W, w.text, seqOps, it.t === 'rule' ? stateBoldLength(w.text) : undefined);
      if (newW !== it.W) {
        dirty = true;
        const st = it.stamp!;
        post.push({ op: 'stamp', node: it.node.id, stamp: () => ({ ...st, text: newW }) });
      }
      entries.push({
        id: it.iid,
        t: it.t,
        text: newW,
        oldIndex: step.o,
        ...(it.lid ? { lid: it.lid } : {})
      });
      anchor = it.node.id;
    });

    const kept: Entry[] = [];
    for (const o of seq.deleted) {
      const it = seq.old[o]!;
      const path = `${base}/-`;
      if (!it.node) {
        dirty = true;
        continue;
      }
      if (this.itemClean(it)) {
        pre.push({ op: 'delete', nodeId: it.node.id });
        this.change({ path, action: 'delete', detail: it.W });
        // 配图一旦删掉，像素就没了：标记里只有 imageHash，没有可恢复的图片数据。
        // 在**删除这一刻**告警，比等到下次「加回来发现是空槽」有用（真机：
        // 删两条 `配图：` 再恢复 = 两张图消失，两次同步都零告警）。
        if (it.t === 'figure' && (it.stamp?.imageHash ?? null) !== null && it.stamp?.imageHash !== '') {
          this.planWarnings.push({
            code: SOFT_WARNING_CODES.W_FIGURE_IMAGE_LOST,
            message:
              `${path}: 删除的配图「${it.W}」带图（imageHash ${String(it.stamp?.imageHash).slice(0, 12)}…），` +
              '像素不会被保留；markdown 里加回来时请同时给 assetMap，否则新槽是空的',
            context: path
          });
        }
        dirty = true;
      } else {
        this.conflict({
          path,
          kind: it.t === 'figure' ? 'figure' : 'text',
          figma: it.t === 'figure' ? it.W : it.node.characters ?? '',
          nodeId: it.node.id
        });
        kept.push({
          id: it.iid,
          t: it.t,
          text: it.W,
          oldIndex: o,
          ...(it.lid ? { lid: it.lid } : {})
        });
      }
    }

    if (dirty && oc.node && oc.stamp) {
      const cs = oc.stamp;
      const merged = mergeKept(entries, kept);
      post.push({
        op: 'stamp',
        node: oc.node.id,
        stamp: (r): ClusterStamp => ({
          ...cs,
          title: titleW,
          roles,
          items: merged.map(
            (e): ItemManifestEntry => ({
              id: typeof e.id === 'string' ? e.id : String(r.stampOf(e.id)['iid']),
              t: e.t,
              text: e.text,
              ...(e.lid ? { lid: e.lid } : {})
            })
          )
        })
      });
    }

    this.batches.push({ key, ops: [...pre, ...roleOps, ...seqOps, ...post] });
    return titleW;
  }

  /** A present, paired figure: description hint + asset. Returns new W. */
  private figure(
    path: string,
    it: SnapItem,
    w: ExpectedItem,
    assetKey: string,
    oc: SnapCluster,
    ops: PlanOp[]
  ): string {
    const tree = this.snap.tree;
    const group = it.node!;
    // 槽形态按**节点类型**判（GROUP 不接受 fills，写进去就是
    // `object is not extensible`），结构档案只作类型未知时的兜底。
    const bareSlot = figureSlotShape(group.type, this.snap.profile) === 'rect';
    const hint = bareSlot
      ? undefined
      : tree.find(
          group.id,
          (x) => x.type === 'TEXT' && x.name === SECTION_CHILD_NAMES.optionalImagePlaceholderHint
        );
    let newW = it.W;
    if (w.text !== it.W) {
      if (hint) {
        // An empty description never wrote the hint, so whatever it says is "as rendered".
        const Wh = it.W === '' ? hint.characters ?? '' : figureHintText(it.W);
        const r = this.text(path, hint, Wh, figureHintText(w.text), ops);
        newW = r === figureHintText(w.text) ? w.text : it.W;
      } else {
        newW = w.text;
      }
    } else if (hint && it.W !== '' && (hint.characters ?? '') !== figureHintText(it.W)) {
      this.keep({ path, kind: 'hand-edit', nodeId: hint.id });
    }

    const asset = toAssetList(this.assetMap?.[assetKey])[0];
    const stamp = it.stamp!;
    if (asset?.type === 'figma_node' && !sameAsset(asset, stamp.asset)) {
      const F = tree.subtreeHash(group.id);
      if (F === (stamp.imageHash ?? null)) {
        // 单层矩形槽：条目节点自己就是要填图的那一层，没有内层占位矩形可找。
        const rect = bareSlot
          ? group
          : tree.find(
              group.id,
              (x) => x.type === 'RECTANGLE' && x.name === SECTION_CHILD_NAMES.optionalImageRect
            );
        this.fills.push({
          kind: 'figure',
          path,
          groupId: group.id,
          rectId: rect?.id,
          hintId: hint?.id,
          asset,
          maxWidth: oc.node?.width ?? FIGURE_MAX_WIDTH_FALLBACK,
          stamp: { ...stamp, text: newW }
        });
        const prev = this.currentBatch;
        this.currentBatch = 'fills';
        this.change({ path, action: 'asset', detail: describeAsset(asset) });
        this.currentBatch = prev;
      } else {
        this.conflict({ path, kind: 'figure', markdown: describeAsset(asset), nodeId: group.id });
      }
    } else if (stamp.imageHash !== undefined && tree.subtreeHash(group.id) !== (stamp.imageHash ?? null)) {
      this.keep({ path, kind: 'hand-edit', nodeId: group.id, detail: 'image' });
    }
    return newW;
  }

  // --- cleanliness ---------------------------------------------------------

  private itemClean(it: SnapItem): boolean {
    if (!it.node) return true;
    if (it.t === 'role') return (it.bodyNode?.characters ?? '') === it.W;
    if (it.t !== 'figure') return (it.node.characters ?? '') === it.W;
    const tree = this.snap.tree;
    if (tree.subtreeHash(it.node.id) !== (it.stamp?.imageHash ?? null)) return false;
    if (this.snap.profile.figureSlot === 'rect') return true;
    const hint = tree.find(
      it.node.id,
      (x) => x.type === 'TEXT' && x.name === SECTION_CHILD_NAMES.optionalImagePlaceholderHint
    );
    return !hint || it.W === '' || (hint.characters ?? '') === figureHintText(it.W);
  }

  private clusterClean(oc: SnapCluster): boolean {
    if (oc.foreign.length > 0) return false;
    if (oc.titleNode && (oc.titleNode.characters ?? '') !== oc.W) return false;
    if (oc.roleFrame && oc.stamp && !sameRoles(roleTexts(this.snap.tree, oc.roleFrame), oc.stamp.roles)) {
      return false;
    }
    return oc.items.every((it) => this.itemClean(it));
  }

  private sectionClean(old: SnapSection): boolean {
    if (old.foreign.length > 0) return false;
    if (old.nameNode && (old.nameNode.characters ?? '') !== old.W) return false;
    if (old.main && this.snap.tree.subtreeHash(old.main.id) !== (old.mainStamp?.imageHash ?? null)) {
      return false;
    }
    return old.clusters.every((c) => !c.node || this.clusterClean(c));
  }
}

/** New entries in order, with kept-but-deleted ones slotted after their old predecessor. */
function mergeKept<E extends { oldIndex?: number }>(entries: E[], kept: E[]): E[] {
  const out = [...entries];
  for (const k of kept) {
    let at = 0;
    let best = -1;
    out.forEach((e, idx) => {
      if (e.oldIndex !== undefined && e.oldIndex < k.oldIndex! && e.oldIndex > best) {
        best = e.oldIndex;
        at = idx + 1;
      }
    });
    out.splice(at, 0, k);
  }
  return out;
}

function describeAsset(a: AssetSpec): string {
  if (a.type === 'figma_node') return `figma_node ${a.nodeId}${a.crop ? ' (crop)' : ''}`;
  if (a.type === 'figma_instance') return `figma_instance ${a.nodeId}`;
  if (a.type === 'image') return 'image';
  return 'skip';
}
