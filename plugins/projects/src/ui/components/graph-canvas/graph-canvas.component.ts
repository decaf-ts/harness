/**
 * @module harness-ui/graph/graph-canvas/graph-canvas.component
 * @description Task-graph canvas (`ngx-decaf-harness-graph-canvas`).
 * @summary Renders the task DAG produced by {@link layoutGraph} as directed,
 * layered nodes and arrowed edges and drives its keyboard navigation. Renders
 * through the external template and the `harnessGraphCanvasTheme` slots of
 * `theme.ts`; every visual class comes from the theme, the host palette follows
 * {@link NgxMediaService}, and the component implements `IDecafComponent` and
 * carries `@Dynamic()`. The `graph-canvas*` data-testids and the
 * `data-graph-*` attributes are the verification contract.
 */
import { CommonModule, NgStyle } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { TranslateService } from "@ngx-translate/core";
import {
  AngularEngineKeys,
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessApprovalQuestionComponent } from "@decaf-ts/harness-core/ui";
import { HarnessUiApi, harnessErrorMessage } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessMenuComponent, type IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import {
  layoutGraph,
  subtreeOf,
  type GraphLayoutEdge,
  type GraphLayoutNode,
  type GraphSort,
} from "@decaf-ts/harness-core/ui";
import type {
  CostLine,
  CostProjection,
  CycleReport,
  TaskGraphNode,
  TaskGraphView,
  TaskStatus,
} from "@decaf-ts/harness-core/ui/common";
import { downloadGraph } from "../../helpers/export";
import { DcfHarnessProjectsOrchestrationGraphService } from "../../services/orchestration-graph.service";
import { DcfHarnessProjectsReplanComponent } from "../replan/replan.component";
import type { IHarnessGraphCanvasTheme } from "./theme";
import { harnessGraphCanvasTheme } from "./theme";

const MIN_ZOOM = 1;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.25;
const MAX_AUTO_SCALE = 1.5;
const MAX_SCALE = 3;
const VIEW_HEIGHT = 520;
const DRAG_THRESHOLD = 6;
const ENDED: ReadonlySet<TaskStatus> = new Set<TaskStatus>(["done", "cancelled"]);
const FILTERS = ["all", "blocked", "ready", "done"] as const;
type GraphFilter = (typeof FILTERS)[number];
const SORTS = ["order", "priority"] as const;

