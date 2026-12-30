/**
 * @module harness-ui/workflow/harness-workflow-canvas/harness-workflow-canvas.component
 * @description Workflow editor canvas (`ngx-decaf-harness-workflow-canvas`).
 * @summary Loads workflows and agent profiles, edits a `WorkflowDocument`
 * through the palette, inspector, and edge controls, and drives
 * validate/save/publish/run/resume against the workflow API. Renders through
 * the external template and the `harnessWorkflowCanvasTheme` slots of
 * `theme.ts`; every visual class comes from the theme, the host palette follows
 * {@link NgxMediaService}, and the component implements `IDecafComponent` and
 * carries `@Dynamic()`.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from "@angular/core";
import { NgStyle } from "@angular/common";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import {
  AngularEngineKeys,
  DcfAlertComponent,
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { firstValueFrom } from "rxjs";
import { UPDATES_LIMITS, WORKFLOW_RUN_UPDATES } from "@decaf-ts/harness/shared";
import { DcfHarnessApprovalService, harnessErrorMessage, isRefusedRead } from "@decaf-ts/harness-core/ui/common";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { HARNESS_PAGE_UPDATES } from "@decaf-ts/harness-core/ui/common";
import { HarnessUiApi, type WorkflowValidationResponse } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessApprovalQuestionComponent } from "@decaf-ts/harness-core/ui/common";
import {
  BLOCK_PALETTE,
  type BlockKind,
  type WorkflowBlock,
  type WorkflowDocument,
  type WorkflowRunEvent,
  type WorkflowRunView,
  type WorkflowView,
} from "@decaf-ts/harness-core/ui/common";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import { HarnessBlockInspector } from "../harness-block-inspector/harness-block-inspector.component";
import { HarnessBlockPalette } from "../harness-block-palette/harness-block-palette.component";
import { defaultDocument, deriveBlockMix, newBlock } from "../block-mix";
import {
  applyWorkflowRunEvent,
  isWorkflowRunTerminal,
  liveRunFromView,
  mergeWorkflowRunView,
  type WorkflowLiveRun,
} from "../workflow-live-run";
import { buildWorkflowStage } from "../workflow-stage";
import type { IHarnessWorkflowCanvasTheme } from "./theme";
import { harnessWorkflowCanvasTheme } from "./theme";

/**
 * @description Local-storage key holding the id of the last workflow opened in
 * the canvas.
 * @summary Used to auto-select the most recently used workflow on load when
 * the route does not request a specific workflow id.
 * @const {string} LAST_WORKFLOW_KEY
 * @category Harness UI
 * @memberOf module:harness-ui/workflow/harness-workflow-canvas
 */
const LAST_WORKFLOW_KEY = "decaf.harness.workflow.last";

