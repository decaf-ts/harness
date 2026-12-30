/**
 * @module harness-agents/ui/components/teams/graph
 * @description The one graph of a team: the places of its team, at the whole width, chosen by
 * click or by the arrow keys.
 * @summary Positions come from `helpers/tree.ts`; the component stores nothing: it reports the
 * chosen place to the pane and scrolls the chosen node into view. Each node shows its name in the
 * team and, under it, the model, or `Main, {model}` for the main agent, or `With team instructions`
 * when the place has instructions of its own. As the view Team of the orchestration page
 * (`workspaceId` given) it reads its team, the profiles, the tasks of the conversation and whether
 * the lead runs, and draws who of the team works, waits or rests under the tree.
 */
import { NgStyle, NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, untracked } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Router } from "@angular/router";
import { DcfBadgeComponent, DcfButtonComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import type { AgentHierarchyNodeView, AgentHierarchyView, SessionSummary, TaskView } from "@decaf-ts/harness-core/ui/common";
import { HARNESS_PAGE_UPDATES, HarnessUiApi, harnessErrorMessage } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsEmptyComponent, DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { BOARD_UPDATES } from "@decaf-ts/harness/shared";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import { catchError, forkJoin, map, of } from "rxjs";
import { agentStates, relativeTime, type AgentAtWork } from "../../helpers/team-state";
import { layoutAgentHierarchyNodes, type AgentHierarchyEditGraphNode } from "../../helpers/tree";
import { harnessTeamTheme } from "./theme";

const NOT_FOUND = 404;

function tasksOf(board: { columns?: readonly { tasks?: readonly TaskView[] }[] } | null | undefined): readonly TaskView[] {
  const seen = new Set<string>();
  const tasks: TaskView[] = [];
  for (const column of board?.columns ?? []) {
    for (const task of column.tasks ?? []) {
      if (seen.has(task.id)) continue;
      seen.add(task.id);
      tasks.push(task);
    }
  }
  return tasks;
}

function statusOf(failure: unknown): number | undefined {
  const status = (failure as { status?: unknown } | null | undefined)?.status;
  return typeof status === "number" ? status : undefined;
}

/**
 * @description Team graph (`ngx-decaf-harness-agents-team-graph`)
 * @class DcfHarnessAgentsTeamGraphComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-team-graph",
  standalone: true,
  imports: [
    NgStyle,
    NgTemplateOutlet,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfTranslatePipe,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessSettingsItemComponent,
  ],
  templateUrl: "./graph.component.html",
  styleUrl: "./graph.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsTeamGraphComponent {
  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly api = inject(HarnessUiApi);
  private readonly router = inject(Router, { optional: true });
  private readonly updates = inject(HARNESS_PAGE_UPDATES, { optional: true });
  protected readonly theme = harnessTeamTheme;

  /** The team whose places are drawn. */
  readonly hierarchy = input<AgentHierarchyView | undefined>();
  /** The agent profiles, for the names and models of the places. */
  readonly agents = input<readonly AgentProfileView[]>([]);
  /** The chosen place. */
  readonly selectedNodeId = input<string | undefined>(undefined);
  /** Workspace of the orchestration page; given, the graph is the view Team. */
  readonly workspaceId = input<string | null | undefined>(undefined);
  /** Conversation of the orchestration; none is no orchestration open. */
  readonly sessionId = input<string | null | undefined>(undefined);
  /** The place chosen by the person. */
  readonly selectNode = output<string>();

  /** Whether the graph is the view Team of the orchestration page. */
  protected readonly asView = computed(() => this.workspaceId() !== undefined);
  /** Team read as a view. */
  protected readonly viewHierarchy = signal<AgentHierarchyView | null>(null);
  /** Tasks of the orchestration read as a view. */
  private readonly viewTasks = signal<readonly TaskView[]>([]);
  /** Profiles read as a view. */
  private readonly viewAgents = signal<readonly AgentProfileView[]>([]);
  /** Whether a turn of the lead conversation is running. */
  private readonly viewRunning = signal(false);
  /** Whether the view is reading. */
  protected readonly loading = signal(false);
  /** Failure of the reading of the view, as text for the alert. */
  protected readonly error = signal<string | null>(null);
  /** Why the view has no tree: no orchestration open, or its team was deleted. */
  protected readonly empty = signal<"none" | "gone" | null>(null);
  /** Who of the team works, waits or rests, the lead first. */
  protected readonly states = computed<AgentAtWork[]>(() => {
    if (!this.asView()) return [];
    const hierarchy = this.viewHierarchy();
    if (!hierarchy) return [];
    return agentStates({
      tasks: this.viewTasks(),
      members: this.treeOrder().map((entry) => entry.node.agentProfileId),
      leadAgentId: hierarchy.rootAgentId,
      leadRunning: this.viewRunning(),
    });
  });
  private request = 0;
  private observed = false;
  private stopUpdates: (() => void) | null = null;

  /** The team in force: the input, or the one read as a view. */
  private readonly effectiveHierarchy = computed(() => (this.asView() ? this.viewHierarchy() : this.hierarchy()) ?? null);
  /** The profiles in force: the input, or the ones read as a view. */
  private readonly effectiveAgents = computed(() => (this.asView() ? this.viewAgents() : this.agents()));
  /** Laid-out graph of the places. */
  protected readonly graph = computed(() => layoutAgentHierarchyNodes([...(this.effectiveHierarchy()?.nodes ?? [])]));

  constructor() {
    effect(() => {
      const id = this.selectedNodeId();
      if (!id) return;
      queueMicrotask(() => {
        const node = this.host.nativeElement.querySelector<HTMLElement>(`[data-node-id="${id}"]`);
        node?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      });
    });
    effect(() => {
      if (!this.asView()) return;
      this.workspaceId();
      const sessionId = this.sessionId();
      untracked(() => this.load(sessionId));
    });
    effect(() => {
      if (!this.asView()) {
        untracked(() => this.stopObserving());
        return;
      }
      untracked(() => this.observe());
    });
    this.destroyRef.onDestroy(() => this.stopObserving());
  }

  /** Reads the view again for the present conversation. */
  protected reload(): void {
    this.load(this.sessionId());
  }

  /** Agent name by profile id, falling back to the id. */
  protected agentName(id: string): string {
    return this.effectiveAgents().find((agent) => agent.id === id)?.name ?? id;
  }

  /** Label of a place: its name in the team or the agent name. */
  protected nodeLabel(node: AgentHierarchyNodeView): string {
    return node.label || this.agentName(node.agentProfileId);
  }

  /** Model of the place, or an empty text when the agent names none. */
  private modelOf(node: AgentHierarchyNodeView): string {
    return this.effectiveAgents().find((agent) => agent.id === node.agentProfileId)?.model ?? "";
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

  /** Badge colour of one state of an agent. */
  protected stateColor(state: AgentAtWork["state"]): "success" | "warning" | "light" {
    return state === "works" ? "success" : state === "waits" ? "warning" : "light";
  }

  /** The line under the name: the last activity when it works with one, or the reason it waits. */
  protected stateHelp(line: AgentAtWork): string {
    if (line.state === "works" && line.lastActivityAt !== undefined) {
      return this.translate.instant("agents.atWork.activity", {
        time: relativeTime(line.lastActivityAt, this.translate.currentLang || undefined),
      });
    }
    return line.why ?? "";
  }

  /** Opens the task of a line on the board drawer of the orchestration page. */
  protected openTask(id: string): void {
    void this.router?.navigate([], { queryParams: { task: id, view: null }, queryParamsHandling: "merge" });
  }

  private observe(): void {
    if (this.observed) return;
    this.observed = true;
    this.stopUpdates = this.updates?.observe(BOARD_UPDATES, "all", () => this.reload()) ?? null;
  }

  private stopObserving(): void {
    this.stopUpdates?.();
    this.stopUpdates = null;
    this.observed = false;
  }

  private load(sessionId: string | null | undefined): void {
    if (!this.asView()) return;
    const request = ++this.request;
    if (!sessionId) {
      this.empty.set("none");
      this.error.set(null);
      this.loading.set(false);
      this.viewHierarchy.set(null);
      return;
    }
    if (!this.viewHierarchy()) this.loading.set(true);
    this.api
      .session(sessionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (session) => {
          if (request !== this.request) return;
          const teamId = session?.orchestration?.teamId;
          if (!teamId) {
            this.empty.set("none");
            this.error.set(null);
            this.loading.set(false);
            this.viewHierarchy.set(null);
            return;
          }
          this.readTeam(teamId, sessionId, session, request);
        },
        error: (failure: unknown) => {
          if (request !== this.request) return;
          this.error.set(harnessErrorMessage(failure));
          this.loading.set(false);
        },
      });
  }

  private readTeam(
    teamId: string,
    sessionId: string,
    session: SessionSummary | null | undefined,
    request: number
  ): void {
    forkJoin({
      board: this.api.board(null, null, sessionId),
      agents: this.api.agents().pipe(catchError(() => of([] as AgentProfileView[]))),
      hierarchy: this.api.hierarchy(teamId).pipe(
        map((hierarchy) => ({ hierarchy }) as const),
        catchError((failure: unknown) => of({ failure } as const))
      ),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ board, agents, hierarchy }) => {
          if (request !== this.request) return;
          if ("failure" in hierarchy) {
            if (statusOf(hierarchy.failure) === NOT_FOUND) {
              this.empty.set("gone");
              this.error.set(null);
              this.viewHierarchy.set(null);
            } else {
              this.error.set(harnessErrorMessage(hierarchy.failure));
            }
            this.loading.set(false);
            return;
          }
          this.empty.set(null);
          this.error.set(null);
          this.viewHierarchy.set(hierarchy.hierarchy);
          this.viewAgents.set(agents ?? []);
          this.viewTasks.set(tasksOf(board));
          this.viewRunning.set(session?.running === true);
          this.loading.set(false);
        },
        error: (failure: unknown) => {
          if (request !== this.request) return;
          this.error.set(harnessErrorMessage(failure));
          this.loading.set(false);
        },
      });
  }
}
