/**
 * @module harness-agents/ui/services/agents.service
 * @description State, saves and requests of the agents section of the settings.
 * @summary The screen shows one agent at a time and saves each change by itself. Every change is a
 * patch: it shows at once and is sent on its own, one request at a time for each agent, the newest
 * values last. The service outlives the screen, so leaving the section does not lose a save, and a
 * save that was made for an agent lands in that agent. A change the server refused stays on screen
 * with its reason and Retry, also when the approval question of a `401` is cancelled.
 */
import { Injectable, computed, inject, signal } from "@angular/core";
import { DcfHarnessSettingsSaveQueueService, withinLimit } from "@decaf-ts/harness-core/ui";
import { HARNESS_CHAT_AGENTS } from "@decaf-ts/harness-chat/ui/shell";
import { DcfHarnessApprovalService, HARNESS_PROVIDERS_API } from "@decaf-ts/harness-core/ui/common";
import type { HarnessApprovalOwner, HarnessApprovalPrompt } from "@decaf-ts/harness-core/ui/common";
import type {
  AgentProfileState,
  AgentProfileVersionView,
  AgentProfileView,
  AgentTestBenchResult,
  CreateAgentProfileRequest,
  LlmProviderDescriptor,
  SkillCatalogEntry,
  UpdateAgentProfileRequest,
} from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import type { AgentApprovalHeaders, AgentToolView } from "../../shared/contracts.js";
import { groupAgents } from "../helpers/list";
import { reasonOf, sentence } from "../helpers/values";
import { AGENT_PROFILE_LIMITS } from "@decaf-ts/harness/shared";
import { AGENTS_TRANSPORT } from "../transport/agents.transport";

/** Outcome of the last save of an agent. */
export interface AgentSaveState {
  readonly saving: boolean;
  /** Why the last save failed; empty after one that worked. */
  readonly error: string;
  /** Name of the field the reason names, when it names one. */
  readonly field: string;
}

/** What runs on an agent beyond a field save. */
export interface AgentActionState {
  readonly publishing: boolean;
}

/** What the window that creates an agent holds. */
export interface AgentCreateState {
  readonly open: boolean;
  readonly busy: boolean;
  /** Field the reason names, or empty. */
  readonly field: string;
  /** Readable reason, already in the language of the page; empty when there is none. */
  readonly text: string;
}

/** A focus the screen asks for after an action; `turn` changes on every request. */
export interface AgentFocusRequest {
  readonly field: "persona" | "name";
  readonly turn: number;
}

/** The windows of the body of an agent. */
export type AgentWindowKind = "reserves" | "notes" | "picker" | "versions" | "bench";

/** The window open in the body: which one, and for the picker whether tools or skills. */
export interface AgentWindow {
  readonly kind: AgentWindowKind;
  readonly mode?: "tools" | "skills";
}

const IDLE: AgentSaveState = { saving: false, error: "", field: "" };
const IDLE_ACTION: AgentActionState = { publishing: false };

/** Whether two stored values are the same, with an absent text and an empty one equal. */
function sameValue(left: unknown, right: unknown): boolean {
  const plain = (value: unknown): string =>
    value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  return plain(left) === plain(right);
}

