/**
 * @module harness-agents/ui/components/teams/graph
 * @description The one graph of a team: the places of its team, at the whole width, chosen by
 * click or by the arrow keys.
 * @summary Positions come from `helpers/tree.ts`; the component stores nothing: it reports the
 * chosen place to the pane and scrolls the chosen node into view. Each node shows its name in the
 * team and, under it, the model, or `Main, {model}` for the main agent, or `With team instructions`
 * when the place has instructions of its own.
 */
import { NgStyle } from "@angular/common";
import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output } from "@angular/core";
import { DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import type { AgentHierarchyNodeView, AgentHierarchyView } from "@decaf-ts/harness-core/ui/common";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import { layoutAgentHierarchyNodes, type AgentHierarchyEditGraphNode } from "../../helpers/tree";
import { harnessTeamTheme } from "./theme";

/**
 * @description Team graph (`ngx-decaf-harness-agents-team-graph`)
 * @class DcfHarnessAgentsTeamGraphComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-team-graph",
  standalone: true,
  imports: [NgStyle, DcfTranslatePipe],
  templateUrl: "./graph.component.html",
  styleUrl: "./graph.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsTeamGraphComponent {
  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly theme = harnessTeamTheme;

  /** The team whose places are drawn. */
  readonly hierarchy = input.required<AgentHierarchyView>();
  /** The agent profiles, for the names and models of the places. */
  readonly agents = input<readonly AgentProfileView[]>([]);
  /** The chosen place. */
  readonly selectedNodeId = input<string | undefined>(undefined);
  /** The place chosen by the person. */
  readonly selectNode = output<string>();

  /** Laid-out graph of the places. */
  protected readonly graph = computed(() => layoutAgentHierarchyNodes([...this.hierarchy().nodes]));

  constructor() {
    effect(() => {
      const id = this.selectedNodeId();
      if (!id) return;
      queueMicrotask(() => {
        const node = this.host.nativeElement.querySelector<HTMLElement>(`[data-node-id="${id}"]`);
        node?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      });
    });
  }

  /** Agent name by profile id, falling back to the id. */
  protected agentName(id: string): string {
    return this.agents().find((agent) => agent.id === id)?.name ?? id;
  }

  /** Label of a place: its name in the team or the agent name. */
  protected nodeLabel(node: AgentHierarchyNodeView): string {
    return node.label || this.agentName(node.agentProfileId);
  }

  /** Model of the place, or an empty text when the agent names none. */
  private modelOf(node: AgentHierarchyNodeView): string {
    return this.agents().find((agent) => agent.id === node.agentProfileId)?.model ?? "";
  }

  /** Second line of a node: its instructions, the main agent with its model, or the model. */
  protected nodeMeta(node: AgentHierarchyNodeView): string {
    if (node.instructions) return this.translate.instant("agents.tree.node.ownText");
    const model = this.modelOf(node);
    if (!node.parentNodeId) {
      const root = this.translate.instant("agents.tree.node.root");
      return model ? `${root}, ${model}` : root;
    }
    return model;
  }

  /** Whether a laid-out node is chosen. */
  protected isSelected(item: AgentHierarchyEditGraphNode): boolean {
    return item.node.id === this.selectedNodeId();
  }

  /** Theme class of a laid-out node. */
  protected nodeClass(item: AgentHierarchyEditGraphNode): string {
    return this.isSelected(item) ? this.theme.nodeSelected : this.theme.node;
  }

  /** Visible places in tree order: pre-order from each root, siblings by order then id. */
  private treeOrder(): AgentHierarchyEditGraphNode[] {
    const nodes = this.graph().nodes;
    const byId = new Map(nodes.map((entry) => [entry.node.id, entry]));
    const children = new Map<string | undefined, AgentHierarchyEditGraphNode[]>();
    for (const entry of nodes) {
      const parentId =
        entry.node.parentNodeId && byId.has(entry.node.parentNodeId) ? entry.node.parentNodeId : undefined;
      const list = children.get(parentId) ?? [];
      list.push(entry);
      children.set(parentId, list);
    }
    for (const list of children.values()) {
      list.sort((left, right) => left.node.order - right.node.order || left.node.id.localeCompare(right.node.id));
    }
    const ordered: AgentHierarchyEditGraphNode[] = [];
    const seen = new Set<string>();
    const visit = (entry: AgentHierarchyEditGraphNode): void => {
      if (seen.has(entry.node.id)) return;
      seen.add(entry.node.id);
      ordered.push(entry);
      for (const child of children.get(entry.node.id) ?? []) visit(child);
    };
    for (const root of children.get(undefined) ?? []) visit(root);
    for (const entry of nodes) if (!seen.has(entry.node.id)) visit(entry);
    return ordered;
  }

  /** Arrow keys, Home and End move through the places in tree order and put the focus on the new one. */
  protected handleKey(item: AgentHierarchyEditGraphNode, event: KeyboardEvent): void {
    const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const nodes = this.treeOrder();
    const current = item.node;
    const index = nodes.findIndex((entry) => entry.node.id === current.id);
    if (index === -1) return;
    let next: AgentHierarchyEditGraphNode | undefined;
    if (event.key === "Home") next = nodes[0];
    else if (event.key === "End") next = nodes[nodes.length - 1];
    else if (event.key === "ArrowRight") next = nodes.find((entry) => entry.node.parentNodeId === current.id);
    else if (event.key === "ArrowLeft")
      next = current.parentNodeId ? nodes.find((entry) => entry.node.id === current.parentNodeId) : undefined;
    else if (event.key === "ArrowDown") next = nodes[index + 1];
    else next = nodes[index - 1];
    if (!next) return;
    this.selectNode.emit(next.node.id);
    setTimeout(() =>
      this.host.nativeElement.querySelector<HTMLElement>(`[data-node-id="${next!.node.id}"]`)?.focus()
    );
  }

  /** Chooses a place. */
  protected select(node: AgentHierarchyNodeView): void {
    if (node.id === this.selectedNodeId()) return;
    this.selectNode.emit(node.id);
  }
}
