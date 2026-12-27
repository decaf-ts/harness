import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from "@angular/core";
import { NgStyle } from "@angular/common";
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
} from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { harnessErrorMessage } from "@decaf-ts/harness-core/ui/common";
import type {
  AddAgentHierarchyNodeRequest,
  AgentHierarchyNodeView,
  AgentHierarchyValidationIssue,
  AgentHierarchyView,
  ResolvedAgentHierarchy,
  ResolvedAgentHierarchyNode,
  UpdateAgentHierarchyNodeRequest,
  UpdateAgentHierarchyRequest,
} from "@decaf-ts/harness-core/ui/common";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import {
  layoutAgentHierarchy,
  layoutAgentHierarchyNodes,
  type AgentHierarchyEditGraphLayout,
  type AgentHierarchyEditGraphNode,
  type AgentHierarchyGraphLayout,
  type AgentHierarchyGraphNode,
} from "./agent-hierarchy-graph";
import type { IHarnessHierarchyTheme } from "./theme";
import { harnessHierarchyTheme } from "./theme";

let nextHierarchyId = 0;

/**
 * @description Extract structured validation issues from an API error.
 * @summary Accepts the backend 422 body shape `{ issues: [{ code, message }] }`
 * and drops anything that does not carry string `code` and `message` fields.
 * @param {unknown} error - the thrown/emitted error value.
 * @return {AgentHierarchyValidationIssue[]} the usable issues, or an empty array.
 * @function validationIssues
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/studio
 */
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
 * @description Studio agent hierarchy builder (`ngx-decaf-harness-agent-hierarchy`).
 * @summary Creates, edits, reorders, and deletes persisted agent hierarchies
 * against the P9-P `/hierarchies` API. The left pane lists hierarchies; the
 * right pane edits the selected one: metadata (name, description, orchestrator
 * root, depth and node limits), the nested node tree (add child agents from the
 * existing agent profiles, reorder siblings, per-node label/instruction
 * overrides, subtree removal), a resolved-hierarchy graph, and a deep link to
 * the P9-C team-run surface that executes the tree with `hierarchyId`.
 *
 * The resolved preview is a layered node/edge graph: {@link layoutAgentHierarchy}
 * positions the nodes by depth and renders the parent-child wires as SVG paths,
 * each node exposes `aria-selected`, and clicking a node (or pressing Enter or
 * Space on it) selects it and fills the sibling detail panel with its agent,
 * model, provider, depth, tools, and instructions. Both the graph and the page
 * scroll so a wide tree stays reachable inside the studio layout.
 *
 * The editable hierarchy tree is rendered with the same node/edge graph layout
 * ({@link layoutAgentHierarchyNodes}); selecting a node (click, Enter, or
 * Space) opens its details in a side panel where sibling reorder, label and
 * instruction editing, and subtree removal are offered.
 *
 * Backend 422 validation payloads (`cycle`, `depth`, `duplicates`) are rendered
 * inline, and unsaved metadata plus hierarchy/node deletion are confirmed.
 * Stable `data-testid` selectors (`studio-hierarchy-page`, `hierarchy-empty`,
 * `hierarchy-new`, `hierarchy-create`, `hierarchy-list`, `hierarchy-item`,
 * `hierarchy-metadata`, `hierarchy-save`, `hierarchy-delete`,
 * `hierarchy-add-child`, `hierarchy-node`, `hierarchy-node-up`,
 * `hierarchy-node-down`, `hierarchy-node-instructions`,
 * `hierarchy-node-remove`, `hierarchy-issues`, `hierarchy-resolved`,
 * `hierarchy-run`) are the QA/e2e contract.
 *
 * @class HarnessAgentHierarchyPage
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agent-hierarchy",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgStyle,
    RouterLink,
    DcfButtonComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./harness-agent-hierarchy.page.html",
  styleUrl: "./harness-agent-hierarchy.page.scss",
})
export class HarnessAgentHierarchyPage implements OnInit {
  /** Theme slots of the hierarchy builder. */
  readonly theme: IHarnessHierarchyTheme = harnessHierarchyTheme;
  private readonly api = inject(HarnessUiApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly translate = inject(TranslateService);
  private readonly uid = `harness-agent-hierarchy-${nextHierarchyId++}`;
  /** Stable id of the page title. */
  readonly headingId = `${this.uid}-title`;
  /** Stable id of the editable graph hint line. */
  readonly editGraphHintId = `${this.uid}-edit-graph-hint`;
  /** Stable id of the resolved graph hint line. */
  readonly graphHintId = `${this.uid}-graph-hint`;

  /** Agent profiles available as hierarchy roots or child nodes. */
  readonly agents = signal<AgentProfileView[]>([]);
  /** Persisted hierarchies shown in the left list. */
  readonly hierarchies = signal<AgentHierarchyView[]>([]);
  /** Currently selected hierarchy, when one is being edited. */
  readonly selected = signal<AgentHierarchyView | undefined>(undefined);
  /** Resolved tree backing the graph preview, as returned by the resolve API. */
  readonly resolved = signal<ResolvedAgentHierarchy | undefined>(undefined);

  /** Whether the editor is showing the create-hierarchy form. */
  readonly isNew = signal(false);
  /** Draft hierarchy name. */
  readonly name = signal("");
  /** Draft hierarchy description. */
  readonly description = signal("");
  /** Draft root agent profile id. */
  readonly rootAgentId = signal("");
  /** Draft maximum tree depth (minimum 1). */
  readonly maxDepth = signal(3);
  /** Draft maximum node count (minimum 1). */
  readonly maxNodes = signal(32);

  /** Parent node id chosen when adding a child; `undefined` targets the root. */
  readonly addParentId = signal<string | undefined>(undefined);
  /** Agent profile id chosen for the child being added. */
  readonly addAgentId = signal("");
  /** Id of the node whose label/instructions editor is open. */
  readonly editingNodeId = signal<string | undefined>(undefined);
  /** Draft instructions for the node editor. */
  readonly instructionsDraft = signal("");
  /** Draft label for the node editor. */
  readonly labelDraft = signal("");
  /** Node id awaiting subtree-removal confirmation. */
  readonly pendingRemoveNodeId = signal<string | undefined>(undefined);
  /** Whether the hierarchy-delete confirmation is showing. */
  readonly confirmDeleteHierarchy = signal(false);

  /** Whether hierarchies are being listed/loaded. */
  readonly loading = signal(false);
  /** Whether metadata is being saved. */
  readonly saving = signal(false);
  /** Whether a node or hierarchy mutation is in flight. */
  readonly mutating = signal(false);
  /** Whether the resolved tree is being fetched. */
  readonly resolving = signal(false);
  /** Latest load/mutation error message, when any. */
  readonly error = signal<string | undefined>(undefined);
  /** Backend 422 validation issues for the latest failed mutation. */
  readonly issues = signal<AgentHierarchyValidationIssue[]>([]);
  /** Latest success status message key, when any. */
  readonly message = signal<string | undefined>(undefined);
  /** Resolve-endpoint error message, when any. */
  readonly resolvedError = signal<string | undefined>(undefined);
  /** Id of the resolved graph node selected for the detail panel. */
  readonly selectedResolvedNodeId = signal<string | undefined>(undefined);
  /** Id of the editable hierarchy node selected in the tree graph. */
  readonly selectedEditNodeId = signal<string | undefined>(undefined);

  /** Whether the unsaved-changes discard confirmation is showing. */
  readonly confirmDiscard = signal(false);
  private pendingSelectId: string | undefined;
  private pendingNew = false;
  private requestedHierarchyId: string | undefined;

  /** True while any load, save, mutation, or resolve request is in flight. */
  readonly busy = computed(
    () => this.loading() || this.saving() || this.mutating() || this.resolving()
  );
  /** Root node of the selected hierarchy (the node without a parent). */
  readonly rootNode = computed(() =>
    this.selected()?.nodes.find((node) => !node.parentNodeId)
  );
  /** Nodes that can act as a parent when adding a child. */
  readonly childParentOptions = computed(() =>
    (this.selected()?.nodes ?? []).filter((node) => !!node.parentNodeId)
  );
  /** Agent profiles not yet used by the selected hierarchy. */
  readonly addableAgents = computed(() => {
    const used = new Set(
      (this.selected()?.nodes ?? []).map((node) => node.agentProfileId)
    );
    return this.agents().filter((agent) => !used.has(agent.id));
  });
  /** Laid-out graph for the editable hierarchy tree. */
  readonly editGraph = computed<AgentHierarchyEditGraphLayout>(() =>
    layoutAgentHierarchyNodes(this.selected()?.nodes ?? [])
  );
  /** Editable node backing the side editing panel. */
  readonly selectedEditNode = computed<AgentHierarchyNodeView | undefined>(
    () => {
      const id = this.selectedEditNodeId();
      if (!id) return undefined;
      return this.selected()?.nodes.find((node) => node.id === id);
    }
  );
  /** Laid-out graph for the resolved tree; empty until a tree resolves. */
  readonly resolvedGraph = computed<AgentHierarchyGraphLayout>(() => {
    const tree = this.resolved();
    return tree
      ? layoutAgentHierarchy(tree.root)
      : { width: 0, height: 0, nodes: [], edges: [] };
  });
  /** Resolved node backing the detail panel, matched by selected node id. */
  readonly selectedResolvedNode = computed<
    ResolvedAgentHierarchyNode | undefined
  >(() => {
    const id = this.selectedResolvedNodeId();
    if (!id) return undefined;
    return this.resolvedGraph().nodes.find((item) => item.node.nodeId === id)
      ?.node;
  });
  /** Whether the create form has the minimum required fields. */
  readonly canCreate = computed(
    () => this.name().trim().length > 0 && this.rootAgentId().length > 0
  );
  /** Whether the metadata draft differs from the selected hierarchy. */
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

  /**
   * @description Select options for the agent-picker controls.
   * @return {{ value: string; text: string }[]} one option per loaded agent profile.
   * @method
   */
  agentOptions(): Array<{ value: string; text: string }> {
    return this.agents().map((agent) => ({
      value: agent.id,
      text: agent.name,
    }));
  }

  /**
   * @description Select options for the add-child parent picker.
   * @summary Starts with the root target (empty value, labelled with the root
   * node label or the translated root caption) followed by every child node.
   * @return {{ value: string; text: string }[]} the parent options.
   * @method
   */
  addParentOptions(): Array<{ value: string; text: string }> {
    const root = this.rootNode();
    const rootText = root
      ? this.nodeLabel(root)
      : this.translate.instant("harness.studio.hierarchy.add.root");
    return [
      { value: "", text: rootText },
      ...this.childParentOptions().map((node) => ({
        value: node.id,
        text: this.nodeLabel(node),
      })),
    ];
  }

  /**
   * @description Select options for the add-child agent picker.
   * @return {{ value: string; text: string }[]} one option per agent not yet in the hierarchy.
   * @method
   */
  addableAgentOptions(): Array<{ value: string; text: string }> {
    return this.addableAgents().map((agent) => ({
      value: agent.id,
      text: agent.name,
    }));
  }

  /**
   * @description Whether a hierarchy row is the active selection.
   * @param {AgentHierarchyView} hierarchy - the hierarchy row to test.
   * @return {boolean} true when the row is selected and the create form is closed.
   * @method
   */
  isCurrent(hierarchy: AgentHierarchyView): boolean {
    return hierarchy.id === this.selected()?.id && !this.isNew();
  }

  /**
   * @description Theme class of a laid-out editable graph node.
   * @summary Combines the root/selected state into one complete class string.
   * @param {AgentHierarchyEditGraphNode} item - the laid-out editable node.
   * @return {string} the theme class string for the node state.
   * @method
   */
  editNodeClass(item: AgentHierarchyEditGraphNode): string {
    const root = !item.node.parentNodeId;
    const selected = this.isEditSelected(item);
    if (root && selected) return this.theme.graphNodeRootSelected;
    if (root) return this.theme.graphNodeRoot;
    return selected ? this.theme.graphNodeSelected : this.theme.graphNode;
  }

  /**
   * @description Theme class of a laid-out resolved graph node.
   * @summary Combines the root/selected state into one complete class string.
   * @param {AgentHierarchyGraphNode} item - the laid-out resolved node.
   * @return {string} the theme class string for the node state.
   * @method
   */
  resolvedNodeClass(item: AgentHierarchyGraphNode): string {
    const root = item.depth === 0;
    const selected = this.isResolvedSelected(item);
    if (root && selected) return this.theme.graphNodeRootSelected;
    if (root) return this.theme.graphNodeRoot;
    return selected ? this.theme.graphNodeSelected : this.theme.graphNode;
  }

  /**
   * @description Build a uid-derived control id.
   * @param {string} key - stable suffix naming the control.
   * @return {string} the unique control id.
   * @method
   */
  fieldId(key: string): string {
    return `${this.uid}-${key}`;
  }

  /**
   * @description Read a string value from a library field event detail or bare value.
   * @param {unknown} value - the event detail (`{ value }`) or bare value.
   * @return {string} the normalized string value.
   * @method
   */
  valueOf(value: unknown): string {
    const raw =
      value &&
      typeof value === "object" &&
      "value" in (value as Record<string, unknown>)
        ? (value as { value?: unknown }).value
        : value;
    return raw === null || raw === undefined ? "" : String(raw);
  }

  /**
   * @description Coerce a library input event into a positive number.
   * @param {unknown} value - the event detail (`{ value }`) or bare value.
   * @param {number} fallback - returned when the input is empty or not a positive number.
   * @return {number} the parsed positive number, or the fallback.
   * @method
   */
  numberOf(value: unknown, fallback: number): number {
    const parsed = Number(this.valueOf(value));
    return Number.isFinite(parsed) && parsed >= 1 ? parsed : fallback;
  }

  /**
   * @description Initialize the page from the route.
   * @summary Reads the optional `hierarchyId` route param, tracks later param
   * changes so a deep link selects the requested hierarchy, then loads the
   * agent profiles and hierarchy list.
   * @return {void}
   * @method
   */
  ngOnInit(): void {
    this.requestedHierarchyId =
      this.route?.snapshot?.paramMap?.get("hierarchyId") ?? undefined;
    this.route?.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.requestedHierarchyId = params.get("hierarchyId") ?? undefined;
        this.selectRequestedHierarchy();
      });
    this.loadAgents();
    this.loadHierarchies();
  }

  /**
   * @description Resolve an agent profile id to its display name.
   * @param {string} id - the agent profile id.
   * @return {string} the profile name, or the id when it is not loaded.
   * @method
   */
  agentName(id: string): string {
    return this.agents().find((agent) => agent.id === id)?.name ?? id;
  }

  /**
   * @description Label for a resolved node in the graph and detail panel.
   * @summary Prefers the node label override, then the agent name, then the
   * profile name lookup.
   * @param {ResolvedAgentHierarchyNode} node - the resolved node.
   * @return {string} the display label.
   * @method
   */
  resolvedLabel(node: ResolvedAgentHierarchyNode): string {
    return node.label || node.name || this.agentName(node.agentProfileId);
  }

  /**
   * @description Label for an editable hierarchy node in the graph and panel.
   * @summary Prefers the node label override, then the agent profile name
   * lookup.
   * @param {AgentHierarchyNodeView} node - the editable hierarchy node.
   * @return {string} the display label.
   * @method
   */
  nodeLabel(node: AgentHierarchyNodeView): string {
    return node.label || this.agentName(node.agentProfileId);
  }

  /**
   * @description Whether a laid-out editable graph node is the selected one.
   * @param {AgentHierarchyEditGraphNode} item - the laid-out node to test.
   * @return {boolean} true when its node id matches {@link selectedEditNodeId}.
   * @method
   */
  isEditSelected(item: AgentHierarchyEditGraphNode): boolean {
    return item.node.id === this.selectedEditNodeId();
  }

  /**
   * @description Select an editable hierarchy node for the side panel.
   * @summary Stores the node id and closes the inline node editor when it was
   * open for a different node.
   * @param {AgentHierarchyNodeView} node - the clicked or keyboard-activated node.
   * @return {void}
   * @method
   */
  selectEditNode(node: AgentHierarchyNodeView): void {
    this.selectedEditNodeId.set(node.id);
    if (this.editingNodeId() && this.editingNodeId() !== node.id) {
      this.editingNodeId.set(undefined);
    }
  }

  /**
   * @description Keep the editable graph selection valid after a hierarchy
   * load or mutation.
   * @summary Keeps the current selection when that node still exists;
   * otherwise selects the root node, falling back to the first node when no
   * root is marked.
   * @param {AgentHierarchyView} hierarchy - the refreshed hierarchy.
   * @return {void}
   * @method
   */
  private ensureSelectedEditNode(hierarchy: AgentHierarchyView): void {
    const current = this.selectedEditNodeId();
    if (current && hierarchy.nodes.some((node) => node.id === current)) return;
    const root =
      hierarchy.nodes.find((node) => !node.parentNodeId) ?? hierarchy.nodes[0];
    this.selectedEditNodeId.set(root?.id);
  }

  /**
   * @description Whether a laid-out graph node is the selected one.
   * @param {AgentHierarchyGraphNode} item - the graph node to test.
   * @return {boolean} true when it matches {@link selectedResolvedNodeId}.
   * @method
   */
  isResolvedSelected(item: AgentHierarchyGraphNode): boolean {
    return item.node.nodeId === this.selectedResolvedNodeId();
  }

  /**
   * @description Select a graph node for the detail panel.
   * @param {AgentHierarchyGraphNode} item - the clicked or keyboard-activated node.
   * @return {void}
   * @method
   */
  selectResolvedNode(item: AgentHierarchyGraphNode): void {
    this.selectedResolvedNodeId.set(item.node.nodeId);
  }

  /**
   * @description Clear all transient feedback signals.
   * @return {void}
   * @method
   */
  private resetFeedback(): void {
    this.error.set(undefined);
    this.issues.set([]);
    this.message.set(undefined);
    this.resolvedError.set(undefined);
  }

  /**
   * @description Surface a failed API call as an error message plus any
   * structured 422 validation issues.
   * @param {unknown} error - the thrown/emitted error value.
   * @return {void}
   * @method
   */
  private fail(error: unknown): void {
    this.error.set(harnessErrorMessage(error));
    this.issues.set(validationIssues(error));
  }

  /**
   * @description Load the agent profiles and preselect the first root agent.
   * @return {void}
   * @method
   */
  private loadAgents(): void {
    this.api
      .agents()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (agents) => {
          this.agents.set(agents);
          if (!this.rootAgentId() && agents.length) {
            this.rootAgentId.set(agents[0].id);
          }
        },
        error: (error: unknown) => this.fail(error),
      });
  }

  /**
   * @description Load the hierarchy list, then select the route-requested
   * hierarchy or fall back to the first one.
   * @return {void}
   * @method
   */
  private loadHierarchies(): void {
    this.loading.set(true);
    this.api
      .hierarchies()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          this.hierarchies.set(rows);
          this.loading.set(false);
          if (!this.selected() && !this.isNew() && rows.length) {
            this.doSelect(this.initialHierarchyId(rows));
          } else {
            this.selectRequestedHierarchy();
          }
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.fail(error);
        },
      });
  }

  /**
   * @description Pick the initial hierarchy id from the loaded rows.
   * @param {AgentHierarchyView[]} rows - the loaded hierarchies.
   * @return {string} the requested hierarchy id when present, else the first id.
   * @method
   */
  private initialHierarchyId(rows: AgentHierarchyView[]): string {
    const requested = this.requestedHierarchyId;
    const match = requested
      ? rows.find((row) => row.id === requested)
      : undefined;
    return (match ?? rows[0]).id;
  }

  /**
   * @description Select the hierarchy named by the current route, if loaded.
   * @return {void}
   * @method
   */
  private selectRequestedHierarchy(): void {
    const requested = this.requestedHierarchyId;
    if (!requested) return;
    const match = this.hierarchies().find((row) => row.id === requested);
    if (!match) return;
    if (this.selected()?.id === match.id && !this.isNew()) return;
    this.requestSelect(match);
  }

  /**
   * @description Insert or replace a hierarchy in the left list.
   * @param {AgentHierarchyView} hierarchy - the fresh hierarchy row.
   * @return {void}
   * @method
   */
  private upsert(hierarchy: AgentHierarchyView): void {
    this.hierarchies.update((rows) => {
      const index = rows.findIndex((row) => row.id === hierarchy.id);
      if (index === -1) return [...rows, hierarchy];
      const next = rows.slice();
      next[index] = hierarchy;
      return next;
    });
  }

  /**
   * @description Request selection of another hierarchy, asking to discard
   * unsaved metadata first when the current draft is dirty.
   * @param {AgentHierarchyView} hierarchy - the hierarchy to select.
   * @return {void}
   * @method
   */
  requestSelect(hierarchy: AgentHierarchyView): void {
    if (hierarchy.id === this.selected()?.id && !this.isNew()) return;
    if (this.dirty()) {
      this.pendingSelectId = hierarchy.id;
      this.pendingNew = false;
      this.confirmDiscard.set(true);
      return;
    }
    this.doSelect(hierarchy.id);
  }

  /**
   * @description Load one hierarchy, fill the metadata form, and resolve its
   * tree for the graph preview.
   * @param {string} id - the hierarchy id to select.
   * @return {void}
   * @method
   */
  private doSelect(id: string): void {
    this.resetFeedback();
    this.isNew.set(false);
    this.selectedResolvedNodeId.set(undefined);
    this.selectedEditNodeId.set(undefined);
    this.confirmDeleteHierarchy.set(false);
    this.pendingRemoveNodeId.set(undefined);
    this.editingNodeId.set(undefined);
    this.addParentId.set(undefined);
    this.addAgentId.set("");
    this.loading.set(true);
    this.api
      .hierarchy(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (hierarchy) => {
          this.loading.set(false);
          this.selected.set(hierarchy);
          this.upsert(hierarchy);
          this.fillForm(hierarchy);
          this.ensureSelectedEditNode(hierarchy);
          this.resolveSelected();
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.fail(error);
        },
      });
  }

  /**
   * @description Copy a hierarchy's metadata into the editable draft signals.
   * @param {AgentHierarchyView} hierarchy - the selected hierarchy.
   * @return {void}
   * @method
   */
  private fillForm(hierarchy: AgentHierarchyView): void {
    this.name.set(hierarchy.name);
    this.description.set(hierarchy.description ?? "");
    this.rootAgentId.set(hierarchy.rootAgentId);
    this.maxDepth.set(hierarchy.maxDepth);
    this.maxNodes.set(hierarchy.maxNodes);
  }

  /**
   * @description Open the create form, asking to discard unsaved changes first
   * when needed.
   * @return {void}
   * @method
   */
  requestNew(): void {
    if (this.dirty()) {
      this.pendingNew = true;
      this.pendingSelectId = undefined;
      this.confirmDiscard.set(true);
      return;
    }
    this.doNew();
  }

  /**
   * @description Reset the editor to a blank create form with default limits.
   * @return {void}
   * @method
   */
  private doNew(): void {
    this.resetFeedback();
    this.isNew.set(true);
    this.selected.set(undefined);
    this.resolved.set(undefined);
    this.selectedResolvedNodeId.set(undefined);
    this.selectedEditNodeId.set(undefined);
    this.editingNodeId.set(undefined);
    this.pendingRemoveNodeId.set(undefined);
    this.confirmDeleteHierarchy.set(false);
    this.name.set("");
    this.description.set("");
    this.maxDepth.set(3);
    this.maxNodes.set(32);
    this.rootAgentId.set(this.agents()[0]?.id ?? "");
  }

  /**
   * @description Abandon the create form and reselect the first hierarchy.
   * @return {void}
   * @method
   */
  cancelNew(): void {
    this.isNew.set(false);
    this.resetFeedback();
    const first = this.hierarchies()[0];
    if (first) this.doSelect(first.id);
  }

  /**
   * @description Confirm discarding unsaved metadata and continue the pending
   * new/select action.
   * @return {void}
   * @method
   */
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
    if (id) this.doSelect(id);
  }

  /**
   * @description Cancel the discard confirmation and keep the current draft.
   * @return {void}
   * @method
   */
  cancelDiscard(): void {
    this.confirmDiscard.set(false);
    this.pendingNew = false;
    this.pendingSelectId = undefined;
  }

  /**
   * @description Create a hierarchy from the draft, then select and resolve it.
   * @summary No-op unless {@link canCreate} holds and no request is busy.
   * @return {void}
   * @method
   */
  createHierarchy(): void {
    if (!this.canCreate() || this.busy()) return;
    this.resetFeedback();
    this.saving.set(true);
    this.api
      .createHierarchy({
        name: this.name().trim(),
        description: this.description().trim() || undefined,
        rootAgentId: this.rootAgentId(),
        maxDepth: this.normalizeInt(this.maxDepth(), 3),
        maxNodes: this.normalizeInt(this.maxNodes(), 32),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (hierarchy) => {
          this.saving.set(false);
          this.isNew.set(false);
          this.selected.set(hierarchy);
          this.upsert(hierarchy);
          this.fillForm(hierarchy);
          this.ensureSelectedEditNode(hierarchy);
          this.message.set("harness.studio.hierarchy.status.created");
          this.resolveSelected();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.fail(error);
        },
      });
  }

  /**
   * @description Persist the metadata draft and refresh the resolved graph.
   * @summary No-op when nothing is selected, the draft is clean, or a request
   * is already in flight; integer limits fall back to the selected values.
   * @return {void}
   * @method
   */
  saveMetadata(): void {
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
    this.api
      .updateHierarchy(current.id, body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (hierarchy) => {
          this.saving.set(false);
          this.selected.set(hierarchy);
          this.upsert(hierarchy);
          this.fillForm(hierarchy);
          this.ensureSelectedEditNode(hierarchy);
          this.message.set("harness.studio.hierarchy.status.saved");
          this.resolveSelected();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.fail(error);
        },
      });
  }

  /**
   * @description Show the hierarchy-delete confirmation.
   * @return {void}
   * @method
   */
  requestDeleteHierarchy(): void {
    this.confirmDeleteHierarchy.set(true);
  }

  /**
   * @description Delete the selected hierarchy and select the next one.
   * @return {void}
   * @method
   */
  deleteHierarchy(): void {
    const current = this.selected();
    if (!current || this.busy()) return;
    this.resetFeedback();
    this.mutating.set(true);
    this.api
      .deleteHierarchy(current.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.mutating.set(false);
          this.confirmDeleteHierarchy.set(false);
          this.hierarchies.update((rows) =>
            rows.filter((row) => row.id !== current.id)
          );
          this.selected.set(undefined);
          this.resolved.set(undefined);
          this.selectedResolvedNodeId.set(undefined);
          this.message.set("harness.studio.hierarchy.status.deleted");
          const next = this.hierarchies()[0];
          if (next) this.doSelect(next.id);
        },
        error: (error: unknown) => {
          this.mutating.set(false);
          this.fail(error);
        },
      });
  }

  /**
   * @description Add the chosen agent as a child of the chosen parent, then
   * refresh the resolved graph.
   * @summary Targets the root node when no parent is chosen; no-op without a
   * selected hierarchy, a child agent, or while a request is in flight.
   * @return {void}
   * @method
   */
  addChild(): void {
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
    this.api
      .addHierarchyNode(current.id, body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (hierarchy) => {
          this.mutating.set(false);
          this.selected.set(hierarchy);
          this.upsert(hierarchy);
          this.ensureSelectedEditNode(hierarchy);
          this.addAgentId.set("");
          this.message.set("harness.studio.hierarchy.status.nodeAdded");
          this.resolveSelected();
        },
        error: (error: unknown) => {
          this.mutating.set(false);
          this.fail(error);
        },
      });
  }

  /**
   * @description Whether a node can move one step among its ordered siblings.
   * @param {object} node - the sibling to test (`{ parentNodeId?, id }`).
   * @param {number} direction - `-1` for up, `1` for down.
   * @return {boolean} true when the target index stays within the sibling list.
   * @method
   */
  canMove(
    node: { parentNodeId?: string; id: string },
    direction: -1 | 1
  ): boolean {
    const siblings = this.siblingsOf(node.parentNodeId);
    const index = siblings.findIndex((entry) => entry.id === node.id);
    if (index === -1) return false;
    return index + direction >= 0 && index + direction < siblings.length;
  }

  /**
   * @description Ordered siblings of a node under the same parent.
   * @param {string | undefined} parentNodeId - the sibling parent id.
   * @return {AgentHierarchyNodeView[]} the siblings sorted by `order`.
   * @method
   */
  private siblingsOf(parentNodeId: string | undefined) {
    return (this.selected()?.nodes ?? [])
      .filter((node) => node.parentNodeId === parentNodeId)
      .slice()
      .sort((left, right) => left.order - right.order);
  }

  /**
   * @description Reorder a node one step among its siblings, then refresh the
   * resolved graph.
   * @summary No-op for the root, out-of-range moves, or while a request is busy.
   * @param {object} node - the sibling to move (`{ parentNodeId?, id }`).
   * @param {number} direction - `-1` for up, `1` for down.
   * @return {void}
   * @method
   */
  move(node: { parentNodeId?: string; id: string }, direction: -1 | 1): void {
    const current = this.selected();
    if (!current || !node.parentNodeId || this.busy()) return;
    const siblings = this.siblingsOf(node.parentNodeId);
    const index = siblings.findIndex((entry) => entry.id === node.id);
    const target = index + direction;
    if (index === -1 || target < 0 || target >= siblings.length) return;
    const reordered = siblings.slice();
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    this.resetFeedback();
    this.mutating.set(true);
    this.api
      .reorderHierarchyNodes(current.id, {
        parentNodeId: node.parentNodeId,
        nodeIds: reordered.map((entry) => entry.id),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (hierarchy) => {
          this.mutating.set(false);
          this.selected.set(hierarchy);
          this.upsert(hierarchy);
          this.ensureSelectedEditNode(hierarchy);
          this.resolveSelected();
        },
        error: (error: unknown) => {
          this.mutating.set(false);
          this.fail(error);
        },
      });
  }

  /**
   * @description Open or close the inline label/instructions editor for a node.
   * @param {object} node - the node to edit (`{ id, instructions?, label? }`).
   * @return {void}
   * @method
   */
  toggleInstructions(node: {
    id: string;
    instructions?: string;
    label?: string;
  }): void {
    if (this.editingNodeId() === node.id) {
      this.editingNodeId.set(undefined);
      return;
    }
    this.editingNodeId.set(node.id);
    this.instructionsDraft.set(node.instructions ?? "");
    this.labelDraft.set(node.label ?? "");
  }

  /**
   * @description Persist the node label/instructions draft and refresh the
   * resolved graph.
   * @summary Empty drafts are sent as `null` so the override is cleared.
   * @param {string} nodeId - the node being saved.
   * @return {void}
   * @method
   */
  saveNode(nodeId: string): void {
    const current = this.selected();
    if (!current || this.busy()) return;
    const body: UpdateAgentHierarchyNodeRequest = {
      instructions: this.instructionsDraft().trim() || null,
      label: this.labelDraft().trim() || null,
    };
    this.resetFeedback();
    this.mutating.set(true);
    this.api
      .updateHierarchyNode(current.id, nodeId, body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (hierarchy) => {
          this.mutating.set(false);
          this.selected.set(hierarchy);
          this.upsert(hierarchy);
          this.ensureSelectedEditNode(hierarchy);
          this.editingNodeId.set(undefined);
          this.message.set("harness.studio.hierarchy.status.nodeSaved");
          this.resolveSelected();
        },
        error: (error: unknown) => {
          this.mutating.set(false);
          this.fail(error);
        },
      });
  }

  /**
   * @description Show the inline subtree-removal confirmation for a node.
   * @param {string} nodeId - the node to remove.
   * @return {void}
   * @method
   */
  requestRemoveNode(nodeId: string): void {
    this.pendingRemoveNodeId.set(nodeId);
  }

  /**
   * @description Remove a node and its subtree, then refresh the resolved graph.
   * @param {string} nodeId - the node to remove.
   * @return {void}
   * @method
   */
  removeNode(nodeId: string): void {
    const current = this.selected();
    if (!current || this.busy()) return;
    this.resetFeedback();
    this.mutating.set(true);
    this.api
      .removeHierarchyNode(current.id, nodeId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (hierarchy) => {
          this.mutating.set(false);
          this.pendingRemoveNodeId.set(undefined);
          this.selected.set(hierarchy);
          this.upsert(hierarchy);
          this.ensureSelectedEditNode(hierarchy);
          this.editingNodeId.set(undefined);
          this.message.set("harness.studio.hierarchy.status.nodeRemoved");
          this.resolveSelected();
        },
        error: (error: unknown) => {
          this.mutating.set(false);
          this.fail(error);
        },
      });
  }

  /**
   * @description Resolve the selected hierarchy into the graph preview.
   * @summary Keeps the current graph selection when it still exists, otherwise
   * selects the root; on failure clears the graph and stores the error.
   * @return {void}
   * @method
   */
  resolveSelected(): void {
    const current = this.selected();
    if (!current) return;
    this.resolving.set(true);
    this.resolvedError.set(undefined);
    this.api
      .resolveHierarchy(current.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (tree) => {
          this.resolving.set(false);
          this.resolved.set(tree);
          const current = this.selectedResolvedNodeId();
          const stillPresent =
            current &&
            this.resolvedGraph().nodes.some(
              (item) => item.node.nodeId === current
            );
          if (!stillPresent) {
            this.selectedResolvedNodeId.set(tree.root.nodeId);
          }
        },
        error: (error: unknown) => {
          this.resolving.set(false);
          this.resolved.set(undefined);
          this.selectedResolvedNodeId.set(undefined);
          this.resolvedError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Coerce a numeric input into a positive integer.
   * @param {number} value - the user-entered value.
   * @param {number} fallback - returned when the value is not finite or below 1.
   * @return {number} the truncated positive integer, or the fallback.
   * @method
   */
  private normalizeInt(value: number, fallback: number): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 1
      ? Math.trunc(parsed)
      : fallback;
  }
}
