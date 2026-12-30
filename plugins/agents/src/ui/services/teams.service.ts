/**
 * @module harness-agents/ui/services/teams.service
 * @description State, saves and requests of the Teams tab of the agents settings.
 * @summary The list and the pane of the Teams tab read one state: the teams, the selected one with
 * its resolved tree, the metadata draft, the chosen place of the tree and the requests. The service
 * is provided in the root, as `DcfHarnessAgentsService`.
 */
import { Injectable, computed, inject, signal } from "@angular/core";
import { Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import { DcfHarnessConfirmService } from "@decaf-ts/harness-core/ui/common";
import type {
  AddAgentHierarchyNodeRequest,
  AgentHierarchyNodeView,
  AgentHierarchyValidationIssue,
  AgentHierarchyView,
  CreateAgentHierarchyRequest,
  ResolvedAgentHierarchy,
  ResolvedAgentHierarchyNode,
  UpdateAgentHierarchyNodeRequest,
  UpdateAgentHierarchyRequest,
} from "@decaf-ts/harness-core/ui/common";
import type { AgentProfileView, TeamPhase, TeamPhaseName, TeamPhases } from "@decaf-ts/harness/shared";
import { TEAM_PHASES } from "@decaf-ts/harness/shared";
import { AGENTS_TRANSPORT, type AgentsTransport } from "../transport/agents.transport";
import { reasonOf, sentence } from "../helpers/values";
import { DcfHarnessAgentsService } from "./agents.service";

/** A sibling order the pane sends to the server. */
export interface AgentTreeReorder {
  readonly parentNodeId: string;
  readonly nodeIds: readonly string[];
}

/** A phase as it is compared and saved: trimmed instructions and distinct skills, empty when it says nothing. */
function normalizePhase(phase: TeamPhase): TeamPhase {
  const instructions = (phase.instructions ?? "").trim();
  const skills = [...new Set(phase.skills ?? [])];
  const out: TeamPhase = {};
  if (instructions) out.instructions = instructions;
  if (skills.length) out.skills = skills;
  return out;
}

/** Identity of a phase for equality: instructions after trim and skills in any order. */
function phaseKey(phase: TeamPhase): string {
  const normalized = normalizePhase(phase);
  return JSON.stringify([normalized.instructions ?? "", [...(normalized.skills ?? [])].sort()]);
}

/** Whether two sets of phases say the same thing. */
function phasesEqual(left: TeamPhases = {}, right: TeamPhases = {}): boolean {
  for (const name of TEAM_PHASES) {
    if (phaseKey(left[name] ?? {}) !== phaseKey(right[name] ?? {})) return false;
  }
  return true;
}

/** Deep copy of the phases of a team, so a draft never changes what was read. */
function clonePhases(phases: TeamPhases = {}): TeamPhases {
  const copy: TeamPhases = {};
  for (const name of TEAM_PHASES) {
    const phase = phases[name];
    if (!phase) continue;
    const cloned: TeamPhase = {};
    if (phase.instructions !== undefined) cloned.instructions = phase.instructions;
    if (phase.skills) cloned.skills = [...phase.skills];
    copy[name] = cloned;
  }
  return copy;
}

/** Extract the 422 validation issues from an error, when it carries them. */
export function validationIssues(error: unknown): AgentHierarchyValidationIssue[] {
  const body = (error as { error?: unknown } | null)?.error;
  if (!body || typeof body !== "object") return [];
  const issues = (body as { issues?: unknown }).issues;
  if (!Array.isArray(issues)) return [];
  return issues.filter(
    (issue): issue is AgentHierarchyValidationIssue =>
      !!issue &&
      typeof issue === "object" &&
      typeof (issue as AgentHierarchyValidationIssue).code === "string" &&
      typeof (issue as AgentHierarchyValidationIssue).message === "string"
  );
}

/**
 * @description State of the Teams tab
 * @class DcfHarnessAgentsTeamsService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessAgentsTeamsService {
  private readonly transport = inject<AgentsTransport>(AGENTS_TRANSPORT);
  private readonly agentsOwner = inject(DcfHarnessAgentsService);
  private readonly translate = inject(TranslateService);
  private readonly confirm = inject(DcfHarnessConfirmService);
  private readonly router = inject(Router, { optional: true });

  /** Id of the right position of the section, which the list controls. */
  readonly panelId = "dcf-harness-agents-team-panel";

  /** Agent profiles available as main agent or child places, from the one source of the Agents tab. */
  readonly agents = computed<readonly AgentProfileView[]>(() => this.agentsOwner.agents());
  /** Why the agents could not be read, as the Agents tab says it. */
  readonly agentsError = computed(() => this.agentsOwner.loadError());
  /** Sentence that introduces the read error shown by the list, by its source. */
  readonly loadErrorKey = computed(() =>
    this.readTarget()?.kind === "agents" ? "agents.loadError" : "agents.tree.loadError"
  );
  /** Persisted teams shown on the left. */
  readonly hierarchies = signal<readonly AgentHierarchyView[]>([]);
  /** Selected team, when one is being edited. */
  readonly selected = signal<AgentHierarchyView | undefined>(undefined);
  /** Resolved tree of the selected team, for the facts of the chosen place. */
  readonly resolved = signal<ResolvedAgentHierarchy | undefined>(undefined);
  /** Search over the teams of the list. */
  readonly search = signal("");
  /** Chosen place of the tree. */
  readonly selectedNodeId = signal<string | undefined>(undefined);
  /** Whether the new team window is open. */
  readonly newTeam = signal(false);

  /** Metadata draft: name. */
  readonly name = signal("");
  /** Metadata draft: description. */
  readonly description = signal("");
  /** Metadata draft: main agent. */
  readonly rootAgentId = signal("");
  /** Metadata draft: levels of delegation. */
  readonly maxDepth = signal(3);
  /** Metadata draft: most agents. */
  readonly maxNodes = signal(32);
  /** Metadata draft: reviewer of the team; empty means nobody. */
  readonly reviewerAgentId = signal("");
  /** Metadata draft: who approves a subtask. */
  readonly approveSubtasks = signal<"reviewer" | "person">("reviewer");
  /** Metadata draft: who approves the main task. */
  readonly approveMain = signal<"person" | "reviewer">("person");
  /** Metadata draft: review rounds; empty means the default. */
  readonly reviewRounds = signal<number | "">("");
  /** Metadata draft: tasks at once; empty means the default. */
  readonly tasksAtOnce = signal<number | "">("");
  /** Metadata draft: how the work is delivered. */
  readonly delivery = signal<"merge" | "pull-request">("merge");
  /** Metadata draft: rules for every agent of the team. */
  readonly rules = signal("");
  /** Metadata draft: criteria of the review. */
  readonly reviewCriteria = signal("");
  /** Metadata draft: whether the review has no limit of rounds. */
  readonly unlimitedReview = signal(false);
  /** Metadata draft: minutes between two checks of the lead; empty means off. */
  readonly leadCheckMinutes = signal<number | "">("");
  /** Metadata draft: what the team adds to each of its phases. */
  readonly phases = signal<TeamPhases>({});
  /** Which phase is on screen; never sent, and no change to save. */
  readonly phase = signal<TeamPhaseName>("interview");

  /** Whether teams are being listed or read. */
  readonly loading = signal(false);
  /** Why the teams could not be read; Retry reads again. */
  readonly loadError = signal<string | undefined>(undefined);
  /** Whether metadata is being saved. */
  readonly saving = signal(false);
  /** Whether a place or team change is in flight. */
  readonly mutating = signal(false);
  /** Whether the tree is being resolved. */
  readonly resolving = signal(false);
  /** Latest change error. */
  readonly error = signal<string | undefined>(undefined);
  /** Validation issues of the latest refused change. */
  readonly issues = signal<AgentHierarchyValidationIssue[]>([]);
  /** Latest success message key, for screen readers. */
  readonly message = signal<string | undefined>(undefined);
  /** Why the tree could not be resolved. */
  readonly resolvedError = signal<string | undefined>(undefined);
  /** Draft of the name of the chosen place in this team. */
  readonly labelDraft = signal("");
  /** Draft of the instructions of the chosen place in this team. */
  readonly instructionsDraft = signal("");
  /** Draft of the reviewer of the chosen place; empty means as the team. */
  readonly nodeReviewerAgentId = signal("");
  /** Draft of what happens after three failures of the chosen place; empty means the requester. */
  readonly nodeOnFailure = signal<"requester" | "person" | "">("");

  private loaded = false;
  private loadingOnce?: Promise<void>;
  private resolveSeq = 0;
  private selectSeq = 0;
  private readonly readTarget = signal<{ readonly kind: "list" } | { readonly kind: "team"; readonly id: string } | { readonly kind: "agents" } | null>(null);

  /** True while any request is in flight. */
  readonly busy = computed(() => this.loading() || this.saving() || this.mutating() || this.resolving());
  /** Main place of the selected team. */
  readonly rootNode = computed(() => this.selected()?.nodes.find((node) => !node.parentNodeId));
  /** Chosen place of the selected team. */
  readonly selectedNode = computed<AgentHierarchyNodeView | undefined>(() => {
    const id = this.selectedNodeId();
    return id ? this.selected()?.nodes.find((node) => node.id === id) : undefined;
  });
  /** Resolved place of the chosen place, matched by its node id. */
  readonly resolvedNode = computed<ResolvedAgentHierarchyNode | undefined>(() => {
    const id = this.selectedNodeId();
    const root = this.resolved()?.root;
    if (!id || !root) return undefined;
    const find = (node: ResolvedAgentHierarchyNode): ResolvedAgentHierarchyNode | undefined => {
      if (node.nodeId === id) return node;
      for (const child of node.children ?? []) {
        const found = find(child);
        if (found) return found;
      }
      return undefined;
    };
    return find(root);
  });
  /** Teams that match the search. */
  readonly visible = computed(() => {
    const query = this.search().trim().toLowerCase();
    if (!query) return this.hierarchies();
    return this.hierarchies().filter((team) =>
      `${team.name}\n${team.description ?? ""}`.toLowerCase().includes(query)
    );
  });
  /** Agent profiles not yet used by the selected team. */
  readonly addableAgents = computed(() => {
    const used = new Set((this.selected()?.nodes ?? []).map((node) => node.agentProfileId));
    return this.agents().filter((agent) => !used.has(agent.id));
  });
  /** Number of levels the selected team uses. */
  readonly levels = computed(() => {
    const nodes = this.selected()?.nodes ?? [];
    return nodes.length ? Math.max(...nodes.map((node) => node.depth)) + 1 : 0;
  });
  /** Whether the chosen place has a name or instructions not saved yet. */
  readonly nodeDirty = computed(() => {
    const current = this.selected();
    const node = this.selectedNode();
    if (!current || !node) return false;
    const typed = this.labelDraft().trim();
    const agentName = this.agentName(node.agentProfileId).trim();
    // An empty label, or the agent name, is the name in use: no label of its own.
    const label = typed && typed !== agentName ? typed : "";
    const storedRaw = (node.label ?? "").trim();
    const stored = storedRaw && storedRaw !== agentName ? storedRaw : "";
    return (
      label !== stored ||
      this.instructionsDraft().trim() !== (node.instructions ?? "").trim() ||
      this.nodeReviewerAgentId() !== (node.reviewerAgentId ?? "") ||
      this.nodeOnFailure() !== (node.onFailure ?? "")
    );
  });
  /** Whether the team data draft differs from the selected team. */
  readonly teamDirty = computed(() => {
    const current = this.selected();
    if (!current) return false;
    return (
      this.name() !== current.name ||
      (this.description() ?? "") !== (current.description ?? "") ||
      this.rootAgentId() !== current.rootAgentId ||
      this.maxDepth() !== current.maxDepth ||
      this.maxNodes() !== current.maxNodes ||
      this.reviewerAgentId() !== (current.reviewerAgentId ?? "") ||
      this.approveSubtasks() !== (current.approveSubtasks ?? "reviewer") ||
      this.approveMain() !== (current.approveMain ?? "person") ||
      this.reviewRounds() !== (current.reviewRounds ?? "") ||
      this.tasksAtOnce() !== (current.tasksAtOnce ?? "") ||
      this.delivery() !== (current.delivery ?? "merge") ||
      this.rules().trim() !== (current.rules ?? "").trim() ||
      this.reviewCriteria().trim() !== (current.reviewCriteria ?? "").trim() ||
      this.unlimitedReview() !== (current.unlimitedReview === true) ||
      this.leadCheckMinutes() !== (current.leadCheckMinutes ?? "") ||
      !phasesEqual(this.phases(), current.phases ?? {})
    );
  });
  /** Whether anything of the team or the chosen place is unsaved: the questions use both. */
  readonly dirty = computed(() => this.teamDirty() || this.nodeDirty());
  /** Draft of the phase on screen. */
  readonly currentPhase = computed<TeamPhase>(() => this.phases()[this.phase()] ?? {});
  /** Skills chosen for the phase on screen. */
  readonly phaseSkills = computed<readonly string[]>(() => this.currentPhase().skills ?? []);
  /** Skill catalogue of the agents plugin, empty while it could not be read. */
  readonly skillCatalogue = computed(() => this.agentsOwner.skills() ?? []);

  /** Reads the agents and the teams once. */
  ensureLoaded(): Promise<void> {
    if (this.loaded) return Promise.resolve();
    if (this.loadingOnce) return this.loadingOnce;
    this.loadingOnce = this.loadAll().finally(() => (this.loadingOnce = undefined));
    return this.loadingOnce;
  }

  /** Reads the teams and the agents again, after a failed read. */
  reload(): Promise<void> {
    this.loaded = false;
    this.loadingOnce = undefined;
    return this.ensureLoaded();
  }

  /** Retry of the read error shown by the list: the team that failed, the list, or both sources. */
  async retryRead(): Promise<void> {
    const target = this.readTarget();
    this.loadError.set(undefined);
    this.readTarget.set(null);
    if (target?.kind === "team") {
      await this.selectTeam(target.id);
      return;
    }
    if (this.agentsError()) await this.agentsOwner.load();
    await this.reload();
  }

  private async loadAll(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(undefined);
    this.readTarget.set(null);
    try {
      await this.agentsOwner.ensureLoaded();
      await this.agentsOwner.loadSkills();
      const agentsError = this.agentsOwner.loadError();
      const teams = await this.transport.hierarchies();
      this.hierarchies.set(teams);
      this.loaded = true;
      if (!this.selected() && teams.length) await this.selectTeam(teams[0].id);
      if (agentsError && !this.loadError()) {
        this.loadError.set(agentsError);
        this.readTarget.set({ kind: "agents" });
      }
    } catch (error: unknown) {
      this.loadError.set(this.reason(error));
      this.readTarget.set({ kind: "list" });
    } finally {
      this.loading.set(false);
    }
  }

  /** Name of an agent by profile id, falling back to the id. */
  agentName(id: string): string {
    return this.agents().find((agent) => agent.id === id)?.name ?? id;
  }

  /** Label of a place: its name in the team or the agent name. */
  nodeLabel(node: AgentHierarchyNodeView): string {
    return node.label || this.agentName(node.agentProfileId);
  }

  /** Chooses a team, asking first when the metadata changed. */
  async requestSelect(hierarchy: AgentHierarchyView): Promise<void> {
    if (hierarchy.id === this.selected()?.id) return;
    if (this.dirty() && !(await this.confirm.discard())) return;
    await this.selectTeam(hierarchy.id);
  }

  /**
   * Reads and shows one team and resolves its tree
   * @summary A slower answer of a team chosen before is ignored, so it never draws over this one.
   * @param {string} id - the team to show.
   * @return {Promise<void>} resolves once the team is on screen or refused.
   */
  async selectTeam(id: string): Promise<void> {
    const turn = ++this.selectSeq;
    this.loadError.set(undefined);
    this.readTarget.set(null);
    this.keepAgentsError();
    this.resetFeedback();
    this.selected.set(undefined);
    this.resolved.set(undefined);
    this.selectedNodeId.set(undefined);
    this.phase.set("interview");
    this.fillNodeDraft(undefined);
    this.loading.set(true);
    try {
      const hierarchy = await this.transport.hierarchy(id);
      if (turn !== this.selectSeq) return;
      this.selected.set(hierarchy);
      this.upsert(hierarchy);
      this.fillForm(hierarchy);
      this.keepAgentsError();
      this.chooseNode(hierarchy.nodes.find((node) => !node.parentNodeId)?.id ?? hierarchy.nodes[0]?.id);
      void this.resolveSelected();
    } catch (error: unknown) {
      if (turn !== this.selectSeq) return;
      this.loadError.set(this.reason(error));
      this.readTarget.set({ kind: "team", id });
    } finally {
      if (turn === this.selectSeq) this.loading.set(false);
    }
  }

  /** Chooses a place of the tree, with its drafts. */
  chooseNode(nodeId: string | undefined): void {
    if (nodeId === this.selectedNodeId()) return;
    this.selectedNodeId.set(nodeId);
    this.fillNodeDraft(this.selectedNode());
  }

  /** Chooses another place, asking first when the chosen one has unsaved text; false when refused. */
  async requestChooseNode(nodeId: string | undefined): Promise<boolean> {
    if (nodeId === this.selectedNodeId()) return true;
    if (this.nodeDirty() && !(await this.confirm.discard())) return false;
    this.chooseNode(nodeId);
    return true;
  }

  /** Opens the new team window, asking first when there are unsaved changes. */
  async openNewTeam(): Promise<void> {
    if (this.dirty() && !(await this.confirm.discard())) return;
    this.resetFeedback();
    this.newTeam.set(true);
  }

  /** Closes the new team window. */
  closeNewTeam(): void {
    this.newTeam.set(false);
  }

  /** Opens the team-run screen with no team. */
  runWithoutTeam(): void {
    void this.router?.navigate(["/studio/team-run"]).catch(() => undefined);
  }

  /** Creates a team from the window, selects it and resolves it. */
  async createHierarchy(body: CreateAgentHierarchyRequest): Promise<AgentHierarchyView | undefined> {
    if (this.busy()) return undefined;
    const shown = this.selected()?.id;
    this.resetFeedback();
    this.saving.set(true);
    try {
      const hierarchy = await this.transport.createHierarchy(body);
      this.closeNewTeam();
      this.upsert(hierarchy);
      if (this.selected()?.id === shown) {
        // The new team is on screen: an old read error and its Retry belong to a team that is gone.
        this.loadError.set(undefined);
        this.readTarget.set(null);
        this.selected.set(hierarchy);
        this.fillForm(hierarchy);
        this.chooseNode(hierarchy.nodes.find((node) => !node.parentNodeId)?.id ?? hierarchy.nodes[0]?.id);
        this.message.set("agents.tree.status.created");
        void this.resolveSelected();
      }
      return hierarchy;
    } catch (error: unknown) {
      this.fail(error);
      return undefined;
    } finally {
      this.saving.set(false);
    }
  }

  /**
   * Copies the selected team, reads the list again and chooses the copy
   * @summary With something unsaved it asks the same question as changing to another team.
   * @return {Promise<void>} resolves once the copy is on screen or the change is refused.
   */
  async copyTeam(): Promise<void> {
    const current = this.selected();
    if (!current || this.busy()) return;
    if (this.dirty() && !(await this.confirm.discard())) return;
    this.resetFeedback();
    this.mutating.set(true);
    try {
      const copy = await this.transport.copyHierarchy(current.id);
      this.hierarchies.set(await this.transport.hierarchies());
      await this.selectTeam(copy.id);
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.mutating.set(false);
    }
  }

  /** Saves the metadata draft and resolves the tree again. */
  async saveMetadata(): Promise<void> {
    const current = this.selected();
    if (!current || !this.teamDirty() || this.busy()) return;
    this.resetFeedback();
    this.saving.set(true);
    const body: UpdateAgentHierarchyRequest = {
      name: this.name().trim(),
      description: this.description().trim() || undefined,
      rootAgentId: this.rootAgentId(),
      maxDepth: this.normalizeInt(this.maxDepth(), current.maxDepth),
      maxNodes: this.normalizeInt(this.maxNodes(), current.maxNodes),
    };
    if (this.reviewerAgentId() !== (current.reviewerAgentId ?? "")) {
      body.reviewerAgentId = this.reviewerAgentId() || null;
    }
    if (this.approveSubtasks() !== (current.approveSubtasks ?? "reviewer")) {
      body.approveSubtasks = this.approveSubtasks();
    }
    if (this.approveMain() !== (current.approveMain ?? "person")) {
      body.approveMain = this.approveMain();
    }
    const reviewRounds = this.reviewRounds();
    if (reviewRounds !== (current.reviewRounds ?? "")) {
      body.reviewRounds = reviewRounds === "" ? null : reviewRounds;
    }
    const tasksAtOnce = this.tasksAtOnce();
    if (tasksAtOnce !== (current.tasksAtOnce ?? "")) {
      body.tasksAtOnce = tasksAtOnce === "" ? null : tasksAtOnce;
    }
    if (this.delivery() !== (current.delivery ?? "merge")) {
      body.delivery = this.delivery();
    }
    if (this.rules().trim() !== (current.rules ?? "").trim()) {
      body.rules = this.rules().trim() || null;
    }
    if (this.reviewCriteria().trim() !== (current.reviewCriteria ?? "").trim()) {
      body.reviewCriteria = this.reviewCriteria().trim() || null;
    }
    if (this.unlimitedReview() !== (current.unlimitedReview === true)) {
      body.unlimitedReview = this.unlimitedReview() ? true : null;
    }
    const leadCheckMinutes = this.leadCheckMinutes();
    if (leadCheckMinutes !== (current.leadCheckMinutes ?? "")) {
      body.leadCheckMinutes = leadCheckMinutes === "" ? null : leadCheckMinutes;
    }
    if (!phasesEqual(this.phases(), current.phases ?? {})) {
      const normalized: TeamPhases = {};
      for (const name of TEAM_PHASES) {
        const phase = normalizePhase(this.phases()[name] ?? {});
        if (phase.instructions || phase.skills?.length) normalized[name] = phase;
      }
      body.phases = Object.keys(normalized).length ? normalized : null;
    }
    try {
      const hierarchy = await this.transport.updateHierarchy(current.id, body);
      this.upsert(hierarchy);
      if (!this.isCurrent(current.id)) return;
      this.selected.set(hierarchy);
      this.fillForm(hierarchy);
      this.message.set("agents.tree.status.saved");
      void this.resolveSelected();
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.saving.set(false);
    }
  }

  /** Deletes the selected team and selects the next one. */
  async deleteHierarchy(): Promise<void> {
    const current = this.selected();
    if (!current || this.busy()) return;
    this.resetFeedback();
    this.mutating.set(true);
    try {
      await this.transport.deleteHierarchy(current.id);
      this.hierarchies.update((rows) => rows.filter((row) => row.id !== current.id));
      if (!this.isCurrent(current.id)) return;
      this.selected.set(undefined);
      this.resolved.set(undefined);
      this.selectedNodeId.set(undefined);
      this.fillNodeDraft(undefined);
      this.message.set("agents.tree.status.deleted");
      const next = this.hierarchies()[0];
      if (next) await this.selectTeam(next.id);
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.mutating.set(false);
    }
  }

  /** Adds an agent under the chosen place, then resolves the team again. */
  async addChild(agentId: string, parentNode?: AgentHierarchyNodeView): Promise<void> {
    const current = this.selected();
    if (!current || !agentId || this.busy()) return;
    const parent = parentNode ?? this.rootNode();
    const body: AddAgentHierarchyNodeRequest = {
      agentProfileId: agentId,
      parentAgentProfileId: parent?.agentProfileId,
    };
    this.resetFeedback();
    this.mutating.set(true);
    try {
      const hierarchy = await this.transport.addHierarchyNode(current.id, body);
      this.upsert(hierarchy);
      if (!this.isCurrent(current.id)) return;
      this.selected.set(hierarchy);
      this.message.set("agents.tree.status.nodeAdded");
      void this.resolveSelected();
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.mutating.set(false);
    }
  }

  /** Stores a new sibling order of a place. */
  async reorderNodes(change: AgentTreeReorder): Promise<void> {
    const current = this.selected();
    if (!current || this.busy()) return;
    this.resetFeedback();
    this.mutating.set(true);
    try {
      const hierarchy = await this.transport.reorderHierarchyNodes(current.id, {
        parentNodeId: change.parentNodeId,
        nodeIds: [...change.nodeIds],
      });
      this.upsert(hierarchy);
      if (!this.isCurrent(current.id)) return;
      this.selected.set(hierarchy);
      void this.resolveSelected();
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.mutating.set(false);
    }
  }

  /** Stores the name, instructions and rules of a place. */
  async saveNode(nodeId: string, body: UpdateAgentHierarchyNodeRequest): Promise<void> {
    const current = this.selected();
    if (!current || this.busy()) return;
    const node = current.nodes.find((entry) => entry.id === nodeId);
    const patch: UpdateAgentHierarchyNodeRequest = { ...body };
    if (node) {
      if (this.nodeReviewerAgentId() !== (node.reviewerAgentId ?? "")) {
        patch.reviewerAgentId = this.nodeReviewerAgentId() || null;
      }
      if (this.nodeOnFailure() !== (node.onFailure ?? "")) {
        patch.onFailure = this.nodeOnFailure() || null;
      }
    }
    this.resetFeedback();
    this.mutating.set(true);
    try {
      const hierarchy = await this.transport.updateHierarchyNode(current.id, nodeId, patch);
      this.upsert(hierarchy);
      if (!this.isCurrent(current.id)) return;
      this.selected.set(hierarchy);
      if (this.selectedNodeId() === nodeId) {
        this.fillNodeDraft(hierarchy.nodes.find((node) => node.id === nodeId));
      }
      this.message.set("agents.tree.status.nodeSaved");
      void this.resolveSelected();
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.mutating.set(false);
    }
  }

  /** Removes a place and its subtree, then resolves the team again. */
  async removeNode(nodeId: string): Promise<void> {
    const current = this.selected();
    if (!current || this.busy()) return;
    this.resetFeedback();
    this.mutating.set(true);
    try {
      const hierarchy = await this.transport.removeHierarchyNode(current.id, nodeId);
      this.upsert(hierarchy);
      if (!this.isCurrent(current.id)) return;
      this.selected.set(hierarchy);
      if (this.selectedNodeId() === nodeId) {
        this.chooseNode(hierarchy.nodes.find((node) => !node.parentNodeId)?.id ?? hierarchy.nodes[0]?.id);
      }
      this.message.set("agents.tree.status.nodeRemoved");
      void this.resolveSelected();
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.mutating.set(false);
    }
  }

  /** Resolves the selected team; a slower answer of another team is ignored. */
  async resolveSelected(): Promise<void> {
    const current = this.selected();
    if (!current) return;
    const seq = ++this.resolveSeq;
    this.resolving.set(true);
    this.resolvedError.set(undefined);
    try {
      const tree = await this.transport.resolveHierarchy(current.id);
      if (seq !== this.resolveSeq || this.selected()?.id !== current.id) return;
      this.resolved.set(tree);
    } catch (error: unknown) {
      if (seq !== this.resolveSeq || this.selected()?.id !== current.id) return;
      this.resolved.set(undefined);
      this.resolvedError.set(
        this.translate.instant("agents.tree.resolveError", { reason: this.reason(error) })
      );
    } finally {
      if (seq === this.resolveSeq) this.resolving.set(false);
    }
  }

  /** Clears the feedback of the last action. */
  resetFeedback(): void {
    this.error.set(undefined);
    this.issues.set([]);
    this.message.set(undefined);
    this.resolvedError.set(undefined);
  }

  private reason(error: unknown): string {
    return sentence(reasonOf(error, this.translate));
  }

  private isCurrent(id: string): boolean {
    return this.selected()?.id === id;
  }

  private fillNodeDraft(node: AgentHierarchyNodeView | undefined): void {
    // A label equal to the agent name is no label of its own; the field shows the agent name.
    const stored = node?.label ?? "";
    const agentName = node ? this.agentName(node.agentProfileId) : "";
    this.labelDraft.set(stored && stored !== agentName ? stored : "");
    this.instructionsDraft.set(node?.instructions ?? "");
    this.nodeReviewerAgentId.set(node?.reviewerAgentId ?? "");
    this.nodeOnFailure.set(node?.onFailure ?? "");
  }

  /** Keeps the agents read error in view while teams are read or chosen. */
  private keepAgentsError(): void {
    const problem = this.agentsError();
    if (problem) {
      this.loadError.set(problem);
      this.readTarget.set({ kind: "agents" });
    }
  }

  private fail(error: unknown): void {
    this.error.set(this.reason(error));
    this.issues.set(validationIssues(error));
  }

  private upsert(hierarchy: AgentHierarchyView): void {
    this.hierarchies.update((rows) => {
      const index = rows.findIndex((row) => row.id === hierarchy.id);
      if (index === -1) return [...rows, hierarchy];
      const next = rows.slice();
      next[index] = hierarchy;
      return next;
    });
  }

  private fillForm(hierarchy: AgentHierarchyView): void {
    this.name.set(hierarchy.name);
    this.description.set(hierarchy.description ?? "");
    this.rootAgentId.set(hierarchy.rootAgentId);
    this.maxDepth.set(hierarchy.maxDepth);
    this.maxNodes.set(hierarchy.maxNodes);
    this.reviewerAgentId.set(hierarchy.reviewerAgentId ?? "");
    this.approveSubtasks.set(hierarchy.approveSubtasks ?? "reviewer");
    this.approveMain.set(hierarchy.approveMain ?? "person");
    this.reviewRounds.set(hierarchy.reviewRounds ?? "");
    this.tasksAtOnce.set(hierarchy.tasksAtOnce ?? "");
    this.delivery.set(hierarchy.delivery ?? "merge");
    this.rules.set(hierarchy.rules ?? "");
    this.reviewCriteria.set(hierarchy.reviewCriteria ?? "");
    this.unlimitedReview.set(hierarchy.unlimitedReview === true);
    this.leadCheckMinutes.set(hierarchy.leadCheckMinutes ?? "");
    this.phases.set(clonePhases(hierarchy.phases ?? {}));
  }

  /** Whether a phase of the team says something: instructions or skills. */
  hasPhaseContent(name: TeamPhaseName): boolean {
    const phase = this.phases()[name];
    return Boolean((phase?.instructions ?? "").trim().length || (phase?.skills ?? []).length);
  }

  /** Changes the instructions of the phase on screen. */
  setPhaseInstructions(value: string): void {
    const name = this.phase();
    const next: TeamPhase = { ...(this.phases()[name] ?? {}) };
    if (value.length) next.instructions = value;
    else delete next.instructions;
    this.setPhase(name, next);
  }

  /** Changes the skills of the phase on screen. */
  setPhaseSkills(values: readonly (string | number)[]): void {
    const name = this.phase();
    const next: TeamPhase = { ...(this.phases()[name] ?? {}) };
    const skills = values.map((value) => String(value));
    if (skills.length) next.skills = skills;
    else delete next.skills;
    this.setPhase(name, next);
  }

  /** Stores the draft of one phase, dropping it when it says nothing. */
  private setPhase(name: TeamPhaseName, phase: TeamPhase): void {
    const next: TeamPhases = { ...this.phases() };
    if ((phase.instructions ?? "").length || (phase.skills ?? []).length) next[name] = phase;
    else delete next[name];
    this.phases.set(next);
  }

  private normalizeInt(value: number, fallback: number): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 1 ? Math.trunc(parsed) : fallback;
  }
}
