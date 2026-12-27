/**
 * @module harness-agents/ui/components/tree
 * @description The Agents section tab Team: the persisted teams (hierarchies) and their places.
 * @summary The list on the left holds the teams; the right creates, edits and deletes the selected team, adds a
 * child place, and hosts the editable graph (`graph`) and the resolved preview (`resolved`). Every change is stored
 * in that team alone through `AGENTS_TRANSPORT`; a refusal of the server (422) shows its issues and nothing is kept.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, RouterLink } from "@angular/router";
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { HarnessInnerAriaDirective, harnessErrorMessage } from "@decaf-ts/harness-core/ui/common";
import type {
  AddAgentHierarchyNodeRequest,
  AgentHierarchyNodeView,
  AgentHierarchyValidationIssue,
  AgentHierarchyView,
  ResolvedAgentHierarchy,
  UpdateAgentHierarchyRequest,
} from "@decaf-ts/harness-core/ui/common";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { AGENTS_TRANSPORT, type AgentsTransport } from "../../transport/agents.transport";
import {
  DcfHarnessAgentsTreeGraphComponent,
  type AgentTreeNodeEdit,
  type AgentTreeReorder,
} from "./graph.component";
import { DcfHarnessAgentsTreeResolvedComponent } from "./resolved.component";
import { harnessTreeTheme, type IHarnessTreeTheme } from "./theme";

/** Extract the 422 validation issues from an error, when it carries them. */
function validationIssues(error: unknown): AgentHierarchyValidationIssue[] {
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
 * @description The Team tab of Agents (`ngx-decaf-harness-agents-tree`)
 * @summary Lists the teams, edits the metadata of one, adds a child place, deletes a team after a question and
 * asks before discarding unsaved metadata. The editable graph and the resolved preview are their own components;
 * the resolved preview carries "Run this team" to `/studio/team-run?team=<id>`.
 * @class DcfHarnessAgentsTreeComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-tree",
  standalone: true,
  imports: [
    RouterLink,
    DcfButtonComponent,
    DcfHarnessAgentsTreeGraphComponent,
    DcfHarnessAgentsTreeResolvedComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./tree.component.html",
  styleUrl: "./tree.component.scss",
})
export class DcfHarnessAgentsTreeComponent implements OnInit {
  /** Theme slots of the team tree. */
  readonly theme: IHarnessTreeTheme = harnessTreeTheme;
  private readonly transport = inject<AgentsTransport>(AGENTS_TRANSPORT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly translate = inject(TranslateService);
  private readonly uid = `harness-agents-tree-${generateRandomValue()}`;
  /** Stable id of the page title. */
  readonly headingId = `${this.uid}-title`;

  /** Agent profiles available as roots or child places. */
  readonly agents = signal<AgentProfileView[]>([]);
  /** Persisted teams shown on the left. */
  readonly hierarchies = signal<AgentHierarchyView[]>([]);
  /** Selected team, when one is being edited. */
  readonly selected = signal<AgentHierarchyView | undefined>(undefined);
  /** Resolved tree of the selected team, for the preview. */
  readonly resolved = signal<ResolvedAgentHierarchy | undefined>(undefined);

  /** Whether the create form is open. */
  readonly isNew = signal(false);
  /** Draft team name. */
  readonly name = signal("");
  /** Draft team description. */
  readonly description = signal("");
  /** Draft root agent profile id. */
  readonly rootAgentId = signal("");
  /** Draft maximum depth (at least 1). */
  readonly maxDepth = signal(3);
  /** Draft maximum number of places (at least 1). */
  readonly maxNodes = signal(32);
  /** Parent place chosen when adding a child; `undefined` targets the root. */
  readonly addParentId = signal<string | undefined>(undefined);
  /** Agent profile chosen for the child being added. */
  readonly addAgentId = signal("");
  /** Whether the team-delete confirmation is showing. */
  readonly confirmDeleteHierarchy = signal(false);

  /** Whether teams are being listed or read. */
  readonly loading = signal(false);
  /** Whether metadata is being saved. */
  readonly saving = signal(false);
  /** Whether a place or team change is in flight. */
  readonly mutating = signal(false);
  /** Whether the resolved tree is being read. */
  readonly resolving = signal(false);
  /** Latest load or change error. */
  readonly error = signal<string | undefined>(undefined);
  /** Validation issues of the latest refused change. */
  readonly issues = signal<AgentHierarchyValidationIssue[]>([]);
  /** Latest success message key. */
  readonly message = signal<string | undefined>(undefined);
  /** Why the resolved tree could not be read. */
  readonly resolvedError = signal<string | undefined>(undefined);
  /** Whether the unsaved-changes discard question is showing. */
  readonly confirmDiscard = signal(false);
  private pendingSelectId: string | undefined;
  private pendingNew = false;
  private requestedHierarchyId: string | undefined;

  /** True while any request is in flight. */
  readonly busy = computed(() => this.loading() || this.saving() || this.mutating() || this.resolving());
  /** Root place of the selected team. */
  readonly rootNode = computed(() => this.selected()?.nodes.find((node) => !node.parentNodeId));
  /** Places that may be the parent of a new child. */
  readonly childParentOptions = computed(() => (this.selected()?.nodes ?? []).filter((node) => !!node.parentNodeId));
  /** Agent profiles not yet used by the selected team. */
  readonly addableAgents = computed(() => {
    const used = new Set((this.selected()?.nodes ?? []).map((node) => node.agentProfileId));
    return this.agents().filter((agent) => !used.has(agent.id));
  });
  /** Whether the create form has its required fields. */
  readonly canCreate = computed(() => this.name().trim().length > 0 && this.rootAgentId().length > 0);
  /** Whether the metadata draft differs from the selected team. */
  readonly dirty = computed(() => {
    if (this.isNew()) {
      return (
        this.name().trim().length > 0 ||
        this.description().trim().length > 0 ||
        this.maxDepth() !== 3 ||
        this.maxNodes() !== 32
      );
    }
    const current = this.selected();
    if (!current) return false;
    return (
      this.name() !== current.name ||
      (this.description() ?? "") !== (current.description ?? "") ||
      this.rootAgentId() !== current.rootAgentId ||
      this.maxDepth() !== current.maxDepth ||
      this.maxNodes() !== current.maxNodes
    );
  });

  ngOnInit(): void {
    this.requestedHierarchyId = this.route?.snapshot?.paramMap?.get("hierarchyId") ?? undefined;
    this.route?.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.requestedHierarchyId = params.get("hierarchyId") ?? undefined;
      void this.selectRequestedHierarchy();
    });
    void this.loadAgents();
    void this.loadHierarchies();
  }

  /** Select options of the agent pickers. */
  agentOptions(): Array<{ value: string; text: string }> {
    return this.agents().map((agent) => ({ value: agent.id, text: agent.name }));
  }

  /** Parent options of the add-child form: root first, then every child place. */
  addParentOptions(): Array<{ value: string; text: string }> {
    const root = this.rootNode();
    const rootText = root ? this.nodeLabel(root) : this.translate.instant("agents.tree.add.root");
    return [
      { value: "", text: rootText },
      ...this.childParentOptions().map((node) => ({ value: node.id, text: this.nodeLabel(node) })),
    ];
  }

  /** Agent options of the add-child form: profiles not yet in the team. */
  addableAgentOptions(): Array<{ value: string; text: string }> {
    return this.addableAgents().map((agent) => ({ value: agent.id, text: agent.name }));
  }

  /** Whether a team row is the current selection. */
  isCurrent(hierarchy: AgentHierarchyView): boolean {
    return hierarchy.id === this.selected()?.id && !this.isNew();
  }

  /** Stable id of a control of this component. */
  fieldId(key: string): string {
    return `${this.uid}-${key}`;
  }

  /** Value of a library field event or bare value, as text. */
  valueOf(value: unknown): string {
    const raw =
      value && typeof value === "object" && "value" in (value as Record<string, unknown>)
        ? (value as { value?: unknown }).value
        : value;
    return raw === null || raw === undefined ? "" : String(raw);
  }

  /** Value of a library number field, at least 1, or the fallback. */
  numberOf(value: unknown, fallback: number): number {
    const parsed = Number(this.valueOf(value));
    return Number.isFinite(parsed) && parsed >= 1 ? parsed : fallback;
  }

  /** Agent name by profile id, falling back to the id. */
  agentName(id: string): string {
    return this.agents().find((agent) => agent.id === id)?.name ?? id;
  }

  /** Label of a place: its override or the agent name. */
  nodeLabel(node: AgentHierarchyNodeView): string {
    return node.label || this.agentName(node.agentProfileId);
  }

  /** Requests selection of another team, asking first when the draft changed. */
  requestSelect(hierarchy: AgentHierarchyView): void {
    if (hierarchy.id === this.selected()?.id && !this.isNew()) return;
    if (this.dirty()) {
      this.pendingSelectId = hierarchy.id;
      this.pendingNew = false;
      this.confirmDiscard.set(true);
      return;
    }
    void this.doSelect(hierarchy.id);
  }

  /** Opens the create form, asking first when the draft changed. */
  requestNew(): void {
    if (this.dirty()) {
      this.pendingNew = true;
      this.pendingSelectId = undefined;
      this.confirmDiscard.set(true);
      return;
    }
    this.doNew();
  }

  /** Abandons the create form and selects the first team. */
  cancelNew(): void {
    this.isNew.set(false);
    this.resetFeedback();
    const first = this.hierarchies()[0];
    if (first) void this.doSelect(first.id);
  }

  /** Continues the pending new/select action after discarding the changes. */
  confirmDiscardAction(): void {
    this.confirmDiscard.set(false);
    if (this.pendingNew) {
      this.pendingNew = false;
      this.pendingSelectId = undefined;
      this.doNew();
      return;
    }
    const id = this.pendingSelectId;
    this.pendingSelectId = undefined;
    if (id) void this.doSelect(id);
  }

  /** Keeps the draft after the discard question. */
  cancelDiscard(): void {
    this.confirmDiscard.set(false);
    this.pendingNew = false;
    this.pendingSelectId = undefined;
  }

  /** Creates a team from the draft, selects it and resolves it. */
  async createHierarchy(): Promise<void> {
    if (!this.canCreate() || this.busy()) return;
    this.resetFeedback();
    this.saving.set(true);
    try {
      const hierarchy = await this.transport.createHierarchy({
        name: this.name().trim(),
        description: this.description().trim() || undefined,
        rootAgentId: this.rootAgentId(),
        maxDepth: this.normalizeInt(this.maxDepth(), 3),
        maxNodes: this.normalizeInt(this.maxNodes(), 32),
      });
      this.isNew.set(false);
      this.selected.set(hierarchy);
      this.upsert(hierarchy);
      this.fillForm(hierarchy);
      this.message.set("agents.tree.status.created");
      void this.resolveSelected();
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.saving.set(false);
    }
  }

  /** Saves the metadata draft and refreshes the resolved tree. */
  async saveMetadata(): Promise<void> {
    const current = this.selected();
    if (!current || !this.dirty() || this.busy()) return;
    this.resetFeedback();
    this.saving.set(true);
    const body: UpdateAgentHierarchyRequest = {
      name: this.name().trim(),
      description: this.description().trim() || undefined,
      rootAgentId: this.rootAgentId(),
      maxDepth: this.normalizeInt(this.maxDepth(), current.maxDepth),
      maxNodes: this.normalizeInt(this.maxNodes(), current.maxNodes),
    };
    try {
      const hierarchy = await this.transport.updateHierarchy(current.id, body);
      this.selected.set(hierarchy);
      this.upsert(hierarchy);
      this.fillForm(hierarchy);
      this.message.set("agents.tree.status.saved");
      void this.resolveSelected();
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.saving.set(false);
    }
  }

  /** Shows the team-delete question. */
  requestDeleteHierarchy(): void {
    this.confirmDeleteHierarchy.set(true);
  }

  /** Deletes the selected team and selects the next one. */
  async deleteHierarchy(): Promise<void> {
    const current = this.selected();
    if (!current || this.busy()) return;
    this.resetFeedback();
    this.mutating.set(true);
    try {
      await this.transport.deleteHierarchy(current.id);
      this.confirmDeleteHierarchy.set(false);
      this.hierarchies.update((rows) => rows.filter((row) => row.id !== current.id));
      this.selected.set(undefined);
      this.resolved.set(undefined);
      this.message.set("agents.tree.status.deleted");
      const next = this.hierarchies()[0];
      if (next) await this.doSelect(next.id);
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.mutating.set(false);
    }
  }

  /** Adds the chosen agent under the chosen place, then resolves the team. */
  async addChild(): Promise<void> {
    const current = this.selected();
    const agentId = this.addAgentId();
    if (!current || !agentId || this.busy()) return;
    const parentNode = this.addParentId()
      ? current.nodes.find((node) => node.id === this.addParentId())
      : this.rootNode();
    const body: AddAgentHierarchyNodeRequest = {
      agentProfileId: agentId,
      parentAgentProfileId: parentNode?.agentProfileId,
    };
    this.resetFeedback();
    this.mutating.set(true);
    try {
      const hierarchy = await this.transport.addHierarchyNode(current.id, body);
      this.selected.set(hierarchy);
      this.upsert(hierarchy);
      this.addAgentId.set("");
      this.message.set("agents.tree.status.nodeAdded");
      void this.resolveSelected();
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.mutating.set(false);
    }
  }

  /** Stores a new sibling order sent by the editable graph. */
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
      this.selected.set(hierarchy);
      this.upsert(hierarchy);
      void this.resolveSelected();
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.mutating.set(false);
    }
  }

  /** Stores the label and instructions of a place sent by the editable graph. */
  async saveNode(change: AgentTreeNodeEdit): Promise<void> {
    const current = this.selected();
    if (!current || this.busy()) return;
    this.resetFeedback();
    this.mutating.set(true);
    try {
      const hierarchy = await this.transport.updateHierarchyNode(current.id, change.nodeId, change.body);
      this.selected.set(hierarchy);
      this.upsert(hierarchy);
      this.message.set("agents.tree.status.nodeSaved");
      void this.resolveSelected();
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.mutating.set(false);
    }
  }

  /** Removes a place and its subtree, then resolves the team. */
  async removeNode(nodeId: string): Promise<void> {
    const current = this.selected();
    if (!current || this.busy()) return;
    this.resetFeedback();
    this.mutating.set(true);
    try {
      const hierarchy = await this.transport.removeHierarchyNode(current.id, nodeId);
      this.selected.set(hierarchy);
      this.upsert(hierarchy);
      this.message.set("agents.tree.status.nodeRemoved");
      void this.resolveSelected();
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.mutating.set(false);
    }
  }

  /** Resolves the selected team into the preview graph. */
  async resolveSelected(): Promise<void> {
    const current = this.selected();
    if (!current) return;
    this.resolving.set(true);
    this.resolvedError.set(undefined);
    try {
      this.resolved.set(await this.transport.resolveHierarchy(current.id));
    } catch (error: unknown) {
      this.resolved.set(undefined);
      this.resolvedError.set(harnessErrorMessage(error).replace(/^(?:\[[^\]]*\]\s*)+/, ""));
    } finally {
      this.resolving.set(false);
    }
  }

  private resetFeedback(): void {
    this.error.set(undefined);
    this.issues.set([]);
    this.message.set(undefined);
    this.resolvedError.set(undefined);
  }

  private fail(error: unknown): void {
    this.error.set(harnessErrorMessage(error).replace(/^(?:\[[^\]]*\]\s*)+/, ""));
    this.issues.set(validationIssues(error));
  }

  private async loadAgents(): Promise<void> {
    try {
      const agents = await this.transport.list();
      this.agents.set(agents);
      if (!this.rootAgentId() && agents.length) this.rootAgentId.set(agents[0].id);
    } catch (error: unknown) {
      this.fail(error);
    }
  }

  private async loadHierarchies(): Promise<void> {
    this.loading.set(true);
    try {
      const rows = await this.transport.hierarchies();
      this.hierarchies.set(rows);
      if (!this.selected() && !this.isNew() && rows.length) await this.doSelect(this.initialHierarchyId(rows));
      else await this.selectRequestedHierarchy();
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.loading.set(false);
    }
  }

  private initialHierarchyId(rows: AgentHierarchyView[]): string {
    const requested = this.requestedHierarchyId;
    const match = requested ? rows.find((row) => row.id === requested) : undefined;
    return (match ?? rows[0]).id;
  }

  private async selectRequestedHierarchy(): Promise<void> {
    const requested = this.requestedHierarchyId;
    if (!requested) return;
    const match = this.hierarchies().find((row) => row.id === requested);
    if (!match) return;
    if (this.selected()?.id === match.id && !this.isNew()) return;
    this.requestSelect(match);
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

  private async doSelect(id: string): Promise<void> {
    this.resetFeedback();
    this.isNew.set(false);
    this.selected.set(undefined);
    this.resolved.set(undefined);
    this.confirmDeleteHierarchy.set(false);
    this.addParentId.set(undefined);
    this.addAgentId.set("");
    this.loading.set(true);
    try {
      const hierarchy = await this.transport.hierarchy(id);
      this.selected.set(hierarchy);
      this.upsert(hierarchy);
      this.fillForm(hierarchy);
      void this.resolveSelected();
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.loading.set(false);
    }
  }

  private fillForm(hierarchy: AgentHierarchyView): void {
    this.name.set(hierarchy.name);
    this.description.set(hierarchy.description ?? "");
    this.rootAgentId.set(hierarchy.rootAgentId);
    this.maxDepth.set(hierarchy.maxDepth);
    this.maxNodes.set(hierarchy.maxNodes);
  }

  private doNew(): void {
    this.resetFeedback();
    this.isNew.set(true);
    this.selected.set(undefined);
    this.resolved.set(undefined);
    this.confirmDeleteHierarchy.set(false);
    this.name.set("");
    this.description.set("");
    this.maxDepth.set(3);
    this.maxNodes.set(32);
    this.rootAgentId.set(this.agents()[0]?.id ?? "");
  }

  private normalizeInt(value: number, fallback: number): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 1 ? Math.trunc(parsed) : fallback;
  }
}
