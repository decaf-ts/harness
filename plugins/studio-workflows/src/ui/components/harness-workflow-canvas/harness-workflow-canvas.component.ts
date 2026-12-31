/**
 * @module harness-ui/workflow/harness-workflow-canvas/harness-workflow-canvas.component
 * @description Workflow editor page (`ngx-decaf-harness-workflow-canvas`).
 * @summary Loads workflows, agent profiles, workflow triggers and published
 * versions, edits a `WorkflowDocument` through the `+ node` menu, the
 * inspector and the edge controls, and drives
 * validate/save/publish/run/resume against the workflow API. The page is three
 * columns (left list, triggers and runs; centre canvas; right inspector): the
 * left side holds the name filter, the workflow chips with their trigger kind
 * and the paged run list; the bar over the canvas holds the meta line, the
 * runs waiting for the person and the add-block menu; the header holds the
 * versions menu and the actions. The block palette lives under
 * `plugins/studio-workflows/src/ui/undrawn` and no screen draws it. Renders
 * through the external template and the `harnessWorkflowCanvasTheme` slots of
 * `theme.ts`; every visual class comes from the theme, the host palette follows
 * {@link NgxMediaService}, and the component implements `IDecafComponent` and
 * carries `@Dynamic()`.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  OnDestroy,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { NgStyle } from "@angular/common";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import {
  AngularEngineKeys,
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { firstValueFrom, forkJoin } from "rxjs";
import {
  UPDATES_LIMITS,
  WORKFLOWS_UPDATES,
  WORKFLOW_RUN_UPDATES,
  hasAnswerForm,
  isApprovedGateDecision,
} from "@decaf-ts/harness/shared";
import { DcfHarnessApprovalService, harnessErrorMessage, isPluginActive, isRefusedRead } from "@decaf-ts/harness-core/ui/common";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { HARNESS_PAGE_UPDATES } from "@decaf-ts/harness-core/ui/common";
import {
  HarnessUiApi,
  type BoardColumnView,
  type GraphLayout,
  type ProjectView,
  type WorkflowAverages,
  type WorkflowBlockAverage,
  type WorkflowBlockResult,
  type WorkflowGateView,
  type WorkflowRunPage,
  type WorkflowTriggerOverview,
  type WorkflowTriggerView,
  type WorkflowValidationResponse,
  type WorkflowVersionView,
} from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessMenuComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  RunGraphMini,
  type IHarnessMenuItem,
} from "@decaf-ts/harness-core/ui";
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
import { HARNESS_WORKFLOW_CONFIRM } from "./confirm";
import {
  compactCount,
  defaultDocument,
  deriveBlockMix,
  formatMoneyAmount,
  initialsOfName,
  newBlock,
  relativeTimeOf,
  triggerSentence as triggerSentenceOf,
} from "../block-mix";
import {
  applyWorkflowRunEvent,
  isWorkflowRunTerminal,
  liveRunFromView,
  mergeWorkflowRunView,
  type WorkflowLiveRun,
} from "../workflow-live-run";
import {
  buildWorkflowStage,
  fitZoom,
  miniMappingOf,
  miniOf,
  stepZoom,
  ZOOM_STEPS,
} from "../workflow-stage";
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

/** Id of the `+ node` menu row that adds an agent block that makes cards. */
const CARDS_MENU_ID = "agent-cards";