/**
 * @description State of the agents settings section
 * @class DcfHarnessAgentsService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessAgentsService {
  private readonly transport = inject(AGENTS_TRANSPORT);
  private readonly queue = inject(DcfHarnessSettingsSaveQueueService);
  private readonly translate = inject(TranslateService);
  private readonly providerApi = inject(HARNESS_PROVIDERS_API, { optional: true });
  private readonly chatAgents = inject(HARNESS_CHAT_AGENTS, { optional: true });
  private readonly approvalService = inject(DcfHarnessApprovalService);
  /** The approval flow of the mounted agents screen; none when the screen is gone. */
  private readonly approval = signal<HarnessApprovalOwner | undefined>(undefined);

  private readonly rows = signal<readonly AgentProfileView[]>([]);
  /** Changes the server refused: kept on screen, sent again on Retry. */
  private readonly failed = signal<Readonly<Record<string, UpdateAgentProfileRequest>>>({});
  /** Changes of the queue or refused since the last read: recomputes the rows on screen. */
  private readonly tick = signal(0);
  private readonly failures = new Map<string, string>();
  private readonly refusedFields = new Map<string, string>();
  private loadTurn = 0;
  private inFlight?: Promise<void>;
  private loaded = false;
  private loadingModels = false;
  private loadingTools = false;
  private loadingSkills = false;
  private focusTurn = 0;

  /** Id of the right position of the section, which the list controls. */
  readonly panelId = "dcf-harness-agents-panel";
  readonly selectedId = signal("");
  readonly loading = signal(true);
  /** Why the agents could not be read. */
  readonly loadError = signal("");
  readonly search = signal("");
  /** What the window that creates an agent holds. */
  readonly create = signal<AgentCreateState>({ open: false, busy: false, field: "", text: "" });
  /** Save state by agent id. */
  readonly saves = signal<Readonly<Record<string, AgentSaveState>>>({});
  /** What runs on an agent beyond a field save, by id. */
  readonly actions = signal<Readonly<Record<string, AgentActionState>>>({});
  /** Why the last action other than a save failed, by id. */
  readonly actionErrors = signal<Readonly<Record<string, string>>>({});
  /** Refusal of a publish that belongs to a field, as an empty persona. */
  readonly fieldRefusal = signal<{ readonly agentId: string; readonly field: string; readonly message: string } | null>(null);
  /** What the page must type to approve a wide approval mode; none when nothing waits. */
  readonly approvalPrompt = computed<HarnessApprovalPrompt | null>(() => this.approval()?.prompt() ?? null);
  /** Focus asked by an action; the pane takes it once the window is closed. */
  readonly focus = signal<AgentFocusRequest | null>(null);
  /** The window open over the pane, if any. */
  readonly window = signal<AgentWindow | null>(null);
  /** The provider catalogue; `null` until it is read. */
  readonly providers = signal<readonly LlmProviderDescriptor[] | null>(null);
  /** Model used by an agent with no pair: the default of the application. */
  readonly defaultModel = signal("");
  /** The tool roster; `null` until it is read. */
  readonly tools = signal<readonly AgentToolView[] | null>(null);
  /** The skill catalogue; `null` until it is read. */
  readonly skills = signal<readonly SkillCatalogEntry[] | null>(null);

  /** The agents as the screen shows them: the server rows with the changes on the way or refused. */
  readonly agents = computed<readonly AgentProfileView[]>(() => {
    this.tick();
    const failed = this.failed();
    return this.rows().map((row) => {
      const key = this.queueKey(row.id);
      const changes = {
        ...failed[row.id],
        ...this.queue.sending<UpdateAgentProfileRequest>(key),
        ...this.queue.waiting<UpdateAgentProfileRequest>(key),
      };
      return Object.keys(changes).length ? ({ ...row, ...changes } as AgentProfileView) : row;
    });
  });
  /** The agents in the order of the list: groups by department, by name inside. */
  readonly ordered = computed<readonly AgentProfileView[]>(() =>
    groupAgents(this.agents()).flatMap((group) => group.agents)
  );
  /** The agent on screen. */
  readonly current = computed<AgentProfileView | undefined>(() => {
    const id = this.selectedId();
    return this.agents().find((agent) => agent.id === id);
  });
  /** Whether the provider catalogue is known: empty means no provider is configured. */
  readonly modelsKnown = computed(() => this.providers() !== null);

  /**
   * @description Read the agents
   * @summary Keeps the agent on screen when it still exists; opens the first one otherwise.
   * @return {Promise<void>} resolves once they are read, or the reason is kept.
   * @method
   */
  load(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    const done = this.read().finally(() => {
      if (this.inFlight === done) this.inFlight = undefined;
    });
    this.inFlight = done;
    return done;
  }

  /**
   * @description Read the agents once, for a screen opened apart from the list
   * @summary Does nothing once the agents were read or while a read runs.
   * @return {Promise<void>} resolves once they are read.
   * @method
   */
  async ensureLoaded(): Promise<void> {
    if (this.loaded || this.inFlight) return this.inFlight;
    return this.load();
  }

  private async read(): Promise<void> {
    const turn = ++this.loadTurn;
    this.loading.set(true);
    this.loadError.set("");
    try {
      const rows = await withinLimit(this.transport.list());
      if (turn !== this.loadTurn) return;
      this.rows.set(rows);
      this.loaded = true;
      if (!rows.some((row) => row.id === this.selectedId()))
        this.selectedId.set(this.ordered()[0]?.id ?? "");
    } catch (error: unknown) {
      if (turn !== this.loadTurn) return;
      this.loadError.set(sentence(reasonOf(error, this.translate)));
    } finally {
      if (turn === this.loadTurn) this.loading.set(false);
    }
  }

  /**
   * @description Read the provider catalogue and the default model of the application
   * @summary Read once; with no provider plugin bound there is none configured.
   * @return {Promise<void>} resolves once they are read.
   * @method
   */
  async loadModels(): Promise<void> {
    if (this.providers() !== null || this.loadingModels) return;
    this.loadingModels = true;
    try {
      if (!this.providerApi) {
        this.providers.set([]);
        return;
      }
      const [list, stored] = await Promise.all([
        this.providerApi.aiProviders().catch(() => []),
        this.providerApi.providerDefault().catch(() => null),
      ]);
      const providers = Array.isArray(list) ? list : [];
      const active = providers.find((provider) => provider.active);
      this.defaultModel.set(stored?.model ?? active?.defaultModel ?? active?.models?.[0] ?? "");
      this.providers.set(providers);
    } finally {
      this.loadingModels = false;
    }
  }

  /** Shows another agent. */
  select(id: string): void {
    if (id === this.selectedId()) return;
    this.selectedId.set(id);
    this.fieldRefusal.set(null);
    this.window.set(null);
  }

  /** Opens a window over the pane. */
  showWindow(kind: AgentWindowKind, mode?: "tools" | "skills"): void {
    this.window.set(mode ? { kind, mode } : { kind });
  }

  /** Closes the window of the pane. */
  closeWindow(): void {
    this.window.set(null);
  }

  /** Opens the window that creates an agent. */
  openCreate(): void {
    this.create.set({ open: true, busy: false, field: "", text: "" });
  }

  /** Closes that window, unless a creation runs. */
  closeCreate(): void {
    const create = this.create();
    if (create.busy) return;
    this.create.set({ ...create, open: false, field: "", text: "" });
  }

  /**
   * @description Create an agent with what the window holds
   * @summary An empty name keeps the window open with the refusal in the field. With a name the
   * server creates it with every tool and the default model; it becomes the selected agent and the
   * focus goes to its persona.
   * @param {{name: string, role?: string, description?: string}} values - what was typed.
   * @return {Promise<boolean>} whether it was created.
   * @method
   */
  async createAgent(values: { name: string; role?: string; description?: string }): Promise<boolean> {
    const create = this.create();
    if (create.busy) return false;
    const name = values.name.trim();
    if (!name) {
      this.create.set({
        ...create,
        field: "name",
        text: this.translate.instant("agents.create.nameRequired"),
      });
      return false;
    }
    this.create.set({ ...create, busy: true, field: "", text: "" });
    try {
      const body: CreateAgentProfileRequest = {
        name,
        ...(values.role?.trim() ? { role: values.role.trim() } : {}),
        ...(values.description?.trim() ? { description: values.description.trim() } : {}),
      };
      const created = await withinLimit(this.transport.create(body));
      this.rows.update((rows) => [...rows.filter((row) => row.id !== created.id), created]);
      this.selectedId.set(created.id);
      this.search.set("");
      this.create.set({ open: false, busy: false, field: "", text: "" });
      this.askFocus("persona");
      this.refreshChatAgents();
      return true;
    } catch (error: unknown) {
      const reason = sentence(reasonOf(error, this.translate));
      const field = ["name", "role", "description"].find((name) => reason.startsWith(`${name} `)) ?? "";
      this.create.set({ ...this.create(), busy: false, field, text: reason });
      return false;
    }
  }

  /**
   * @description Change fields of an agent and save them
   * @summary The change shows at once and is sent on its own through the queue of the settings.
   * A field that already holds the value is left out, so the same change is never sent twice.
   * @param {string} id - the agent the change is for.
   * @param {UpdateAgentProfileRequest} change - the fields that change.
   * @return {void}
   * @method
   */
  patch(id: string, change: UpdateAgentProfileRequest): void {
    const row = this.agents().find((agent) => agent.id === id);
    if (!row) return;
    const diff: UpdateAgentProfileRequest = {};
    for (const [field, value] of Object.entries(change)) {
      if (!sameValue((row as unknown as Record<string, unknown>)[field], value))
        (diff as Record<string, unknown>)[field] = value;
    }
    if (!Object.keys(diff).length) return;
    this.supersede(id, diff);
    const refused = this.localRefusal(diff);
    if (refused) {
      this.keepRefused(id, diff, refused.field, refused.message);
      return;
    }
    this.setSave(id, { saving: true, error: "", field: "" });
    this.tick.update((turn) => turn + 1);
    void this.queue.push(this.queueKey(id), diff, (next) => this.update(id, next), {
      merge: (waiting, next) => ({ ...waiting, ...next }),
    });
    this.tick.update((turn) => turn + 1);
  }

  /** Save state of an agent. */
  saveOf(id: string): AgentSaveState {
    return this.saves()[id] ?? IDLE;
  }

  /** What runs on an agent beyond a field save. */
  actionOf(id: string): AgentActionState {
    return this.actions()[id] ?? IDLE_ACTION;
  }

  /** Why the last action on an agent failed. */
  actionErrorOf(id: string): string {
    return this.actionErrors()[id] ?? "";
  }

  /**
   * @description Show a refusal over the pane of an agent
   * @param {string} id - the agent.
   * @param {string} message - the text, already in the language of the page.
   * @return {void}
   * @method
   */
  reportActionError(id: string, message: string): void {
    this.setActionError(id, message);
  }

  /** Sends again a change the server refused. */
  retry(id: string): void {
    const refused = this.failed()[id];
    if (!refused || !Object.keys(refused).length) return;
    const local = this.localRefusal(refused);
    if (local) {
      this.keepRefused(id, refused, local.field, local.message);
      return;
    }
    this.failed.update((all) => {
      const rest = { ...all };
      delete rest[id];
      return rest;
    });
    this.failures.delete(id);
    this.setSave(id, { saving: true, error: "", field: "" });
    this.tick.update((turn) => turn + 1);
    void this.queue.push(this.queueKey(id), refused, (next) => this.update(id, next), {
      merge: (waiting, next) => ({ ...waiting, ...next }),
    });
    this.tick.update((turn) => turn + 1);
  }

  /**
   * @description Publish the draft of an agent
   * @summary Waits for a save on its way first. An empty persona answers `422`: the refusal shows
   * in the persona field. Any other refusal shows over the pane.
   * @param {string} id - the agent.
   * @return {Promise<void>} resolves once it was published or refused.
   * @method
   */
  async publish(id: string): Promise<void> {
    if (this.actionOf(id).publishing) return;
    this.setAction(id, { publishing: true });
    this.setActionError(id, "");
    this.fieldRefusal.set(null);
    try {
      await this.settled(id);
      const version = await withinLimit(this.transport.publish(id));
      this.rows.update((rows) =>
        rows.map((row) =>
          row.id === id
            ? {
                ...row,
                revision: Math.max(row.revision ?? 0, version.revision),
                publishedRevision: version.revision,
                publishedAt: version.createdAt,
                state: "published",
              }
            : row
        )
      );
      this.tick.update((turn) => turn + 1);
    } catch (error: unknown) {
      const current = this.rows().find((row) => row.id === id);
      if ((error as { code?: number } | null)?.code === 422 && !(current?.persona ?? "").trim()) {
        this.fieldRefusal.set({ agentId: id, field: "persona", message: sentence(reasonOf(error, this.translate)) });
      } else {
        this.setActionError(id, sentence(reasonOf(error, this.translate)));
      }
    } finally {
      this.setAction(id, { publishing: false });
    }
  }

  /**
   * @description Delete an agent and its versions
   * @summary A refusal, as one in a team (`409`), shows over the pane and keeps the agent.
   * @param {string} id - the agent.
   * @return {Promise<boolean>} whether it was deleted.
   * @method
   */
  async remove(id: string): Promise<boolean> {
    this.setActionError(id, "");
    try {
      await withinLimit(this.transport.remove(id));
    } catch (error: unknown) {
      this.setActionError(id, sentence(reasonOf(error, this.translate)));
      return false;
    }
    const ordered = this.ordered();
    const index = ordered.findIndex((agent) => agent.id === id);
    const rest = ordered.filter((agent) => agent.id !== id);
    this.rows.update((rows) => rows.filter((row) => row.id !== id));
    this.failed.update((all) => {
      const next = { ...all };
      delete next[id];
      return next;
    });
    this.forget(id);
    if (this.selectedId() === id) {
      const next = rest[Math.min(index, rest.length - 1)];
      this.selectedId.set(next?.id ?? "");
    }
    this.tick.update((turn) => turn + 1);
    this.refreshChatAgents();
    return true;
  }

  /**
   * @description Names of the teams an agent is in
   * @summary Read from the team views; a team with no name is said by its id.
   * @param {string} id - the agent.
   * @return {Promise<readonly string[]>} the names of the teams, empty when in none.
   * @method
   */
  async teamsOf(id: string): Promise<readonly string[]> {
    try {
      const teams = await this.transport.teams();
      return teams
        .filter((team) => (team.nodes ?? []).some((node) => node.agentProfileId === id))
        .map((team) => team.name?.trim() || team.id);
    } catch {
      return [];
    }
  }

  /**
   * @description Send the typed secret of a wide approval and send the refused change again
   * @summary The PIN goes with that one call; the configured credential stays for this page.
   * @param {string} typed - what was typed.
   * @return {Promise<void>} resolves once the change was sent again.
   * @method
   */
  async submitApproval(typed: string): Promise<void> {
    this.approval()?.submit(typed);
  }

  /** Closes the approval question without sending the change again. */
  cancelApproval(): void {
    this.approval()?.cancel();
  }

  /** Opens the approval flow for the mounted agents screen: its question and credential belong to that screen. */
  activateApproval(): void {
    if (!this.approval()) this.approval.set(this.approvalService.owner());
  }

  /** Closes the approval flow and drops its question, retry and credential when the agents screen is gone. */
  releaseApproval(): void {
    this.approval()?.release();
    this.approval.set(undefined);
  }

  /**
   * @description Read the tool roster once
   * @summary Read from `GET /agents/tools`; a failure leaves an empty list.
   * @return {Promise<void>} resolves once they are read.
   * @method
   */
  async loadTools(): Promise<void> {
    if (this.tools() !== null || this.loadingTools) return;
    this.loadingTools = true;
    try {
      this.tools.set(await withinLimit(this.transport.tools()));
    } catch {
      this.tools.set([]);
    } finally {
      this.loadingTools = false;
    }
  }

  /**
   * @description Read the skill catalogue once
   * @summary Read from `GET /skills`; a failure leaves an empty list.
   * @return {Promise<void>} resolves once it is read.
   * @method
   */
  async loadSkills(): Promise<void> {
    if (this.skills() !== null || this.loadingSkills) return;
    this.loadingSkills = true;
    try {
      this.skills.set(await withinLimit(this.transport.skills()));
    } catch {
      this.skills.set([]);
    } finally {
      this.loadingSkills = false;
    }
  }

  /**
   * @description Save the whole of a window in one patch and wait for the answer
   * @param {string} id - the agent.
   * @param {UpdateAgentProfileRequest} change - the fields of the window.
   * @return {Promise<void>} resolves once the save was answered or refused.
   * @method
   */
  async save(id: string, change: UpdateAgentProfileRequest): Promise<void> {
    const row = this.agents().find((agent) => agent.id === id);
    if (!row) return;
    this.supersede(id, change);
    this.setSave(id, { saving: true, error: "", field: "" });
    this.tick.update((turn) => turn + 1);
    void this.queue.push(this.queueKey(id), change, (next) => this.update(id, next), {
      merge: (waiting, next) => ({ ...waiting, ...next }),
    });
    this.tick.update((turn) => turn + 1);
    await this.settled(id);
  }

  /**
   * @description Published versions of an agent, newest first
   * @param {string} id - the agent.
   * @return {Promise<AgentProfileVersionView[]>} the versions.
   * @method
   */
  async versions(id: string): Promise<AgentProfileVersionView[]> {
    const list = await withinLimit(this.transport.versions(id));
    return [...list].sort((left, right) => right.revision - left.revision);
  }

  /**
   * @description Test the draft: waits for a save on its way, then sends one message to the model
   * @param {string} id - the agent.
   * @param {string} input - the message.
   * @return {Promise<AgentTestBenchResult>} the answer with provider, model, tokens and cost.
   * @method
   */
  async testDraft(id: string, input: string): Promise<AgentTestBenchResult> {
    await this.settled(id);
    return withinLimit(this.transport.test(id, input));
  }

  /**
   * @description Copy a published version onto the draft
   * @summary A wide mode of the version asks for the approval secret first; the version in use stays
   * until Publish. A refusal keeps its reason in the action error, also when the approval question
   * is cancelled.
   * @param {string} id - the agent.
   * @param {number} revision - the version to copy.
   * @return {Promise<boolean>} whether the draft received it.
   * @method
   */
  async restore(id: string, revision: number): Promise<boolean> {
    this.setActionError(id, "");
    try {
      const saved = await withinLimit(this.transport.restore(id, revision, this.headers()));
      this.wrote(saved);
      this.tick.update((turn) => turn + 1);
      return true;
    } catch (error: unknown) {
      await this.needsApproval(error, () => void this.restore(id, revision));
      this.setActionError(id, sentence(reasonOf(error, this.translate)));
      return false;
    }
  }

  /** Whether the agent may be published now: something changed, or it was never published. */
  canPublish(agent: AgentProfileView): boolean {
    return this.stateOf(agent) !== "published" && !this.actionOf(agent.id).publishing;
  }

  /** Publication state of an agent. */
  stateOf(agent: AgentProfileView): AgentProfileState {
    if (agent.state) return agent.state;
    if (!agent.publishedRevision) return "draft";
    return (agent.revision ?? 0) > agent.publishedRevision ? "changed" : "published";
  }

  /** Asks the pane to put the focus in a field once the open window is closed. */
  askFocus(field: AgentFocusRequest["field"]): void {
    this.focusTurn += 1;
    this.focus.set({ field, turn: this.focusTurn });
  }

  /** Resolves once the changes of an agent have been sent. */
  settled(id: string): Promise<void> {
    return this.queue.settled(this.queueKey(id));
  }

  private queueKey(id: string): string {
    return `agent:${id}`;
  }

  private headers(): AgentApprovalHeaders {
    return this.approval()?.headers() ?? {};
  }

  private setSave(id: string, state: AgentSaveState): void {
    this.saves.update((saves) => ({ ...saves, [id]: state }));
  }

  private setAction(id: string, state: AgentActionState): void {
    this.actions.update((actions) => ({ ...actions, [id]: state }));
  }

  private setActionError(id: string, message: string): void {
    this.actionErrors.update((errors) => {
      const next = { ...errors };
      if (message) next[id] = message;
      else delete next[id];
      return next;
    });
  }

  /** Known limits checked before sending, with the sentence of the page. */
  private localRefusal(change: UpdateAgentProfileRequest): { readonly field: string; readonly message: string } | null {
    const limits: ReadonlyArray<{
      readonly field: "name" | "role" | "department" | "description" | "persona" | "memory" | "handoff";
      readonly label: string;
      readonly max: number;
      readonly required?: boolean;
    }> = [
      { field: "name", label: "agents.field.name", max: AGENT_PROFILE_LIMITS.name.max, required: true },
      { field: "role", label: "agents.field.role", max: AGENT_PROFILE_LIMITS.role.max },
      { field: "department", label: "agents.field.department", max: AGENT_PROFILE_LIMITS.department.max },
      { field: "description", label: "agents.field.description", max: AGENT_PROFILE_LIMITS.description.max },
      { field: "persona", label: "agents.field.persona", max: AGENT_PROFILE_LIMITS.persona.max },
      { field: "memory", label: "agents.field.memory", max: AGENT_PROFILE_LIMITS.memory.max },
      { field: "handoff", label: "agents.field.handoff", max: AGENT_PROFILE_LIMITS.handoff.max },
    ];
    for (const limit of limits) {
      if (!Object.prototype.hasOwnProperty.call(change, limit.field)) continue;
      const value = (change as unknown as Record<string, unknown>)[limit.field];
      if (value === null || value === undefined) continue;
      if (typeof value !== "string") continue;
      const trimmed = value.trim();
      if (limit.required && !trimmed.length) {
        return { field: limit.field, message: this.translate.instant("agents.field.nameRequired") };
      }
      if (trimmed.length > limit.max) {
        return {
          field: limit.field,
          message: this.translate.instant("agents.field.tooLong", {
            field: this.translate.instant(limit.label),
            max: limit.max,
          }),
        };
      }
    }
    if (!Object.prototype.hasOwnProperty.call(change, "maxTokens")) return null;
    const value = change.maxTokens;
    if (value === null || value === undefined) return null;
    const min = AGENT_PROFILE_LIMITS.maxTokens.min;
    const max = AGENT_PROFILE_LIMITS.maxTokens.max;
    if (typeof value !== "number" || !Number.isSafeInteger(value)) {
      return { field: "maxTokens", message: this.translate.instant("agents.field.maxTokensWhole") };
    }
    if (value < min) {
      return { field: "maxTokens", message: this.translate.instant("agents.field.maxTokensMin") };
    }
    if (value > max) {
      return { field: "maxTokens", message: this.translate.instant("agents.field.maxTokensMax", { max }) };
    }
    return null;
  }

  /** Keeps a refused change on screen with its field and sentence, without asking the server. */
  private keepRefused(id: string, patch: UpdateAgentProfileRequest, field: string, message: string): void {
    this.failed.update((all) => ({ ...all, [id]: { ...(all[id] ?? {}), ...patch } }));
    this.failures.set(id, message);
    this.refusedFields.set(id, field);
    this.setSave(id, { saving: false, error: message, field });
    this.tick.update((turn) => turn + 1);
  }

  /** A newer value replaces what was refused for the same fields. */
  private supersede(id: string, change: UpdateAgentProfileRequest): void {
    const refused = this.failed()[id];
    if (!refused) return;
    const rest = { ...refused } as Record<string, unknown>;
    for (const field of Object.keys(change)) delete rest[field];
    this.failed.update((all) => {
      const next = { ...all };
      if (Object.keys(rest).length) next[id] = rest as UpdateAgentProfileRequest;
      else delete next[id];
      return next;
    });
  }

  /** Keeps a refused change on screen, with its reason. */
  private keepFailed(id: string, patch: UpdateAgentProfileRequest, error: unknown): void {
    this.failed.update((all) => ({ ...all, [id]: { ...(all[id] ?? {}), ...patch } }));
    this.failures.set(id, sentence(reasonOf(error, this.translate)));
  }

  /** The notice once nothing waits: the refusal still there, or nothing. */
  private settle(id: string): void {
    const refused = this.failed()[id];
    const error = refused ? (this.failures.get(id) ?? "") : "";
    if (!refused) this.failures.delete(id);
    const known = this.refusedFields.get(id);
    const field = error
      ? (Object.keys(refused ?? {}).find((name) => error.startsWith(`${name} `)) ??
        (known && refused && known in refused ? known : ""))
      : "";
    this.setSave(id, { saving: false, error, field });
    this.tick.update((turn) => turn + 1);
  }

  private async update(id: string, patch: UpdateAgentProfileRequest): Promise<void> {
    this.tick.update((turn) => turn + 1);
    try {
      const saved = await withinLimit(this.transport.update(id, patch, this.headers()));
      this.wrote(saved);
      if (!this.queue.waiting<UpdateAgentProfileRequest>(this.queueKey(id))) this.settle(id);
    } catch (error: unknown) {
      if (!this.rows().some((row) => row.id === id)) return;
      this.keepFailed(id, patch, error);
      await this.needsApproval(error, () => this.retry(id));
      if (!this.queue.waiting<UpdateAgentProfileRequest>(this.queueKey(id))) {
        this.settle(id);
      }
    } finally {
      this.tick.update((turn) => turn + 1);
    }
  }

  /** A `401` that asks for the approval secret opens the shared question; any other failure does not. */
  private needsApproval(error: unknown, retry: () => void): Promise<boolean> {
    const owner = this.approval();
    if (!owner) return Promise.resolve(false);
    return owner.request(error, () => this.transport.approvalAccess(), retry);
  }

  /** The server took a write: its row is the newest one, and a name or description change refreshes the chat. */
  private wrote(saved: AgentProfileView): void {
    const previous = this.rows().find((row) => row.id === saved.id);
    this.rows.update((rows) => rows.map((row) => (row.id === saved.id ? saved : row)));
    if (
      !previous ||
      previous.name !== saved.name ||
      previous.description !== saved.description ||
      previous.callName !== saved.callName
    ) {
      this.refreshChatAgents();
    }
  }

  /** Reads the chat roster again after the callable agents changed. */
  private refreshChatAgents(): void {
    const source = this.chatAgents;
    if (!source) return;
    void source.load().catch(() => undefined);
  }

  /** Forgets what waited or failed for an agent that is gone. */
  private forget(id: string): void {
    this.failures.delete(id);
    this.saves.update((saves) => {
      const next = { ...saves };
      delete next[id];
      return next;
    });
    this.actionErrors.update((errors) => {
      const next = { ...errors };
      delete next[id];
      return next;
    });
    this.refusedFields.delete(id);
    if (this.fieldRefusal()?.agentId === id) this.fieldRefusal.set(null);
  }
}
