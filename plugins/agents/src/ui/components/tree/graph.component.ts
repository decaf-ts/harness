/**
 * @module harness-agents/ui/components/tree/graph
 * @description The editable tree of one team: the graph of its places and the side panel to edit one place.
 * @summary Positions come from `helpers/tree.ts`; this component selects a place, reorders siblings, edits its
 * label and instructions and asks before removing a subtree. It stores nothing: the parent sends the request and
 * gives back the updated team.
 */
import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from "@angular/core";
import { NgStyle } from "@angular/common";
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type {
  AgentHierarchyNodeView,
  AgentHierarchyView,
  UpdateAgentHierarchyNodeRequest,
} from "@decaf-ts/harness-core/ui/common";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import {
  layoutAgentHierarchyNodes,
  type AgentHierarchyEditGraphLayout,
  type AgentHierarchyEditGraphNode,
} from "../../helpers/tree";
import { harnessTreeTheme, type IHarnessTreeTheme } from "./theme";

/** A sibling order the parent sends to the server. */
export interface AgentTreeReorder {
  readonly parentNodeId: string;
  readonly nodeIds: readonly string[];
}

/** A node label and instructions the parent sends to the server. */
export interface AgentTreeNodeEdit {
  readonly nodeId: string;
  readonly body: UpdateAgentHierarchyNodeRequest;
}

