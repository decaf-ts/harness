/**
 * @module harness-agents/ui/components/pane
 * @description Header and form of the selected agent.
 * @summary The right position of the agents section. `part="header"`: initials, name, state of
 * publication (or the pause, or the saving notice), Publish, Test, the menu with Talk, Pause or
 * Resume, Versions and Delete, the window that asks why an agent is paused, and right under it
 * the notices: the failed save with Retry, a refused action and the approval question.
 * `part="body"`: one column, no cards: instructions, model, what it may use and identity, saving
 * each change by themselves; the five windows live outside that column so they add no gap.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import {
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfSpinnerComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessApprovalQuestionComponent,
  DcfHarnessFolderFieldComponent,
  DcfHarnessMenuComponent,
  DcfHarnessSettingsDeleteDialogComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessTextEditorComponent,
} from "@decaf-ts/harness-core/ui";
import type { IHarnessMenuItem, IHarnessSettingsItemTheme } from "@decaf-ts/harness-core/ui";
import {
  DcfHarnessModalComponent,
  DcfHarnessModalSectionComponent,
  HARNESS_WORKSPACE_PAGE,
  HarnessInnerAriaDirective,
  HarnessUiApi,
  harnessErrorMessage,
} from "@decaf-ts/harness-core/ui/common";
import { AGENT_PROFILE_LIMITS, isAgentRuleActive, type AgentRuleSnapshot } from "@decaf-ts/harness/shared";
import type { AgentRuleView } from "../../../shared/contracts.js";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import type { UpdateAgentProfileRequest } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import { firstValueFrom } from "rxjs";
import { retryAlertButtons } from "../../helpers/actions";
import { initialsOf, textOf } from "../../helpers/values";
import { chosenRulesSize, toggleAgentRule } from "../../helpers/rules";
import { followTheme } from "../../helpers/theme";
import { DcfHarnessAgentsService, type AgentWindowKind } from "../../services/agents.service";
import { DcfHarnessAgentsRulesService } from "../../services/rules.service";
import { DcfHarnessAgentsBenchComponent } from "../bench/bench.component";
import { DcfHarnessAgentsNotesComponent } from "../notes/notes.component";
import { DcfHarnessAgentsPickerComponent } from "../picker/picker.component";
import { DcfHarnessAgentsReservesComponent } from "../reserves/reserves.component";
import { DcfHarnessAgentsRouteComponent, type AgentPair } from "../route/route.component";
import { DcfHarnessAgentsVersionsComponent } from "../versions/versions.component";
import { harnessAgentsPaneTheme, type IHarnessAgentsPaneTheme } from "./theme";

/** A row of the agent menu, with what it does. */
interface MenuItem extends IHarnessMenuItem {
  readonly run: () => void;
}

/** Option of a select of the pane. */
interface PaneOption {
  readonly value: string;
  readonly text: string;
}

/** Fields of one value the pane saves; `approvalMode` and `replyStyle` are sent as text, empty clears. */
type PaneField =
  | "name"
  | "role"
  | "department"
  | "description"
  | "persona"
  | "instructionsFolder"
  | "instructionsFile"
  | "reasoningEffort"
  | "maxTokens"
  | "approvalMode"
  | "replyStyle";

