/**
 * @module harness-agents/ui/components/teams/pane
 * @description The selected team: its header, the graph of who calls whom, the chosen agent, and
 * the team details saved by its button.
 * @summary Right position of the Teams tab. The graph is the editable one; under it the chosen
 * agent has its name, its facts, the name, the instructions and the rules of the place, always open.
 * The metadata of the team and the block "How the team works" are saved by `Salvar`, which asks
 * before discarding a change.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  signal,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfMultiSelectComponent,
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
import { DEFAULT_AGENTS_SETTINGS, TEAM_PHASES, TEAM_ROLE_PHASES, type TeamPhaseName, type TeamPosition } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import { retryAlertButtons } from "../../helpers/actions";
import { numberOf, textOf } from "../../helpers/values";
import { DcfHarnessAgentsTeamsService } from "../../services/teams.service";
import { DcfHarnessAgentsTeamGraphComponent } from "./graph.component";
import { harnessTeamTheme, type IHarnessTeamTheme } from "./theme";

/** One fact of the chosen agent: the key of its name and its value. */
interface AgentFact {
  readonly term: string;
  readonly value: string;
}

/**
 * The `agents.team.phases.who` key of a phase, from who hears it in {@link TEAM_ROLE_PHASES}:
 * the reviewer alone, the lead with the agents that have others under it, only the lead, or
 * every agent on a task.
 */
function phaseWhoKey(phase: TeamPhaseName): "lead" | "divides" | "works" | "reviews" {
  const heard = (Object.keys(TEAM_ROLE_PHASES) as TeamPosition[]).filter((position) =>
    TEAM_ROLE_PHASES[position].includes(phase)
  );
  if (heard.includes("reviewer")) return "reviews";
  if (heard.includes("lead")) return heard.includes("middle") ? "divides" : "lead";
  return "works";
}

