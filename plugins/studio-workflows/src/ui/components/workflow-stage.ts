import type {
  BlockKind,
  GraphLayout,
  GraphLayoutEdge,
  GraphLayoutNode,
  TaskEdgeKind,
  TaskStatus,
  WorkflowBlock,
  WorkflowBlockCost,
  WorkflowDocument,
} from '@decaf-ts/harness-core/ui/common';
import type { WorkflowLiveBlock } from './workflow-live-run';

export type WorkflowStageTone = 'control' | 'llm' | 'agent' | 'human' | 'deterministic';

export interface WorkflowStageNodeView {
  node: WorkflowBlock;
  x: number;
  y: number;
  width: number;
  height: number;
  tone: WorkflowStageTone;
  hasIncoming: boolean;
  hasOutgoing: boolean;
  selected: boolean;
  held: boolean;
  status?: string;
  cost?: WorkflowBlockCost;
}

export interface WorkflowStageEdgeView {
  id: string;
  from: string;
  to: string;
  branch?: 'true' | 'false' | 'failed';
  path: string;
  labelX: number;
  labelY: number;
}

export interface WorkflowStageView {
  width: number;
  height: number;
  nodes: WorkflowStageNodeView[];
  edges: WorkflowStageEdgeView[];
  gates: number;
}

export interface WorkflowStageInputs {
  selectedNodeId?: string;
  pendingNodeId?: string;
  /** Every gate that waits; `pendingNodeId` is still read when it is absent. */
  pendingNodeIds?: string[];
  blocks?: WorkflowLiveBlock[];
  costByBlock?: Record<string, WorkflowBlockCost>;
}

const NODE_WIDTH = 176;
const NODE_HEIGHT = 92;
const COL_PITCH = 208;
const ROW_PITCH = 122;
const PAD = 28;
const MIN_WIDTH = 640;
const MIN_HEIGHT = 340;

export function workflowStageTone(kind: BlockKind): WorkflowStageTone {
  switch (kind) {
    case 'llm':
      return 'llm';
    case 'agent':
      return 'agent';
    case 'human':
      return 'human';
    case 'trigger':
    case 'parallel':
    case 'merge':
      return 'control';
    default:
      return 'deterministic';
  }
}

function computeDepths(nodes: WorkflowBlock[], edges: WorkflowDocument['edges']): Map<string, number> {
  const ids = new Set(nodes.map((node) => node.id));
  const incoming = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const node of nodes) {
    incoming.set(node.id, 0);
    outgoing.set(node.id, []);
  }
  for (const edge of edges) {
    if (!ids.has(edge.from) || !ids.has(edge.to)) continue;
    incoming.set(edge.to, (incoming.get(edge.to) ?? 0) + 1);
    outgoing.get(edge.from)!.push(edge.to);
  }

  const depth = new Map<string, number>();
  const roots = nodes.filter((node) => (incoming.get(node.id) ?? 0) === 0);
  const queue: string[] = [];
  for (const root of roots.length ? roots : nodes.slice(0, 1)) {
    depth.set(root.id, 0);
    queue.push(root.id);
  }

  let guard = 0;
  const limit = nodes.length * nodes.length + 8;
  while (queue.length && guard < limit) {
    guard += 1;
    const current = queue.shift()!;
    const base = depth.get(current) ?? 0;
    for (const next of outgoing.get(current) ?? []) {
      const candidate = base + 1;
      if ((depth.get(next) ?? -1) < candidate) {
        depth.set(next, candidate);
        queue.push(next);
      }
    }
  }

  for (const node of nodes) {
    if (!depth.has(node.id)) depth.set(node.id, 0);
  }
  return depth;
}