/**
 * @description Task-graph canvas (`ngx-decaf-harness-graph-canvas`).
 * @summary Renders the task DAG produced by {@link layoutGraph} as directed,
 * layered nodes and arrowed edges, validates it for cycles through
 * {@link HarnessUiApi}, and exposes keyboard navigation: arrow keys move focus
 * between nodes and layers, space picks a node, and arrow up/down reorders
 * within a layer. The canvas fills its declared viewport height, centers and
 * scales a small graph up to a capped fit, scrolls a large one, and never
 * shrinks node text below its legible floor. Node titles wrap to two lines with
 * the full title available on hover (`<title>`), keyboard focus, and the
 * accessible name. Accepts either a supplied `graph` input or loads one for a
 * `projectId`.
 *
 * Every visual class comes from {@link harnessGraphCanvasTheme}; the host
 * palette follows {@link NgxMediaService} through `enableDarkMode`. The
 * `graph-canvas*` data-testids, the kept `data-graph-*` attributes, the
 * uid-derived marker/help ids and the `data-slot`/`data-state` hooks are the
 * verification contract.
 * @class GraphCanvas
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-graph-canvas",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    DcfAlertComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfHarnessApprovalQuestionComponent,
    DcfHarnessMenuComponent,
    DcfHarnessProjectsReplanComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    NgStyle,
  ],
  providers: [DcfHarnessProjectsOrchestrationGraphService],
  templateUrl: "./graph-canvas.component.html",
  styleUrl: "./graph-canvas.component.scss",
})
// catalog-registered component id is GraphCanvas
export class GraphCanvas implements IDecafComponent {
  /** Theme slots of the task-graph canvas. */
  readonly theme: IHarnessGraphCanvasTheme = harnessGraphCanvasTheme;
  private readonly api = inject(HarnessUiApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly viewportRef = viewChild<ElementRef<HTMLElement>>("viewport");
  /** Data and actions of the view; idle until the canvas is a view. */
  protected readonly viewData = inject(DcfHarnessProjectsOrchestrationGraphService);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-graph-canvas-${generateRandomValue()}`);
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

  /** Uid-derived id of the edge arrowhead marker. */
  readonly markerId = computed(() => `${this.uid()}-arrow`);
  /** Marker reference of the edge arrowhead, assembled so the fragment never reads as a colour literal. */
  protected readonly arrowMarkerRef = computed(
    () => `url(#${this.markerId()})`
  );
  /** Uid-derived id of the sr-only keyboard help paragraph. */
  readonly helpId = computed(() => `${this.uid()}-help`);
  /** Uid-derived id of the visible help toggle paragraph. */
  readonly helpVisibleId = computed(() => `${this.uid()}-help-visible`);

  private resizeObserver: ResizeObserver | null = null;
  private observedElement: HTMLElement | null = null;
  private pendingDrag: { id: string; x: number; y: number; pointerId: number } | null = null;
  private suppressClick = false;
  private pointerBound = false;
  private readonly onWindowPointerMove = (event: PointerEvent): void => this.handlePointerMove(event);
  private readonly onWindowPointerUp = (event: PointerEvent): void => this.handlePointerUp(event);
  private readonly onWindowPointerCancel = (): void => this.cancelDrag();
  private readonly onWindowKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") this.cancelDrag();
  };

  /** Project whose task graph is loaded when no `graph` is supplied. */
  readonly projectId = input<string | null>(null);
  /** Optional subtree root; restricts the canvas to that task's decomposition. */
  readonly rootTaskId = input<string | null>(null);
  /** Pre-supplied task graph; takes precedence over loading by `projectId`. */
  readonly graph = input<TaskGraphView | null>(null);
  /** Declared viewport height of the scrollable canvas, in pixels. */
  readonly height = input(420);
  /** Select the first laid-out node on load so the inspector opens immediately. */
  readonly autoSelect = input(false);
  /** Given by the slot `orchestration.view`. With one that is not `undefined` the canvas is the view: it reads that graph and draws its two lines. */
  readonly workspaceId = input<string | null | undefined>(undefined);
  /** Conversation of the orchestration, or none for the workspace graph. */
  readonly sessionId = input<string | null | undefined>(undefined);
  /** Which nodes stay in the drawing. */
  readonly filter = input<GraphFilter>("all");
  /** Order of the nodes inside each layer; the view keeps its own signal that begins with this input. */
  readonly sort = input<GraphSort>("order");
  /** Whether the inspector ends with the task actions (Open the task, Run now). */
  readonly actions = input(false);
  /** Name of each agent by its id. */
  readonly agentNames = input<Readonly<Record<string, string>>>({});
  /** Emitted with the id of the task to run now. */
  readonly runNow = output<string>();
  /** Emitted with the id of the task to open. */
  readonly openTask = output<string>();

  /** Whether the canvas is the view of the slot `orchestration.view`. */
  readonly asView = computed(() => this.workspaceId() !== undefined);

  readonly view = signal<TaskGraphView | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly cycle = signal<CycleReport | null>(null);
  readonly orderOverride = signal<string[] | null>(null);
  readonly focusedId = signal<string | null>(null);
  readonly pickedId = signal<string | null>(null);
  readonly announcement = signal("");
  readonly zoom = signal(1);
  readonly helpOpen = signal(false);
  readonly viewportWidth = signal(0);
  /** Filter of the view, kept here; the `filter` input only gives its first value. */
  readonly viewFilter = signal<GraphFilter>(this.filter());
  /** Order of the view, kept here; the `sort` input only gives its first value. */
  readonly viewSort = signal<GraphSort>(this.sort());
  /** Whether the export menu is open. */
  readonly exportOpen = signal(false);
  /** Whether the "Move under..." menu is open. */
  readonly moveOpen = signal(false);
  /** Parents `taskParents` answered for the chosen node; the empty id is the top. */
  readonly moveParents = signal<readonly { id: string; title: string }[]>([]);
  /** Id of the node that goes with the pointer while it drags. */
  readonly dragId = signal<string | null>(null);
  /** Ids of the nodes that may take the dragged task. */
  readonly dropIds = signal<ReadonlySet<string>>(new Set());

  readonly effectiveView = computed<TaskGraphView | null>(() => {
    const source = this.asView() ? this.viewData.view() : this.graph() ?? this.view();
    if (!source) return null;
    return subtreeOf(source, this.rootTaskId());
  });

  /** The filter in force: the view's own signal, else the input. */
  readonly activeFilter = computed<GraphFilter>(() =>
    this.asView() ? this.viewFilter() : this.filter()
  );

  /** The order in force: the view's own signal, else the input. */
  readonly activeSort = computed<GraphSort>(() =>
    this.asView() ? this.viewSort() : this.sort()
  );

  /** Rows of the "Move under..." menu: the top when answered, then the allowed parents. */
  protected readonly moveItems = computed<readonly IHarnessMenuItem[]>(() =>
    this.moveParents().map((parent) =>
      parent.id
        ? { id: parent.id, label: parent.title, literal: true }
        : { id: "top", label: "harness.projects.graph.top" }
    )
  );

  /** The graph after the filter: only its nodes and the edges between them. */
  readonly filteredView = computed<TaskGraphView | null>(() => {
    const view = this.effectiveView();
    if (!view) return null;
    const filter = this.activeFilter();
    if (filter === "all") return view;
    const keep = (node: TaskGraphNode): boolean => {
      if (filter === "blocked") {
        return node.status === "blocked" || (!ENDED.has(node.status) && (node.openNeeds?.length ?? 0) > 0);
      }
      if (filter === "ready") return node.ready === true;
      return node.status === "done";
    };
    const nodes = view.nodes.filter(keep);
    const ids = new Set(nodes.map((node) => node.id));
    return {
      ...view,
      nodes,
      edges: view.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to)),
      order: view.order.filter((id) => ids.has(id)),
      ...(view.critical ? { critical: view.critical.filter((id) => ids.has(id)) } : {}),
    };
  });

  /** Node of `effectiveView` that is picked, with the fields the layout does not carry. */
  readonly pickedSource = computed<TaskGraphNode | null>(() => {
    const id = this.pickedId();
    return id ? (this.effectiveView()?.nodes.find((node) => node.id === id) ?? null) : null;
  });

  /** Ids of the critical path among the drawn nodes. */
  readonly criticalIds = computed<ReadonlySet<string>>(
    () => new Set(this.filteredView()?.critical ?? [])
  );

  /** Whether the legend shows the line of the critical path. */
  protected readonly hasCritical = computed(() => (this.filteredView()?.critical?.length ?? 0) > 0);

  /** Height of the scrollable viewport: fixed in the view, the input otherwise. */
  protected readonly effectiveHeight = computed(() => (this.asView() ? VIEW_HEIGHT : this.height()));
  /** Whether the inspector ends with the actions: always in the view. */
  protected readonly effectiveActions = computed(() => this.asView() || this.actions());
  /** Name of each agent by its id: the profiles in the view, the input otherwise. */
  protected readonly resolvedAgentNames = computed<Readonly<Record<string, string>>>(() =>
    this.asView() ? this.viewData.agentNames() : this.agentNames()
  );
  /** Whether the graph is loading. */
  protected readonly effectiveLoading = computed(() =>
    this.asView() ? this.viewData.loading() : this.loading()
  );
  /** Failure of the reading or of an action, as text for the alert. */
  protected readonly alertError = computed<string | null>(() =>
    this.asView() ? this.viewData.error() : (this.error() ?? this.viewData.error())
  );
  /** Text of the empty state: no task at all, or no task with the filter. */
  protected readonly emptyKey = computed(() =>
    this.asView()
      ? (this.effectiveView()?.nodes.length ?? 0) > 0
        ? "harness.projects.graph.noResult"
        : "harness.projects.graph.empty"
      : "harness.graph.empty"
  );

  readonly layout = computed(() => {
    const view = this.filteredView();
    if (!view) return null;
    const order = this.orderOverride();
    return layoutGraph(order ? { ...view, order } : view, this.activeSort());
  });

  readonly focusedNode = computed<GraphLayoutNode | null>(
    () =>
      this.layout()?.nodes.find((node) => node.id === this.focusedId()) ?? null
  );

  readonly pickedNode = computed<GraphLayoutNode | null>(
    () =>
      this.layout()?.nodes.find((node) => node.id === this.pickedId()) ?? null
  );

  readonly relations = computed<{
    parent: GraphLayoutNode | null;
    children: GraphLayoutNode[];
    dependsOn: GraphLayoutNode[];
    dependents: GraphLayoutNode[];
  }>(() => {
    const picked = this.pickedNode();
    const layout = this.layout();
    const view = this.filteredView();
    if (!picked || !layout || !view) {
      return { parent: null, children: [], dependsOn: [], dependents: [] };
    }
    const byId = new Map(layout.nodes.map((node) => [node.id, node]));
    const children: GraphLayoutNode[] = [];
    const dependsOn: GraphLayoutNode[] = [];
    const dependents: GraphLayoutNode[] = [];
    for (const edge of view.edges) {
      if (edge.kind === "decomposes" && edge.from === picked.id) {
        const child = byId.get(edge.to);
        if (child) children.push(child);
      }
      if (edge.kind === "depends") {
        if (edge.from === picked.id) {
          const target = byId.get(edge.to);
          if (target) dependsOn.push(target);
        }
        if (edge.to === picked.id) {
          const source = byId.get(edge.from);
          if (source) dependents.push(source);
        }
      }
    }
    const parentId = view.nodes.find((node) => node.id === picked.id)?.parentId;
    return {
      parent: parentId ? (byId.get(parentId) ?? null) : null,
      children,
      dependsOn,
      dependents,
    };
  });

  readonly autoScale = computed(() => {
    const canvas = this.layout();
    if (!canvas || !canvas.nodes.length) return 1;
    const width = this.viewportWidth();
    const height = this.effectiveHeight();
    const fitW = width > 0 ? width / canvas.width : Number.POSITIVE_INFINITY;
    const fitH = height > 0 ? height / canvas.height : Number.POSITIVE_INFINITY;
    const fit = Math.min(fitW, fitH);
    if (!Number.isFinite(fit)) return 1;
    return fit >= 1 ? Math.min(fit, MAX_AUTO_SCALE) : 1;
  });

  readonly scale = computed(() =>
    Math.min(MAX_SCALE, Math.max(MIN_ZOOM, this.autoScale() * this.zoom()))
  );

  readonly scaledWidth = computed(() =>
    Math.round((this.layout()?.width ?? 0) * this.scale())
  );

  readonly scaledHeight = computed(() =>
    Math.round((this.layout()?.height ?? 0) * this.scale())
  );

  readonly zoomLabel = computed(() => `${Math.round(this.scale() * 100)}%`);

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
    this.destroyRef.onDestroy(() => {
      this.resizeObserver?.disconnect();
      this.removePointerListeners();
    });
    effect(() => {
      const element = this.viewportRef()?.nativeElement ?? null;
      untracked(() => this.observeViewport(element));
    });
    effect(() => {
      const source = this.pickedSource();
      untracked(() => {
        this.moveOpen.set(false);
        this.moveParents.set([]);
        if (source?.movable) this.loadParents(source.id);
      });
    });
    effect(() => {
      const autoSelect = this.autoSelect();
      const layout = this.layout();
      if (!autoSelect || !layout || !layout.nodes.length) return;
      untracked(() => {
        const current = this.pickedId();
        if (current && layout.nodes.some((node) => node.id === current)) return;
        this.pickedId.set(layout.nodes[0].id);
      });
    });
    effect(() => {
      if (this.asView()) {
        const workspaceId = this.workspaceId();
        const sessionId = this.sessionId();
        untracked(() => this.viewData.load(workspaceId, sessionId));
        return;
      }
      const supplied = this.graph();
      if (supplied) {
        untracked(() => {
          this.view.set(supplied);
          this.orderOverride.set(null);
          this.validate(supplied);
        });
        return;
      }
      const projectId = this.projectId();
      untracked(() => this.load(projectId ?? undefined));
    });
    effect(() => {
      if (!this.asView()) return;
      const loaded = this.viewData.view();
      if (loaded) untracked(() => this.validate(loaded));
    });
  }

  reload(): void {
    if (this.asView()) {
      this.viewData.reload();
      return;
    }
    if (this.graph()) {
      this.validate(this.graph() ?? undefined);
      return;
    }
    this.load(this.projectId() ?? undefined);
  }

  load(projectId?: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .graph(projectId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => {
          this.view.set(view);
          this.orderOverride.set(null);
          this.loading.set(false);
          this.validate(view);
        },
        error: (error: unknown) => {
          this.error.set(harnessErrorMessage(error));
          this.loading.set(false);
        },
      });
  }

  validate(view?: TaskGraphView | null): void {
    const current = view ?? this.effectiveView();
    if (!current) return;
    if (!current.edges.length) {
      this.cycle.set({ hasCycle: false, cycle: [] });
      return;
    }
    this.api
      .validateGraph(current.edges)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (report) => this.cycle.set(report),
        error: () => this.cycle.set(null),
      });
  }

  /**
   * @description Increase the manual zoom by one step, capped at the maximum.
   * @returns {void}
   */
  zoomIn(): void {
    this.zoom.update((value) => Math.min(MAX_ZOOM, round(value + ZOOM_STEP)));
  }

  /**
   * @description Decrease the manual zoom by one step, floored at 100%.
   * @returns {void}
   */
  zoomOut(): void {
    this.zoom.update((value) => Math.max(MIN_ZOOM, round(value - ZOOM_STEP)));
  }

  /**
   * @description Reset the manual zoom factor back to 100%.
   * @returns {void}
   */
  resetZoom(): void {
    this.zoom.set(1);
  }

  /**
   * @description Whether the zoom can be increased further.
   * @returns {boolean} `true` when below the maximum zoom.
   */
  canZoomIn(): boolean {
    return this.zoom() < MAX_ZOOM;
  }

  /**
   * @description Whether the zoom can be decreased further.
   * @returns {boolean} `true` when above the minimum zoom.
   */
  canZoomOut(): boolean {
    return this.zoom() > MIN_ZOOM;
  }

  /**
   * @description Toggle the inline keyboard/help hint visibility.
   * @returns {void}
   */
  toggleHelp(): void {
    this.helpOpen.update((value) => !value);
  }

  /**
   * @description Handle viewport-level keyboard scrolling and zoom shortcuts.
   * @summary Ignores events that did not originate on the viewport itself,
   * then scrolls by a fixed step on the arrow keys and zooms on `+`/`-`.
   * @param {KeyboardEvent} event - the keydown event on the viewport.
   * @returns {void}
   */
  onViewportKey(event: KeyboardEvent): void {
    const element = this.viewportRef()?.nativeElement;
    if (!element || event.target !== element) return;
    const step = 48;
    switch (event.key) {
      case "ArrowUp":
        event.preventDefault();
        element.scrollTop -= step;
        return;
      case "ArrowDown":
        event.preventDefault();
        element.scrollTop += step;
        return;
      case "ArrowLeft":
        event.preventDefault();
        element.scrollLeft -= step;
        return;
      case "ArrowRight":
        event.preventDefault();
        element.scrollLeft += step;
        return;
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
      default:
        return;
    }
  }

  nodeAriaLabel(node: GraphLayoutNode): string {
    return this.translate.instant("harness.graph.nodeLabel", {
      title: node.title,
      status: this.translate.instant(`harness.graph.status.${node.status}`),
    });
  }

  /**
   * @description Clear the selected node and close the inspector.
   * @returns {void}
   */
  release(): void {
    this.pickedId.set(null);
    this.announcement.set("");
  }

  /**
   * @description Move keyboard focus to a related node by id.
   * @param {string} id - the target node id.
   * @returns {void}
   */
  focusById(id: string): void {
    this.focusNode(id);
  }

  togglePick(node: GraphLayoutNode): void {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    this.focusedId.set(node.id);
    if (this.pickedId() === node.id) {
      this.pickedId.set(null);
      this.announce("harness.graph.announce.released", { title: node.title });
      return;
    }
    this.pickedId.set(node.id);
    this.announce("harness.graph.announce.picked", { title: node.title });
  }

  onKey(event: KeyboardEvent, node: GraphLayoutNode): void {
    switch (event.key) {
      case " ":
      case "Spacebar":
        event.preventDefault();
        this.togglePick(node);
        return;
      case "Enter":
        event.preventDefault();
        if (this.pickedId()) {
          this.pickedId.set(null);
          this.announce("harness.graph.announce.dropped", {
            title: node.title,
          });
        }
        return;
      case "ArrowUp":
      case "ArrowDown": {
        event.preventDefault();
        const delta = event.key === "ArrowUp" ? -1 : 1;
        if (this.pickedId() === node.id) {
          this.reorder(node, delta);
        } else {
          this.moveFocusSibling(node, delta);
        }
        return;
      }
      case "ArrowLeft":
      case "ArrowRight": {
        event.preventDefault();
        this.moveFocusLayer(node, event.key === "ArrowLeft" ? -1 : 1);
        return;
      }
      default:
        return;
    }
  }

  private observeViewport(element: HTMLElement | null): void {
    if (!element) {
      this.resizeObserver?.disconnect();
      this.resizeObserver = null;
      this.observedElement = null;
      return;
    }
    if (this.observedElement === element) {
      this.measureViewport(element);
      return;
    }
    this.resizeObserver?.disconnect();
    this.observedElement = element;
    this.measureViewport(element);
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() =>
        this.measureViewport(element)
      );
      this.resizeObserver.observe(element);
    }
  }

  private measureViewport(element: HTMLElement): void {
    const width = Math.max(0, Math.round(element.clientWidth));
    if (width !== this.viewportWidth()) this.viewportWidth.set(width);
  }

  private reorder(node: GraphLayoutNode, delta: number): void {
    const layout = this.layout();
    if (!layout) return;
    const layer = layout.layers[node.layer] ?? [];
    const index = layer.indexOf(node.id);
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= layer.length) {
      this.announce("harness.graph.announce.edge", { title: node.title });
      return;
    }
    const neighborId = layer[targetIndex];
    const currentOrder =
      this.orderOverride() ?? this.effectiveView()?.order ?? [];
    const order = [...currentOrder];
    const from = order.indexOf(node.id);
    const to = order.indexOf(neighborId);
    if (from < 0 || to < 0) return;
    [order[from], order[to]] = [order[to], order[from]];
    this.orderOverride.set(order);
    this.focusedId.set(node.id);
    this.announce(
      delta < 0
        ? "harness.graph.announce.movedUp"
        : "harness.graph.announce.movedDown",
      {
        title: node.title,
      }
    );
    setTimeout(() => this.focusNode(node.id), 0);
  }

  private moveFocusSibling(node: GraphLayoutNode, delta: number): void {
    const layout = this.layout();
    if (!layout) return;
    const layer = layout.layers[node.layer] ?? [];
    const index = layer.indexOf(node.id);
    const target = layer[index + delta];
    if (target) this.focusNode(target);
  }

  private moveFocusLayer(node: GraphLayoutNode, delta: number): void {
    const layout = this.layout();
    if (!layout) return;
    const targetLayerIndex = node.layer + delta;
    const layer = layout.layers[targetLayerIndex];
    if (!layer || !layer.length) return;
    const byId = new Map(layout.nodes.map((item) => [item.id, item]));
    const current = byId.get(node.id);
    const currentY = current?.y ?? 0;
    let best = layer[0];
    let bestDelta = Number.POSITIVE_INFINITY;
    for (const id of layer) {
      const candidate = byId.get(id);
      const distance = Math.abs((candidate?.y ?? 0) - currentY);
      if (distance < bestDelta) {
        best = id;
        bestDelta = distance;
      }
    }
    this.focusNode(best);
  }

  private focusNode(id: string): void {
    const elements = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLElement>("[data-graph-node]")
    );
    const element = elements.find(
      (item) => item.getAttribute("data-graph-node") === id
    );
    this.focusedId.set(id);
    element?.focus();
  }

  private announce(key: string, params: Record<string, string> = {}): void {
    this.announcement.set(this.translate.instant(key, params));
  }

  /** Options of the filter select of the view. */
  protected readonly filterOptions = FILTERS.map((value) => ({
    value,
    text: `harness.projects.graph.${value}`,
  }));

  /** Options of the order select of the view. */
  protected readonly sortOptions = [
    { value: "order", text: "harness.projects.graph.sortOrder" },
    { value: "priority", text: "harness.projects.graph.sortPriority" },
  ];

  /** Records the order chosen in the view bar. */
  protected onSortChange(event: unknown): void {
    const value =
      event && typeof event === "object" && "value" in event
        ? (event as { value?: unknown }).value
        : event;
    this.viewSort.set(
      SORTS.includes(value as GraphSort) ? (value as GraphSort) : "order"
    );
  }

  /** Opens the "Move under..." menu of the chosen node when it has parents. */
  protected handleMoveMenu(): void {
    const source = this.pickedSource();
    if (!source?.movable || !this.moveParents().length) return;
    this.moveOpen.set(true);
  }

  /** Moves the chosen node under the chosen parent (or to the top). */
  protected handleMovePick(item: IHarnessMenuItem): void {
    this.moveOpen.set(false);
    const source = this.pickedSource();
    if (!source?.movable) return;
    const parentId = item.id === "top" ? null : item.id;
    const parentTitle =
      item.id === "top"
        ? this.translate.instant("harness.projects.graph.top")
        : item.label;
    const title = source.title;
    this.viewData.moveTask(
      source.id,
      parentId,
      source.revision ?? 0,
      () =>
        this.announce("harness.projects.graph.moved", {
          title,
          parent: parentTitle,
        })
    );
  }

  /** Text about what the whole graph costs in the end, or that it is not known. */
  protected projectionText(projection: CostProjection | undefined): string {
    if (!projection || !projection.known) {
      return this.translate.instant("harness.projects.graph.projectionUnknown");
    }
    const amount = this.moneyText(
      projection.spent + (projection.left ?? 0),
      projection.currency
    );
    const line = this.translate.instant("harness.projects.graph.projection", {
      amount,
    });
    return this.withPartial(line, projection);
  }

  /** Text about what one branch costs in the end, or that it is not known. */
  protected branchProjectionText(projection: CostProjection): string {
    if (!projection.known) {
      return this.translate.instant("harness.projects.graph.projectionUnknown");
    }
    const amount = this.moneyText(
      projection.spent + (projection.left ?? 0),
      projection.currency
    );
    const line = this.translate.instant("harness.projects.graph.estimated", {
      amount,
    });
    return this.withPartial(line, projection);
  }

  private withPartial(line: string, projection: CostProjection): string {
    if (!projection.uncounted) return line;
    return `${line} ${this.translate.instant("harness.projects.graph.partial", {
      n: String(projection.uncounted),
    })}`;
  }

  /** Formats an amount in its currency; an unknown currency reads in USD. */
  protected moneyText(amount: number, currency: string | undefined): string {
    const code = currency || "USD";
    try {
      return new Intl.NumberFormat([], {
        style: "currency",
        currency: code,
      }).format(amount);
    } catch {
      return `${amount.toFixed(2)} ${code}`;
    }
  }

  /** Source node of `effectiveView` by id. */
  private sourceOf(id: string): TaskGraphNode | null {
    return this.effectiveView()?.nodes.find((node) => node.id === id) ?? null;
  }

  /** Asks the server which tasks the node may move under. */
  private loadParents(id: string): void {
    this.api
      .taskParents(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (parents) => {
          if (this.pickedId() !== id) return;
          this.moveParents.set(parents ?? []);
        },
        error: () => {
          if (this.pickedId() !== id) return;
          this.moveParents.set([]);
        },
      });
  }

  /** Starts a possible drag of a movable node; a click under 6 px still chooses it. */
  protected onNodePointerDown(event: PointerEvent, node: GraphLayoutNode): void {
    if (event.button !== 0) return;
    if (!this.effectiveActions() || this.effectiveLoading()) return;
    const source = this.sourceOf(node.id);
    if (!source?.movable) return;
    this.pendingDrag = {
      id: node.id,
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
    };
    this.bindPointerListeners();
  }

  private bindPointerListeners(): void {
    if (this.pointerBound || typeof window === "undefined") return;
    this.pointerBound = true;
    window.addEventListener("pointermove", this.onWindowPointerMove);
    window.addEventListener("pointerup", this.onWindowPointerUp);
    window.addEventListener("pointercancel", this.onWindowPointerCancel);
    window.addEventListener("keydown", this.onWindowKeyDown);
  }

  private removePointerListeners(): void {
    if (!this.pointerBound || typeof window === "undefined") return;
    this.pointerBound = false;
    window.removeEventListener("pointermove", this.onWindowPointerMove);
    window.removeEventListener("pointerup", this.onWindowPointerUp);
    window.removeEventListener("pointercancel", this.onWindowPointerCancel);
    window.removeEventListener("keydown", this.onWindowKeyDown);
  }

  private handlePointerMove(event: PointerEvent): void {
    const pending = this.pendingDrag;
    if (!pending || this.dragId()) return;
    if (
      pending.pointerId !== undefined &&
      event.pointerId !== undefined &&
      pending.pointerId !== event.pointerId
    ) {
      return;
    }
    const dx = event.clientX - pending.x;
    const dy = event.clientY - pending.y;
    if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    this.startDrag(pending.id);
  }

  private startDrag(id: string): void {
    this.pendingDrag = null;
    this.dragId.set(id);
    this.dropIds.set(new Set());
    this.api
      .taskParents(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (parents) => {
          if (this.dragId() !== id) return;
          this.dropIds.set(
            new Set(
              (parents ?? [])
                .map((parent) => parent.id)
                .filter((parentId) => Boolean(parentId))
            )
          );
        },
        error: () => {
          if (this.dragId() !== id) return;
          this.dropIds.set(new Set());
        },
      });
  }

  private handlePointerUp(event: PointerEvent): void {
    if (!this.dragId()) {
      this.pendingDrag = null;
      this.removePointerListeners();
      return;
    }
    const id = this.dragId();
    const targetId = this.dropTargetOf(event);
    const accepted =
      Boolean(targetId) &&
      targetId !== id &&
      this.dropIds().has(targetId as string);
    this.cancelDrag();
    if (!id || !accepted) return;
    this.suppressClick = true;
    setTimeout(() => {
      this.suppressClick = false;
    }, 0);
    const source = this.sourceOf(id);
    const target = this.sourceOf(targetId as string);
    if (!source?.movable) return;
    const title = source.title;
    const parent = target?.title ?? (targetId as string);
    this.viewData.moveTask(
      id,
      targetId as string,
      source.revision ?? 0,
      () =>
        this.announce("harness.projects.graph.moved", {
          title,
          parent,
        })
    );
  }

  private dropTargetOf(event: PointerEvent): string | null {
    const closest = (node: EventTarget | null): Element | null =>
      (node as Element | null)?.closest?.("[data-drop='true']") ?? null;
    let element = closest(event.target);
    if (!element && typeof document !== "undefined") {
      try {
        element = closest(
          document.elementFromPoint(event.clientX, event.clientY)
        );
      } catch {
        element = null;
      }
    }
    return element?.getAttribute("data-graph-node") ?? null;
  }

  private cancelDrag(): void {
    this.pendingDrag = null;
    this.dragId.set(null);
    this.dropIds.set(new Set());
    this.removePointerListeners();
  }

  /** Rows of the export menu: Mermaid and JSON, names as they are. */
  protected readonly exportItems: readonly IHarnessMenuItem[] = [
    { id: "mermaid", label: "Mermaid", literal: true },
    { id: "json", label: "JSON", literal: true },
  ];

  /** Records the filter chosen in the view bar. */
  protected onFilterChange(event: unknown): void {
    const value = event && typeof event === "object" && "value" in event
      ? (event as { value?: unknown }).value
      : event;
    this.viewFilter.set(FILTERS.includes(value as GraphFilter) ? (value as GraphFilter) : "all");
  }

  /** Opens or closes the export menu. */
  protected toggleExportMenu(): void {
    this.exportOpen.update((open) => !open);
  }

  /** Downloads the graph in the format of the chosen row. */
  protected handleExport(item: IHarnessMenuItem): void {
    this.exportOpen.set(false);
    const view = this.effectiveView();
    if (!view) return;
    if (item.id === "mermaid") downloadGraph(view, "mermaid");
    else if (item.id === "json") downloadGraph(view, "json");
  }

  /** Whether the edge is a need edge between two neighbours of the critical path. */
  protected isCriticalEdge(edge: GraphLayoutEdge): boolean {
    if (edge.kind !== "depends") return false;
    const path = this.filteredView()?.critical ?? [];
    const from = path.indexOf(edge.from);
    const to = path.indexOf(edge.to);
    return from >= 0 && to >= 0 && Math.abs(from - to) === 1;
  }

  /** Name of the agent of a node, or its id when no name is known. */
  protected agentLabel(node: TaskGraphNode | null): string {
    const id = node?.agentProfileId;
    if (!id) return "";
    return this.resolvedAgentNames()[id] ?? id;
  }

  /** Text of a cost line; an unknown price never reads as whole. */
  protected costText(line: CostLine | undefined): string {
    if (!line) return "";
    const amount = this.moneyText(line.cost, line.currency);
    if (line.priceKnown) return amount;
    const unknown = this.translate.instant("harness.projects.graph.priceUnknown");
    return line.cost > 0 ? `${amount} ${unknown}` : unknown;
  }

  /** Text of the reason Run now is off: open needs, no agent, or nothing. */
  protected reasonText(node: TaskGraphNode | null): string {
    if (!node) return "";
    if (node.openNeeds?.length) {
      return this.translate.instant("harness.projects.graph.waits", {
        names: node.openNeeds.join(", "),
      });
    }
    if (!node.agentProfileId) return this.translate.instant("harness.projects.graph.noAgent");
    return "";
  }

  /** Emits the task to open; the view also opens it in the drawer of the board. */
  protected handleOpenTask(): void {
    const id = this.pickedId();
    if (!id) return;
    this.openTask.emit(id);
    if (this.asView()) this.viewData.openTask(id);
  }

  /** Runs a ready task; the service starts it and asks for approval on a 401. */
  protected handleRunNow(): void {
    const id = this.pickedId();
    if (!id || !this.pickedSource()?.ready) return;
    this.runNow.emit(id);
    this.viewData.runNow(id, () => this.reload());
  }
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
