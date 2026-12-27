/**
 * @module harness-agents/ui/components/tree/resolved
 * @description The resolved preview of one team: the agents that will answer for each place, with "Run this team".
 * @summary Positions come from `helpers/tree.ts`; selecting a place shows its persona and place instructions. The
 * button opens the team-run screen with this team in the address (`?team=<id>`).
 */
import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from "@angular/core";
import { NgStyle } from "@angular/common";
import { RouterLink } from "@angular/router";
import { DcfButtonComponent, DcfTranslatePipe, Dynamic, generateRandomValue } from "@decaf-ts/for-angular";
import type { ResolvedAgentHierarchy, ResolvedAgentHierarchyNode } from "@decaf-ts/harness-core/ui/common";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import {
  layoutAgentHierarchy,
  type AgentHierarchyGraphLayout,
  type AgentHierarchyGraphNode,
} from "../../helpers/tree";
import { harnessTreeTheme, type IHarnessTreeTheme } from "./theme";

/**
 * @description Resolved team preview (`ngx-decaf-harness-agents-tree-resolved`)
 * @class DcfHarnessAgentsTreeResolvedComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-tree-resolved",
  standalone: true,
  imports: [NgStyle, DcfButtonComponent, DcfTranslatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./resolved.component.html",
  styleUrl: "./resolved.component.scss",
})
export class DcfHarnessAgentsTreeResolvedComponent {
  /** Theme slots of the team tree. */
  readonly theme: IHarnessTreeTheme = harnessTreeTheme;
  private readonly uid = `harness-agents-tree-resolved-${generateRandomValue()}`;
  /** Stable id of the graph hint line. */
  readonly hintId = `${this.uid}-hint`;

  /** The resolved team, when it was read. */
  readonly resolved = input<ResolvedAgentHierarchy | undefined>(undefined);
  /** Whether the resolved team is being read. */
  readonly resolving = input(false);
  /** Why the resolved team could not be read. */
  readonly resolvedError = input<string | undefined>(undefined);
  /** The agent profiles, for the place names. */
  readonly agents = input<readonly AgentProfileView[]>([]);
  /** Id of the team, sent in the address of the run screen. */
  readonly teamId = input("");

  /** The person asked to resolve the team again. */
  readonly refresh = output<void>();
  /** Query of the team-run screen with this team. */
  readonly runQuery = computed(() => ({ team: this.teamId() }));

  /** Laid-out resolved graph; empty until a team resolves. */
  readonly resolvedGraph = computed<AgentHierarchyGraphLayout>(() => {
    const tree = this.resolved();
    return tree ? layoutAgentHierarchy(tree.root) : { width: 0, height: 0, nodes: [], edges: [] };
  });
  /** Selected place of the resolved graph. */
  readonly selectedNodeId = signal<string | undefined>(undefined);
  /** Resolved node backing the detail panel. */
  readonly selectedNode = computed<ResolvedAgentHierarchyNode | undefined>(() => {
    const id = this.selectedNodeId();
    if (!id) return undefined;
    return this.resolvedGraph().nodes.find((item) => item.node.nodeId === id)?.node;
  });

  constructor() {
    effect(() => {
      const tree = this.resolved();
      if (!tree) {
        this.selectedNodeId.set(undefined);
        return;
      }
      const current = this.selectedNodeId();
      if (!current || !this.resolvedGraph().nodes.some((item) => item.node.nodeId === current)) {
        this.selectedNodeId.set(tree.root.nodeId);
      }
    });
  }

  /** Agent name by profile id, falling back to the id. */
  agentName(id: string): string {
    return this.agents().find((agent) => agent.id === id)?.name ?? id;
  }

  /** Label of a resolved place: place label override, agent name, then profile. */
  resolvedLabel(node: ResolvedAgentHierarchyNode): string {
    return node.label || node.name || this.agentName(node.agentProfileId);
  }

  /** Whether a resolved node is selected. */
  isSelected(item: AgentHierarchyGraphNode): boolean {
    return item.node.nodeId === this.selectedNodeId();
  }

  /** Theme class of a laid-out resolved node. */
  nodeClass(item: AgentHierarchyGraphNode): string {
    const root = item.depth === 0;
    const selected = this.isSelected(item);
    if (root && selected) return this.theme.graphNodeRootSelected;
    if (root) return this.theme.graphNodeRoot;
    return selected ? this.theme.graphNodeSelected : this.theme.graphNode;
  }

  /** Selects a resolved node for the detail panel. */
  select(item: AgentHierarchyGraphNode): void {
    this.selectedNodeId.set(item.node.nodeId);
  }

  /** Visible places in tree order: pre-order from the resolved root, children as resolved. */
  private treeOrder(): AgentHierarchyGraphNode[] {
    const nodes = this.resolvedGraph().nodes;
    const byId = new Map(nodes.map((entry) => [entry.node.nodeId, entry]));
    const ordered: AgentHierarchyGraphNode[] = [];
    const seen = new Set<string>();
    const visit = (node: ResolvedAgentHierarchyNode | undefined): void => {
      if (!node || seen.has(node.nodeId)) return;
      const entry = byId.get(node.nodeId);
      if (!entry) return;
      seen.add(node.nodeId);
      ordered.push(entry);
      for (const child of node.children ?? []) visit(child);
    };
    visit(this.resolved()?.root);
    for (const entry of nodes) visit(entry.node);
    return ordered;
  }

  /** Moves the resolved graph selection with the arrow keys, Home and End, and puts the focus on the new place. */
  handleKey(item: AgentHierarchyGraphNode, event: KeyboardEvent): void {
    const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const from = event.currentTarget as HTMLElement | null;
    const nodes = this.treeOrder();
    const current = item.node;
    const index = nodes.findIndex((entry) => entry.node.nodeId === current.nodeId);
    if (index === -1) return;
    let next: AgentHierarchyGraphNode | undefined;
    if (event.key === "Home") next = nodes[0];
    else if (event.key === "End") next = nodes[nodes.length - 1];
    else if (event.key === "ArrowRight") next = current.children?.[0] ? nodes.find((entry) => entry.node.nodeId === current.children[0].nodeId) : undefined;
    else if (event.key === "ArrowLeft")
      next = nodes.find((entry) => (entry.node.children ?? []).some((child) => child.nodeId === current.nodeId));
    else if (event.key === "ArrowDown") next = nodes[index + 1];
    else next = nodes[index - 1];
    if (!next) return;
    this.select(next);
    const tree = from?.closest('[role="tree"]');
    const target = Array.from(tree?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? []).find(
      (entry) => entry.getAttribute("data-node-id") === next!.node.nodeId
    );
    target?.focus();
  }

  /** Asks the parent to resolve the team again. */
  resolve(): void {
    this.refresh.emit();
  }
}
