/**
 * @module harness-side-panel/ui/components/tabs/tabs.component
 * @description Host of the Workspace right region as a tabbed multi-plugin panel.
 * @summary Mounted as the single `shell.right` entry of `WorkspacePage`. Renders a tab
 * strip with the open tabs, a close button per tab and a `+` button that opens a launcher tab;
 * the launcher lists the panel plugins registered in `rightPanelEntries()` as "Open" cards and
 * opens the chosen plugin in a tab (entries with `showInLauncher: false` are never listed, only
 * opened through `requestRightPanelEntry`). The panel belongs to the session on screen: its own
 * tabs, panes and active tab. Closing the last tab closes the panel, unless the setting keeps it
 * open on one "New tab"; an empty panel the person opens shows one launcher, the launcher lists
 * the tabs closed lately and a tab's right-click menu
 * closes one, the others or all of its pane. Every tab stays mounted and the ones of other sessions and
 * workspaces are hidden, so plugin state (for example the browser session) survives a switch.
 * The tabs live in `DcfHarnessSidePanelStateService`, in the memory of the page.
 * A pending external request (`pendingRightPanelRequest`) opens or activates the requested
 * entry's tab, forwards its `data` as component inputs and is acknowledged once; a request
 * issued before this panel mounted is served on mount, while a remounted panel does not re-serve
 * an old one. Tabs follow the WAI-ARIA tabs pattern: `tablist`/`tab`/`tabpanel`, roving
 * `tabindex`, ArrowLeft/ArrowRight wrap, Home/End jump and Enter/Space activation.
 * @class DcfHarnessSidePanelTabsComponent
 * @memberOf module:harness-side-panel/ui/components/tabs/tabs.component
 */
import { CommonModule, DOCUMENT, NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EnvironmentInjector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  ElementRef,
  viewChildren,
  type Type,
} from "@angular/core";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { Router } from "@angular/router";
import {
  DcfButtonComponent,
  DcfCardTitleComponent,
  DcfEmptyStateComponent,
  DcfIconComponent,
  DcfSearchbarComponent,
  Dynamic,
  generateRandomValue,
  presentModalConfirm,
  DcfTooltipDirective,
} from "@decaf-ts/for-angular";
import {
  HARNESS_SHORTCUTS,
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HarnessPreferencesService,
  ShellResizeHandleComponent,
  componentFailed,
  componentOf,
  isPluginActive,
  requestComponent,
  retryComponent,
} from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessMenuComponent, harnessMenuPoint } from "@decaf-ts/harness-core/ui";
import type { IHarnessMenuItem, IHarnessMenuPoint } from "@decaf-ts/harness-core/ui";
import {
  acknowledgeRightPanelRequest,
  clearRightPanelUpdates,
  registerRightPanelLeaveGuard,
  pendingRightPanelUpdates,
  pendingRightPanelRequest,
  requestRightPanelEntry,
  rightPanelEntries,
  rightPanelGuests,
  rightPanelPage,
} from "../../registry";
import type {
  RightPanelEntry,
  RightPanelGuest,
  RightPanelInstance,
  RightPanelRequest,
  RightPanelUpdate,
} from "../../registry";
import { DcfHarnessSidePanelStateService } from "../../services/state.service";
import type { ClosedRightPanelTab, RightPanelTab } from "../../services/state.service";
import {
  MIN_RATIO,
  activate,
  addTab,
  besideOf,
  geometry,
  keepTabs,
  leafOf,
  leaves,
  lowerPane,
  moveTab,
  setRatio,
  zoneAt,
} from "../../helpers/split-tree";
import type { DropZone, PaneLeaf, PaneNode, PaneRect, PaneSplit } from "../../helpers/split-tree";
import { harnessSidePanelTabsTheme } from "./theme";
import type { IHarnessSidePanelTabsTheme } from "./theme";

/** Row of the tab menu, with what it runs. */
interface TabMenuItem extends IHarnessMenuItem {
  run?(): void;
}

/** What a mounted tab component may offer about closing. */
interface MountedTab {
  canClose?: () => boolean | Promise<boolean>;
  /** Inputs that bring the tab back where it was, for "Recently closed". */
  reopenData?: () => Readonly<Record<string, unknown>> | undefined;
  /** Asks without discarding; `discard` applies the yes. */
  confirmClose?: () => boolean | Promise<boolean>;
  discard?: () => void;
}

/** Height of a pane's tab strip in pixels. */
const STRIP_PX = 44;

/** Least width in pixels of the panel for a tab requested `side`: below it the tab stays a tab. */
const SIDE_MIN_WIDTH = 560;

/** Drag data of a tab of the strip. */
const TAB_DRAG = "application/x-dcf-panel-tab";