/** Minutes the lead check select offers besides the stored one. */
const LEAD_CHECK_CHOICES = ["", 5, 10, 15, 30, 60] as const;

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
    DcfCheckboxComponent,
    DcfHarnessAgentsTeamGraphComponent,
    DcfHarnessMenuComponent,
    DcfHarnessSettingsDeleteDialogComponent,
    DcfHarnessTextEditorComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfMultiSelectComponent,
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

  /** Rows of the team menu: Copy, then Delete. */
  protected readonly menuItems = computed<readonly IHarnessMenuItem[]>(() => [
    {
      id: "copy",
      icon: "copy",
      label: "agents.tree.action.copy",
      run: () => void this.state.copyTeam(),
    },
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

  /** Options of the reviewer of the team: nobody and every agent. */
  protected readonly reviewerOptions = computed(() => [
    { value: "", text: this.translate.instant("agents.team.rules.nobody") },
    ...this.agentOptions(),
  ]);

  /** Options of who approves a subtask or the main task. */
  protected readonly approveOptions = computed(() => [
    { value: "reviewer", text: this.translate.instant("agents.team.rules.byReviewer") },
    { value: "person", text: this.translate.instant("agents.team.rules.byPerson") },
  ]);

  /** Options of how the work is delivered. */
  protected readonly deliveryOptions = computed(() => [
    { value: "merge", text: this.translate.instant("agents.team.rules.merge") },
    { value: "pull-request", text: this.translate.instant("agents.team.rules.pullRequest") },
  ]);

  /** Options of the reviewer of the chosen place: as the team and every agent other than the place's own. */
  protected readonly nodeReviewerOptions = computed(() => {
    const chosen = this.node();
    return [
      { value: "", text: this.translate.instant("agents.team.place.asTeam") },
      ...this.agentOptions().filter((option) => option.value !== chosen?.agentProfileId),
    ];
  });

  /** Options of what happens after three failures of the chosen place. */
  protected readonly onFailureOptions = computed(() => [
    { value: "", text: this.translate.instant("agents.team.place.asTeam") },
    { value: "requester", text: this.translate.instant("agents.team.place.requester") },
    { value: "person", text: this.translate.instant("agents.team.place.person") },
  ]);

  /** Placeholder of the review-rounds field: the default of the settings. */
  protected readonly reviewRoundsPlaceholder = computed(() =>
    this.translate.instant("agents.team.rules.default", { n: DEFAULT_AGENTS_SETTINGS.reviewRounds })
  );

  /** Placeholder of the tasks-at-once field: the default of the settings. */
  protected readonly tasksAtOncePlaceholder = computed(() => this.translate.instant("agents.team.rules.default", { n: DEFAULT_AGENTS_SETTINGS.tasksAtOnce }));

  /** Options of the lead check of the progress: off and the usual minutes, plus the stored number when another. */
  protected readonly leadCheckOptions = computed(() => {
    const stored = this.state.leadCheckMinutes();
    const values: Array<number | ""> = [...LEAD_CHECK_CHOICES];
    if (typeof stored === "number" && !values.includes(stored)) values.push(stored);
    return values.map((value) => ({
      value: String(value),
      text:
        value === ""
          ? this.translate.instant("agents.team.rules.leadCheckOff")
          : this.translate.instant("agents.team.rules.leadCheckEvery", { n: value }),
    }));
  });

  /** Value of the lead check select: the draft number or the empty text. */
  protected readonly leadCheckValue = computed(() => String(this.state.leadCheckMinutes()));

  /** Options of the phases, in the order of `TEAM_PHASES`; one that says something names it. */
  protected readonly phaseOptions = computed(() =>
    TEAM_PHASES.map((name) => {
      const label = this.translate.instant(`agents.team.phases.name.${name}`);
      return {
        value: name,
        text: this.state.hasPhaseContent(name)
          ? this.translate.instant("agents.team.phases.filled", { name: label })
          : label,
      };
    })
  );

  /** Who hears the phase on screen. */
  protected readonly phaseWho = computed(() =>
    this.translate.instant(`agents.team.phases.who.${phaseWhoKey(this.state.phase())}`)
  );

  /** Instructions of the phase on screen. */
  protected readonly phaseInstructions = computed(() => this.state.currentPhase().instructions ?? "");

  /** Skills of the phase on screen. */
  protected readonly phaseSkills = computed<(string | number)[]>(() => [...this.state.phaseSkills()]);

  /** Options of the skills of a phase: the catalogue, then each chosen name that is not there. */
  protected readonly phaseSkillOptions = computed(() => {
    const catalogue = this.state.skillCatalogue().map((entry) => entry.name);
    const options = catalogue.map((name) => ({ value: name, text: name }));
    for (const chosen of this.state.phaseSkills()) {
      if (!catalogue.includes(chosen)) options.push({ value: chosen, text: chosen });
    }
    return options;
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
    afterRenderEffect(() => {
      const name = this.teamName();
      const panel = this.host.nativeElement.closest("ngx-decaf-section");
      if (!panel) return;
      panel.id = this.state.panelId;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-label", name);
    });
  }

  protected readonly textOf = textOf;
  protected readonly numberOf = numberOf;

  /** A number field where empty means the default. */
  protected numberOrBlank(event: unknown): number | "" {
    const typed = textOf(event).trim();
    if (!typed) return "";
    const parsed = Number(typed);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : "";
  }

  /** Reads the choice of who approves a subtask. */
  protected setApproveSubtasks(event: unknown): void {
    this.state.approveSubtasks.set(textOf(event) === "person" ? "person" : "reviewer");
  }

  /** Reads the choice of who approves the main task. */
  protected setApproveMain(event: unknown): void {
    this.state.approveMain.set(textOf(event) === "reviewer" ? "reviewer" : "person");
  }

  /** Reads the choice of how the work is delivered. */
  protected setDelivery(event: unknown): void {
    this.state.delivery.set(textOf(event) === "pull-request" ? "pull-request" : "merge");
  }

  /** Reads the failure choice of the chosen place. */
  protected setNodeOnFailure(event: unknown): void {
    const value = textOf(event);
    this.state.nodeOnFailure.set(value === "person" || value === "requester" ? value : "");
  }

  /** Reads the switch of "no limit of rounds". */
  protected setUnlimitedReview(event: unknown): void {
    this.state.unlimitedReview.set(textOf(event) === "true");
  }

  /** Reads the minutes between two checks of the lead; empty means off. */
  protected setLeadCheck(event: unknown): void {
    const typed = textOf(event).trim();
    if (!typed) {
      this.state.leadCheckMinutes.set("");
      return;
    }
    const parsed = Number(typed);
    this.state.leadCheckMinutes.set(Number.isFinite(parsed) ? Math.trunc(parsed) : "");
  }

  /** Chooses the phase on screen. */
  protected setPhase(event: unknown): void {
    const value = textOf(event);
    if ((TEAM_PHASES as readonly string[]).includes(value)) {
      this.state.phase.set(value as TeamPhaseName);
    }
  }

  /** Retry of a tree that failed to resolve, at the end of its alert line. */
  protected resolveRetryButtons() {
    return retryAlertButtons(this.translate, () => void this.state.resolveSelected());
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

  /**
   * Saves the name and the instructions of the chosen place
   * @summary A name equal to the agent name is stored as no label, so a later rename of the agent
   * still shows; only a name typed by the person becomes a label of the place.
   */
  protected saveNode(): void {
    const node = this.node();
    if (!node) return;
    const label = this.state.labelDraft().trim();
    const agentName = this.state.agentName(node.agentProfileId).trim();
    void this.state.saveNode(node.id, {
      label: label && label !== agentName ? label : null,
      instructions: this.state.instructionsDraft().trim() || null,
    });
  }

  /** Confirms the deletion of the team: the question closes and the team goes. */
  protected confirmDeleteTeam(): void {
    this.deleteTeamOpen.set(false);
    void this.state.deleteHierarchy();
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