/**
 * @description Workflow editor canvas (`ngx-decaf-harness-workflow-canvas`).
 * @summary Loads workflows and agent profiles, edits a {@link WorkflowDocument}
 * through the palette, inspector, and edge controls, and drives
 * validate/save/publish/run/resume against the workflow API. Derives the live
 * {@link BlockMix} for the header badge.
 *
 * The canvas toolbar offers a block-kind dropdown plus an "Add block" button
 * and a "Select block" dropdown that mirrors the click selection on the stage;
 * the selected stage node exposes `aria-pressed` and a selected badge. The page
 * host scrolls vertically so the taller editor (toolbar, scrollable stage with
 * its legend and scroll hint, edges, run panel) stays reachable inside the app
 * shell. On load the canvas auto-selects the route-requested workflow, else the
 * last workflow remembered in local storage, else the first saved workflow.
 *
 * Every visual class comes from {@link harnessWorkflowCanvasTheme}; the host
 * palette follows {@link NgxMediaService} through `enableDarkMode`. The
 * `workflow-*` data-testids are the verification contract.
 * @class HarnessWorkflowCanvas
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workflow-canvas",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfHarnessApprovalQuestionComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
    NgStyle,
    HarnessBlockPalette,
    HarnessBlockInspector,
  ],
  templateUrl: "./harness-workflow-canvas.component.html",
  styleUrl: "./harness-workflow-canvas.component.scss",
})
// catalog-registered component id is HarnessWorkflowCanvas
export class HarnessWorkflowCanvas
  implements IDecafComponent, OnInit, OnDestroy
{
  /** Theme slots of the workflow canvas. */
  readonly theme: IHarnessWorkflowCanvasTheme = harnessWorkflowCanvasTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-workflow-canvas-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
  }

  private readonly api = inject(HarnessUiApi);
  /** The shared approval question flow for a wide workflow run. */
  protected readonly approval = inject(DcfHarnessApprovalService).owner();
  private readonly updates = inject(HARNESS_PAGE_UPDATES);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router, { optional: true });
  private readonly translate = inject(TranslateService, { optional: true });

  /** Whether workflows are being listed/saved. */
  readonly loading = signal(false);
  /** Latest load/mutation error message, when any. */
  readonly error = signal<string | undefined>(undefined);
  /** Latest success status message, when any. */
  readonly message = signal<string | undefined>(undefined);
  /** Workflow summaries shown as selectable chips. */
  readonly workflows = signal<WorkflowView[]>([]);
  /** Agent profiles offered to agent blocks in the inspector. */
  readonly agents = signal<AgentProfileView[]>([]);
  /** Currently selected workflow, when editing a persisted one. */
  readonly selected = signal<WorkflowView | undefined>(undefined);
  /** Editable workflow document (cloned from the selected workflow). */
  readonly doc = signal<WorkflowDocument>(defaultDocument());
  /** Workflow name draft. */
  readonly name = signal("Untitled workflow");
  /** Id of the stage node currently selected for the inspector. */
  readonly selectedNodeId = signal<string | undefined>(undefined);
  /** Block kind chosen in the toolbar dropdown for {@link addSelectedBlock}. */
  readonly addBlockKind = signal<BlockKind>("llm");
  /** Palette entries available for adding blocks. */
  readonly palette = BLOCK_PALETTE;
  /** Options of the add-block kind select, one per palette entry. */
  readonly addBlockOptions = computed<{ value: string; text: string }[]>(() =>
    this.palette.map((entry) => ({ value: entry.kind, text: entry.labelKey }))
  );
  /** Options of the select-node toolbar select: the empty entry plus every document node. */
  readonly nodeSelectOptions = computed<{ value: string; text: string }[]>(
    () => [
      { value: "", text: "harness.workflow.toolbar.noSelection" },
      ...this.doc().nodes.map((node) => ({
        value: node.id,
        text: `${node.label || node.kind} · ${node.id}`,
      })),
    ]
  );
  /** Options of the edge source select: the empty entry plus every document node id. */
  readonly edgeFromOptions = computed<{ value: string; text: string }[]>(() =>
    this.edgeNodeOptions("harness.workflow.edges.from")
  );
  /** Options of the edge target select: the empty entry plus every document node id. */
  readonly edgeToOptions = computed<{ value: string; text: string }[]>(() =>
    this.edgeNodeOptions("harness.workflow.edges.to")
  );
  /** Options of the edge branch select: always, `true`, or `false`. */
  readonly edgeBranchOptions: { value: string; text: string }[] = [
    { value: "", text: "harness.workflow.edges.always" },
    { value: "true", text: "true" },
    { value: "false", text: "false" },
  ];
  /** Latest validation result for the document. */
  readonly validation = signal<WorkflowValidationResponse | undefined>(
    undefined
  );
  /** Latest persisted run view for the open run. */
  readonly run = signal<WorkflowRunView | undefined>(undefined);
  /** Live run state folded from the SSE event stream. */
  readonly live = signal<WorkflowLiveRun | undefined>(undefined);
  /** Runs recorded for the selected workflow. */
  readonly runs = signal<WorkflowRunView[]>([]);
  /** Input passed to the next run. */
  readonly runInput = signal("");
  /** Whether a run is being started. */
  readonly starting = signal(false);
  /** Whether the open run is being cancelled. */
  readonly cancelling = signal(false);
  /** Whether the run is being followed through the updates entry. */
  readonly streaming = signal(false);
  /** Edge-form source node id. */
  readonly edgeFrom = signal("");
  /** Edge-form target node id. */
  readonly edgeTo = signal("");
  /** Edge-form branch condition: empty, `"true"`, or `"false"`. */
  readonly edgeBranch = signal<"" | "true" | "false">("");
  private readonly requestedId = signal<string | undefined>(undefined);
  private readonly nowTick = signal(Date.now());
  private stopLive: (() => void) | undefined;
  private ticker: ReturnType<typeof setInterval> | undefined;

  /** Deterministic/LLM block mix used by the header badge. */
  readonly mix = computed(() => deriveBlockMix(this.doc()));
  /** The stage node currently selected for the inspector, if any. */
  readonly selectedNode = computed(() =>
    this.doc().nodes.find((node) => node.id === this.selectedNodeId())
  );
  /** Laid-out stage view (positions, edges, tones, run status) for the canvas. */
  readonly stage = computed(() =>
    buildWorkflowStage(this.doc(), {
      selectedNodeId: this.selectedNodeId(),
      pendingNodeId: this.liveRun()?.pendingNodeId,
      blocks: this.blocks(),
      costByBlock: this.run()?.costByBlock,
    })
  );

  /** Header counts: node total, human gates, and the per-run budget cap. */
  readonly meta = computed(() => {
    const nodes = this.doc().nodes;
    return {
      nodes: nodes.length,
      gates: nodes.filter((node) => node.kind === "human").length,
      cap: this.capValue(),
    };
  });

  /**
   * @description Derive the per-run budget cap label from the document.
   * @summary Prefers a declared `cap`/`perRunCap`/`budgetCap` variable, then
   * sums per-node `config.cap` values; returns an empty string when no cap is
   * declared.
   * @return {string} a `$0.00`-formatted cap, or `""`.
   * @method
   */
  private capValue(): string {
    const asNumber = (value: unknown): number | undefined => {
      if (typeof value === "number" && Number.isFinite(value)) return value;
      if (typeof value === "string") {
        const parsed = Number(value.replace(/[^0-9.]/g, ""));
        return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
      }
      return undefined;
    };
    const variables = this.doc().variables ?? {};
    const declared =
      asNumber(variables["cap"]) ??
      asNumber(variables["perRunCap"]) ??
      asNumber(variables["budgetCap"]);
    if (declared !== undefined) return `$${declared.toFixed(2)}`;
    const summed = this.doc().nodes.reduce(
      (total, node) => total + (asNumber((node.config ?? {})["cap"]) ?? 0),
      0
    );
    return summed > 0 ? `$${summed.toFixed(2)}` : "";
  }

  /** Live run merged with the persisted run view, when both exist. */
  readonly liveRun = computed(() => {
    const live = this.live();
    const view = this.run();
    if (live && view) return mergeWorkflowRunView(live, view);
    return live;
  });
  /** Per-block run results from the live run, when any. */
  readonly blocks = computed(() => this.liveRun()?.blocks ?? []);
  /** Log entries from the live run, when any. */
  readonly logEntries = computed(() => this.liveRun()?.logs ?? []);
  /** Effective run status (live, then persisted, then `"pending"`). */
  readonly status = computed(
    () => this.liveRun()?.status ?? this.run()?.status ?? "pending"
  );
  /** Whether the open run is still running or pending. */
  readonly isActive = computed(() => {
    if (!this.liveRun()) return false;
    const status = this.status();
    return status === "running" || status === "pending";
  });
  /** Whether the open run can be cancelled. */
  readonly canCancel = computed(() => {
    if (!this.liveRun()) return false;
    const status = this.status();
    return (
      status === "running" ||
      status === "pending" ||
      status === "awaiting_human"
    );
  });
  /** Elapsed run time in milliseconds, or `undefined` before a start time. */
  readonly elapsedMs = computed(() => {
    const live = this.liveRun();
    if (!live?.startedAt) return undefined;
    const end = live.finishedAt ?? this.nowTick();
    return Math.max(0, end - live.startedAt);
  });

  /**
   * @description Read the optional `workflowId` route param and load the
   * workflow list and agent profiles.
   * @return {void}
   * @method
   */
  ngOnInit(): void {
    this.requestedId.set(
      this.route?.snapshot?.paramMap?.get("workflowId") ?? undefined
    );
    this.loadWorkflows();
    this.loadAgents();
    this.route?.paramMap?.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const workflowId = params.get("workflowId") ?? undefined;
      if (!workflowId || workflowId === this.selected()?.id) return;
      this.requestedId.set(workflowId);
      this.loadWorkflows();
    });
  }

  /**
   * @description Stop the live run stream and elapsed-time ticker.
   * @return {void}
   * @method
   */
  ngOnDestroy(): void {
    this.stopStream();
    this.approval.release();
  }

  /**
   * @description Load workflow summaries and auto-select the workflow to edit.
   * @summary Prefers the route-requested workflow id, then the last workflow id
   * remembered in local storage, then the first saved workflow. Leaves the
   * current selection untouched when it already matches the target.
   * @return {void}
   * @method
   */
  private loadWorkflows(): void {
    this.loading.set(true);
    this.api
      .workflows()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          this.workflows.set(rows);
          this.loading.set(false);
          const requested = this.requestedId();
          const lastUsed = requested ? undefined : this.readLastWorkflowId();
          const target = requested
            ? rows.find((entry) => entry.id === requested)
            : ((lastUsed
                ? rows.find((entry) => entry.id === lastUsed)
                : undefined) ?? rows[0]);
          if (requested && !target) {
            this.resetEditor();
            this.error.set(
              this.translate?.instant("harness.workflow.error.notFound") ??
                "harness.workflow.error.notFound"
            );
            return;
          }
          if (target && this.selected()?.id !== target.id) this.select(target);
        },
        error: (error: unknown) => {
          this.error.set(harnessErrorMessage(error));
          this.loading.set(false);
        },
      });
  }

  /**
   * @description Load agent profiles, falling back to an empty list on error.
   * @return {void}
   * @method
   */
  private loadAgents(): void {
    this.api
      .agents()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => this.agents.set(rows),
        error: () => this.agents.set([]),
      });
  }

  /**
   * @description Select a workflow for editing.
   * @summary Stops any live stream, remembers the workflow id as the last used
   * one, clones the workflow document, resets the editor/run state, and loads
   * the workflow's runs.
   * @param {WorkflowView} workflow - the workflow to edit.
   * @return {void}
   * @method
   */
  select(workflow: WorkflowView): void {
    this.stopStream();
    this.requestedId.set(workflow.id);
    this.rememberWorkflow(workflow.id);
    this.selected.set(workflow);
    this.doc.set(clone(workflow.document));
    this.name.set(workflow.name);
    this.selectedNodeId.set(undefined);
    this.validation.set(undefined);
    this.run.set(undefined);
    this.live.set(undefined);
    this.runs.set([]);
    this.starting.set(false);
    this.cancelling.set(false);
    this.error.set(undefined);
    this.message.set(undefined);
    this.loadRuns(workflow.id);
  }

  /**
   * @description Select a workflow from the list and put its id in the address.
   * @param {WorkflowView} workflow - the workflow chosen.
   * @return {void}
   * @method
   */
  choose(workflow: WorkflowView): void {
    this.select(workflow);
    this.openAddress(workflow.id);
  }

  /**
   * @description Put a workflow id in the address, replacing the current entry.
   * @summary Does nothing when the snapshot already names that id.
   * @param {string | undefined} id - the workflow id.
   * @return {void}
   * @method
   */
  private openAddress(id: string | undefined): void {
    if (!id) return;
    const current = this.route?.snapshot?.paramMap?.get("workflowId") ?? undefined;
    if (current === id) return;
    void this.router?.navigate(["/studio/workflows", id], { replaceUrl: true });
  }

  /**
   * @description Read the remembered workflow id from local storage.
   * @summary Returns `undefined` in non-browser environments, when storage is
   * unavailable, or when no id was stored.
   * @return {string | undefined} the stored workflow id, if any.
   * @method
   */
  private readLastWorkflowId(): string | undefined {
    try {
      if (typeof window === "undefined" || !window.localStorage)
        return undefined;
      return window.localStorage.getItem(LAST_WORKFLOW_KEY) ?? undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * @description Persist the last selected workflow id to local storage.
   * @summary Silently ignores missing storage or storage errors so selection
   * still succeeds in restricted browsing contexts.
   * @param {string} id - the workflow id to remember.
   * @return {void}
   * @method
   */
  private rememberWorkflow(id: string): void {
    try {
      if (typeof window === "undefined" || !window.localStorage) return;
      window.localStorage.setItem(LAST_WORKFLOW_KEY, id);
    } catch {
      return;
    }
  }

  /**
   * @description Load the recorded runs for a workflow.
   * @param {string} id - the workflow id.
   * @return {void}
   * @method
   */
  private loadRuns(id: string): void {
    this.api
      .workflowRuns(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => this.runs.set(rows ?? []),
        error: () => this.runs.set([]),
      });
  }

  /**
   * @description Reload the run list for the selected workflow.
   * @return {void}
   * @method
   */
  reloadRuns(): void {
    const workflow = this.selected();
    if (workflow) this.loadRuns(workflow.id);
  }

  /**
   * @description Open a recorded run and follow it through the updates entry.
   * @summary The read at the first `changed()` replays its durable event log;
   * a run that already reached a final status stops the follow after that read.
   * @param {string} runId - the run id to open.
   * @return {void}
   * @method
   */
  openRun(runId: string): void {
    this.error.set(undefined);
    this.stopStream();
    this.api
      .workflowRun(runId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (run) => {
          this.run.set(run);
          this.live.set(liveRunFromView(run));
          this.beginLive(run.id);
        },
        error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
      });
  }

  /**
   * @description Format a timestamp for the run detail.
   * @param {number} value - the epoch-millisecond timestamp.
   * @return {string} a medium date + short time string, or `"—"` when invalid.
   * @method
   */
  formatTime(value: number): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  }

  /**
   * @description Format a duration as `s`, `m s`, or `h m`.
   * @param {number} ms - the duration in milliseconds.
   * @return {string} the compact human-readable duration.
   * @method
   */
  formatDuration(ms: number): string {
    const totalSeconds = Math.max(0, Math.round(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    if (minutes >= 60) {
      const hours = Math.floor(minutes / 60);
      return `${hours}h ${minutes % 60}m`;
    }
    if (minutes > 0) return `${minutes}m ${seconds}s`;
    return `${seconds}s`;
  }

  /**
   * @description Duration between two timestamps, using the live tick while a
   * run is active.
   * @param {number} [startedAt] - the start timestamp; `undefined` yields undefined.
   * @param {number} [endedAt] - the end timestamp, when finished.
   * @return {string | undefined} the formatted duration, or `undefined` without a start.
   * @method
   */
  durationOf(startedAt?: number, endedAt?: number): string | undefined {
    if (!startedAt) return undefined;
    const end = endedAt ?? (this.isActive() ? this.nowTick() : startedAt);
    return this.formatDuration(Math.max(0, end - startedAt));
  }

  /**
   * @description Total tokens (input + output) attributed to a block.
   * @param {string} nodeId - the block node id.
   * @return {number} the summed token count, or `0` when no cost is recorded.
   * @method
   */
  blockTokens(nodeId: string): number {
    const cost =
      this.run()?.results?.find((result) => result.nodeId === nodeId)?.cost ??
      this.run()?.costByBlock?.[nodeId];
    return (cost?.inputTokens ?? 0) + (cost?.outputTokens ?? 0);
  }

  /**
   * @description Formatted cost label (`"<total> <currency>"`) for a block.
   * @param {string} nodeId - the block node id.
   * @return {string} the formatted cost, defaulting to `0 USD`.
   * @method
   */
  blockCost(nodeId: string): string {
    const view = this.run();
    const result = view?.results?.find((entry) => entry.nodeId === nodeId);
    const cost = result?.cost ?? view?.costByBlock?.[nodeId];
    const currency = cost?.currency ?? view?.currency ?? "USD";
    return `${cost?.totalCost ?? 0} ${currency}`;
  }

  /**
   * @description Reset the editor to a fresh, unsaved default document.
   * @summary Stops any live stream and clears the selection, validation, run,
   * and error state.
   * @return {void}
   * @method
   */
  newWorkflow(): void {
    this.requestedId.set(undefined);
    this.resetEditor();
    this.error.set(undefined);
  }

  /** Clears the editor back to an empty document with no workflow chosen. */
  private resetEditor(): void {
    this.stopStream();
    this.selected.set(undefined);
    this.doc.set(defaultDocument());
    this.name.set("Untitled workflow");
    this.selectedNodeId.set(undefined);
    this.validation.set(undefined);
    this.run.set(undefined);
    this.live.set(undefined);
    this.runs.set([]);
    this.starting.set(false);
    this.cancelling.set(false);
  }

  /**
   * @description Append a new block of the given kind and select it.
   * @summary A `trigger` block also becomes the document entry when none is set.
   * @param {BlockKind} kind - the palette block kind to add.
   * @return {void}
   * @method
   */
  addBlock(kind: BlockKind): void {
    const block = newBlock(kind);
    this.doc.update((document) => ({
      ...document,
      nodes: [...document.nodes, block],
      ...(kind === "trigger" && !document.entry ? { entry: block.id } : {}),
    }));
    this.selectedNodeId.set(block.id);
  }

  /**
   * @description Build a uid-derived control id.
   * @param {string} key - stable suffix naming the control.
   * @return {string} the unique control id.
   */
  fieldId(key: string): string {
    return `${this.uid()}-${key}`;
  }

  /**
   * @description Read a string value from a library field event detail or bare value.
   * @param {unknown} value - the event detail (`{ value }`) or bare value.
   * @return {string} the normalized string value.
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
   * @description Record the block kind chosen in the toolbar dropdown.
   * @summary Ignores values that do not match a palette entry.
   * @param {unknown} value - the library select event detail (`{ value }`) or bare value.
   * @return {void}
   */
  setAddBlockKind(value: unknown): void {
    const raw = this.valueOf(value);
    const match = this.palette.find((entry) => entry.kind === raw);
    if (match) this.addBlockKind.set(match.kind);
  }

  /**
   * @description Record the branch chosen in the edge form.
   * @summary Any value other than `"true"` or `"false"` resets the branch to always.
   * @param {unknown} value - the library select event detail (`{ value }`) or bare value.
   * @return {void}
   */
  setEdgeBranch(value: unknown): void {
    const raw = this.valueOf(value);
    this.edgeBranch.set(raw === "true" || raw === "false" ? raw : "");
  }

  /**
   * @description Build the node options of an edge-form select.
   * @param {string} placeholder - translation key of the empty placeholder option.
   * @return {Array<{ value: string; text: string }>} the empty option plus one per node id.
   */
  private edgeNodeOptions(
    placeholder: string
  ): { value: string; text: string }[] {
    return [
      { value: "", text: placeholder },
      ...this.doc().nodes.map((node) => ({ value: node.id, text: node.id })),
    ];
  }

  /**
   * @description Add a block of the kind chosen in the toolbar dropdown.
   * @return {void}
   * @method
   */
  addSelectedBlock(): void {
    this.addBlock(this.addBlockKind());
  }

  /**
   * @description Select a stage node from the toolbar dropdown.
   * @param {string} id - the node id, or an empty string to clear the selection.
   * @return {void}
   * @method
   */
  selectNodeById(id: string): void {
    this.selectedNodeId.set(id || undefined);
  }

  /**
   * @description Merge a partial patch into the block with the given id.
   * @param {object} event - the target id and patch (`{ id, patch }`).
   * @return {void}
   * @method
   */
  patchBlock(event: { id: string; patch: Partial<WorkflowBlock> }): void {
    this.doc.update((document) => ({
      ...document,
      nodes: document.nodes.map((node) =>
        node.id === event.id ? { ...node, ...event.patch } : node
      ),
    }));
  }

  /**
   * @description Remove a block and every edge that referenced it.
   * @param {string} id - the block node id.
   * @return {void}
   * @method
   */
  removeBlock(id: string): void {
    this.doc.update((document) => ({
      ...document,
      nodes: document.nodes.filter((node) => node.id !== id),
      edges: document.edges.filter(
        (edge) => edge.from !== id && edge.to !== id
      ),
    }));
    if (this.selectedNodeId() === id) this.selectedNodeId.set(undefined);
  }

  /**
   * @description Append an edge from the edge-form values and reset the form.
   * @summary No-op unless both source and target are chosen; an empty branch
   * omits the branch condition.
   * @return {void}
   * @method
   */
  addEdge(): void {
    const from = this.edgeFrom();
    const to = this.edgeTo();
    if (!from || !to) return;
    const branch = this.edgeBranch();
    this.doc.update((document) => ({
      ...document,
      edges: [...document.edges, { from, to, ...(branch ? { branch } : {}) }],
    }));
    this.edgeFrom.set("");
    this.edgeTo.set("");
    this.edgeBranch.set("");
  }

  /**
   * @description Remove the edge at a list position.
   * @param {number} index - the position in the document edge array.
   * @return {void}
   * @method
   */
  removeEdge(index: number): void {
    this.doc.update((document) => ({
      ...document,
      edges: document.edges.filter((_edge, position) => position !== index),
    }));
  }

  /**
   * @description Save the name and document, creating a workflow when none is
   * selected, then reload the list.
   * @return {void}
   * @method
   */
  save(): void {
    this.error.set(undefined);
    this.message.set(undefined);
    const body = { name: this.name(), document: this.doc() };
    const created = !this.selected();
    const request = this.selected()
      ? this.api.updateWorkflow(this.selected()!.id, body)
      : this.api.createWorkflow(body);
    this.loading.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (workflow) => {
        this.loading.set(false);
        this.select(workflow);
        if (created) this.openAddress(workflow.id);
        this.message.set("Saved");
        this.loadWorkflows();
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.error.set(harnessErrorMessage(error));
      },
    });
  }

  /**
   * @description Validate the current document and store the result.
   * @return {void}
   * @method
   */
  validate(): void {
    this.error.set(undefined);
    this.api
      .validateWorkflowDocument(this.doc())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => this.validation.set(result),
        error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
      });
  }

  /**
   * @description Publish the selected workflow, then reload it and the list.
   * @summary No-op when no workflow is selected; the success message includes
   * the published revision and the short content hash.
   * @return {void}
   * @method
   */
  publish(): void {
    const workflow = this.selected();
    if (!workflow) return;
    this.error.set(undefined);
    this.api
      .publishWorkflow(workflow.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (version) => {
          this.loadWorkflows();
          this.api
            .workflow(workflow.id)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: (fresh) => {
                this.select(fresh);
                this.message.set(
                  `Published v${version.revision} (${version.contentHash.slice(0, 8)})`
                );
              },
            });
        },
        error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
      });
  }

  /**
   * @description Start a new run for the selected workflow.
   * @summary Clears prior run state, starts the run without waiting, then opens
   * the live stream while the run is not terminal.
   * @return {void}
   * @method
   */
  runWorkflow(): void {
    const workflow = this.selected();
    if (!workflow) return;
    this.error.set(undefined);
    this.message.set(undefined);
    this.stopStream();
    this.run.set(undefined);
    this.live.set(undefined);
    this.starting.set(true);
    const body = { input: this.runInput(), wait: false };
    const approval = this.approval.headers();
    const request =
      approval.pin || approval.token
        ? this.api.runWorkflow(workflow.id, body, approval)
        : this.api.runWorkflow(workflow.id, body);
    request
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (run) => {
          this.starting.set(false);
          this.run.set(run);
          this.live.set(liveRunFromView(run));
          this.loadRuns(run.workflowId ?? workflow.id);
          if (!isWorkflowRunTerminal(run.status)) this.beginLive(run.id);
        },
        error: (error: unknown) => {
          this.starting.set(false);
          this.error.set(harnessErrorMessage(error));
          void this.approval.request(
            error,
            () => firstValueFrom(this.api.approvalAccess()),
            () => this.runWorkflow()
          );
        },
      });
  }

  /**
   * @description Cancel the open run and reconcile its persisted state.
   * @summary No-op without a run id or while a cancel is already in flight.
   * @return {void}
   * @method
   */
  cancelRun(): void {
    const runId = this.liveRun()?.runId ?? this.run()?.id;
    if (!runId || this.cancelling()) return;
    this.error.set(undefined);
    this.cancelling.set(true);
    this.api
      .cancelWorkflowRun(runId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.cancelling.set(false);
          this.live.update((live) =>
            live
              ? {
                  ...live,
                  status: result.status,
                  finishedAt: live.finishedAt ?? Date.now(),
                }
              : live
          );
          this.reconcileRun(runId);
        },
        error: (error: unknown) => {
          this.cancelling.set(false);
          this.error.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Resume a run parked at a human gate with the chosen decision.
   * @summary Reopens the live stream before submitting the decision and merges
   * the returned run view.
   * @param {string} decision - the gate option to resume with.
   * @return {void}
   * @method
   */
  resume(decision: string): void {
    const runId = this.liveRun()?.runId ?? this.run()?.id;
    if (!runId) return;
    const workflowId =
      this.run()?.workflowId ?? this.liveRun()?.workflowId ?? "";
    this.error.set(undefined);
    this.beginLive(runId);
    this.api
      .resumeWorkflowRun(runId, decision)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (next) => {
          this.run.set(next);
          this.live.update((live) =>
            live ? mergeWorkflowRunView(live, next) : liveRunFromView(next)
          );
          this.loadRuns(next.workflowId ?? workflowId);
        },
        error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
      });
  }

  /**
   * @description Follow a run through the updates entry.
   * @summary At each `changed()` reads `GET /workflows/runs/:id/events?after=<lastSeq>`, then
   * applies the events that waited while the read was owed; `applyWorkflowRunEvent` ignores what
   * it already has. A failed read keeps what arrives waiting and tries again; a refusal shows its
   * reason and ends the follow. It stops at a final status; a run at a gate goes on. Starts the
   * elapsed-time ticker and routes each event through {@link onRunEvent}.
   * @param {string} runId - the run id to follow.
   * @return {void}
   * @method
   */
  private beginLive(runId: string): void {
    this.stopStream();
    this.streaming.set(true);
    this.startTicking();
    let closed = false;
    let reading = false;
    let again = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retryDelay: number = UPDATES_LIMITS.retryMinMs;
    let waiting: WorkflowRunEvent[] = [];
    let stopObserving: () => void = () => undefined;

    const close = (): void => {
      if (closed) return;
      closed = true;
      if (retryTimer !== undefined) {
        clearTimeout(retryTimer);
        retryTimer = undefined;
      }
      waiting = [];
      stopObserving();
    };
    this.stopLive = close;

    const apply = (event: WorkflowRunEvent): void => {
      if (closed) return;
      this.onRunEvent(event);
    };

    const finishIfTerminal = (): void => {
      if (closed) return;
      if (this.live() && isWorkflowRunTerminal(this.live()!.status)) {
        this.streaming.set(false);
        close();
      }
    };

    const isTerminal = (): boolean => {
      const status = this.live()?.status ?? this.run()?.status;
      return status !== undefined && isWorkflowRunTerminal(status);
    };

    const runRead = async (): Promise<void> => {
      reading = true;
      while (!closed) {
        again = false;
        let events: WorkflowRunEvent[];
        try {
          events = await firstValueFrom(
            this.api.workflowRunEvents(runId, this.live()?.lastSeq ?? -1)
          );
        } catch (error: unknown) {
          if (closed) return;
          this.error.set(harnessErrorMessage(error));
          if (isRefusedRead(error)) {
            this.streaming.set(false);
            reading = false;
            close();
            return;
          }
          // The read is still owed: the events that arrive meanwhile wait for the retry.
          retryTimer = setTimeout(() => {
            retryTimer = undefined;
            if (!closed) void runRead();
          }, retryDelay);
          retryDelay = Math.min(UPDATES_LIMITS.retryMaxMs, retryDelay * 2);
          return;
        }
        if (closed) return;
        this.error.set(undefined);
        for (const event of events ?? []) {
          apply(event);
          if (closed) return;
        }
        const pending = waiting;
        waiting = [];
        for (const event of pending) {
          apply(event);
          if (closed) return;
        }
        retryDelay = UPDATES_LIMITS.retryMinMs;
        if (isTerminal()) {
          this.streaming.set(false);
          reading = false;
          close();
          return;
        }
        if (!again) {
          reading = false;
          return;
        }
      }
    };

    const requestRead = (): void => {
      if (closed) return;
      if (reading) {
        again = true;
        return;
      }
      if (retryTimer !== undefined) {
        clearTimeout(retryTimer);
        retryTimer = undefined;
      }
      void runRead();
    };

    stopObserving = this.updates.observe(WORKFLOW_RUN_UPDATES, runId, (piece) => {
      if (closed) return;
      if (piece === undefined) {
        requestRead();
        return;
      }
      const event = piece as WorkflowRunEvent;
      if (reading) {
        waiting.push(event);
        return;
      }
      apply(event);
      finishIfTerminal();
    });
    // The entry is silent about a refused item: the first read by its own route tells a refusal.
    requestRead();
  }

  /**
   * @description Fold one streamed run event into the live state.
   * @summary Ignores events for a different run; on a terminal status it stops
   * the ticker, closes streaming, and reconciles against the persisted view.
   * @param {WorkflowRunEvent} event - the streamed event.
   * @return {void}
   * @method
   */
  private onRunEvent(event: WorkflowRunEvent): void {
    const current = this.live();
    if (!current || current.runId !== event.runId) return;
    const next = applyWorkflowRunEvent(current, event);
    this.live.set(next);
    if (isWorkflowRunTerminal(next.status)) {
      this.stopTicking();
      this.streaming.set(false);
      this.reconcileRun(event.runId);
    }
  }

  /**
   * @description Re-read the persisted run and merge it into the live state.
   * @summary Stops the ticker and streaming when the reconciled run is terminal.
   * @param {string} runId - the run id to reconcile.
   * @return {void}
   * @method
   */
  private reconcileRun(runId: string): void {
    this.api
      .workflowRun(runId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => {
          this.run.set(view);
          this.live.update((live) =>
            live ? mergeWorkflowRunView(live, view) : liveRunFromView(view)
          );
          this.loadRuns(view.workflowId);
          if (isWorkflowRunTerminal(view.status)) {
            this.streaming.set(false);
            this.stopTicking();
          }
        },
        error: () => undefined,
      });
  }

  /**
   * @description Start the 1s elapsed-time ticker used by active runs.
   * @summary Refreshes the tick immediately and only installs an interval once;
   * respects environments without `setInterval`.
   * @return {void}
   * @method
   */
  private startTicking(): void {
    this.nowTick.set(Date.now());
    if (this.ticker !== undefined) return;
    if (typeof setInterval !== "function") return;
    this.ticker = setInterval(() => this.nowTick.set(Date.now()), 1000);
  }

  /**
   * @description Clear the elapsed-time ticker, if running.
   * @return {void}
   * @method
   */
  private stopTicking(): void {
    if (this.ticker !== undefined) {
      clearInterval(this.ticker);
      this.ticker = undefined;
    }
  }

  /**
   * @description End the follow of the open run and stop the ticker.
   * @return {void}
   * @method
   */
  private stopStream(): void {
    this.stopLive?.();
    this.stopLive = undefined;
    this.streaming.set(false);
    this.stopTicking();
  }
}

/**
 * @description Deep-clone a workflow document through JSON serialization.
 * @summary Keeps the edited document isolated from the persisted workflow view
 * so inspector and toolbar edits do not mutate the selected row in place.
 * @param {WorkflowDocument} document - the document to clone.
 * @return {WorkflowDocument} an independent copy.
 * @function clone
 * @category Harness UI
 * @memberOf module:harness-ui/workflow/harness-workflow-canvas
 */
function clone(document: WorkflowDocument): WorkflowDocument {
  return JSON.parse(JSON.stringify(document)) as WorkflowDocument;
}