/**
 * @description Agent pane (`ngx-decaf-harness-agents-pane`)
 * @class DcfHarnessAgentsPaneComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-pane",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfHarnessAgentsBenchComponent,
    DcfHarnessAgentsNotesComponent,
    DcfHarnessAgentsPickerComponent,
    DcfHarnessAgentsReservesComponent,
    DcfHarnessAgentsRouteComponent,
    DcfHarnessAgentsVersionsComponent,
    DcfHarnessFolderFieldComponent,
    DcfHarnessMenuComponent,
    DcfHarnessModalComponent,
    DcfHarnessModalSectionComponent,
    DcfHarnessApprovalQuestionComponent,
    DcfHarnessSettingsDeleteDialogComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessTextEditorComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfSpinnerComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
    RouterLink,
  ],
  templateUrl: "./pane.component.html",
  styleUrl: "./pane.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsPaneComponent implements IDecafComponent, OnInit, OnDestroy {
  /** Which part to draw: header with its notices, or body. */
  readonly part = input<"header" | "body">("header");
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessAgentsPaneTheme>>();
  protected readonly resolvedTheme = computed<IHarnessAgentsPaneTheme>(() => ({
    ...harnessAgentsPaneTheme,
    ...(this.theme() ?? {}),
  }));
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-agents-pane-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly state = inject(DcfHarnessAgentsService);
  protected readonly rulesState = inject(DcfHarnessAgentsRulesService);
  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly workspacePage = inject(HARNESS_WORKSPACE_PAGE, { optional: true });
  private readonly api = inject(HarnessUiApi);
  private readonly router = inject(Router);
  private readonly personaEditor = viewChild(DcfHarnessTextEditorComponent);
  /** Text being typed in the instructions of the agent on screen. */
  protected readonly personaDraft = signal("");
  /** Document identity of the instructions field: the agent on screen. */
  protected readonly agentDocument = computed(() => this.agent()?.id ?? "");
  /** Identity and stored instructions of the agent on screen, to sync the draft when they change. */
  private readonly personaSource = computed(() => {
    const agent = this.agent();
    return agent ? `${agent.id}\u0000${this.text(agent, "persona")}` : "";
  });
  private personaFor = "";
  private personaStored = "";

  protected readonly agent = this.state.current;
  protected readonly window = this.state.window;
  protected readonly initials = initialsOf;
  protected readonly textOf = textOf;
  protected readonly menuOpen = signal(false);
  /** Highest output limit the server accepts, from the shared limits table. */
  protected readonly maxTokensMax = String(AGENT_PROFILE_LIMITS.maxTokens.max);
  protected readonly deleteOpen = signal(false);
  protected readonly deleting = signal(false);
  /** Whether the window that asks why the agent is paused is open. */
  protected readonly pauseOpen = signal(false);
  /** Reason typed in the pause window; empty means none. */
  protected readonly pauseReason = signal("");

  /** Values of the menu name: the agent it belongs to. */
  protected readonly menuLabelParams = computed<Readonly<Record<string, string>>>(() => ({
    name: this.agent()?.name ?? "",
  }));
  /** Name of the agent on screen, for the delete question. */
  protected readonly agentName = computed(() => this.agent()?.name ?? "");
  /** Workspace the Talk item opens the conversation in: the one opened last, else the first one. */
  protected readonly talkWorkspaceId = computed<string | null>(() => {
    const page = this.workspacePage;
    if (!page) return null;
    return page.activeWorkspaceId() ?? page.workspaces()[0]?.workspaceId ?? null;
  });
  /** Rows of the agent menu: Talk first, then Pause or Resume, Versions, and Delete last and apart. */
  protected readonly menuItems = computed<readonly MenuItem[]>(() => {
    const agent = this.agent();
    if (!agent) return [];
    return [
      {
        id: "talk",
        icon: "message-circle",
        label: "agents.talk.action",
        disabled: !this.talkWorkspaceId(),
        run: () => void this.talk(),
      },
      agent.paused
        ? {
            id: "resume",
            icon: "player-play",
            label: "agents.resume.action",
            run: () => void this.resume(),
          }
        : {
            id: "pause",
            icon: "player-pause",
            label: "agents.pause.action",
            run: () => this.askPause(),
          },
      {
        id: "versions",
        icon: "history",
        label: "agents.versions.action",
        run: () => this.openWindow("versions"),
      },
      {
        id: "delete",
        icon: "trash",
        label: "agents.delete.action",
        danger: true,
        separatorBefore: true,
        run: () => void this.askDelete(),
      },
    ];
  });

  /** What is chosen now as the reserves: the pairs in order, or None. */
  protected readonly reservesSummary = computed(() => {
    const agent = this.agent();
    if (!agent) return "";
    const pair = (provider?: string, model?: string): string =>
      model ? `${provider ? `${provider} / ` : ""}${model}` : "";
    const first = pair(agent.cheapProvider, agent.cheapModel);
    const second = pair(agent.fallbackProvider, agent.fallbackModel);
    const separator = this.translate.instant("agents.use.reservesSeparator");
    return [first, second].filter(Boolean).join(separator) || this.translate.instant("agents.use.reservesNone");
  });

  /** Theme of a row of the body: no side inset, a line below. */
  protected readonly rowTheme = computed<Partial<IHarnessSettingsItemTheme>>(() => ({
    root: this.resolvedTheme().row,
    control: this.resolvedTheme().rowControl,
  }));
  /** Theme of the last row of a section: no line below. */
  protected readonly rowFirstTheme = computed<Partial<IHarnessSettingsItemTheme>>(() => ({
    root: this.resolvedTheme().rowFirst,
    control: this.resolvedTheme().rowControl,
  }));
  /** Theme of the last row of a section: no bottom padding and no line below. */
  protected readonly rowLastTheme = computed<Partial<IHarnessSettingsItemTheme>>(() => ({
    root: this.resolvedTheme().rowLast,
    control: this.resolvedTheme().rowControl,
  }));

  /** What is chosen now as notes and handoff. */
  protected readonly notesSummary = computed(() => {
    const agent = this.agent();
    if (!agent) return "";
    const count = [agent.memory, agent.handoff].filter((text) => typeof text === "string" && text.trim() !== "").length;
    return count === 0
      ? this.translate.instant("agents.use.notesNone")
      : this.translate.instant("agents.use.notesCount", { n: count });
  });

  /** What is chosen now as tools. */
  protected readonly toolsSummary = computed(() => {
    const agent = this.agent();
    if (!agent) return "";
    const mode = agent.toolsMode ?? "all";
    const count = (agent.tools ?? []).length;
    if (mode === "except")
      return count === 0
        ? this.translate.instant("agents.tools.all")
        : this.translate.instant("agents.use.toolsExceptCount", { n: count });
    if (mode === "only")
      return count === 0
        ? this.translate.instant("agents.use.toolsNone")
        : this.translate.instant("agents.use.toolsCount", { n: count });
    return this.translate.instant("agents.tools.all");
  });

  /** The rules that are on, listed in the agent editor with a checkbox each. */
  protected readonly rulesOn = computed<readonly AgentRuleView[]>(() =>
    this.rulesState.rules().filter((rule) => rule.on)
  );
  /** Size of the rules ticked for the agent on screen. */
  protected readonly rulesSize = computed(() => chosenRulesSize(this.rulesState.rules(), this.agent()?.rules));

  /** What is chosen now as skills. */
  protected readonly skillsSummary = computed(() => {
    const agent = this.agent();
    if (!agent) return "";
    const count = (agent.skills ?? []).length;
    return count === 0
      ? this.translate.instant("agents.use.skillsEvery")
      : this.translate.instant("agents.use.skillsCount", { n: count });
  });

  /** Options of the effort select: automatic, then those the chosen model accepts. */
  protected readonly effortOptions = computed<PaneOption[]>(() => {
    const agent = this.agent();
    const options: PaneOption[] = [
      { value: "", text: this.translate.instant("agents.model.effortAuto") },
    ];
    const efforts = this.effortsOf(agent?.provider ?? "", agent?.model ?? "");
    for (const effort of efforts) options.push({ value: effort, text: effort });
    const stored = agent?.reasoningEffort ?? "";
    if (stored && !efforts.includes(stored))
      options.push({
        value: stored,
        text: this.translate.instant("agents.model.missingOption", { name: stored }),
      });
    return options;
  });

  /** Options of the approval mode select: the default of the server, then the four modes. */
  protected readonly approvalOptions = computed<PaneOption[]>(() => [
    { value: "", text: this.translate.instant("agents.approvalMode.default") },
    { value: "agent", text: this.translate.instant("agents.approvalMode.agent") },
    { value: "edits", text: this.translate.instant("agents.approvalMode.edits") },
    { value: "auto", text: this.translate.instant("agents.approvalMode.auto") },
    { value: "full", text: this.translate.instant("agents.approvalMode.full") },
  ]);

  /** Options of the reply style select. */
  protected readonly replyOptions = computed<PaneOption[]>(() => [
    { value: "", text: this.translate.instant("agents.replyStyle.default") },
    { value: "conversational", text: this.translate.instant("agents.replyStyle.conversational") },
  ]);

  constructor() {
    followTheme(this.enableDarkMode);
    effect(() => {
      void this.state.loadModels();
      void this.state.ensureLoaded();
      void this.state.loadTeams();
      void this.rulesState.ensureLoaded();
    });
    // The instructions draft follows the agent on screen and a stored change (a restore), never
    // another field save or the echo of the save of the text being typed.
    effect(() => {
      this.personaSource();
      untracked(() => {
        const agent = this.agent();
        if (!agent) return;
        const stored = this.text(agent, "persona");
        if (agent.id !== this.personaFor) {
          this.personaFor = agent.id;
          this.personaStored = stored;
          this.personaDraft.set(stored);
          return;
        }
        if (stored !== this.personaStored) {
          if (this.personaDraft() === this.personaStored || this.personaDraft() === stored) {
            this.personaDraft.set(stored);
          }
          this.personaStored = stored;
        }
      });
    });
    // Focus asked by an action waits for the window that asked it to close.
    effect(() => {
      if (this.state.create().open || this.state.focus() === null) return;
      const request = this.state.focus();
      if (!request) return;
      // The instructions are a text editor: the focus waits until CodeMirror is mounted.
      if (request.field === "persona" && !this.personaEditor()?.ready()) return;
      untracked(() => {
        setTimeout(() => {
          this.focusField(request.field);
          if (this.state.focus()?.turn === request.turn) this.state.focus.set(null);
        });
      });
    });
    afterRenderEffect(() => {
      const label = this.agent()?.name;
      if (this.part() !== "header") return;
      const panel = this.host.nativeElement.closest("ngx-decaf-section");
      if (!panel) return;
      panel.id = this.state.panelId;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-label", label ?? "");
    });
  }

  ngOnInit(): void {
    if (this.part() === "header") this.state.activateApproval();
  }

  ngOnDestroy(): void {
    if (this.part() === "header") this.state.releaseApproval();
  }

  /** The saved text of a field of an agent, empty when absent. */
  protected text(agent: AgentProfileView, field: keyof AgentProfileView): string {
    const value = agent[field];
    return value === null || value === undefined ? "" : String(value);
  }

  /** The saved number of a field of an agent, empty when absent. */
  protected numberText(agent: AgentProfileView, field: "maxTokens"): string {
    const value = agent[field];
    return typeof value === "number" ? String(value) : "";
  }

  /** Whether a switch of an agent is on; absent means the default of the server. */
  protected switchOn(agent: AgentProfileView, field: "useMemory" | "projectInstructions"): boolean {
    return agent[field] !== false;
  }

  /** Whether the agent on screen leads others in a team: a place with another place under it. */
  protected readonly leads = computed<boolean>(() => {
    const agent = this.agent();
    const teams = this.state.teams();
    if (!agent || !teams) return false;
    return teams.some((team) => {
      const nodes = team.nodes ?? [];
      return nodes.some(
        (node) =>
          node.agentProfileId === agent.id && nodes.some((other) => other.parentNodeId === node.id)
      );
    });
  });

  /** Whether the code switch of an agent is on: the stored choice, else whether it leads others. */
  protected askCodeOn(agent: AgentProfileView): boolean {
    return agent.askCode ?? this.leads();
  }

  /** Publication state of the agent. */
  protected stateOf(agent: AgentProfileView): string {
    return this.state.stateOf(agent);
  }

  /** Accessible name of the Publish button, with the agent. */
  protected publishLabel(agent: AgentProfileView): string {
    return `${this.translate.instant("agents.action.publish")} · ${agent.name}`;
  }

  /** Whether a field shows the refusal of a save. */
  protected fieldError(field: PaneField): string {
    const agent = this.agent();
    if (!agent) return "";
    if (field === "persona" && this.state.fieldRefusal()?.agentId === agent.id)
      return this.state.fieldRefusal()?.message ?? "";
    return this.state.fieldErrorOf(agent.id, field);
  }

  /** Retry of a failed save, at the end of its alert line. */
  protected saveRetryButtons(agentId: string) {
    return retryAlertButtons(this.translate, () => this.state.retry(agentId));
  }

  /** Saves the instructions: on leaving the field or with Ctrl/Cmd+S. */
  protected savePersona(): void {
    if (!this.agent()) return;
    this.patchField("persona", this.personaDraft());
  }

  /** Publish the draft. */
  protected publish(): void {
    const agent = this.agent();
    if (agent) void this.state.publish(agent.id);
  }

  /** Date and hour of a pause, in the language of the page, as the versions window shows it. */
  protected dateText(ms: number): string {
    return new Date(ms).toLocaleString(this.translate.getCurrentLang() || undefined, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  /** Opens the window that asks why the agent is paused. */
  protected askPause(): void {
    this.pauseReason.set("");
    this.pauseOpen.set(true);
  }

  /** Closes the pause window without pausing. */
  protected cancelPause(): void {
    this.pauseOpen.set(false);
  }

  /** Pauses the agent on screen with the reason typed, or none, and closes the window. */
  protected confirmPause(): void {
    const agent = this.agent();
    this.pauseOpen.set(false);
    if (agent) void this.state.pause(agent.id, this.pauseReason().trim() || undefined);
  }

  /** Resumes the agent on screen. */
  protected resume(): void {
    const agent = this.agent();
    if (agent) void this.state.resume(agent.id);
  }

  /** Closes the menu; the menu gives the focus back to its button. */
  protected closeMenu(): void {
    this.menuOpen.set(false);
  }

  /** Runs the chosen row. */
  protected handleMenuItem(item: IHarnessMenuItem): void {
    (item as MenuItem).run?.();
  }

  /** Saves a text field when it is left or on Enter. */
  protected commitField(field: PaneField, event: unknown): void {
    this.patchField(field, textOf(event));
  }

  /** Saves a text field on Enter: the event is the key, the value is what the field holds. */
  protected commitEnter(field: PaneField, event: unknown): void {
    const target = (event as { target?: unknown } | null)?.target as { value?: unknown } | null | undefined;
    this.patchField(field, target?.value === null || target?.value === undefined ? "" : String(target.value));
  }

  /** Saves the output limit; a blank one goes back to the limit of the server. */
  protected commitMaxTokens(event: unknown): void {
    this.saveMaxTokens(textOf(event));
  }

  /** Saves the output limit on Enter, from what the field holds. */
  protected commitMaxTokensEnter(event: unknown): void {
    const target = (event as { target?: unknown } | null)?.target as { value?: unknown } | null | undefined;
    this.saveMaxTokens(target?.value === null || target?.value === undefined ? "" : String(target.value));
  }

  private saveMaxTokens(value: string): void {
    const raw = value.trim();
    this.patchField("maxTokens", (raw === "" ? null : Number(raw)) as unknown as number);
  }

  /** Saves a whole pair of the model card in one change, as the server requires both or neither. */
  protected patchPair(pair: AgentPair): void {
    const agent = this.agent();
    if (!agent) return;
    this.state.patch(agent.id, { provider: pair.provider, model: pair.model });
  }

  /** Whether a rule holds for the agent on screen. */
  protected ruleChecked(rule: AgentRuleSnapshot): boolean {
    return isAgentRuleActive(rule, this.agent()?.rules);
  }

  /** Saves the choice of the agent for one rule; stores only what differs from the default. */
  protected toggleRule(rule: AgentRuleSnapshot, event: unknown): void {
    const agent = this.agent();
    if (!agent) return;
    const next = toggleAgentRule(agent.rules, rule, textOf(event) === "true");
    this.patchField("rules", next);
  }

  /** Saves a switch of the agent. */
  protected commitSwitch(field: "useMemory" | "projectInstructions" | "askCode", event: unknown): void {
    this.patchField(field, textOf(event) === "true");
  }

  /** Sends one field change for the selected agent. */
  protected patchField(field: string, value: unknown): void {
    const agent = this.agent();
    if (!agent) return;
    this.state.patch(agent.id, { [field]: value } as UpdateAgentProfileRequest);
  }

  /** Opens a window over the pane. */
  protected openWindow(kind: AgentWindowKind, mode?: "tools" | "skills"): void {
    this.state.showWindow(kind, mode);
  }

  /** A window closed: the pane forgets it and the focus goes back to the button that opened it. */
  protected windowDone(kind: AgentWindowKind, mode?: "tools" | "skills"): void {
    const current = this.window();
    if (current?.kind !== kind) return;
    this.state.closeWindow();
    this.focusOpener(kind, mode ?? current.mode);
  }

  /** Asks before deleting, unless a team still uses the agent. */
  protected async askDelete(): Promise<void> {
    const agent = this.agent();
    if (!agent) return;
    const teams = await this.state.teamsOf(agent.id);
    if (teams.length) {
      this.state.reportActionError(
        agent.id,
        this.translate.instant("agents.delete.inTeam", { teams: teams.join(", ") })
      );
      return;
    }
    this.deleteOpen.set(true);
  }

  /** Deletes the agent the question named, then puts the focus where the list went on. */
  protected async confirmDelete(): Promise<void> {
    const agent = this.agent();
    if (!agent || this.deleting()) return;
    this.deleting.set(true);
    const removed = await this.state.remove(agent.id);
    this.deleting.set(false);
    this.deleteOpen.set(false);
    if (removed) this.focusTab();
  }

  /** Sends the typed approval secret and lets the refused change go again. */
  protected submitApproval(typed: string): void {
    void this.state.submitApproval(typed);
  }

  /** Closes the approval question without sending the change again; the refused change stays with Retry. */
  protected cancelApproval(): void {
    this.state.cancelApproval();
  }

  /** Opens the main conversation of the agent on screen in the workspace of the page. */
  protected async talk(): Promise<void> {
    const agent = this.agent();
    const workspaceId = this.talkWorkspaceId();
    if (!agent || !workspaceId) return;
    await this.openTalk(agent.id, workspaceId);
  }

  /** Sends the open request, asking for the approval secret on a `401` and reporting another failure over the pane. */
  private async openTalk(agentId: string, workspaceId: string): Promise<void> {
    const headers = this.state.approvalHeaders();
    try {
      const session = await firstValueFrom(
        headers.pin || headers.token
          ? this.api.openAgentConversation({ agentId, workspaceId }, headers)
          : this.api.openAgentConversation({ agentId, workspaceId })
      );
      const sessionId = session?.sessionId;
      if (!sessionId) return;
      await this.router.navigate(["/workspace", workspaceId], { queryParams: { sessionId } });
    } catch (error: unknown) {
      const asked = await this.state.requestApproval(error, () => void this.openTalk(agentId, workspaceId));
      if (!asked) this.state.reportActionError(agentId, harnessErrorMessage(error));
    }
  }

  /** Options for a model select of the pane; none where providers are unknown. */
  private effortsOf(provider: string, model: string): readonly string[] {
    const descriptor = (this.state.providers() ?? []).find((entry) => entry.id === provider);
    if (!descriptor) return [];
    return descriptor.modelCapabilities?.[model]?.efforts ?? descriptor.efforts ?? [];
  }

  /** Puts the focus back on the button that opened a window. */
  private focusOpener(kind: AgentWindowKind, mode?: "tools" | "skills"): void {
    const id =
      kind === "versions"
        ? "agents-menu"
        : kind === "bench"
          ? "agents-test"
          : kind === "reserves"
            ? "agents-open-reserves"
            : kind === "notes"
              ? "agents-open-notes"
              : mode === "skills"
                ? "agents-open-skills"
                : "agents-open-tools";
    const page: ParentNode = this.host.nativeElement.closest(".ion-page") ?? this.host.nativeElement.ownerDocument;
    setTimeout(() => page.querySelector<HTMLElement>(`[data-testid="${id}"] button`)?.focus());
  }

  /** Focuses the field an action asked for, in the instance that draws it. */
  private focusField(field: "persona" | "name"): void {
    if (field === "persona") {
      this.personaEditor()?.focus();
      return;
    }
    this.host.nativeElement.querySelector<HTMLElement>('[data-testid="agents-name-input"] input')?.focus();
  }

  /** Focuses the selected agent in the list, or the New agent button when the list is empty. */
  private focusTab(): void {
    const page: ParentNode = this.host.nativeElement.closest(".ion-page") ?? this.host.nativeElement.ownerDocument;
    const id = this.state.selectedId();
    const add = this.translate.instant("agents.new");
    setTimeout(() => {
      const target = id
        ? page.querySelector<HTMLElement>(`[data-testid="agents-row-${id}"] button`)
        : [...page.querySelectorAll("button")].find((button) => button.textContent?.trim() === add);
      target?.focus();
    });
  }
}
