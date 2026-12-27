/**
 * @module harness-agents/ui/components/teams/pane
 * @description The selected team: its header, the graph of who calls whom, the chosen agent, and
 * the team details saved by its button.
 * @summary Right position of the Teams tab. The graph is the editable one; under it the chosen
 * agent has its name, its facts, the name and the instructions of the place, always open. The
 * metadata of the team is saved by `Salvar`, which asks before discarding a change.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import {
  DcfHarnessMenuComponent,
  DcfHarnessSettingsDeleteDialogComponent,
  DcfHarnessTextEditorComponent,
} from "@decaf-ts/harness-core/ui";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui";
import type { AgentHierarchyNodeView } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import { isNoAnswerReason } from "../../helpers/values";
import { DcfHarnessAgentsTeamsService } from "../../services/teams.service";
import { DcfHarnessAgentsTeamGraphComponent } from "./graph.component";
import { harnessTeamTheme, type IHarnessTeamTheme } from "./theme";

/** One fact of the chosen agent: the key of its name and its value. */
interface AgentFact {
  readonly term: string;
  readonly value: string;
}

/**
 * @description Team pane (`ngx-decaf-harness-agents-team-pane`)
 * @class DcfHarnessAgentsTeamPaneComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-team-pane",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfHarnessAgentsTeamGraphComponent,
    DcfHarnessMenuComponent,
    DcfHarnessSettingsDeleteDialogComponent,
    DcfHarnessTextEditorComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
    RouterLink,
  ],
  templateUrl: "./pane.component.html",
  styleUrl: "./pane.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsTeamPaneComponent {
  protected readonly state = inject(DcfHarnessAgentsTeamsService);
  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly theme: IHarnessTeamTheme = harnessTeamTheme;
  protected readonly uid = `dcf-harness-agents-team-pane-${generateRandomValue()}`;

  /** Whether the team-delete question is showing. */
  protected readonly deleteTeamOpen = signal(false);
  /** The place whose removal asks for confirmation. */
  protected readonly removeNodeOpen = signal(false);
  /** Whether the team menu is open. */
  protected readonly menuOpen = signal(false);
  /** Agent chosen in the add row. */
  protected readonly addAgentId = signal("");
  /** Draft of the name of the place in this team. */
  protected readonly labelDraft = signal("");
  /** Draft of the instructions of the place in this team. */
  protected readonly instructionsDraft = signal("");

  /** Rows of the team menu: Delete only. */
  protected readonly menuItems = computed<readonly IHarnessMenuItem[]>(() => [
    {
      id: "delete-team",
      icon: "trash",
      label: "agents.tree.action.delete",
      danger: true,
      run: () => this.deleteTeamOpen.set(true),
    },
  ]);

  /** Options of the main agent select. */
  protected readonly agentOptions = computed(() =>
    this.state.agents().map((agent) => ({ value: agent.id, text: agent.name }))
  );

  /** Options of the agents that may be added. */
  protected readonly addableOptions = computed(() =>
    this.state.addableAgents().map((agent) => ({ value: agent.id, text: agent.name }))
  );

  /** Options of the places a new agent may be added under. */
  protected readonly parentOptions = computed(() => {
    const nodes = this.state.selected()?.nodes ?? [];
    return nodes.map((node) => ({ value: node.id, text: this.state.nodeLabel(node) }));
  });

  /** Place the new agent is added under: the chosen place, or the main one. */
  protected readonly addParentId = computed(
    () => this.state.selectedNodeId() ?? this.state.rootNode()?.id ?? ""
  );

  /** Chosen place of the graph. */
  protected readonly node = this.state.selectedNode;

  /** Facts of the chosen agent, without the ones that have no value. */
  protected readonly facts = computed<readonly AgentFact[]>(() => {
    const resolved = this.state.resolvedNode();
    if (!resolved) return [];
    return [
      { term: "agents.tree.fact.provider", value: resolved.provider ?? "" },
      { term: "agents.tree.fact.model", value: resolved.model ?? "" },
      { term: "agents.tree.fact.tools", value: (resolved.tools ?? []).join(", ") },
    ].filter((fact) => fact.value.trim().length > 0);
  });

  /** Label of a place of the graph. */
  protected readonly nodeName = computed(() => {
    const node = this.node();
    return node ? this.state.nodeLabel(node) : "";
  });

  /** Name of the team on screen, for the panel label and the delete question. */
  protected readonly teamName = computed(() => this.state.selected()?.name ?? "");

  constructor() {
    effect(() => {
      this.state.selectedNode();
      this.state.selected();
      untracked(() => {
        const node = this.state.selectedNode();
        // The field shows the name in use: the label of the place, or the agent name when it has none.
        this.labelDraft.set(node ? this.state.nodeLabel(node) : "");
        this.instructionsDraft.set(node?.instructions ?? "");
      });
    });
    afterRenderEffect(() => {
      const name = this.teamName();
      const panel = this.host.nativeElement.closest("ngx-decaf-section");
      if (!panel) return;
      panel.id = this.state.panelId;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-label", name);
    });
  }

  /** Reason of a failed request in the language of the page: no answer is the translated sentence. */
  protected noticeReason(message: string): string {
    return isNoAnswerReason(message) ? this.translate.instant("settings.failure.offline") : message;
  }

  /** Value of a library field event or a bare value, as text. */
  protected valueOf(value: unknown): string {
    const raw =
      value && typeof value === "object" && "value" in (value as Record<string, unknown>)
        ? (value as { value?: unknown }).value
        : value;
    return raw === null || raw === undefined ? "" : String(raw);
  }

  /** Value of a library number field, at least 1, or the fallback. */
  protected numberOf(value: unknown, fallback: number): number {
    const parsed = Number(this.valueOf(value));
    return Number.isFinite(parsed) && parsed >= 1 ? Math.trunc(parsed) : fallback;
  }

  /** Whether a place can move one step among its siblings. */
  protected canMove(node: AgentHierarchyNodeView, direction: -1 | 1): boolean {
    const siblings = (this.state.selected()?.nodes ?? [])
      .filter((entry) => entry.parentNodeId === node.parentNodeId)
      .slice()
      .sort((left, right) => left.order - right.order);
    const index = siblings.findIndex((entry) => entry.id === node.id);
    return index !== -1 && index + direction >= 0 && index + direction < siblings.length;
  }

  /** Moves the chosen place one step among its siblings. */
  protected move(node: AgentHierarchyNodeView, direction: -1 | 1): void {
    if (!node.parentNodeId || this.state.busy()) return;
    const siblings = (this.state.selected()?.nodes ?? [])
      .filter((entry) => entry.parentNodeId === node.parentNodeId)
      .slice()
      .sort((left, right) => left.order - right.order);
    const index = siblings.findIndex((entry) => entry.id === node.id);
    const target = index + direction;
    if (index === -1 || target < 0 || target >= siblings.length) return;
    const reordered = siblings.slice();
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    void this.state.reorderNodes({
      parentNodeId: node.parentNodeId,
      nodeIds: reordered.map((entry) => entry.id),
    });
  }

  /** Adds the chosen agent under the chosen place. */
  protected addChild(): void {
    const agentId = this.addAgentId();
    if (!agentId) return;
    const parentId = this.addParentId();
    const parent = (this.state.selected()?.nodes ?? []).find((entry) => entry.id === parentId) ?? this.state.rootNode();
    void this.state.addChild(agentId, parent).then(() => this.addAgentId.set(""));
  }

  /** Saves the name and the instructions of the chosen place. */
  protected saveNode(): void {
    const node = this.node();
    if (!node) return;
    void this.state.saveNode(node.id, {
      label: this.labelDraft().trim() || null,
      instructions: this.instructionsDraft().trim() || null,
    });
  }

  /** Closes the team menu; the menu gives the focus back to its button. */
  protected closeMenu(): void {
    this.menuOpen.set(false);
  }

  /** Runs the row of the team menu. */
  protected handleMenuItem(item: IHarnessMenuItem): void {
    (item as IHarnessMenuItem & { run?: () => void }).run?.();
  }

  /** Confirms the removal of the chosen place and its subtree. */
  protected confirmRemove(): void {
    const node = this.node();
    this.removeNodeOpen.set(false);
    if (node) void this.state.removeNode(node.id);
  }

  /** The translation of the level sentence of the chosen place. */
  protected levelText(node: AgentHierarchyNodeView): string {
    return this.translate.instant("agents.tree.node.level", { n: node.depth + 1 });
  }
}