export function buildWorkflowStage(document: WorkflowDocument, inputs: WorkflowStageInputs = {}): WorkflowStageView {
  const nodes = document.nodes;
  const edges = document.edges;
  const depth = computeDepths(nodes, edges);

  const incoming = new Set(edges.map((edge) => edge.to));
  const outgoing = new Set(edges.map((edge) => edge.from));

  const statusByNode = new Map<string, string>();
  for (const block of inputs.blocks ?? []) {
    if (block.nodeId) statusByNode.set(block.nodeId, block.status);
  }
  const pendingIds = new Set<string>(
    inputs.pendingNodeIds?.length
      ? inputs.pendingNodeIds
      : inputs.pendingNodeId
        ? [inputs.pendingNodeId]
        : []
  );

  const perColumn = new Map<number, number>();
  const positions = new Map<string, { x: number; y: number }>();

  nodes.forEach((node) => {
    const col = depth.get(node.id) ?? 0;
    const row = perColumn.get(col) ?? 0;
    perColumn.set(col, row + 1);
    const computedX = PAD + col * COL_PITCH;
    const computedY = PAD + row * ROW_PITCH;
    const positioned =
      node.position && Number.isFinite(node.position.x) && Number.isFinite(node.position.y)
        ? { x: node.position.x, y: node.position.y }
        : { x: computedX, y: computedY };
    positions.set(node.id, positioned);
  });

  let maxX = 0;
  let maxY = 0;
  const nodeViews: WorkflowStageNodeView[] = nodes.map((node) => {
    const point = positions.get(node.id)!;
    maxX = Math.max(maxX, point.x + NODE_WIDTH);
    maxY = Math.max(maxY, point.y + NODE_HEIGHT);
    return {
      node,
      x: point.x,
      y: point.y,
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      tone: workflowStageTone(node.kind),
      hasIncoming: incoming.has(node.id),
      hasOutgoing: outgoing.has(node.id),
      selected: node.id === inputs.selectedNodeId,
      held: pendingIds.has(node.id),
      status: statusByNode.get(node.id),
      cost: inputs.costByBlock?.[node.id],
    };
  });

  const edgeViews: WorkflowStageEdgeView[] = [];
  edges.forEach((edge, index) => {
    const from = positions.get(edge.from);
    const to = positions.get(edge.to);
    if (!from || !to) return;
    const sx = from.x + NODE_WIDTH;
    const sy = from.y + NODE_HEIGHT / 2;
    const tx = to.x;
    const ty = to.y + NODE_HEIGHT / 2;
    const midX = (sx + tx) / 2;
    const path = `M ${sx} ${sy} C ${midX} ${sy} ${midX} ${ty} ${tx} ${ty}`;
    edgeViews.push({
      id: edge.id ?? `${edge.from}-${edge.to}-${index}`,
      from: edge.from,
      to: edge.to,
      branch: edge.branch,
      path,
      labelX: midX,
      labelY: (sy + ty) / 2 - 6,
    });
  });

  return {
    width: Math.max(MIN_WIDTH, Math.ceil(maxX + PAD)),
    height: Math.max(MIN_HEIGHT, Math.ceil(maxY + PAD)),
    nodes: nodeViews,
    edges: edgeViews,
    gates: nodes.filter((node) => node.kind === 'human').length,
  };
}

/** One step of the zoom ladder, from the farthest to the closest. */
export const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2] as const;

/** Direction of a zoom step: `'in'`/`1` closer, `'out'`/`-1` farther. */
export type ZoomDirection = 'in' | 'out' | 1 | -1;

/** Size of the small map drawing, matching its `h-24 w-36` box. */
export const MINI_WIDTH = 144;

/** Height of the small map drawing, matching its `h-24 w-36` box. */
export const MINI_HEIGHT = 96;

const MINI_PAD = 8;