const ROOT_PANE: PaneLeaf = { id: "root", tabs: [], active: null };

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-side-panel-tabs",
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    DcfButtonComponent,
    DcfCardTitleComponent,
    DcfEmptyStateComponent,
    DcfIconComponent,
    DcfSearchbarComponent,
    DcfHarnessMenuComponent,
    ShellResizeHandleComponent,
    DcfTooltipDirective,
  ],
  templateUrl: "./tabs.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSidePanelTabsComponent {
  /** Tailwind class slots of the component. */
  readonly theme: IHarnessSidePanelTabsTheme = harnessSidePanelTabsTheme;
  /** Unique id prefix for the tab and tabpanel elements. */
  protected readonly uid = `harness-right-panel-${generateRandomValue()}`;

  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);
  private readonly preferences = inject(HarnessPreferencesService, {
    optional: true,
  });
  private readonly apiBaseUrl = inject(HARNESS_UI_API_BASE);
  private readonly apiToken = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private shortcutSeq = 0;
  private readonly onDocumentKeydown = (event: Event): void =>
    this.handleModP(event as KeyboardEvent);

  /** Registered panel plugins, sorted by order. */
  protected readonly entries = rightPanelEntries;
  private readonly store = inject(DcfHarnessSidePanelStateService);
  /** Registry of the shortcuts; absent in a story or a spec: the default Mod+P holds. */
  private readonly shortcuts = inject(HARNESS_SHORTCUTS, { optional: true });
  /** Open tabs of every session, in strip order. */
  protected readonly tabs = this.store.tabs;
  /** Focused tab of each session panel. */
  private readonly actives = this.store.actives;
  /** Active tab id, or `null` when no tab is open. */
  protected readonly activeId = computed(() => this.actives()[this.store.key()] ?? null);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly outlets = viewChildren(NgComponentOutlet);
  /** Panes and their tabs, per session panel. */
  private readonly layouts = this.store.layouts;
  private readonly layout = computed(() => this.layouts()[this.store.key()] ?? ROOT_PANE);
  private splitSeq = 0;
  private readonly savers = new Map<string, (state: unknown) => void>();
  private readonly splitters = new Map<string, (on: boolean) => void>();
  /** Whether a tab of the panel is being dragged. */
  protected readonly dragging = signal(false);
  /** Where a dragged tab would land. */
  protected readonly dropHint = signal<{ leaf: string; zone: DropZone } | null>(null);
  /** Tabs of the strip: those of other sessions stay mounted but unlisted. */
  protected readonly listed = computed(() => {
    const key = this.store.key();
    return this.tabs().filter((tab) => tab.context?.key === key);
  });
  /** Panes and dividers on screen, with unlisted tabs left out. */
  protected readonly view = computed(() => {
    const listed = new Set(this.listed().map((tab) => tab.id));
    return geometry(keepTabs(this.layout(), listed));
  });
  /** Tab of each pane that is on screen. */
  private readonly visibleIds = computed(
    () => new Set(this.view().panes.map((pane) => pane.leaf.active))
  );
  /** Focused tab: the active one, or the last listed when it is not listed. */
  protected readonly shownId = computed(() => {
    const listed = this.listed();
    const id = this.activeId();
    return listed.some((tab) => tab.id === id) ? id : (listed.at(-1)?.id ?? null);
  });
  /** Tab whose menu was asked for; closing the menu leaves it here. */
  private readonly menuTab = signal<string | null>(null);
  /** Where the tab menu was asked for, or `null` when it is closed. */
  protected readonly menuPoint = signal<IHarnessMenuPoint | null>(null);
  /** Launcher filter text. */
  protected readonly filter = signal("");

  /** Rows of the tab menu: the entries of the plugin, then Close, Close others and Close all. */
  protected readonly menuItems = computed<readonly TabMenuItem[]>(() => {
    if (!this.menuPoint()) return [];
    const tab = this.tabs().find((candidate) => candidate.id === this.menuTab());
    if (!tab) return [];
    const actions = this.entryOf(tab)?.tabActions?.(tab.instance?.key, this.store.contextFor(tab.context)) ?? [];
    return [
      ...actions.map((action) => ({
        id: action.id,
        label: action.labelKey,
        disabled: action.disabled,
        run: (): void => action.run(),
      })),
      { id: "close", label: "harness.workspace.rightPanel.close" },
      { id: "others", label: "harness.workspace.rightPanel.closeOthers", disabled: this.menuAlone() },
      { id: "all", label: "harness.workspace.rightPanel.closeAll" },
    ];
  });

  /** Panel entries matching the launcher filter. */
  protected readonly filteredEntries = computed<readonly RightPanelEntry[]>(
    () => {
      const query = this.filter().trim().toLowerCase();
      const listed = this.entries().filter((entry) => entry.showInLauncher !== false);
      if (!query) return listed;
      return listed.filter((entry) => {
        const label = this.translate.instant(entry.labelKey).toLowerCase();
        const description = this.translate
          .instant(entry.descriptionKey)
          .toLowerCase();
        return label.includes(query) || description.includes(query);
      });
    }
  );

  constructor() {
    effect(() => {
      const key = this.store.key();
      // Read so that a change of workspace under the same session still records that workspace.
      rightPanelPage()?.workspaceId();
      this.store.state(key);
      untracked(() => this.showPanel(key));
    });
    const guard = registerRightPanelLeaveGuard((match, workspaceId) => this.mayLeave(match, workspaceId));
    this.destroyRef.onDestroy(guard);
    // Capture phase so a focused terminal (xterm) or another descendant cannot
    // swallow Mod+P before the panel sees it. Removed with the panel.
    this.document.addEventListener("keydown", this.onDocumentKeydown, {
      capture: true,
    });
    this.destroyRef.onDestroy(() =>
      this.document.removeEventListener("keydown", this.onDocumentKeydown, {
        capture: true,
      })
    );
    effect(() => {
      const pending = pendingRightPanelUpdates();
      if (!pending.length) return;
      untracked(() => {
        clearRightPanelUpdates();
        for (const update of pending) this.applyUpdate(update);
      });
    });
    effect(() => {
      // A tab made while the workspaces were loading learns its folder once it is known, and a tab of another session only when its own session is on screen.
      const path = rightPanelPage()?.workspacePath();
      this.store.key();
      if (path) untracked(() => this.fillPath(path));
    });
    effect(() => {
      const all = rightPanelGuests();
      this.store.key();
      untracked(() => this.showGuests(all));
    });
    effect(() => {
      const key = this.store.key();
      // An entry of a plugin that is off is asked once the plugin list says it is on.
      const ready = this.entries().filter((entry) => entry.restore && this.isEntryAvailable(entry));
      untracked(() => this.restoreTabs(key, ready));
    });
    effect(() => {
      // Every tab stays mounted, so a tab asks for its component as soon as it exists.
      for (const tab of this.tabs()) {
        const entry = this.entryOf(tab);
        if (!entry) continue;
        untracked(() => {
          requestComponent(entry);
          requestComponent({ loadComponent: entry.loadTitle });
        });
      }
    });
    effect(() => {
      const request = pendingRightPanelRequest();
      if (!request) return;
      const entry = this.entries().find((candidate) => candidate.id === request.id);
      if (!entry) return;
      if (!this.isEntryAvailable(entry)) {
        acknowledgeRightPanelRequest(request.token);
        return;
      }
      this.handleServeRequest(request, entry);
    });
  }

  /** Element id of a tab button. */
  protected tabDomId(tab: RightPanelTab): string {
    return `${this.uid}-tab-${tab.id}`;
  }

  /** Element id of a tabpanel. */
  protected panelDomId(tab: RightPanelTab): string {
    return `${this.uid}-panel-${tab.id}`;
  }

  /** Panel entry of a tab, or `undefined` for a launcher tab. */
  protected entryOf(tab: RightPanelTab): RightPanelEntry | undefined {
    if (tab.entryId === null) return undefined;
    return this.entries().find((entry) => entry.id === tab.entryId);
  }

  protected readonly componentOf = componentOf;
  protected readonly componentFailed = componentFailed;
  protected readonly retryComponent = retryComponent;

  /**
   * Inputs forwarded to the mounted component of an entry: its static `data`, the tab's request
   * `data`, and the host context inputs named in `hostInputs` (`sessionId`, `workspaceId`,
   * `workspacePath`, `defaultEditor`, `apiBaseUrl`, `apiToken`, and per tab `savedState` and
   * `saveState`, a state kept with the tab while the page lives) and `instanceKey`.
   */
  protected inputsFor(
    entry: RightPanelEntry,
    tab?: RightPanelTab
  ): Record<string, unknown> {
    const inputs: Record<string, unknown> = {
      ...(entry.data ?? {}),
      ...(tab?.data ?? {}),
    };
    const own = tab?.context;
    if (!entry.hostInputs?.length) return inputs;
    const context: Record<string, unknown> = {
      sessionId: own ? own.sessionId : this.sessionId(),
      workspaceId: rightPanelPage()?.workspaceId() ?? undefined,
      workspacePath: rightPanelPage()?.workspacePath() ?? "",
      defaultEditor: this.preferences?.workspace().defaultEditor,
      apiBaseUrl: this.apiBaseUrl,
      apiToken: this.apiToken?.(),
      ...(own && (own.workspaceId || own.key !== this.store.key())
        ? { workspaceId: own.workspaceId, workspacePath: own.workspacePath }
        : {}),
      savedState: tab?.state,
      saveState: tab ? this.saverOf(tab.id) : undefined,
      instanceKey: tab?.instance?.key,
      split: tab ? this.splitOf(tab.id) : null,
      setSplit: tab ? this.splitterOf(tab.id) : undefined,
    };
    for (const name of entry.hostInputs) {
      if (name in context) inputs[name] = context[name];
    }
    return inputs;
  }

  /** Count or text of the entry on a tab. */
  protected badgeOf(tab: RightPanelTab): number | string | null | undefined {
    return this.entryOf(tab)?.badge?.(tab.instance?.key, this.store.contextFor(tab.context));
  }

  /** Component drawn after the title of a tab, once it is here; its failure leaves the tab as it is. */
  protected titleOf(tab: RightPanelTab): Type<unknown> | undefined {
    return componentOf({ loadComponent: this.entryOf(tab)?.loadTitle });
  }

  /** Whether the tab is marked as unsaved. */
  protected isUnsaved(tab: RightPanelTab): boolean {
    return this.store.isUnsaved(tab);
  }

  /** Translation key of the tab label. */
  protected titleKey(tab: RightPanelTab): string {
    return this.entryOf(tab)?.labelKey ?? "harness.workspace.rightPanel.newTab";
  }

  /** Icon name of the tab. */
  protected iconOf(tab: RightPanelTab): string {
    return tab.instance?.icon ?? this.entryOf(tab)?.icon ?? "app-window";
  }

  /** Label of an instance tab, or `""`. */
  protected ownTitle(tab: RightPanelTab): string {
    return tab.instance?.title ?? "";
  }

  /** Translated accessible name of the tab close button. */
  protected closeLabel(tab: RightPanelTab): string {
    return this.translate.instant("harness.workspace.rightPanel.closeTab", {
      title: this.ownTitle(tab) || this.translate.instant(this.titleKey(tab)),
    });
  }

  private saverOf(id: string): (state: unknown) => void {
    let saver = this.savers.get(id);
    if (!saver) {
      saver = (state: unknown): void =>
        this.tabs.update((tabs) => tabs.map((tab) => (tab.id === id ? { ...tab, state } : tab)));
      this.savers.set(id, saver);
    }
    return saver;
  }

  /** `true` with a pane beside the one of the tab, `false` with a tab to put beside it, else `null`. */
  private splitOf(id: string): boolean | null {
    const tree = keepTabs(this.layout(), new Set(this.listed().map((tab) => tab.id)));
    const own = leafOf(tree, id);
    if (!own) return null;
    if (besideOf(tree, id)) return true;
    return own.tabs.length > 1 ? false : null;
  }

  private splitterOf(id: string): (on: boolean) => void {
    let splitter = this.splitters.get(id);
    if (!splitter) {
      splitter = (on: boolean): void => (on ? this.toSide(id, "right") : this.joinBeside(id));
      this.splitters.set(id, splitter);
    }
    return splitter;
  }

  /** Every tab of the pane of this one joins the pane beside it; this one stays the active one. */
  private joinBeside(id: string): void {
    const tree = keepTabs(this.layout(), new Set(this.listed().map((tab) => tab.id)));
    const own = leafOf(tree, id);
    const target = besideOf(tree, id);
    if (!own || !target) return;
    this.updateLayout((node) =>
      own.tabs.reduce((next, tab) => moveTab(next, tab, target.id, "center", target.id), node)
    );
    this.handleActivate(id);
  }

  /** The tabs of a pane, in strip order: instance tabs (files) first, then the panel tabs. */
  protected tabsOf(leaf: PaneLeaf): RightPanelTab[] {
    const byId = new Map(this.tabs().map((tab) => [tab.id, tab]));
    const tabs = leaf.tabs.flatMap((id) => byId.get(id) ?? []);
    return [...tabs.filter((tab) => tab.instance), ...tabs.filter((tab) => !tab.instance)];
  }

  /** Pane holding a tab. */
  protected leafIdOf(id: string): string | undefined {
    return this.paneOf(id)?.leaf.id;
  }

  /** Whether a tab's panel is on screen. */
  protected isShown(id: string): boolean {
    return this.visibleIds().has(id);
  }

  private paneOf(id: string): { leaf: PaneLeaf; rect: PaneRect } | undefined {
    return this.view().panes.find((pane) => pane.leaf.tabs.includes(id));
  }

  /** Position of a pane's strip. */
  protected stripStyle(rect: PaneRect): Record<string, string> {
    return { left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: `${STRIP_PX}px` };
  }

  /** Position of a tab's panel: its pane below the strip. */
  protected panelStyle(id: string): Record<string, string> {
    const rect = this.paneOf(id)?.rect ?? { x: 0, y: 0, w: 1, h: 1 };
    return {
      left: pct(rect.x),
      top: `calc(${pct(rect.y)} + ${STRIP_PX}px)`,
      width: pct(rect.w),
      height: `calc(${pct(rect.h)} - ${STRIP_PX}px)`,
    };
  }

  /** Box of a divider's resize handle, ending on the split line. */
  protected dividerStyle(split: PaneSplit, rect: PaneRect): Record<string, string> {
    return split.dir === "row"
      ? {
          left: `calc(${pct(rect.x + rect.w * split.ratio)} - 8px)`,
          top: pct(rect.y),
          width: "8px",
          height: pct(rect.h),
        }
      : {
          left: pct(rect.x),
          top: `calc(${pct(rect.y + rect.h * split.ratio)} - 8px)`,
          width: pct(rect.w),
          height: "8px",
        };
  }

  /** Pixel length a split divides, for the resize handle. */
  protected splitLength(split: PaneSplit, rect: PaneRect): number {
    const element = this.host.nativeElement;
    const full = split.dir === "row" ? element.clientWidth : element.clientHeight;
    return Math.round((full || 1000) * (split.dir === "row" ? rect.w : rect.h));
  }

  protected readonly minRatio = MIN_RATIO;

  protected handleResize(split: PaneSplit, rect: PaneRect, size: number): void {
    this.updateLayout((node) => setRatio(node, split.id, size / this.splitLength(split, rect)));
  }

  protected handleDragStart(event: DragEvent, id: string): void {
    event.dataTransfer?.setData(TAB_DRAG, id);
    this.dragging.set(true);
  }

  /** The drag is over: dropped, cancelled or let go outside the window. */
  protected handleDragEnd(): void {
    this.dragging.set(false);
    this.dropHint.set(null);
  }

  protected handleDragOver(event: DragEvent, leaf: string | undefined, onStrip = false): void {
    if (!leaf || !event.dataTransfer?.types.includes(TAB_DRAG)) return;
    event.preventDefault();
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const zone: DropZone = onStrip
      ? "center"
      : zoneAt(event.clientX - box.left, event.clientY - box.top, box);
    this.dropHint.set({ leaf, zone });
  }

  protected handleDrop(event: DragEvent): void {
    const hint = this.dropHint();
    const id = event.dataTransfer?.getData(TAB_DRAG);
    this.handleDragEnd();
    if (!hint || !id) return;
    event.preventDefault();
    this.place(id, hint.leaf, hint.zone);
  }

  /** Highlight of the half (or whole) pane a drop would take. */
  protected hintStyle(): Record<string, string> {
    const hint = this.dropHint();
    const rect = this.view().panes.find((pane) => pane.leaf.id === hint?.leaf)?.rect;
    if (!hint || !rect) return {};
    const { zone } = hint;
    return {
      left: pct(rect.x + (zone === "right" ? rect.w / 2 : 0)),
      top: pct(rect.y + (zone === "down" ? rect.h / 2 : 0)),
      width: pct(zone === "left" || zone === "right" ? rect.w / 2 : rect.w),
      height: pct(zone === "up" || zone === "down" ? rect.h / 2 : rect.h),
    };
  }

  private place(id: string, leaf: string, zone: DropZone): void {
    this.splitSeq += 1;
    const fresh = `s${Date.now()}-${this.splitSeq}`;
    this.updateLayout((node) => moveTab(node, id, leaf, zone, fresh));
    this.setActive(id);
  }

  /** Puts a new tab in the pane of the focused one. */
  private addToFocused(id: string): void {
    const focused = this.shownId();
    const pane = (focused && leafOf(this.layout(), focused)) || leaves(this.layout())[0];
    this.updateLayout((node) => addTab(node, pane.id, id));
    this.setActive(id);
  }

  /** Moves a tab to the pane at the right or below, splitting its own pane when there is none. */
  private toSide(id: string, side: "right" | "down"): void {
    const tree = keepTabs(this.layout(), new Set(this.listed().map((tab) => tab.id)));
    const own = leafOf(tree, id);
    if (!own) return;
    const target = side === "down" ? lowerPane(tree) : besideOf(tree, id);
    if (target) this.place(id, target.id, "center");
    else if (own.tabs.length > 1) this.place(id, own.id, side);
  }

  /** Using a pane focuses it, so what it opens lands beside it. */
  protected handlePanelFocus(id: string): void {
    if (this.activeId() !== id) this.handleActivate(id);
  }

  /** Activates a tab. */
  protected handleActivate(id: string): void {
    this.setActive(id);
    this.updateLayout((node) => activate(node, id));
    this.scrollActiveIntoView();
  }

  /** Opens a new launcher tab and activates it. */
  protected handleAddTab(): void {
    const tab: RightPanelTab = { id: this.nextTabId(), entryId: null, context: this.contextOf() };
    this.filter.set("");
    this.addToFocused(tab.id);
    this.tabs.update((tabs) => [...tabs, tab]);
    this.scrollActiveIntoView();
  }

  /** Updates the launcher filter text. */
  protected handleFilter(value: string | undefined): void {
    this.filter.set(value ?? "");
  }

  /**
   * Opens a panel entry from the launcher or an external request: activates the existing tab of
   * that entry (updating its request data when supplied) and closes the launcher tab, or turns
   * the launcher tab into the entry tab. An existing tab that shares its pane with others and is
   * in the pane focused when the request came is moved to the side when `side` is asked; a tab
   * already in its own pane only receives the focus.
   */
  protected handleOpenEntry(
    entry: RightPanelEntry,
    data?: Readonly<Record<string, unknown>>,
    instance?: RightPanelInstance,
    fromLauncher = false
  ): void {
    if (!this.isEntryAvailable(entry)) return;
    const activeId = this.shownId();
    const context = this.contextOf();
    // A request without an instance for an entry that opens per tab goes to the one it has.
    const any = !!entry.newInstance && !instance;
    let existing = this.listed().find(
      (tab) => tab.entryId === entry.id && (any || tab.instance?.key === instance?.key)
    );
    // A pick in the launcher of such an entry is always a new tab.
    if (any && (fromLauncher || !existing)) {
      if (this.unavailableKey(entry)) return;
      existing = undefined;
      instance = entry.newInstance!();
    }
    if (existing) {
      if (data !== undefined) {
        // A component that is not here yet consumed none of the earlier requests: they add up.
        const waiting = !componentOf(entry);
        this.tabs.update((tabs) =>
          tabs.map((tab) =>
            tab.id === existing.id ? { ...tab, data: waiting ? { ...tab.data, ...data } : data } : tab
          )
        );
      }
      const tree = keepTabs(this.layout(), new Set(this.listed().map((tab) => tab.id)));
      const askedFrom = activeId ? leafOf(tree, activeId)?.id : undefined;
      this.handleActivate(existing.id);
      const launcher = this.tabs().find((tab) => tab.id === activeId && tab.entryId === null);
      if (launcher) this.handleClose(launcher.id);
      if (instance?.side) {
        const own = leafOf(tree, existing.id);
        if (own && own.tabs.length > 1 && own.id === askedFrom) {
          this.openSide(existing.id, instance.side, instance.minWidth);
        }
      }
      this.scrollActiveIntoView();
      return;
    }
    const active = this.tabs().find((tab) => tab.id === activeId);
    if (active && active.entryId === null) {
      this.tabs.update((tabs) =>
        tabs.map((tab) =>
          tab.id === active.id
            ? { ...tab, entryId: entry.id, data, instance }
            : tab
        )
      );
      if (instance?.side) this.openSide(active.id, instance.side, instance.minWidth);
      this.scrollActiveIntoView();
      return;
    }
    const tab: RightPanelTab = {
      id: this.nextTabId(),
      entryId: entry.id,
      data,
      instance,
      context,
    };
    this.addToFocused(tab.id);
    this.tabs.update((tabs) => [...tabs, tab]);
    if (instance?.side) this.openSide(tab.id, instance.side, instance.minWidth);
    this.scrollActiveIntoView();
  }

  /**
   * Moves a tab to a side pane; with a requested `minWidth` it reads the final width the shell
   * gives the right panel and leaves it as a tab when that width is under {@link SIDE_MIN_WIDTH}.
   */
  private openSide(id: string, side: "right" | "down", minWidth?: number): void {
    if (minWidth === undefined) {
      this.toSide(id, side);
      return;
    }
    afterNextRender(
      () => {
        if (!this.tabs().some((tab) => tab.id === id)) return;
        if (this.store.panelWidth() < SIDE_MIN_WIDTH) return;
        this.toSide(id, side);
      },
      { injector: this.injector }
    );
  }

  /**
   * Whether an entry may open: entries without a plugin id, or while the active plugin list has
   * not been read yet, are available; an entry of a plugin that is off is not.
   */
  protected isEntryAvailable(entry: RightPanelEntry): boolean {
    return isPluginActive(entry.pluginId);
  }

  /** Settings address of an entry of a plugin that is off. */
  protected settingsHref(entry: RightPanelEntry): string {
    return `/settings/${encodeURIComponent(entry.settingsKey ?? entry.pluginId ?? "")}`;
  }

  /** Accessible name of the "Enable to use" control: entry and the settings it opens. */
  protected enableLabel(entry: RightPanelEntry): string {
    return this.translate.instant("harness.workspace.rightPanel.enableToUseAria", {
      entry: this.translate.instant(entry.labelKey),
    });
  }

  /** Follows the "Enable to use" link through the router when one is provided. */
  protected handleEnableLink(event: MouseEvent, entry: RightPanelEntry): void {
    if (!this.router) return;
    event.preventDefault();
    void this.router.navigateByUrl(this.settingsHref(entry));
  }

  /** Serves one pending external request once: opens or activates its entry and acknowledges it. */
  private handleServeRequest(
    request: RightPanelRequest,
    entry: RightPanelEntry
  ): void {
    this.handleOpenEntry(entry, request.data, request.instance);
    acknowledgeRightPanelRequest(request.token);
  }

  /**
   * Closes a tab the person chose. A mounted component with `canClose()` resolving `false` keeps
   * its tab; a late yes removes only that tab, in its own session. An unsaved tab with no component
   * mounted (its plugin is off) is asked about by the panel.
   */
  protected handleClose(id: string, event?: Event): void {
    event?.stopPropagation();
    void this.close(id);
  }

  /** One close for the cross and the menu; answers at once when nothing has to be asked. */
  private close(id: string, mounted = this.instanceOf(id)): void | Promise<void> {
    const tab = this.tabs().find((candidate) => candidate.id === id);
    const answer = mounted ? mounted.canClose?.() : tab && this.isUnsaved(tab) ? this.askCloseUnsaved() : true;
    if (answer === undefined || answer === true) {
      this.closeNow(id, mounted);
      return;
    }
    if (answer === false) return;
    return answer.then((yes) => {
      if (yes) this.closeNow(id, mounted);
    });
  }

  /** The question of a tab whose component is not there to ask it. The plugin keeps the text either way. */
  protected async askCloseUnsaved(): Promise<boolean> {
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant("harness.workspace.rightPanel.closeUnsaved.title"),
        message: this.translate.instant("harness.workspace.rightPanel.closeUnsaved.message"),
        translatable: false,
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    return (await modal.onDidDismiss()).role === "confirm";
  }

  private closeNow(id: string, mounted: MountedTab | undefined): void {
    const tab = this.tabs().find((candidate) => candidate.id === id);
    if (!tab) return;
    if (tab.guest) this.store.dismissed.add(this.guestKey(tab.context?.key ?? this.store.key(), tab.entryId ?? "", tab.instance?.key ?? ""));
    const reopen = mounted?.reopenData?.();
    this.store.remember(tab, reopen || tab.data ? { ...tab.data, ...reopen } : undefined);
    this.store.end(tab);
    this.removeTab(id);
  }

  /** Closes several tabs one after the other, so their questions do not pile up. */
  private async closeEach(ids: readonly string[]): Promise<void> {
    // Taken before the first closes: after a removal the outlets lag behind the tabs.
    const mounted = ids.map((id) => [id, this.instanceOf(id)] as const);
    for (const [id, instance] of mounted) await this.close(id, instance);
  }

  /** Why no further tab of an entry may open, as a translation key. */
  protected unavailableKey(entry: RightPanelEntry): string | null | undefined {
    if (!entry.unavailable) return undefined;
    const panel = this.store.key();
    return entry.unavailable(
      this.tabs().flatMap((tab) =>
        tab.entryId === entry.id && tab.context?.key === panel && tab.instance ? [tab.instance.key] : []
      ),
      this.store.contextFor(this.contextOf())
    );
  }

  /** A card of the launcher was picked. */
  protected handlePick(entry: RightPanelEntry): void {
    this.handleOpenEntry(entry, undefined, undefined, true);
  }

  /** Right click, or the context menu key, on a tab. */
  protected handleMenu(event: MouseEvent, id: string): void {
    const point = harnessMenuPoint(event);
    if (!point) return;
    event.preventDefault();
    this.menuTab.set(id);
    this.menuPoint.set(point);
  }

  /** Button of the tab the menu was asked for; the menu gives the focus back to it. */
  protected menuAnchor(): HTMLElement | null {
    const id = this.menuTab();
    const tab = id ? this.tabs().find((candidate) => candidate.id === id) : undefined;
    return tab ? this.document.getElementById(this.tabDomId(tab)) : null;
  }

  /** Whether the menu's tab is the only one of its pane. */
  protected menuAlone(): boolean {
    const id = this.menuTab();
    return (id ? (this.paneOf(id)?.leaf.tabs.length ?? 0) : 0) < 2;
  }

  /** Runs the chosen row on the tab the menu was asked for. */
  protected handleMenuSelect(item: IHarnessMenuItem): void {
    const chosen = item as TabMenuItem;
    if (chosen.run) {
      chosen.run();
      return;
    }
    if (item.id === "close" || item.id === "others" || item.id === "all") {
      this.handleMenuClose(item.id === "close" ? "one" : item.id);
    }
  }

  /** Close, "Close others" and "Close all" of the pane of the menu's tab. */
  protected handleMenuClose(which: "one" | "others" | "all"): void {
    const id = this.menuTab();
    const pane = id ? this.paneOf(id) : undefined;
    if (!id || !pane) return;
    const ids = which === "one" ? [id] : pane.leaf.tabs.filter((other) => which === "all" || other !== id);
    if (which === "others") this.handleActivate(id);
    void this.closeEach(ids);
  }

  /** Key of one guest tab: its panel, its entry and its instance key. */
  private guestKey(panel: string, entryId: string, instanceKey: string): string {
    return `${panel}::${entryId}::${instanceKey}`;
  }

  /** Puts the guest tabs of every entry in line with what the server lists, one per key in each panel. */
  private showGuests(all: Readonly<Record<string, readonly RightPanelGuest[]>>): void {
    const current = this.store.key();
    const emptied = new Set<string>();
    for (const [entryId, guests] of Object.entries(all)) {
      // A guest without a session belongs to the panel on screen; with one, to that session's panel.
      const listed = new Set(
        guests.map((guest) => this.guestKey(guest.sessionId ?? current, entryId, guest.key))
      );
      for (const key of this.store.dismissed) {
        if (key.includes(`::${entryId}::`) && !listed.has(key)) this.store.dismissed.delete(key);
      }
      for (const tab of this.tabs()) {
        if (!tab.guest || tab.entryId !== entryId || !tab.instance) continue;
        const key = tab.context?.key ?? current;
        if (listed.has(this.guestKey(key, entryId, tab.instance.key))) continue;
        this.store.remove(tab.id);
        emptied.add(key);
      }
      for (const { sessionId, ...instance } of guests) {
        const key = sessionId ?? current;
        if (this.store.ended.has(key) || this.store.dismissed.has(this.guestKey(key, entryId, instance.key))) continue;
        if (
          this.tabs().some(
            (tab) =>
              tab.entryId === entryId &&
              tab.context?.key === key &&
              tab.instance?.key === instance.key
          )
        ) {
          continue;
        }
        const own = this.tabs().find((tab) => tab.context?.key === key)?.context;
        // A guest of a session that is not on screen waits until it is: only its own session knows its workspace and folder.
        const context = own ?? (key === current ? this.contextOf() : undefined);
        if (!context) continue;
        this.addTo(key, { entryId, instance, guest: true }, context);
      }
    }
    for (const key of emptied) {
      // Only after the new tabs of the same list are in: a session that got a tab is not empty.
      if (this.tabs().some((tab) => tab.context?.key === key)) continue;
      if (!this.store.settings().closeWithLastTab) {
        this.shutIfEmpty(key);
      } else if (this.store.state(key)?.open) {
        // Default options: forget the open state instead of storing false, so the next guest opens the panel.
        this.store.patch(key, { open: undefined });
      }
    }
  }

  /** Asks each entry, once per session, for the tabs the server still holds. */
  private restoreTabs(key: string, entries: readonly RightPanelEntry[]): void {
    if (key.startsWith("draft:")) return;
    for (const entry of entries) {
      const asked = `${entry.id}::${key}`;
      if (this.store.restored.has(asked)) continue;
      this.store.restored.add(asked);
      const context = { ...this.contextOf(), key, sessionId: key };
      entry
        .restore!(this.store.contextFor(context))
        .then((found) => {
          for (const tab of found) {
            if (this.store.ended.has(key)) return;
            const open = this.tabs().some(
              (other) =>
                other.context?.key === key && other.entryId === entry.id && other.instance?.key === tab.instance?.key
            );
            if (!open) this.addTo(key, { entryId: entry.id, instance: tab.instance, data: tab.data }, context);
          }
        })
        // Asked again the next time the session comes on screen.
        .catch(() => this.store.restored.delete(asked));
    }
  }

  /** Adds a tab to a session panel without taking the focus from the tab on screen. */
  private addTo(
    key: string,
    tab: Pick<RightPanelTab, "entryId" | "instance" | "data" | "guest">,
    context: NonNullable<RightPanelTab["context"]>
  ): void {
    const id = this.nextTabId();
    const layout = this.layouts()[key] ?? ROOT_PANE;
    const pane = leaves(layout)[0];
    const added = addTab(layout, pane.id, id);
    this.layouts.update((all) => ({ ...all, [key]: pane.active ? activate(added, pane.active) : added }));
    if (!this.actives()[key]) this.actives.update((all) => ({ ...all, [key]: id }));
    this.tabs.update((tabs) => [...tabs, { ...tab, id, context }]);
  }

  private instanceOf(id: string): MountedTab | undefined {
    const mounted = this.tabs().filter((tab) => {
      const entry = this.entryOf(tab);
      return !!entry && !!componentOf(entry);
    });
    const index = mounted.findIndex((tab) => tab.id === id);
    return this.outlets()[index]?.componentInstance as
      | MountedTab
      | undefined;
  }

  private applyUpdate(update: RightPanelUpdate): void {
    const workspaceId = update.workspaceId ?? rightPanelPage()?.workspaceId() ?? undefined;
    this.store.mapClosed(update.id, workspaceId, update.map);
    for (const tab of this.tabs()) {
      if (tab.entryId !== update.id || !tab.instance || !this.store.belongsTo(tab.context ?? {}, workspaceId)) continue;
      const next = update.map(tab.instance.key);
      // The file is gone: its tab closes without asking to keep text that has no file.
      if (next === null) this.dropTab(tab);
      if (next) {
        this.tabs.update((tabs) =>
          tabs.map((other) =>
            other.id === tab.id
              ? { ...other, instance: next.instance, data: next.data ?? other.data }
              : other
          )
        );
      }
    }
  }

  /** Session on screen, or the id its draft will get. */
  private sessionId(): string | undefined {
    const page = rightPanelPage();
    return page?.sessionId() ?? page?.draftSessionId?.() ?? undefined;
  }

  private contextOf(): NonNullable<RightPanelTab["context"]> {
    return {
      key: this.store.key(),
      workspaceId: rightPanelPage()?.workspaceId() ?? undefined,
      workspacePath: rightPanelPage()?.workspacePath() ?? "",
      sessionId: this.sessionId(),
      page: rightPanelPage(),
    };
  }

  private setActive(id: string | null): void {
    const key = this.store.key();
    this.actives.update((all) => ({ ...all, [key]: id }));
  }

  private updateLayout(change: (node: PaneNode) => PaneNode): void {
    const key = this.store.key();
    this.layouts.update((all) => ({ ...all, [key]: change(all[key] ?? ROOT_PANE) }));
  }

  private fillPath(workspacePath: string): void {
    const key = this.store.key();
    const empty = (tab: RightPanelTab): boolean =>
      !!tab.context &&
      !tab.context.workspacePath &&
      this.store.belongsTo(tab.context) &&
      (!!tab.context.workspaceId || tab.context.key === key);
    if (!this.tabs().some(empty)) return;
    this.tabs.update((tabs) =>
      tabs.map((tab) => (empty(tab) ? { ...tab, context: { ...tab.context!, workspacePath } } : tab))
    );
  }

  /** The person opened a panel that has no tab: it shows one "New tab". */
  private showPanel(key: string): void {
    this.store.enter(key);
    if (this.store.state(key)?.open && !this.tabs().some((tab) => tab.context?.key === key)) this.handleAddTab();
  }

  /** Closing the last tab of a session, in any pane, closes its panel unless the setting keeps it open on "New tab". */
  private shutIfEmpty(key: string): void {
    if (this.tabs().some((tab) => tab.context?.key === key)) return;
    if (this.store.settings().closeWithLastTab) {
      this.store.patch(key, { open: false });
      return;
    }
    // Off: a panel the person closed stays closed; any other stays open on "New tab".
    if (this.store.state(key)?.open === false) return;
    this.store.patch(key, { open: true });
    if (key === this.store.key()) this.handleAddTab();
  }

  /** Closed tabs of the session on screen whose entry can open; the state service keeps them within the setting. */
  protected readonly recentlyClosed = computed(() =>
    (this.store.closedTabs()[this.store.key()] ?? []).flatMap((tab) => {
      const entry = this.entries().find((candidate) => candidate.id === tab.entryId);
      return entry && this.isEntryAvailable(entry) ? [{ tab, entry }] : [];
    })
  );

  /** Opens a closed tab again; an entry that opens per tab gets a new one. */
  protected handleReopen(closed: ClosedRightPanelTab, entry: RightPanelEntry): void {
    if (entry.newInstance && this.unavailableKey(entry)) return;
    const key = this.store.key();
    this.store.forgetClosed(key, closed.id);
    this.store.patch(key, { open: true });
    this.handleOpenEntry(entry, closed.data, entry.newInstance ? entry.newInstance() : closed.instance);
  }

  /**
   * Asks each mounted tab of the workspace, of every session, whether it may be closed. Nothing is discarded
   * until every answer is yes.
   */
  private async mayLeave(
    match?: (entryId: string, key?: string) => boolean,
    workspaceId?: string
  ): Promise<boolean> {
    const agreed: Array<{ discard?: () => void }> = [];
    for (const tab of this.tabs()) {
      if (!this.store.belongsTo(tab.context ?? {}, workspaceId)) continue;
      if (match && !(tab.entryId && match(tab.entryId, tab.instance?.key))) continue;
      const mounted = this.instanceOf(tab.id);
      if (!mounted) continue;
      const answer = await (mounted.confirmClose ? mounted.confirmClose() : mounted.canClose?.());
      if (answer === false) return false;
      agreed.push(mounted);
    }
    // Asked about one thing (a file about to be deleted): nothing is thrown away before it happens.
    if (!match) for (const mounted of agreed) mounted.discard?.();
    return true;
  }

  /** Closes a tab whose file is gone, also in a session that is not on screen. */
  private dropTab(tab: RightPanelTab): void {
    if (!tab.context?.key || tab.context.key === this.store.key()) {
      this.removeTab(tab.id);
      return;
    }
    this.store.remove(tab.id);
    this.savers.delete(tab.id);
    this.shutIfEmpty(tab.context.key);
  }

  /** Takes a tab out of its own session, also when another one is on screen. */
  private removeTab(id: string): void {
    const key = this.tabs().find((tab) => tab.id === id)?.context?.key;
    const active = this.activeId() === id;
    this.store.remove(id);
    this.savers.delete(id);
    if (!key) return;
    this.shutIfEmpty(key);
    if (active) this.scrollActiveIntoView();
  }

  /**
   * @description Opens the entry bound to Mod+P (Ctrl+P on Windows/Linux, Meta+P on macOS).
   * @summary Runs on the document capture phase so focused children (the terminal textarea)
   * cannot swallow the key; ignores keys with Shift or Alt, entries without the shortcut and
   * while a modal dialog is open. Prevents the browser print dialog and requests the matching
   * entry with a fresh `focusRequest`.
   * @param {KeyboardEvent} event - Document keydown.
   * @returns {void}
   */
  protected handleModP(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing) return;
    const matched = this.shortcuts
      ? this.shortcuts.matches("files.open", event)
      : !event.shiftKey &&
        !event.altKey &&
        (event.ctrlKey || event.metaKey) &&
        (event.key.toLowerCase() === "p" || event.code === "KeyP");
    if (!matched) return;
    if (this.hasOpenModal()) return;
    const entry = this.entries().find((candidate) => candidate.shortcut === "Mod+P");
    if (!entry || !this.isEntryAvailable(entry)) return;
    event.preventDefault();
    this.shortcutSeq += 1;
    requestRightPanelEntry(entry.id, { focusRequest: this.shortcutSeq });
  }

  /** Whether a modal dialog is open in the document (leave its keys alone). */
  private hasOpenModal(): boolean {
    const dialogs = Array.from(
      this.document.querySelectorAll<HTMLElement>(
        '[role="dialog"][aria-modal="true"], dialog[open]'
      )
    );
    for (const dialog of dialogs) {
      if (dialog.hidden || dialog.closest("[hidden]")) continue;
      if (dialog.getAttribute("aria-hidden") === "true") continue;
      const overlay = dialog.closest<HTMLElement>("[popover]");
      if (overlay && typeof overlay.matches === "function") {
        try {
          if (!overlay.matches(":popover-open")) continue;
        } catch {
          // Older engines without :popover-open keep the dialog open.
        }
      }
      const checkVisibility = (
        dialog as HTMLElement & {
          checkVisibility?: (options?: Record<string, boolean>) => boolean;
        }
      ).checkVisibility;
      if (
        typeof checkVisibility === "function" &&
        !checkVisibility.call(dialog, {
          checkVisibilityCSS: true,
          checkOpacity: true,
        })
      ) {
        continue;
      }
      return true;
    }
    return false;
  }

  /** Roving keyboard navigation across the tabs (ArrowLeft/ArrowRight wrap, Home/End jump). */
  protected handleTabKeydown(event: KeyboardEvent, tab: RightPanelTab): void {
    const pane = this.paneOf(tab.id);
    const tabs = pane ? this.tabsOf(pane.leaf) : [];
    const index = tabs.findIndex((candidate) => candidate.id === tab.id);
    if (index < 0) return;
    let target: RightPanelTab | undefined;
    switch (event.key) {
      case "ArrowRight":
        target = tabs[(index + 1) % tabs.length];
        break;
      case "ArrowLeft":
        target = tabs[(index - 1 + tabs.length) % tabs.length];
        break;
      case "Home":
        target = tabs[0];
        break;
      case "End":
        target = tabs[tabs.length - 1];
        break;
      default:
        return;
    }
    if (!target) return;
    event.preventDefault();
    this.handleActivate(target.id);
    const element = document.getElementById(this.tabDomId(target));
    element?.focus();
    element?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  /** Scrolls the active tab button into the strip viewport once it rendered. */
  private scrollActiveIntoView(): void {
    setTimeout(() => {
      const activeId = this.activeId();
      const tab = this.tabs().find((candidate) => candidate.id === activeId);
      if (!tab) return;
      document
        .getElementById(this.tabDomId(tab))
        ?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }, 0);
  }

  private nextTabId(): string {
    return this.store.nextId();
  }
}

function pct(share: number): string {
  return `${Math.round(share * 10000) / 100}%`;
}