/**
 * @description Workflow editor page (`ngx-decaf-harness-workflow-canvas`).
 * @summary Loads workflows, agent profiles, triggers and versions, edits a
 * {@link WorkflowDocument} through the `+ node` menu, the inspector and the
 * edge controls, and drives validate/save/publish/run/resume against the
 * workflow API. Derives the live {@link BlockMix} for the header badge.
 *
 * The page is three columns on `md` and up (left side with the filter, the
 * workflow chips and the paged runs; centre canvas with the bar; right
 * inspector), stacked below `md`. The bar over the canvas holds the meta line,
 * the held button (runs waiting for the person; a click opens the oldest) and
 * the `+ node` menu over `BLOCK_PALETTE`. The block palette lives under
 * `undrawn/` and is not drawn here. The runs and versions are read through
 * `workflowRunsPage` and `workflowVersions`; the triggers at start and on each
 * `WORKFLOWS_UPDATES` (`all`). The selected stage node exposes `aria-pressed`
 * and a selected badge. The page host scrolls vertically so the taller editor
 * (bar, scrollable stage with its legend and scroll hint, edges, run panel)
 * stays reachable inside the app shell. On load the canvas auto-selects the
 * route-requested workflow, else the last workflow remembered in local
 * storage, else the first saved workflow.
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
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfHarnessApprovalQuestionComponent,
    DcfHarnessMenuComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
    NgStyle,
    HarnessBlockInspector,
    RunGraphMini,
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
    const bumpLanguage = (): void =>
      this.langVersion.update((value) => value + 1);
    for (const event of [
      this.translate?.onLangChange,
      this.translate?.onDefaultLangChange,
      this.translate?.onTranslationChange,
    ]) {
      event
        ?.pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(bumpLanguage);
    }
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
    effect(() => {
      const node = this.selectedNode();
      const workflow = this.selected();
      if (!node || node.kind !== "trigger" || !workflow) return;
      const key = `${workflow.id}:${workflow.projectId ?? ""}`;
      if (this.loadedListsKey === key) return;
      untracked(() => this.loadTriggerLists(workflow.projectId, key));
    });
  }

  private readonly api = inject(HarnessUiApi);
  /** The shared approval question flow for a wide workflow run. */
  protected readonly approval = inject(DcfHarnessApprovalService).owner();
  private readonly updates = inject(HARNESS_PAGE_UPDATES);
  private readonly confirm = inject(HARNESS_WORKFLOW_CONFIRM);
  private readonly injector = inject(EnvironmentInjector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly stageScroll = viewChild<ElementRef<HTMLElement>>("stageScroll");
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
  /** Projects the workflow can run commands in, read once at start. */
  readonly projects = signal<ProjectView[]>([]);
  /** Project draft of the workflow; empty means none. */
  readonly projectId = signal("");
  /** Currently selected workflow, when editing a persisted one. */
  readonly selected = signal<WorkflowView | undefined>(undefined);
  /** Published versions of the selected workflow, newest first. */
  readonly sortedVersions = computed(() =>
    [...this.versions()].sort((left, right) => right.revision - left.revision)
  );
  /** Newest published version, used to tell a saved draft from the published one. */
  readonly latestVersion = computed(() => this.sortedVersions()[0]);
  /** Whether the draft document differs from the newest published version. */
  readonly draftOver = computed(() => {
    const latest = this.latestVersion();
    return !!latest && JSON.stringify(this.doc()) !== JSON.stringify(latest.document);
  });
  /** Whether the name, document or project differs from the saved workflow row. */
  readonly draftUnsaved = computed(() => {
    const workflow = this.selected();
    if (!workflow) return false;
    return (
      this.name() !== workflow.name ||
      this.projectId() !== (workflow.projectId ?? "") ||
      JSON.stringify(this.doc()) !== JSON.stringify(workflow.document)
    );
  });
  /** Options of the project select: "No project", every project, and the present one when the list lacks it. */
  readonly projectOptions = computed<{ value: string; text: string }[]>(() => {
    const options = [{ value: "", text: "harness.workflow.field.noProject" }];
    for (const project of this.projects()) {
      options.push({ value: project.id, text: project.name });
    }
    const current = this.projectId();
    if (current && !options.some((option) => option.value === current)) {
      options.push({
        value: current,
        text: this.projectNameOf(current) || current,
      });
    }
    return options;
  });
  /** Name of the project of the workflow, when known. */
  readonly selectedProjectName = computed(() => this.projectNameOf(this.projectId()));
  /** Translation key of the versions button text. */
  readonly versionsKey = computed(() => {
    const workflow = this.selected();
    if (!workflow?.publishedRevision) return "harness.workflow.versions.never";
    return this.draftOver()
      ? "harness.workflow.versions.draft"
      : "harness.workflow.versions.published";
  });
  /** Interpolation values of the versions button text. */
  readonly versionsParams = computed(() => ({
    n: String(this.selected()?.publishedRevision ?? 0),
  }));
  /** Bumped when the active language or the translation catalogue changes. */
  private readonly langVersion = signal(0);
  /** Rows of the versions menu: newest first, the published revision checked. */
  readonly versionItems = computed<readonly IHarnessMenuItem[]>(() => {
    this.langVersion();
    const present = this.selected()?.publishedRevision;
    return this.sortedVersions().map((version) => ({
      id: String(version.revision),
      literal: true,
      label:
        this.translate?.instant("harness.workflow.versions.row", {
          n: version.revision,
          date: this.formatTime(version.createdAt),
        }) ?? `v${version.revision}`,
      checked: version.revision === present,
    }));
  });
  /** Workflows left after the list filter. */
  readonly filteredWorkflows = computed(() => {
    const query = this.listFilter().trim().toLowerCase();
    const rows = this.workflows();
    return query
      ? rows.filter((workflow) => workflow.name.toLowerCase().includes(query))
      : rows;
  });
  /** Whether there is no workflow yet and the canvas shows the empty state instead. */
  readonly noWorkflows = computed(
    () =>
      !this.loading() &&
      !this.error() &&
      !this.workflows().length &&
      !this.selected() &&
      !this.creating()
  );
  /** Number of runs that wait for the person. */
  readonly heldCount = computed(() => this.waitingRuns().length);
  /** Oldest run waiting for the person. */
  readonly heldRun = computed(() =>
    [...this.waitingRuns()].sort((left, right) => left.since - right.since)[0]
  );
  /** Editable workflow document (cloned from the selected workflow). */
  readonly doc = signal<WorkflowDocument>(defaultDocument());
  /** Workflow name draft. */
  readonly name = signal("Untitled workflow");
  /** Id of the stage node currently selected for the inspector. */
  readonly selectedNodeId = signal<string | undefined>(undefined);
  /** Palette entries available for adding blocks. */
  readonly palette = BLOCK_PALETTE;
  /** Menu rows of the `+ node` button: one per palette entry, in palette order, and the cards row after `agent`. */
  readonly blockMenuItems: readonly IHarnessMenuItem[] = this.palette.flatMap((entry) =>
    entry.kind === "agent"
      ? [
          { id: entry.kind, label: entry.labelKey },
          { id: CARDS_MENU_ID, label: "harness.workflow.toolbar.addCards" },
        ]
      : [{ id: entry.kind, label: entry.labelKey }]
  );
  /** Whether the board plugin is on, so the buttons of the cards a block made are drawn. */
  readonly boardActive = computed(() => isPluginActive("board"));
  /** Whether the `+ node` menu is open. */
  readonly addMenuOpen = signal(false);
  /** Published versions of the selected workflow, as loaded. */
  readonly versions = signal<WorkflowVersionView[]>([]);
  /** Whether the versions menu is open. */
  readonly versionsMenuOpen = signal(false);
  /** Triggers of the workflows, as read from `workflowTriggers()`. */
  readonly triggers = signal<WorkflowTriggerView[]>([]);
  /** Trigger of the selected workflow, as read from `workflowTrigger(id)`. */
  readonly triggerView = signal<WorkflowTriggerView | undefined>(undefined);
  /** Whether a change of the trigger is on its way. */
  readonly savingTrigger = signal(false);
  /** Board columns of the workflow's project, read when the trigger block is chosen. */
  readonly boardColumns = signal<readonly BoardColumnView[]>([]);
  /** Board sources of the workflow's project, read when the trigger block is chosen. */
  readonly boardSources = signal<readonly { id: string; title: string }[]>([]);
  /** Whether the columns and sources lists could not be read. */
  readonly listsFailed = signal(false);
  private loadedListsKey: string | undefined;
  /** Usual cost, tokens and price of each block, when read. */
  readonly averages = signal<WorkflowAverages | undefined>(undefined);
  /** Zoom factor applied to the stage drawing. */
  readonly zoom = signal(1);
  /** Size of the scroll box of the stage. */
  private readonly stageBox = signal({ width: 0, height: 0 });
  /** Scroll position of the box, in box pixels. */
  private readonly stageScrollState = signal({ left: 0, top: 0 });
  private resizeObserver: ResizeObserver | undefined;
  /** Runs that wait for the person, oldest first as the server sends them. */
  readonly waitingRuns = signal<WorkflowTriggerOverview["waitingRuns"]>([]);
  /** Total number of runs of the selected workflow, for "Show more". */
  readonly runsTotal = signal(0);
  /** Text of the workflow list filter. */
  readonly listFilter = signal("");
  /** Whether the editor shows a new workflow not saved yet. */
  readonly creating = signal(false);
  private readonly runsPage = signal(1);
  private destroyed = false;
  private stopWorkflows: (() => void) | undefined;
  /** Options of the edge source select: the empty entry plus every document node id. */
  readonly edgeFromOptions = computed<{ value: string; text: string }[]>(() =>
    this.edgeNodeOptions("harness.workflow.edges.from")
  );
  /** Options of the edge target select: the empty entry plus every document node id. */
  readonly edgeToOptions = computed<{ value: string; text: string }[]>(() =>
    this.edgeNodeOptions("harness.workflow.edges.to")
  );
  /** Options of the edge branch select: always, `true`, `false` or `failed`. */
  readonly edgeBranchOptions: { value: string; text: string }[] = [
    { value: "", text: "harness.workflow.edges.always" },
    { value: "true", text: "true" },
    { value: "false", text: "false" },
    { value: "failed", text: "harness.workflow.edges.failed" },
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
  /** Whether a pause was asked for the open run and its block has not ended. */
  readonly pausing = signal(false);
  /** Whether the run is being followed through the updates entry. */
  readonly streaming = signal(false);
  /** Edge-form source node id. */
  readonly edgeFrom = signal("");
  /** Edge-form target node id. */
  readonly edgeTo = signal("");
  /** Edge-form branch condition: empty, `"true"`, `"false"` or `"failed"`. */
  readonly edgeBranch = signal<"" | "true" | "false" | "failed">("");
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
  /** Usual cost, tokens and price of the selected block, when known. */
  readonly selectedAverage = computed<WorkflowBlockAverage | undefined>(() => {
    const id = this.selectedNodeId();
    return id ? this.averages()?.[id] : undefined;
  });
  /** Number of validation problems of the selected block. */
  readonly selectedProblems = computed(() => {
    const id = this.selectedNodeId();
    if (!id) return 0;
    return (this.validation()?.issues ?? []).filter((issue) => issue.nodeId === id).length;
  });
  /** Agents that the list filter keeps. */
  readonly filteredAgents = computed(() => {
    const query = this.listFilter().trim().toLowerCase();
    const rows = this.agents();
    if (!query) return rows;
    return rows.filter((agent) =>
      [agent.name, agent.description ?? "", agent.role ?? ""].some((text) =>
        text.toLowerCase().includes(query)
      )
    );
  });
  /** Agents shown in the left column: at most five. */
  readonly shownAgents = computed(() => this.filteredAgents().slice(0, 5));
  /** Whether there are more agents than the five shown. */
  readonly moreAgents = computed(() => this.filteredAgents().length > 5);
  /** Badge of the newest run, when the list has one. */
  readonly lastRunBadge = computed(() => {
    const newest = this.runs()[0];
    if (!newest) return undefined;
    if (newest.status === "succeeded") {
      return { color: "success" as const, key: "harness.workflow.lastRun.succeeded", params: {} };
    }
    if (newest.status === "failed") {
      return { color: "error" as const, key: "harness.workflow.lastRun.failed", params: {} };
    }
    return {
      color: "light" as const,
      key: "harness.workflow.lastRun.other",
      params: { state: newest.status },
    };
  });
  /** Text of how long ago the workflow was saved. */
  readonly savedAgoText = computed(() => {
    const workflow = this.selected();
    this.langVersion();
    this.nowTick();
    if (!workflow?.updatedAt) return "";
    return this.translate?.instant("harness.workflow.savedAgo", {
      time: relativeTimeOf(workflow.updatedAt, this.nowTick()),
    }) ?? "";
  });
  /** Drawing of the small map, absent for a single block. */
  readonly miniDrawing = computed<GraphLayout | null>(() => {
    const stage = this.stage();
    return stage.nodes.length > 1 ? miniOf(stage) : null;
  });
  /** Whether the small map is drawn: the stage at 100% does not fit the box. */
  readonly miniVisible = computed(() => {
    const drawing = this.miniDrawing();
    const box = this.stageBox();
    const stage = this.stage();
    return (
      !!drawing &&
      box.width > 0 &&
      box.height > 0 &&
      (stage.width > box.width || stage.height > box.height)
    );
  });
  /** Rectangle of the drawing that the scroll box shows. */
  readonly miniFrame = computed(() => {
    const drawing = this.miniDrawing();
    const stage = this.stage();
    const box = this.stageBox();
    const zoom = this.zoom() || 1;
    if (!drawing || !box.width || !box.height) return null;
    const scroll = this.stageScrollState();
    const mapping = miniMappingOf(stage);
    const round = (value: number): number => Math.round(value * 100) / 100;
    const x = mapping.offsetX + (scroll.left / zoom) * mapping.scale;
    const y = mapping.offsetY + (scroll.top / zoom) * mapping.scale;
    const width = (box.width / zoom) * mapping.scale;
    const height = (box.height / zoom) * mapping.scale;
    const left = Math.max(0, Math.min(drawing.width, x));
    const top = Math.max(0, Math.min(drawing.height, y));
    return {
      x: round(left),
      y: round(top),
      width: round(Math.max(0, Math.min(drawing.width - left, width))),
      height: round(Math.max(0, Math.min(drawing.height - top, height))),
    };
  });
  /** Whether the zoom can go closer. */
  readonly canZoomIn = computed(() => this.zoom() < ZOOM_STEPS[ZOOM_STEPS.length - 1]);
  /** Whether the zoom can go farther. */
  readonly canZoomOut = computed(() => this.zoom() > ZOOM_STEPS[0]);
  /** Percentage shown on the zoom reset button. */
  readonly zoomLabel = computed(() => `${Math.round(this.zoom() * 100)}%`);
  /** Result of the selected block in the open run, when one is open. */
  readonly selectedBlockResult = computed<WorkflowBlockResult | undefined>(() => {
    const id = this.selectedNodeId();
    if (!id) return undefined;
    const live = this.liveRun()?.blocks?.find((block) => block.nodeId === id);
    if (live) {
      return {
        nodeId: id,
        kind: (live.kind ?? this.selectedNode()?.kind ?? "command") as BlockKind,
        status: live.status as WorkflowBlockResult["status"],
        ...(live.output ? { output: live.output } : {}),
        ...(live.error ? { error: live.error } : {}),
      };
    }
    return this.run()?.results?.find((result) => result.nodeId === id);
  });
  /** Problem the server validation found in the answer form of the selected block, when one exists. */
  readonly selectedFormProblem = computed<string | undefined>(() => {
    const id = this.selectedNodeId();
    if (!id) return undefined;
    const issue = (this.validation()?.issues ?? []).find(
      (entry) => entry.code === "answer.form" && entry.nodeId === id
    );
    return issue?.message;
  });
  /** Trigger of the selected workflow when it does not start by hand; absent hides the switch. */
  readonly triggerSwitch = computed(() => {
    const view = this.triggerView();
    if (!view || view.workflowId !== this.selected()?.id) return undefined;
    return view.trigger.kind === "manual" ? undefined : view;
  });
  /** Whether the trigger switch can be moved: the workflow has a published version and no save is in flight. */
  readonly canToggleTrigger = computed(
    () => !!this.selected()?.publishedRevision && !this.savingTrigger()
  );
  /** Whether the workflow has a published version. */
  readonly hasPublished = computed(
    () => this.selected()?.publishedRevision !== undefined
  );
  /** Laid-out stage view (positions, edges, tones, run status) for the canvas. */
  readonly stage = computed(() =>
    buildWorkflowStage(this.doc(), {
      selectedNodeId: this.selectedNodeId(),
      pendingNodeId: this.liveRun()?.pendingNodeId,
      pendingNodeIds: this.liveRun()?.pendingNodeIds,
      blocks: this.blocks(),
      costByBlock: this.run()?.costByBlock,
    })
  );

  /** Header counts: node total, human gates, and the per-run budget cap. */
  readonly meta = computed(() => {
    const nodes = this.doc().nodes;
    const cap = this.capUsdOf(this.doc());
    return {
      nodes: nodes.length,
      gates: nodes.filter((node) => node.kind === "human").length,
      cap: cap === undefined ? "" : `$${cap.toFixed(2)}`,
    };
  });

  /** Value of the run cap field: the document cap, else the older declared one. */
  readonly capField = computed(() => {
    const cap = this.capUsdOf(this.doc());
    return cap === undefined ? "" : String(cap);
  });

  /** Label of the block the failed edge of the selected node leads to, when it has one. */
  readonly selectedFailureTarget = computed<string | undefined>(() => {
    const node = this.selectedNode();
    if (!node) return undefined;
    const edge = this.doc().edges.find(
      (entry) => entry.from === node.id && entry.branch === "failed"
    );
    if (!edge) return undefined;
    const target = this.doc().nodes.find((entry) => entry.id === edge.to);
    return target?.label || edge.to;
  });

  /**
   * @description Read the run cap of a document, including the older ways it was declared.
   * @summary Prefers `capUsd`; a document without it falls back to the
   * `cap`/`perRunCap`/`budgetCap` variables or the sum of the block caps, so
   * its value shows in the field and Save writes it.
   * @param {WorkflowDocument} document - the document to read.
   * @return {number | undefined} the run cap, when one is declared.
   */
  private capUsdOf(document: WorkflowDocument): number | undefined {
    if (typeof document.capUsd === "number" && Number.isFinite(document.capUsd)) {
      return document.capUsd;
    }
    const asNumber = (value: unknown): number | undefined => {
      if (typeof value === "number" && Number.isFinite(value)) return value;
      if (typeof value === "string") {
        const parsed = Number(value.replace(/[$,\s]/g, ""));
        return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
      }
      return undefined;
    };
    const variables = document.variables ?? {};
    const declared =
      asNumber(variables["cap"]) ??
      asNumber(variables["perRunCap"]) ??
      asNumber(variables["budgetCap"]);
    if (declared !== undefined) return declared;
    const summed = document.nodes.reduce(
      (total, node) => total + (asNumber((node.config ?? {})["cap"]) ?? 0),
      0
    );
    return summed > 0 ? summed : undefined;
  }

  /**
   * @description Write the run cap of the document from the number field.
   * @param {unknown} value - the number field event detail or bare value.
   * @return {void}
   */
  setCapUsd(value: unknown): void {
    const raw = this.valueOf(value).trim();
    this.doc.update((document) => {
      if (!raw.length) {
        const next = { ...document };
        delete next.capUsd;
        return next;
      }
      const parsed = Number(raw.replace(/[$,\s]/g, ""));
      if (!Number.isFinite(parsed)) return document;
      return { ...document, capUsd: parsed };
    });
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
  /** Whether the open run can be paused before its next block. */
  readonly canPause = computed(() => {
    if (!this.liveRun()) return false;
    const status = this.status();
    return status === "running" || status === "pending";
  });
  /** Whether the open run is paused and can go on. */
  readonly canGoOn = computed(
    () => !!this.liveRun() && this.status() === "paused"
  );
  /** Whether the open run can be cancelled. */
  readonly canCancel = computed(() => {
    if (!this.liveRun()) return false;
    const status = this.status();
    return (
      status === "running" ||
      status === "pending" ||
      status === "awaiting_human" ||
      status === "paused"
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
    this.loadProjects();
    this.loadTriggers();
    this.observeStageBox();
    this.stopWorkflows = this.updates.observe(WORKFLOWS_UPDATES, "all", () =>
      this.refreshFromUpdates()
    );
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
    this.destroyed = true;
    this.stopWorkflows?.();
    this.stopStream();
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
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
   * @description Load the projects the workflow can run commands in
   * @summary A failure leaves an empty list; the project of the open workflow
   * still shows in the select.
   * @return {void}
   * @method
   */
  private loadProjects(): void {
    this.api
      .projects()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => this.projects.set(rows ?? []),
        error: () => this.projects.set([]),
      });
  }

  /**
   * @description Read the usual cost, tokens and price of the selected workflow's blocks.
   * @summary A failed read hides that part of the page and changes nothing else.
   * @param {string} id - the workflow id.
   * @return {void}
   * @method
   */
  private loadAverages(id: string): void {
    this.api
      .workflowAverages(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (averages) => {
          if (this.selected()?.id === id) this.averages.set(averages ?? {});
        },
        error: () => {
          if (this.selected()?.id === id) this.averages.set(undefined);
        },
      });
  }

  /** Name of a project by id, or an empty string when the list lacks it. */
  private projectNameOf(id: string | undefined): string {
    if (!id) return "";
    return this.projects().find((project) => project.id === id)?.name ?? "";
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
    this.creating.set(false);
    this.doc.set(clone(workflow.document));
    this.name.set(workflow.name);
    this.projectId.set(workflow.projectId ?? "");
    this.selectedNodeId.set(undefined);
    this.validation.set(undefined);
    this.run.set(undefined);
    this.live.set(undefined);
    this.versions.set([]);
    this.versionsMenuOpen.set(false);
    this.addMenuOpen.set(false);
    this.runs.set([]);
    this.runsTotal.set(0);
    this.runsPage.set(1);
    this.starting.set(false);
    this.cancelling.set(false);
    this.pausing.set(false);
    this.savingTrigger.set(false);
    this.triggerView.set(undefined);
    this.loadedListsKey = undefined;
    this.boardColumns.set([]);
    this.boardSources.set([]);
    this.listsFailed.set(false);
    this.averages.set(undefined);
    this.error.set(undefined);
    this.message.set(undefined);
    this.startView();
    this.loadRuns(workflow.id);
    this.loadVersions(workflow.id);
    this.loadTrigger(workflow.id);
    this.loadAverages(workflow.id);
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
      .workflowRunsPage(id, 1)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          if (this.selected()?.id !== id) return;
          this.runsPage.set(1);
          this.runs.set(page?.runs ?? []);
          this.runsTotal.set(page?.total ?? 0);
        },
        error: () => {
          if (this.selected()?.id !== id) return;
          this.runs.set([]);
          this.runsTotal.set(0);
        },
      });
  }

  /**
   * @description Read the first page of the selected workflow's runs again and
   * join it by id with the pages already loaded.
   * @param {string} id - the workflow id.
   * @return {void}
   * @method
   */
  private refreshFirstRunsPage(id: string): void {
    this.api
      .workflowRunsPage(id, 1)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          if (this.selected()?.id !== id) return;
          const first = page?.runs ?? [];
          this.runs.set(mergeRuns(first, this.runs()));
          this.runsTotal.set(page?.total ?? 0);
          if (first.some((run) => isWorkflowRunTerminal(run.status))) this.loadAverages(id);
        },
        error: () => undefined,
      });
  }

  /**
   * @description Load the next page of runs and join it by id after the ones shown.
   * @return {void}
   * @method
   */
  loadMoreRuns(): void {
    const workflow = this.selected();
    if (!workflow) return;
    const next = this.runsPage() + 1;
    this.api
      .workflowRunsPage(workflow.id, next)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page: WorkflowRunPage) => {
          if (this.selected()?.id !== workflow.id) return;
          this.runsPage.set(next);
          this.runs.set(mergeRuns(this.runs(), page?.runs ?? []));
          this.runsTotal.set(page?.total ?? 0);
        },
        error: () => undefined,
      });
  }

  /**
   * @description Load the published versions of a workflow.
   * @param {string} id - the workflow id.
   * @return {void}
   * @method
   */
  private loadVersions(id: string): void {
    this.api
      .workflowVersions(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          if (this.selected()?.id === id) this.versions.set(rows ?? []);
        },
        error: () => {
          if (this.selected()?.id === id) this.versions.set([]);
        },
      });
  }

  /**
   * @description Read the triggers of the workflows and the runs that wait for
   * the person, keeping what was shown on failure.
   * @return {void}
   * @method
   */
  private loadTriggers(): void {
    this.api
      .workflowTriggers()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => {
          this.triggers.set(overview?.triggers ?? []);
          this.waitingRuns.set(overview?.waitingRuns ?? []);
        },
        error: () => undefined,
      });
  }

  /**
   * @description Read the trigger of one workflow, with its state, next time and note.
   * @param {string} id - the workflow id.
   * @return {void}
   * @method
   */
  private loadTrigger(id: string): void {
    this.api
      .workflowTrigger(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => {
          if (this.selected()?.id === id) this.triggerView.set(view);
        },
        error: (error: unknown) => {
          if (this.selected()?.id === id) this.error.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Read the board columns and sources of the workflow's project for the trigger editor.
   * @summary A failure of either list leaves both empty and marks `listsFailed`.
   * @param {string | undefined} projectId - the project of the workflow, when it has one.
   * @param {string} key - the workflow and project the lists are loaded for.
   * @return {void}
   * @method
   */
  private loadTriggerLists(projectId: string | undefined, key: string): void {
    this.loadedListsKey = key;
    this.listsFailed.set(false);
    this.boardColumns.set([]);
    this.boardSources.set([]);
    forkJoin([
      this.api.boardColumns(projectId),
      this.api.boardSourceSettings(projectId),
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ([columns, sources]) => {
          if (this.loadedListsKey !== key) return;
          this.boardColumns.set(
            (columns ?? []).map((column) => ({
              id: column.id,
              title: column.title,
              status: column.status,
              statuses: [column.status],
              origin: column.origin,
              total: 0,
              tasks: [],
              ...(column.revision !== undefined
                ? { revision: column.revision }
                : {}),
            }))
          );
          this.boardSources.set(
            (sources ?? []).map((source) => ({
              id: source.sourceId,
              title: source.title,
            }))
          );
        },
        error: () => {
          if (this.loadedListsKey !== key) return;
          this.loadedListsKey = undefined;
          this.listsFailed.set(true);
          this.boardColumns.set([]);
          this.boardSources.set([]);
        },
      });
  }

  /**
   * @description Refresh what an update of the workflows item can change: the
   * triggers, the waiting runs, the selected trigger and the first page of the selected workflow's runs.
   * @return {void}
   * @method
   */
  private refreshFromUpdates(): void {
    this.loadTriggers();
    const workflow = this.selected();
    if (workflow) {
      this.refreshFirstRunsPage(workflow.id);
      this.loadTrigger(workflow.id);
    }
  }

  /**
   * @description Read the workflow list, the agents and the triggers again
   * after a failure.
   * @return {void}
   * @method
   */
  retry(): void {
    this.error.set(undefined);
    this.loadWorkflows();
    this.loadAgents();
    this.loadProjects();
    this.loadTriggers();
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
    this.pausing.set(false);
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
   * @description Open the oldest run waiting for the person at its gate.
   * @summary Chooses its workflow (and puts it in the address) when another one
   * is selected, then opens the run.
   * @return {void}
   * @method
   */
  openHeldRun(): void {
    const waiting = this.heldRun();
    if (!waiting) return;
    const workflow = this.workflows().find(
      (entry) => entry.id === waiting.workflowId
    );
    if (workflow && this.selected()?.id !== workflow.id) this.choose(workflow);
    this.openRun(waiting.runId);
  }

  /**
   * @description Restore the version of a row of the versions menu, asking
   * first when the draft would be lost.
   * @param {IHarnessMenuItem} item - the chosen menu row; its id is the revision.
   * @return {void}
   * @method
   */
  restoreFromMenu(item: IHarnessMenuItem): void {
    const revision = Number(item.id);
    if (!Number.isFinite(revision)) return;
    void this.restoreVersion(revision);
  }

  /**
   * @description Bring a published revision back as the draft.
   * @summary Asks with `HARNESS_WORKFLOW_CONFIRM` when the draft is not saved or
   * differs from the last published version, restores the version and reads the
   * workflow again; the status line says which version is the draft now.
   * @param {number} revision - the published revision to restore.
   * @return {Promise<void>}
   * @method
   */
  async restoreVersion(revision: number): Promise<void> {
    const workflow = this.selected();
    if (!workflow) return;
    if (this.draftUnsaved() || this.draftOver()) {
      const accepted = await this.confirm(
        this.translate as TranslateService,
        this.injector,
        revision
      );
      if (!accepted || this.destroyed) return;
    }
    this.error.set(undefined);
    this.message.set(undefined);
    this.api
      .restoreWorkflowVersion(workflow.id, revision)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.api
            .workflow(workflow.id)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: (fresh) => {
                this.select(fresh);
                this.message.set(
                  this.translate?.instant("harness.workflow.versions.restored", {
                    n: revision,
                  }) ?? `harness.workflow.versions.restored`
                );
              },
              error: (error: unknown) =>
                this.error.set(harnessErrorMessage(error)),
            });
        },
        error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
      });
  }

  /**
   * @description Trigger kind of a workflow for its list chip.
   * @param {string} workflowId - the workflow id.
   * @return {string} `manual`, `schedule`, `task`, `ticket` or `github`.
   * @method
   */
  triggerKind(workflowId: string): string {
    return (
      this.triggers().find((entry) => entry.workflowId === workflowId)?.trigger
        ?.kind ?? "manual"
    );
  }

  /**
   * @description Text of what started a run: its `cause.text`, or the
   * translated `cause.<kind>`.
   * @param {WorkflowRunView} run - the run row.
   * @return {string} the cause label.
   * @method
   */
  causeLabel(run: WorkflowRunView): string {
    if (run.cause?.text) return run.cause.text;
    const key = `harness.workflow.cause.${run.cause?.kind ?? "person"}`;
    return this.translate?.instant(key) ?? key;
  }

  /**
   * @description Format a timestamp as the short time of day of a run row.
   * @param {number} value - the epoch-millisecond timestamp.
   * @return {string} a short time string, or `"—"` when invalid.
   * @method
   */
  formatClock(value: number): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(
      date
    );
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
    this.creating.set(true);
    this.error.set(undefined);
  }

  /** Clears the editor back to an empty document with no workflow chosen. */
  private resetEditor(): void {
    this.stopStream();
    this.selected.set(undefined);
    this.doc.set(defaultDocument());
    this.name.set("Untitled workflow");
    this.projectId.set("");
    this.selectedNodeId.set(undefined);
    this.validation.set(undefined);
    this.run.set(undefined);
    this.live.set(undefined);
    this.versions.set([]);
    this.versionsMenuOpen.set(false);
    this.addMenuOpen.set(false);
    this.runs.set([]);
    this.runsTotal.set(0);
    this.runsPage.set(1);
    this.creating.set(false);
    this.starting.set(false);
    this.cancelling.set(false);
    this.pausing.set(false);
    this.savingTrigger.set(false);
    this.triggerView.set(undefined);
    this.loadedListsKey = undefined;
    this.boardColumns.set([]);
    this.boardSources.set([]);
    this.listsFailed.set(false);
    this.averages.set(undefined);
    this.startView();
  }

  /**
   * @description Append a new block of the given kind and select it.
   * @summary A `trigger` block also becomes the document entry when none is set.
   * @param {BlockKind} kind - the palette block kind to add.
   * @param {object} [options] - label and config the new block starts with.
   * @return {void}
   * @method
   */
  addBlock(
    kind: BlockKind,
    options: { label?: string; config?: Record<string, unknown> } = {}
  ): void {
    const seed = newBlock(kind);
    const block: WorkflowBlock = {
      ...seed,
      ...(options.label ? { label: options.label } : {}),
      ...(options.config ? { config: options.config } : {}),
    };
    this.doc.update((document) => ({
      ...document,
      nodes: [...document.nodes, block],
      ...(kind === "trigger" && !document.entry ? { entry: block.id } : {}),
    }));
    this.selectedNodeId.set(block.id);
    this.revealNode(block.id);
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
   * @description Record the branch chosen in the edge form.
   * @summary Any value other than `"true"` or `"false"` resets the branch to always.
   * @param {unknown} value - the library select event detail (`{ value }`) or bare value.
   * @return {void}
   */
  setEdgeBranch(value: unknown): void {
    const raw = this.valueOf(value);
    this.edgeBranch.set(
      raw === "true" || raw === "false" || raw === "failed" ? raw : ""
    );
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
   * @description Add the block kind of a row of the `+ node` menu.
   * @summary Ignores ids that do not match a palette entry.
   * @param {IHarnessMenuItem} item - the chosen menu row.
   * @return {void}
   * @method
   */
  addBlockFromMenu(item: IHarnessMenuItem): void {
    if (item.id === CARDS_MENU_ID) {
      const label =
        this.translate?.instant("harness.workflow.toolbar.addCards") ??
        "harness.workflow.toolbar.addCards";
      this.addBlock("agent", { label, config: { makesCards: true } });
      return;
    }
    const match = this.palette.find((entry) => entry.kind === item.id);
    if (match) this.addBlock(match.kind);
  }

  /**
   * @description Open the board at one card a block made.
   * @param {string} id - id of the card.
   * @return {void}
   * @method
   */
  openCard(id: string): void {
    void this.router?.navigate(["/orchestration"], {
      queryParams: { task: id },
    });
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
    const currentDocument = this.doc();
    const cap = this.capUsdOf(currentDocument);
    const document =
      currentDocument.capUsd === undefined && cap !== undefined
        ? { ...currentDocument, capUsd: cap }
        : currentDocument;
    const body = {
      name: this.name(),
      document,
      projectId: this.projectId() || null,
    };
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
    this.pausing.set(false);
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
          if (isWorkflowRunTerminal(run.status)) {
            if ((run.workflowId ?? workflow.id) === this.selected()?.id) {
              this.loadAverages(run.workflowId ?? workflow.id);
            }
          } else {
            this.beginLive(run.id);
          }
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
   * @description Turn the trigger on or off from the switch of the bar.
   * @summary Sends the position chosen with the two limits of the trigger, through the
   * approval question on a `401`.
   * @param {unknown} event - the checkbox change detail.
   * @return {void}
   * @method
   */
  toggleTrigger(event: unknown): void {
    const view = this.triggerView();
    if (!view || !this.canToggleTrigger()) return;
    const on = this.valueOf(event) === "true";
    if (on === view.on) return;
    this.saveTrigger(on, view.atOnce, view.perHour);
  }

  /**
   * @description Save the two limits changed in the inspector, keeping the trigger position.
   * @param {{ atOnce: number; perHour: number }} limits - the limits to store.
   * @return {void}
   * @method
   */
  saveTriggerLimits(limits: { atOnce: number; perHour: number }): void {
    const view = this.triggerView();
    if (!view) return;
    this.saveTrigger(view.on, limits.atOnce, limits.perHour);
  }

  /**
   * @description Send the trigger position and limits through the approval flow of a run.
   * @summary A `401` opens the approval question and sends the same body again; any other failure
   * shows its text in the page alert.
   * @param {boolean} on - the new position.
   * @param {number} atOnce - most runs at the same time.
   * @param {number} perHour - most starts in one hour.
   * @return {void}
   * @method
   */
  private saveTrigger(on: boolean, atOnce: number, perHour: number): void {
    const workflow = this.selected();
    if (!workflow || this.savingTrigger()) return;
    this.error.set(undefined);
    this.message.set(undefined);
    this.savingTrigger.set(true);
    const body = { on, atOnce, perHour };
    const approval = this.approval.headers();
    const request =
      approval.pin || approval.token
        ? this.api.setWorkflowTrigger(workflow.id, body, approval)
        : this.api.setWorkflowTrigger(workflow.id, body);
    request
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => {
          this.savingTrigger.set(false);
          if (this.selected()?.id === workflow.id) this.triggerView.set(view);
          this.loadTriggers();
        },
        error: (error: unknown) => {
          this.savingTrigger.set(false);
          this.error.set(harnessErrorMessage(error));
          void this.approval.request(
            error,
            () => firstValueFrom(this.api.approvalAccess()),
            () => this.saveTrigger(on, atOnce, perHour)
          );
        },
      });
  }

  /**
   * @description Say in words when a block starts, for the trigger block of the stage.
   * @param {WorkflowBlock} block - the stage block.
   * @return {string} the translated sentence.
   * @method
   */
  nodeTriggerText(block: WorkflowBlock): string {
    this.langVersion();
    const sentence = triggerSentenceOf(block.trigger, {
      columns: this.boardColumns(),
      sources: this.boardSources(),
      listsFailed: this.listsFailed(),
    });
    return (
      this.translate?.instant(sentence.key, sentence.params) ?? sentence.key
    );
  }

  /**
   * @description Text of a run status: the translated `run.paused` for a paused
   * run, the status token otherwise.
   * @param {string} status - the run status.
   * @return {string} the text shown in the run head.
   * @method
   */
  statusText(status: string): string {
    if (status !== "paused") return status;
    this.langVersion();
    return this.translate?.instant("harness.workflow.run.paused") ?? "harness.workflow.run.paused";
  }

  /**
   * @description Whether a block has an answer form.
   * @param {WorkflowBlock} block - the block of the stage.
   * @return {boolean} `true` for an llm or agent block whose `config.schema` has text.
   * @method
   */
  hasForm(block: WorkflowBlock): boolean {
    return hasAnswerForm(block);
  }

  /**
   * @description Limit of output of a block written in short form for the stage.
   * @param {WorkflowBlock} block - the block of the stage.
   * @return {string} the limit as `2k` or its number, or `""` when the block has none.
   * @method
   */
  maxOutText(block: WorkflowBlock): string {
    const raw = (block.config ?? {})["maxOutputTokens"];
    if (raw === undefined || raw === null) return "";
    const parsed = Number(String(raw).replace(/[$,\s]/g, ""));
    if (!Number.isFinite(parsed) || parsed <= 0) return "";
    const whole = Math.trunc(parsed);
    if (whole >= 1000) {
      const compact = (whole / 1000).toFixed(1).replace(/\.0$/, "");
      return `${compact}k`;
    }
    return String(whole);
  }

  /**
   * @description Ask the open run to stop before its next block.
   * @summary No-op without a run id or while a pause was already asked. The
   * button stays disabled and shows `run.pausing` until the block at work ends;
   * a refusal shows its reason in the page alert.
   * @return {void}
   * @method
   */
  pauseRun(): void {
    const runId = this.liveRun()?.runId ?? this.run()?.id;
    if (!runId || this.pausing()) return;
    this.error.set(undefined);
    this.pausing.set(true);
    this.api
      .pauseWorkflowRun(runId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (next) => {
          this.run.set(next);
          this.live.update((live) =>
            live ? mergeWorkflowRunView(live, next) : liveRunFromView(next)
          );
          this.pausing.set(next.pausing === true);
        },
        error: (error: unknown) => {
          this.pausing.set(false);
          this.error.set(harnessErrorMessage(error));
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
    this.pausing.set(false);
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
   * @description Every gate that waits in the live run, in the order of the document
   * @summary Reads `pendingNodeIds`; a view with only `pendingNodeId` reads as
   * one gate. A paused run draws none: its buttons go on with `resume()` with
   * no decision, and the gates show again when it goes back to `awaiting_human`.
   * @param {WorkflowLiveRun} live - the live run shown in the detail.
   * @return {string[]} the ids of the gates that wait, empty while paused.
   * @method
   */
  pendingGateIds(live: WorkflowLiveRun | undefined): string[] {
    if (!live || live.status === "paused") return [];
    if (live.pendingNodeIds?.length) return live.pendingNodeIds;
    return live.pendingNodeId ? [live.pendingNodeId] : [];
  }

  /**
   * @description Label of a block of the open document, else its id
   * @param {string} nodeId - the block id.
   * @return {string} the label shown beside the gate.
   * @method
   */
  gateLabel(nodeId: string): string {
    const node = this.doc().nodes.find((entry) => entry.id === nodeId);
    return node?.label?.trim() || nodeId;
  }

  /**
   * @description Options of the gate a block waits at
   * @param {WorkflowLiveRun} live - the live run shown in the detail.
   * @param {string} nodeId - the gate block id.
   * @return {string[]} the options of that gate.
   * @method
   */
  gateOptions(live: WorkflowLiveRun, nodeId: string): string[] {
    const options =
      live.pendingOptionsByNode?.[nodeId] ??
      (live.pendingNodeId === nodeId ? live.pendingOptions : undefined);
    return options ?? [];
  }

  /**
   * @description Time and approvals of a waiting gate, when the run view gave them
   * @param {WorkflowLiveRun} live - the live run shown in the detail.
   * @param {string} nodeId - the gate block id.
   * @return {WorkflowGateView | undefined} the gate entry, or `undefined` when absent.
   * @method
   */
  gateView(
    live: WorkflowLiveRun,
    nodeId: string
  ): WorkflowGateView | undefined {
    return live.gates?.find((entry) => entry.nodeId === nodeId);
  }

  /**
   * @description Time left before a gate's due time
   * @summary Computed when the template reads it, at each run read and event;
   * there is no timer of its own.
   * @param {WorkflowGateView} gate - the waiting gate.
   * @return {string | undefined} the duration left, undefined without a due time.
   * @method
   */
  gateLeft(gate: WorkflowGateView): string | undefined {
    if (gate.due === undefined) return undefined;
    return this.formatDuration(Math.max(0, gate.due - Date.now()));
  }

  /**
   * @description Time passed since a late gate's due time
   * @param {WorkflowGateView} gate - the waiting gate.
   * @return {string | undefined} the duration late, undefined without a due time.
   * @method
   */
  gateLateFor(gate: WorkflowGateView): string | undefined {
    if (gate.due === undefined) return undefined;
    return this.formatDuration(Math.max(0, Date.now() - gate.due));
  }

  /**
   * @description Names of who already approved a gate, joined by commas
   * @param {WorkflowGateView} gate - the waiting gate.
   * @return {string} the names, empty when nobody approved.
   * @method
   */
  gateApprovalNames(gate: WorkflowGateView): string {
    return gate.approvals.map((entry) => entry.name).join(", ");
  }

  /**
   * @description Whether a gate option approves the gate
   * @summary Uses the same rule as the server over the options the run offers
   * for that gate: the option is one of them and its lowercase text is an
   * approval word.
   * @param {string[]} options - the options the run offers for the gate.
   * @param {string} option - the option label.
   * @return {boolean} true when choosing the option approves.
   * @method
   */
  gateApproves(options: string[], option: string): boolean {
    return isApprovedGateDecision(options, option);
  }

  /**
   * @description Hours a human gate waits before its due time, when set
   * @param {WorkflowBlock} node - the human block.
   * @return {string | undefined} the hours as text, undefined when absent or unreadable.
   * @method
   */
  gateDeadlineText(node: WorkflowBlock): string | undefined {
    const raw = node.config?.["deadlineHours"];
    const parsed =
      typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
    return Number.isFinite(parsed) && parsed > 0 ? String(parsed) : undefined;
  }

  /**
   * @description Approvals a human gate asks for, when more than one
   * @param {WorkflowBlock} node - the human block.
   * @return {number | undefined} the number of approvals, undefined when one or absent.
   * @method
   */
  gateApprovalsCount(node: WorkflowBlock): number | undefined {
    const raw = node.config?.["approvals"];
    const parsed =
      typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
    return Number.isInteger(parsed) && parsed >= 2 ? parsed : undefined;
  }

  /**
   * @description Resume a run parked at a human gate with the chosen decision,
   * or a paused run with no decision
   * @summary Reopens the live stream before submitting and merges the returned
   * run view. A gate answer carries the id of its gate, so each of several
   * waiting gates is answered on its own. A refused answer shows its reason
   * and reads the run again. A paused run goes on from its next block.
   * @param {string} [decision] - the gate option to resume with; absent for a paused run.
   * @param {string} [nodeId] - the gate the answer is for.
   * @return {void}
   * @method
   */
  resume(decision?: string, nodeId?: string): void {
    const runId = this.liveRun()?.runId ?? this.run()?.id;
    if (!runId) return;
    const workflowId =
      this.run()?.workflowId ?? this.liveRun()?.workflowId ?? "";
    this.error.set(undefined);
    this.pausing.set(false);
    this.beginLive(runId);
    const request =
      decision === undefined
        ? this.api.resumeWorkflowRun(runId)
        : nodeId === undefined
          ? this.api.resumeWorkflowRun(runId, decision)
          : this.api.resumeWorkflowRun(runId, decision, nodeId);
    request
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (next) => {
          this.run.set(next);
          this.live.update((live) =>
            live ? mergeWorkflowRunView(live, next) : liveRunFromView(next)
          );
          this.loadRuns(next.workflowId ?? workflowId);
          if (isWorkflowRunTerminal(next.status)) {
            const id = next.workflowId ?? workflowId;
            if (id === this.selected()?.id) this.loadAverages(id);
          }
        },
        error: (error: unknown) => {
          this.pausing.set(false);
          this.error.set(harnessErrorMessage(error));
          this.reconcileRun(runId);
        },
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
    let readFailed = false;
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
          readFailed = true;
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
        if (readFailed) {
          readFailed = false;
          this.error.set(undefined);
        }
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
            if (view.workflowId === this.selected()?.id) this.loadAverages(view.workflowId);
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
   * @description Watch the size of the stage scroll box.
   * @return {void}
   * @method
   */
  private observeStageBox(): void {
    if (typeof window === "undefined") return;
    afterNextRender(
      () => {
        const el = this.stageScroll()?.nativeElement;
        this.refreshBox();
        if (!el) return;
        if (typeof ResizeObserver !== "undefined") {
          this.resizeObserver?.disconnect();
          this.resizeObserver = new ResizeObserver(() => this.refreshBox());
          this.resizeObserver.observe(el);
        }
        const onResize = (): void => this.refreshBox();
        window.addEventListener("resize", onResize);
        this.destroyRef.onDestroy(() => window.removeEventListener("resize", onResize));
      },
      { injector: this.injector }
    );
  }

  /** Measure the scroll box, falling back to its bounding rectangle. */
  private boxOf(el: HTMLElement): { width: number; height: number } {
    const rect = el.getBoundingClientRect?.();
    return {
      width: el.clientWidth || Math.round(rect?.width ?? 0),
      height: el.clientHeight || Math.round(rect?.height ?? 0),
    };
  }

  /**
   * @description Read the size and the scroll position of the stage box again.
   * @return {void}
   * @method
   */
  refreshBox(): void {
    const el = this.stageScroll()?.nativeElement;
    if (!el) {
      this.stageBox.set({ width: 0, height: 0 });
      this.syncScroll();
      return;
    }
    const next = this.boxOf(el);
    const current = this.stageBox();
    if (current.width !== next.width || current.height !== next.height) {
      this.stageBox.set(next);
    }
    this.syncScroll();
  }

  /** Read the scroll position of the box into the signal the frame follows. */
  private syncScroll(): void {
    const el = this.stageScroll()?.nativeElement;
    const left = el?.scrollLeft ?? 0;
    const top = el?.scrollTop ?? 0;
    const current = this.stageScrollState();
    if (current.left !== left || current.top !== top) {
      this.stageScrollState.set({ left, top });
    }
  }

  /**
   * @description Follow the scroll event of the stage box.
   * @return {void}
   * @method
   */
  handleStageScroll(): void {
    this.refreshBox();
  }

  /** Place the canvas view when a workflow is opened: 100%, or fit when it does not fit. */
  private startView(): void {
    afterNextRender(
      () => {
        if (this.destroyed) return;
        const el = this.stageScroll()?.nativeElement;
        this.refreshBox();
        const stage = this.stage();
        const box = this.stageBox();
        const needsFit =
          box.width > 0 && box.height > 0 && (stage.width > box.width || stage.height > box.height);
        this.zoom.set(needsFit ? fitZoom(stage, box) : 1);
        if (el) {
          el.scrollLeft = 0;
          el.scrollTop = 0;
        }
        this.syncScroll();
      },
      { injector: this.injector }
    );
  }

  /**
   * @description Select a stage node and bring it into view when it is outside the box.
   * @param {string} id - the block id.
   * @return {void}
   * @method
   */
  chooseNode(id: string): void {
    this.selectedNodeId.set(id);
    this.revealNode(id);
  }

  /** Scroll the box so that the node is inside it, after the drawing updates. */
  private revealNode(id: string): void {
    afterNextRender(
      () => {
        if (this.destroyed) return;
        const el = this.stageScroll()?.nativeElement;
        if (!el) return;
        const node = this.stage().nodes.find((entry) => entry.node.id === id);
        if (!node) return;
        const box = this.boxOf(el);
        const zoom = this.zoom() || 1;
        if (box.width <= 0 || box.height <= 0) return;
        const left = node.x * zoom;
        const top = node.y * zoom;
        const right = (node.x + node.width) * zoom;
        const bottom = (node.y + node.height) * zoom;
        if (left < el.scrollLeft) el.scrollLeft = left;
        else if (right > el.scrollLeft + box.width) el.scrollLeft = right - box.width;
        if (top < el.scrollTop) el.scrollTop = top;
        else if (bottom > el.scrollTop + box.height) el.scrollTop = bottom - box.height;
        this.refreshBox();
        this.syncScroll();
      },
      { injector: this.injector }
    );
  }

  /**
   * @description Change the zoom, keeping the point in the middle of the box.
   * @param {number} next - the new zoom factor.
   * @param {boolean} keepCenter - whether the middle point stays in the middle.
   * @return {void}
   * @method
   */
  private applyZoom(next: number, keepCenter: boolean): void {
    if (next === this.zoom()) return;
    const el = this.stageScroll()?.nativeElement;
    const old = this.zoom() || 1;
    const box = el ? this.boxOf(el) : { width: 0, height: 0 };
    const centerX = keepCenter && el && box.width > 0 ? (el.scrollLeft + box.width / 2) / old : 0;
    const centerY = keepCenter && el && box.height > 0 ? (el.scrollTop + box.height / 2) / old : 0;
    this.zoom.set(next);
    afterNextRender(
      () => {
        if (this.destroyed) return;
        const node = this.stageScroll()?.nativeElement;
        if (!node) return;
        if (!keepCenter) {
          node.scrollLeft = 0;
          node.scrollTop = 0;
        } else if (box.width > 0 && box.height > 0) {
          node.scrollLeft = Math.max(0, centerX * next - box.width / 2);
          node.scrollTop = Math.max(0, centerY * next - box.height / 2);
        }
        this.refreshBox();
        this.syncScroll();
      },
      { injector: this.injector }
    );
  }

  /**
   * @description Zoom one step closer.
   * @return {void}
   * @method
   */
  zoomIn(): void {
    this.applyZoom(stepZoom(this.zoom(), "in"), true);
  }

  /**
   * @description Zoom one step farther.
   * @return {void}
   * @method
   */
  zoomOut(): void {
    this.applyZoom(stepZoom(this.zoom(), "out"), true);
  }

  /**
   * @description Bring the zoom back to 100%.
   * @return {void}
   * @method
   */
  resetZoom(): void {
    this.applyZoom(1, true);
  }

  /**
   * @description Fit the stage into the box and scroll to its start.
   * @return {void}
   * @method
   */
  fit(): void {
    const el = this.stageScroll()?.nativeElement;
    const box = el ? this.boxOf(el) : { width: 0, height: 0 };
    this.zoom.set(fitZoom(this.stage(), box));
    if (el) {
      el.scrollLeft = 0;
      el.scrollTop = 0;
    }
    this.refreshBox();
    this.syncScroll();
  }

  /**
   * @description Keyboard zoom and scroll of the stage box.
   * @summary `+`, `-` and `0` zoom; the arrows scroll. Combinations with Ctrl
   * or Cmd belong to the browser and are left alone.
   * @param {KeyboardEvent} event - the keydown event on the box.
   * @return {void}
   * @method
   */
  handleStageKey(event: KeyboardEvent): void {
    const el = this.stageScroll()?.nativeElement;
    if (!el || event.target !== el) return;
    if (event.ctrlKey || event.metaKey) return;
    const step = 48;
    switch (event.key) {
      case "+":
      case "=":
        event.preventDefault();
        this.zoomIn();
        return;
      case "-":
      case "_":
        event.preventDefault();
        this.zoomOut();
        return;
      case "0":
        event.preventDefault();
        this.fit();
        return;
      case "ArrowUp":
        event.preventDefault();
        el.scrollTop = Math.max(0, el.scrollTop - step);
        this.syncScroll();
        return;
      case "ArrowDown":
        event.preventDefault();
        el.scrollTop += step;
        this.syncScroll();
        return;
      case "ArrowLeft":
        event.preventDefault();
        el.scrollLeft = Math.max(0, el.scrollLeft - step);
        this.syncScroll();
        return;
      case "ArrowRight":
        event.preventDefault();
        el.scrollLeft += step;
        this.syncScroll();
        return;
      default:
        return;
    }
  }

  /**
   * @description Center the box on the point of the small map that was clicked or dragged.
   * @param {{ x: number; y: number }} point - the point in drawing measures.
   * @return {void}
   * @method
   */
  handleMiniPoint(point: { x: number; y: number }): void {
    const el = this.stageScroll()?.nativeElement;
    if (!el) return;
    const mapping = miniMappingOf(this.stage());
    if (!mapping.scale) return;
    const box = this.boxOf(el);
    const zoom = this.zoom() || 1;
    const x = (point.x - mapping.offsetX) / mapping.scale;
    const y = (point.y - mapping.offsetY) / mapping.scale;
    el.scrollLeft = Math.max(0, x * zoom - box.width / 2);
    el.scrollTop = Math.max(0, y * zoom - box.height / 2);
    this.refreshBox();
    this.syncScroll();
  }

  /**
   * @description Usual tokens of a block in short form, empty when unknown.
   * @param {string} nodeId - the block node id.
   * @return {string} the compact token count, or `""`.
   * @method
   */
  usualTokens(nodeId: string): string {
    const average = this.averages()?.[nodeId];
    return average && average.tokens > 0 ? compactCount(average.tokens) : "";
  }

  /**
   * @description Usual cost of a block in its currency, empty when unknown.
   * @param {string} nodeId - the block node id.
   * @return {string} the formatted cost, or `""`.
   * @method
   */
  usualCost(nodeId: string): string {
    const cost = this.averages()?.[nodeId]?.cost;
    return cost ? formatMoneyAmount(cost.amount, cost.currency) : "";
  }

  /**
   * @description Initials of an agent shown in the left column.
   * @param {AgentProfileView} agent - the agent.
   * @return {string} the initials.
   * @method
   */
  agentInitials(agent: AgentProfileView): string {
    return initialsOfName(agent.name);
  }

  /**
   * @description Open the agents settings page.
   * @return {void}
   * @method
   */
  openAgents(): void {
    void this.router?.navigate(["/settings/agents"]);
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
 * so inspector and canvas edits do not mutate the selected row in place.
 * @param {WorkflowDocument} document - the document to clone.
 * @return {WorkflowDocument} an independent copy.
 * @function clone
 * @category Harness UI
 * @memberOf module:harness-ui/workflow/harness-workflow-canvas
 */
function clone(document: WorkflowDocument): WorkflowDocument {
  return JSON.parse(JSON.stringify(document)) as WorkflowDocument;
}

/**
 * @description Join two run lists by id, keeping the order of the first.
 * @summary Rows of the second list whose id is already in the first are dropped.
 * @param {WorkflowRunView[]} first - rows that lead the result.
 * @param {WorkflowRunView[]} second - rows joined after, by id.
 * @return {WorkflowRunView[]} the joined rows.
 * @function mergeRuns
 * @category Harness UI
 * @memberOf module:harness-ui/workflow/harness-workflow-canvas
 */
function mergeRuns(
  first: WorkflowRunView[],
  second: WorkflowRunView[]
): WorkflowRunView[] {
  const seen = new Set(first.map((run) => run.id));
  return [...first, ...second.filter((run) => !seen.has(run.id))];
}