/** How stage coordinates map into the small drawing. */
export interface WorkflowMiniMapping {
  scale: number;
  offsetX: number;
  offsetY: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * @description Zoom that fits a stage inside a box.
 * @summary The smaller of `box.width / stage.width` and `box.height / stage.height`,
 * clamped between 0.25 and 1 and rounded to two decimals.
 * @param {{ width: number; height: number }} stage - stage size at 100%.
 * @param {{ width: number; height: number }} box - size of the scroll box.
 * @returns {number} zoom factor between 0.25 and 1.
 */
export function fitZoom(
  stage: { width: number; height: number },
  box: { width: number; height: number },
): number {
  const ratios: number[] = [];
  if (stage.width > 0) ratios.push(box.width / stage.width);
  if (stage.height > 0) ratios.push(box.height / stage.height);
  const raw = ratios.length ? Math.min(...ratios) : 1;
  return round2(Math.min(1, Math.max(0.25, raw)));
}

/**
 * @description Next zoom value on the zoom ladder.
 * @summary Moves from the present zoom to the next step of
 * {@link ZOOM_STEPS}, stopping at either end.
 * @param {number} zoom - present zoom.
 * @param {ZoomDirection} direction - `'in'`/`1` for closer, `'out'`/`-1` for farther.
 * @returns {number} the next step of the ladder.
 */
export function stepZoom(zoom: number, direction: ZoomDirection): number {
  const closer = direction === 'in' || direction === 1;
  if (closer) {
    return ZOOM_STEPS.find((step) => step > zoom + 1e-9) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
  }
  for (let index = ZOOM_STEPS.length - 1; index >= 0; index -= 1) {
    if (ZOOM_STEPS[index] < zoom - 1e-9) return ZOOM_STEPS[index];
  }
  return ZOOM_STEPS[0];
}

/**
 * @description Mapping of the stage coordinates into the small drawing.
 * @param {{ width: number; height: number }} stage - stage size at 100%.
 * @returns {WorkflowMiniMapping} uniform scale and centering offsets.
 */
export function miniMappingOf(stage: { width: number; height: number }): WorkflowMiniMapping {
  const width = Math.max(1, stage.width);
  const height = Math.max(1, stage.height);
  const scale = Math.min((MINI_WIDTH - MINI_PAD * 2) / width, (MINI_HEIGHT - MINI_PAD * 2) / height);
  return {
    scale,
    offsetX: (MINI_WIDTH - width * scale) / 2,
    offsetY: (MINI_HEIGHT - height * scale) / 2,
  };
}

function miniStatus(status?: string): TaskStatus {
  if (status === 'running' || status === 'in_progress') return 'in_progress';
  if (status === 'succeeded' || status === 'done') return 'done';
  if (status === 'failed' || status === 'blocked') return 'blocked';
  return 'todo';
}

function transformPath(path: string, mapping: WorkflowMiniMapping): string {
  let index = 0;
  return path.replace(/-?\d+(?:\.\d+)?/g, (token) => {
    const value = Number(token);
    const out =
      index % 2 === 0
        ? value * mapping.scale + mapping.offsetX
        : value * mapping.scale + mapping.offsetY;
    index += 1;
    return String(round2(out));
  });
}

/**
 * @description Small drawing of a workflow stage.
 * @summary Turns a laid-out stage into a {@link GraphLayout} of {@link MINI_WIDTH}
 * by {@link MINI_HEIGHT}: every node keeps its place proportionally, edges keep
 * their curve, and the status of a live block becomes the node status.
 * @param {WorkflowStageView} stage - the stage built from a workflow document.
 * @returns {GraphLayout} a drawing ready for the small map.
 */
export function miniOf(stage: WorkflowStageView): GraphLayout {
  const mapping = miniMappingOf(stage);
  const xs = [...new Set(stage.nodes.map((node) => round2(node.x)))].sort((left, right) => left - right);
  const layers: string[][] = xs.map(() => []);
  const nodes: GraphLayoutNode[] = stage.nodes.map((node) => {
    const layer = Math.max(0, xs.indexOf(round2(node.x)));
    const index = layers[layer].length;
    layers[layer].push(node.node.id);
    const title = node.node.label || node.node.id;
    return {
      id: node.node.id,
      title,
      status: miniStatus(node.status),
      layer,
      index,
      x: round2(node.x * mapping.scale + mapping.offsetX),
      y: round2(node.y * mapping.scale + mapping.offsetY),
      width: round2(node.width * mapping.scale),
      height: round2(node.height * mapping.scale),
      lines: [title],
      truncated: false,
    };
  });
  const edges: GraphLayoutEdge[] = stage.edges.map((edge, index) => {
    const kind: TaskEdgeKind = 'decomposes';
    return {
      id: edge.id ?? `edge-${index}`,
      from: edge.from,
      to: edge.to,
      kind,
      path: transformPath(edge.path, mapping),
    };
  });
  return { nodes, edges, layers, width: MINI_WIDTH, height: MINI_HEIGHT };
}
