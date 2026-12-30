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
import type { AgentApprovalHeaders, AgentTeamView, AgentToolView } from "../../shared/contracts.js";
import { groupAgents } from "../helpers/list";
import { fieldRefusals, reasonOf, sentence } from "../helpers/values";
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
  private readonly failures = new Map<string, Map<string, string>>();
  private loadTurn = 0;
  private inFlight?: Promise<void>;
  private loaded = false;
  private loadingModels = false;
  private loadingTools = false;
  private loadingSkills = false;
  private loadingTeams = false;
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
  /** The teams; `null` until they are read. */
  readonly teams = signal<readonly AgentTeamView[] | null>(null);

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

  /**
   * @description Read the teams once, for who leads others in one
   * @summary Read once; a failed read leaves an empty list, so the switch is never stuck disabled.
   * @return {Promise<void>} resolves once they are read.
   * @method
   */
  async loadTeams(): Promise<void> {
    if (this.teams() !== null || this.loadingTeams) return;
    this.loadingTeams = true;
    try {
      const teams = await withinLimit(this.transport.teams());
      this.teams.set(Array.isArray(teams) ? teams : []);
    } catch {
      this.teams.set([]);
    } finally {
      this.loadingTeams = false;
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
    const refusals = fieldRefusals(
      { name: values.name ?? "", role: values.role ?? "", description: values.description ?? "" },
      this.translate
    );
    if (refusals.length) {
      this.create.set({ ...create, busy: false, field: refusals[0].field, text: refusals[0].message });
      return false;
    }
    const name = values.name.trim();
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
    const refusals = fieldRefusals(diff as unknown as Record<string, unknown>, this.translate);
    if (refusals.length) {
      this.keepRefused(id, diff, refusals);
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

  /** Why one field of an agent is refused, empty when it is not. */
  fieldErrorOf(id: string, field: string): string {
    return this.failures.get(id)?.get(field) ?? "";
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
    const refusals = fieldRefusals(refused as unknown as Record<string, unknown>, this.translate);
    if (refusals.length) {
      this.keepRefused(id, refused, refusals);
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
   * @summary Waits for a save on its way first. An empty persona of an agent with no `instructionsFolder`
   * answers `422`: the refusal shows in the persona field. Any other refusal shows over the pane.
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
      if (
        (error as { code?: number } | null)?.code === 422 &&
        !(current?.persona ?? "").trim() &&
        !(current?.instructionsFolder ?? "").trim()
      ) {
        this.fieldRefusal.set({ agentId: id, field: "persona", message: sentence(reasonOf(error, this.translate)) });
      } else {
        this.setActionError(id, sentence(reasonOf(error, this.translate)));
      }
    } finally {
      this.setAction(id, { publishing: false });
    }
  }

  /**
   * @description Pause an agent, with a reason or none
   * @summary Stores the pause on the server and shows it on the row at once; a refusal shows over the pane.
   * @param {string} id - the agent.
   * @param {string} [reason] - why the person pauses it; up to 500 characters.
   * @return {Promise<void>} resolves once it was paused or refused.
   * @method
   */
  async pause(id: string, reason?: string): Promise<void> {
    this.setActionError(id, "");
    try {
      const paused = await withinLimit(this.transport.pause(id, reason));
      this.rows.update((rows) =>
        rows.map((row) => (row.id === id && paused.paused ? { ...row, paused: paused.paused } : row))
      );
      this.tick.update((turn) => turn + 1);
    } catch (error: unknown) {
      this.setActionError(id, sentence(reasonOf(error, this.translate)));
    }
  }

  /**
   * @description Resume a paused agent
   * @summary Clears the pause on the server and on the row at once; a refusal shows over the pane.
   * @param {string} id - the agent.
   * @return {Promise<void>} resolves once it was resumed or refused.
   * @method
   */
  async resume(id: string): Promise<void> {
    this.setActionError(id, "");
    try {
      await withinLimit(this.transport.resume(id));
      this.rows.update((rows) =>
        rows.map((row) => {
          if (row.id !== id) return row;
          const next = { ...row };
          delete next.paused;
          return next;
        })
      );
      this.tick.update((turn) => turn + 1);
    } catch (error: unknown) {
      this.setActionError(id, sentence(reasonOf(error, this.translate)));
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
   * @description Names of the teams an agent is in or reviews
   * @summary Read from the team views: a place, the team's reviewer or the reviewer of one of
   * its places uses the agent, as `AgentProfileService.remove` refuses. A team with no name is
   * said by its id.
   * @param {string} id - the agent.
   * @return {Promise<readonly string[]>} the names of the teams, empty when none uses it.
   * @method
   */
  async teamsOf(id: string): Promise<readonly string[]> {
    try {
      const teams = await this.transport.teams();
      return teams
        .filter(
          (team) =>
            team.reviewerAgentId === id ||
            (team.nodes ?? []).some(
              (node) => node.agentProfileId === id || node.reviewerAgentId === id
            )
        )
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

  /**
   * @description Read the approval headers of the mounted agents screen
   * @summary The PIN goes with one call; the configured credential stays for the screen.
   * @return {AgentApprovalHeaders} the headers for the next request.
   * @method
   */
  approvalHeaders(): AgentApprovalHeaders {
    return this.headers();
  }

  /**
   * @description Ask for the approval secret of a wide action after a refusal
   * @summary Opens the shared question only for a `401` that names a secret; the answer repeats the
   * refused action once. A cancelled question leaves the action as it was.
   * @param {unknown} error - the refusal of the server.
   * @param {function(): void} retry - repeats the refused action.
   * @return {Promise<boolean>} true when the question was shown.
   * @method
   */
  requestApproval(error: unknown, retry: () => void): Promise<boolean> {
    return this.needsApproval(error, retry);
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
  async save(id: string, change: UpdateAgentProfileRequest): Promise<boolean> {
    const row = this.agents().find((agent) => agent.id === id);
    if (!row) return false;
    this.supersede(id, change);
    const refusals = fieldRefusals(change as unknown as Record<string, unknown>, this.translate);
    if (refusals.length) {
      this.keepRefused(id, change, refusals);
      return false;
    }
    this.setSave(id, { saving: true, error: "", field: "" });
    this.tick.update((turn) => turn + 1);
    void this.queue.push(this.queueKey(id), change, (next) => this.update(id, next), {
      merge: (waiting, next) => ({ ...waiting, ...next }),
    });
    this.tick.update((turn) => turn + 1);
    await this.settled(id);
    const map = this.failures.get(id);
    return !(map && (map.has("") || Object.keys(change).some((field) => map.has(field))));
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

  private failureMap(id: string): Map<string, string> {
    let map = this.failures.get(id);
    if (!map) {
      map = new Map();
      this.failures.set(id, map);
    }
    return map;
  }

  /** Keeps refused fields on screen, with one sentence for each. */
  private keepRefused(id: string, patch: UpdateAgentProfileRequest, refusals: ReadonlyArray<{ readonly field: string; readonly message: string }>): void {
    this.failed.update((all) => ({ ...all, [id]: { ...(all[id] ?? {}), ...patch } }));
    const map = this.failureMap(id);
    for (const refusal of refusals) map.set(refusal.field, refusal.message);
    this.syncSave(id, false);
  }

  /** A newer value replaces what was refused for the same fields. */
  private supersede(id: string, change: UpdateAgentProfileRequest): void {
    const refused = this.failed()[id];
    if (refused) {
      const rest = { ...refused } as Record<string, unknown>;
      for (const field of Object.keys(change)) delete rest[field];
      this.failed.update((all) => {
        const next = { ...all };
        if (Object.keys(rest).length) next[id] = rest as UpdateAgentProfileRequest;
        else delete next[id];
        return next;
      });
    }
    const map = this.failures.get(id);
    if (map) {
      for (const field of Object.keys(change)) map.delete(field);
      if (!map.size) this.failures.delete(id);
    }
  }

  /** Keeps a refused change on screen, with its reason under the field it names. */
  private keepFailed(id: string, patch: UpdateAgentProfileRequest, error: unknown): void {
    const message = sentence(reasonOf(error, this.translate));
    const field = Object.keys(patch).find((name) => message.startsWith(`${name} `)) ?? "";
    this.failed.update((all) => ({ ...all, [id]: { ...(all[id] ?? {}), ...patch } }));
    this.failureMap(id).set(field, message);
  }

  /** The notice once nothing waits: one refused field still there, or nothing. */
  private settle(id: string): void {
    const refused = this.failed()[id];
    if (!refused || !Object.keys(refused).length) {
      this.failures.delete(id);
      this.setSave(id, { saving: false, error: "", field: "" });
      this.tick.update((turn) => turn + 1);
      return;
    }
    this.syncSave(id, false);
  }

  /** Writes the notice of the first refused field still on screen. */
  private syncSave(id: string, saving: boolean): void {
    const refused = this.failed()[id];
    const map = this.failures.get(id);
    let error = "";
    let field = "";
    if (refused && map) {
      const named = Object.keys(refused).find((key) => map.has(key));
      if (named) {
        field = named;
        error = map.get(named) ?? "";
      } else if (map.has("")) {
        error = map.get("") ?? "";
      }
    }
    this.setSave(id, { saving, error, field });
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
    if (this.fieldRefusal()?.agentId === id) this.fieldRefusal.set(null);
  }
}