/**
 * @description Editable team tree (`ngx-decaf-harness-agents-tree-graph`)
 * @class DcfHarnessAgentsTreeGraphComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-tree-graph",
  standalone: true,
  imports: [NgStyle, DcfButtonComponent, DcfInputFieldComponent, DcfLabelComponent, DcfTextAreaComponent, DcfTranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./graph.component.html",
  styleUrl: "./graph.component.scss",
})
export class DcfHarnessAgentsTreeGraphComponent {
  /** Theme slots of the team tree. */
  readonly theme: IHarnessTreeTheme = harnessTreeTheme;
  private readonly uid = `harness-agents-tree-graph-${generateRandomValue()}`;
  /** Stable id of the graph hint line. */
  readonly hintId = `${this.uid}-hint`;

  /** The team whose places are drawn. */
  readonly hierarchy = input.required<AgentHierarchyView>();
  /** The agent profiles, for the names of the places. */
  readonly agents = input<readonly AgentProfileView[]>([]);
  /** Whether another request is in flight. */
  readonly busy = input(false);

  /** Siblings were reordered. */
  readonly reorder = output<AgentTreeReorder>();
  /** A place label and instructions were saved. */
  readonly nodeSaved = output<AgentTreeNodeEdit>();
  /** A place and its subtree were removed. */
  readonly removeNode = output<string>();

  /** Laid-out graph of the editable places. */
  readonly editGraph = computed<AgentHierarchyEditGraphLayout>(() =>
    layoutAgentHierarchyNodes(this.hierarchy().nodes)
  );
  /** Id of the place shown in the side panel. */
  readonly selectedNodeId = signal<string | undefined>(undefined);
  /** Place backing the side panel. */
  readonly selectedNode = computed<AgentHierarchyNodeView | undefined>(() => {
    const id = this.selectedNodeId();
    return id ? this.hierarchy().nodes.find((node) => node.id === id) : undefined;
  });
  /** Place whose label/instructions editor is open. */
  readonly editingNodeId = signal<string | undefined>(undefined);
  /** Draft instructions for the open editor. */
  readonly instructionsDraft = signal("");
  /** Draft label for the open editor. */
  readonly labelDraft = signal("");
  /** Place awaiting subtree-removal confirmation. */
  readonly pendingRemoveNodeId = signal<string | undefined>(undefined);

  constructor() {
    effect(() => {
      const hierarchy = this.hierarchy();
      const ids = new Set(hierarchy.nodes.map((node) => node.id));
      const current = this.selectedNodeId();
      if (!current || !ids.has(current)) {
        const root = hierarchy.nodes.find((node) => !node.parentNodeId) ?? hierarchy.nodes[0];
        this.selectedNodeId.set(root?.id);
      }
      if (this.editingNodeId() && !ids.has(this.editingNodeId()!)) this.editingNodeId.set(undefined);
      if (this.pendingRemoveNodeId() && !ids.has(this.pendingRemoveNodeId()!)) this.pendingRemoveNodeId.set(undefined);
    });
  }

  /** Agent name by profile id, falling back to the id. */
  agentName(id: string): string {
    return this.agents().find((agent) => agent.id === id)?.name ?? id;
  }

  /** Label of a place: its override or the agent name. */
  nodeLabel(node: AgentHierarchyNodeView): string {
    return node.label || this.agentName(node.agentProfileId);
  }

  /** Whether a laid-out node is selected. */
  isSelected(item: AgentHierarchyEditGraphNode): boolean {
    return item.node.id === this.selectedNodeId();
  }

  /** Theme class of a laid-out node. */
  nodeClass(item: AgentHierarchyEditGraphNode): string {
    const root = !item.node.parentNodeId;
    const selected = this.isSelected(item);
    if (root && selected) return this.theme.graphNodeRootSelected;
    if (root) return this.theme.graphNodeRoot;
    return selected ? this.theme.graphNodeSelected : this.theme.graphNode;
  }

  /** Selects a place; closes an editor opened for another one. */
  select(node: AgentHierarchyNodeView): void {
    this.selectedNodeId.set(node.id);
    if (this.editingNodeId() && this.editingNodeId() !== node.id) this.editingNodeId.set(undefined);
  }

  /** Stable id of a node editor field. */
  fieldId(key: string): string {
    return `${this.uid}-${key}`;
  }

  /** Value of a library field event or a bare value, as text. */
  valueOf(value: unknown): string {
    const raw =
      value && typeof value === "object" && "value" in (value as Record<string, unknown>)
        ? (value as { value?: unknown }).value
        : value;
    return raw === null || raw === undefined ? "" : String(raw);
  }

  /** Ordered siblings of a place under the same parent. */
  private siblingsOf(parentNodeId: string | undefined): AgentHierarchyNodeView[] {
    return this.hierarchy()
      .nodes.filter((node) => node.parentNodeId === parentNodeId)
      .slice()
      .sort((left, right) => left.order - right.order);
  }

  /** Whether a place can move one step among its siblings. */
  canMove(node: { parentNodeId?: string; id: string }, direction: -1 | 1): boolean {
    const siblings = this.siblingsOf(node.parentNodeId);
    const index = siblings.findIndex((entry) => entry.id === node.id);
    if (index === -1) return false;
    return index + direction >= 0 && index + direction < siblings.length;
  }

  /** Moves a place one step among its siblings. */
  move(node: { parentNodeId?: string; id: string }, direction: -1 | 1): void {
    if (!node.parentNodeId || this.busy()) return;
    const siblings = this.siblingsOf(node.parentNodeId);
    const index = siblings.findIndex((entry) => entry.id === node.id);
    const target = index + direction;
    if (index === -1 || target < 0 || target >= siblings.length) return;
    const reordered = siblings.slice();
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    this.reorder.emit({ parentNodeId: node.parentNodeId, nodeIds: reordered.map((entry) => entry.id) });
  }

  /** Opens or closes the label/instructions editor of a place. */
  toggleInstructions(node: { id: string; instructions?: string; label?: string }): void {
    if (this.editingNodeId() === node.id) {
      this.editingNodeId.set(undefined);
      return;
    }
    this.editingNodeId.set(node.id);
    this.instructionsDraft.set(node.instructions ?? "");
    this.labelDraft.set(node.label ?? "");
  }

  /** Sends the label/instructions draft; empty ones clear the override. */
  saveNode(nodeId: string): void {
    if (this.busy()) return;
    this.nodeSaved.emit({
      nodeId,
      body: {
        instructions: this.instructionsDraft().trim() || null,
        label: this.labelDraft().trim() || null,
      },
    });
    this.editingNodeId.set(undefined);
  }

  /** Asks before removing a subtree. */
  requestRemoveNode(nodeId: string): void {
    this.pendingRemoveNodeId.set(nodeId);
  }

  /** Confirms the removal of a subtree. */
  confirmRemoveNode(nodeId: string): void {
    if (this.busy()) return;
    this.pendingRemoveNodeId.set(undefined);
    this.editingNodeId.set(undefined);
    this.removeNode.emit(nodeId);
  }

  /** Closes the editor without saving. */
  cancelEditor(): void {
    this.editingNodeId.set(undefined);
  }

  /** Cancels the removal confirmation. */
  cancelRemove(): void {
    this.pendingRemoveNodeId.set(undefined);
  }
}
