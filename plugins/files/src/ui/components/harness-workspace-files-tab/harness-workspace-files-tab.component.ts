/**
 * @module harness-files/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component
 * @description Harness workspace files tab (`ngx-decaf-harness-workspace-files-tab`).
 * @summary Host-agnostic workspace files navigator built on the files plugin
 * transport. The tree expands in place with folders first in natural order,
 * folder and file-type icons, a hidden-entry filter and one state line per
 * directory; the header shows the workspace path with reload, search and the
 * open-with split button; search covers the whole workspace with exclusions,
 * `.gitignore` respect and match highlights; expanded levels follow the change
 * stream; file and folder rows open the context menus; a file opens in a file
 * view beside a resizable, hideable tree; and keyboard navigation moves between
 * the search field and rows, with the current file marked and revealed.
 * @class HarnessWorkspaceFilesTab
 * @category Harness Files
 */
import { CommonModule } from "@angular/common";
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
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfDropdownComponent,
  DcfDropdownItemComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfSearchbarComponent,
  DcfTooltipDirective,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HarnessFilePreviewComponent,
  OpenWithButtonComponent,
  filePreviewKind,
  harnessErrorMessage,
} from "@harness/ui";
import type { HarnessFilePreviewKind } from "@harness/ui";
import {
  addRule,
  defaultRules,
  defaultSearchPreferences,
  enabledPaths,
  isDefaultRules,
  removeRule,
  setRuleEnabled,
} from "../../../shared/search-rules";
import type {
  ExclusionRule,
  RuleInvalidReason,
  WorkspaceSearchPreferences,
} from "../../../shared/search-rules";
import {
  WORKSPACE_FILES_CHANGE_LIMITS,
  WorkspaceFilesRequestError,
} from "../../../shared/workspace-files";
import type {
  WorkspaceFilesListEntry,
  WorkspaceFilesOpenWithApp,
  WorkspaceFilesSearchResult,
  WorkspaceFilesWatchHandlers,
} from "../../../shared/workspace-files";
import {
  canMentionPath,
  classifyFilesError,
  fileIconName,
  highlightParts,
  isExpandableEntry,
  isOpenableEntry,
  levelState,
  orderEntries,
  visibleEntries,
} from "../../helpers/files-tree";
import type {
  FilesTreeDirectoryRecord,
  FilesTreeError,
  HighlightPart,
} from "../../helpers/files-tree";
import {
  NAVIGATOR_DEFAULT_WIDTH,
  NAVIGATOR_STEP,
  clampNavigatorWidth,
  navigatorGeometry,
} from "../../helpers/navigator-layout";
import type { NavigatorGeometry } from "../../helpers/navigator-layout";
import {
  readWorkspaceSearchPreferences,
  writeWorkspaceSearchPreferences,
} from "../../helpers/search-preferences";
import { WORKSPACE_FILES_CHAT } from "../../transport/workspace-files-chat";
import { WORKSPACE_FILES_TRANSPORT } from "../../transport/workspace-files.transport";
import type { IHarnessWorkspaceFilesTabTheme } from "./theme";
import { harnessWorkspaceFilesTabTheme } from "./theme";

type MenuAction =
  | "open"
  | "reveal"
  | "open-in"
  | "copy-path"
  | "add-to-chat"
  | "download"
  | "save-as";

interface ContextMenuState {
  readonly entry: WorkspaceFilesListEntry;
  readonly left: number;
  readonly top: number;
}

interface AlertMessage {
  readonly actionKey: string;
  readonly params?: Readonly<Record<string, string>>;
  readonly reason: string;
}

interface SaveFileWritable {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}

interface SaveFileHandle {
  createWritable(): Promise<SaveFileWritable>;
}

type SaveFilePicker = (options: { suggestedName?: string }) => Promise<SaveFileHandle>;

const RULE_ERROR_KEYS: Readonly<Record<RuleInvalidReason, string>> = {
  empty: "harness.workspaces.files.settings.invalid.empty",
  nul: "harness.workspaces.files.settings.invalid.nul",
  absolute: "harness.workspaces.files.settings.invalid.absolute",
  parent: "harness.workspaces.files.settings.invalid.parent",
  glob: "harness.workspaces.files.settings.invalid.glob",
};

const MENU_ACTION_KEYS: Readonly<Record<MenuAction, string>> = {
  open: "harness.workspaces.files.menu.open",
  reveal: "harness.workspaces.files.menu.showInFolder",
  "open-in": "harness.workspaces.files.menu.openIn",
  "copy-path": "harness.workspaces.files.menu.copyPath",
  "add-to-chat": "harness.workspaces.files.menu.addToChat",
  download: "harness.workspaces.files.menu.download",
  "save-as": "harness.workspaces.files.menu.saveAs",
};

const ERROR_KINDS: Readonly<
  Record<FilesTreeError["kind"], string>
> = {
  "not-found": "harness.workspaces.files.error.notFound",
  outside: "harness.workspaces.files.error.outside",
  "not-directory": "harness.workspaces.files.error.notDirectory",
  other: "harness.workspaces.files.error.other",
};

const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 30000;

function isAbortError(error: unknown): boolean {
  return (
    !!error &&
    typeof error === "object" &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

function ignoreAbort(error: unknown): string {
  return isAbortError(error) ? "" : harnessErrorMessage(error);
}

/**
 * @description Workspace files navigator (`ngx-decaf-harness-workspace-files-tab`).
 * @summary Host-agnostic tree, search, change-stream, context-menu and file-view
 * component that reaches the server only through `WORKSPACE_FILES_TRANSPORT`
 * and chat only through the optional `WORKSPACE_FILES_CHAT`. The host supplies
 * `workspaceId`, `workspacePath`, `defaultEditor` and `focusRequest`; the
 * component owns its expanded-set state and releases every stream and object
 * URL when destroyed.
 * @class HarnessWorkspaceFilesTab
 * @category Harness Files
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspace-files-tab",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfDropdownComponent,
    DcfDropdownItemComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfSearchbarComponent,
    DcfTooltipDirective,
    DcfTranslatePipe,
    HarnessFilePreviewComponent,
    OpenWithButtonComponent,
  ],
  templateUrl: "./harness-workspace-files-tab.component.html",
  styleUrl: "./harness-workspace-files-tab.component.scss",
})
export class HarnessWorkspaceFilesTab implements IDecafComponent {
  /** Theme slots of the workspace files tab. */
  readonly theme: IHarnessWorkspaceFilesTabTheme =
    harnessWorkspaceFilesTabTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly transport = inject(WORKSPACE_FILES_TRANSPORT);
  private readonly chatReceiver = inject(WORKSPACE_FILES_CHAT, {
    optional: true,
  });
  protected readonly apiBaseUrl =
    inject(HARNESS_UI_API_BASE, { optional: true }) ?? "";
  protected readonly apiTokenValue = inject(HARNESS_UI_API_TOKEN, {
    optional: true,
  })?.();

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(
    `dcf-harness-workspace-files-tab-${generateRandomValue()}`
  );
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);
  /** Registered workspace whose files are shown, or `null`. */
  readonly workspaceId = input<string | null>(null);
  /** Absolute root path of the workspace, shown in the header and used for copy path. */
  readonly workspacePath = input("");
  /** Discovered default editor id of the workspace, or `null`. */
  readonly defaultEditor = input<string | null>(null);
  /** Sequence requesting the search field to open and take focus. */
  readonly focusRequest = input<number | string | null>(null);

  /** Emits the file entry when a file is activated. */
  readonly fileSelected = output<WorkspaceFilesListEntry>();

  private readonly searchbar = viewChild(DcfSearchbarComponent);

  /** Directory listing records keyed by workspace-relative directory path. */
  protected readonly entriesByPath = signal<
    Readonly<Record<string, FilesTreeDirectoryRecord>>
  >({});
  /** Expanded directory paths; the root `.` is always drawn. */
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  /** Persisted search preferences of the current workspace root. */
  protected readonly preferences = signal<WorkspaceSearchPreferences>(
    defaultSearchPreferences()
  );
  /** Whether the search bar is open. */
  protected readonly searchOpen = signal(false);
  /** Current search field text. */
  protected readonly searchText = signal("");
  /** Latest completed search result, or `null`. */
  protected readonly searchResult = signal<WorkspaceFilesSearchResult | null>(
    null
  );
  /** Whether a search request is in flight. */
  protected readonly searching = signal(false);
  /** Last search failure reason, or `null`. */
  protected readonly searchError = signal<string | null>(null);
  /** Whether the search settings panel is open. */
  protected readonly searchSettingsOpen = signal(false);
  /** Text typed into the add-rule field. */
  protected readonly newRuleText = signal("");
  /** Translation key of the last invalid rule, or `null`. */
  protected readonly ruleErrorKey = signal<string | null>(null);
  /** Whether the change stream reported the files plugin disabled (404). */
  protected readonly filesPluginDisabled = signal(false);
  /** Open-with applications discovered for the machine. */
  protected readonly openWithApps = signal<readonly WorkspaceFilesOpenWithApp[]>(
    []
  );
  /** Whether open-with answered successfully; hides the opener and app item when false. */
  protected readonly openWithAvailable = signal(false);
  /** File currently shown in the file view, or `null`. */
  protected readonly currentFile = signal<WorkspaceFilesListEntry | null>(null);
  /** Preview kind of the current file. */
  protected readonly fileKind = signal<HarnessFilePreviewKind>("text");
  /** Loaded text of the current file. */
  protected readonly fileText = signal("");
  /** Object URL of the current image file, or `null`. */
  protected readonly fileImageUrl = signal<string | null>(null);
  /** Whether the current file is loading. */
  protected readonly fileLoading = signal(false);
  /** Last file load failure, or `null`. */
  protected readonly fileError = signal<string | null>(null);
  /** Measured width of the component in pixels. */
  protected readonly containerWidth = signal(800);
  /** Whether the component is visible (measured width above 0). */
  protected readonly visible = signal(true);
  /** Whether the tree pane is shown while a file is open. */
  protected readonly treeVisible = signal(true);
  /** Preferred tree width in pixels; clamped by the geometry bounds. */
  private readonly preferredWidth = signal(NAVIGATOR_DEFAULT_WIDTH);
  /** Open context menu state, or `null`. */
  protected readonly contextMenu = signal<ContextMenuState | null>(null);
  /** Last action failure alert, or `null`. */
  protected readonly alertMessage = signal<AlertMessage | null>(null);
  /** Last status confirmation key, or `null`. */
  protected readonly statusKey = signal<string | null>(null);
  private readonly lastFocusRequest = { value: undefined as number | string | null | undefined };

  private workspaceGeneration = 0;
  private workspaceController = new AbortController();
  private searchController: AbortController | null = null;
  private fileController: AbortController | null = null;
  private appsController: AbortController | null = null;
  private watchController: AbortController | null = null;
  private watchKey = "";
  private watchFailures = 0;
  private reconnecting = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingDisabledCheck = false;
  private listSeq = new Map<string, number>();
  private objectUrls = new Set<string>();
  private revealSeq = 0;
  private resizeCleanup: (() => void) | null = null;
  private dragCleanup: (() => void) | null = null;
  private activeWorkspaceId: string | null = null;
  private activeRoot = "";
  private wasVisible = true;
  private storedPreferences: WorkspaceSearchPreferences =
    defaultSearchPreferences();

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );
  /** Whether hidden entries are drawn. */
  protected readonly showHidden = computed(
    () => this.preferences().showHidden
  );
  /** Root path used as the preference key. */
  private readonly storageRoot = computed(
    () => this.workspacePath() || this.workspaceId() || ""
  );
  /** Header path split into subdued directories and the primary final segment. */
  protected readonly pathParts = computed(() => {
    const path = this.workspacePath() || this.workspaceId() || "";
    const index = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
    if (index < 0) return { prefix: "", leaf: path };
    return { prefix: path.slice(0, index + 1), leaf: path.slice(index + 1) };
  });
  /** Full workspace path shown on hover. */
  protected readonly pathTitle = computed(
    () => this.workspacePath() || this.workspaceId() || ""
  );
  /** Current navigator geometry from the measured width and preferred width. */
  protected readonly geometry = computed<NavigatorGeometry>(() =>
    navigatorGeometry(this.containerWidth(), this.preferredWidth())
  );
  /** Clamped tree width in pixels. */
  protected readonly treeWidth = computed(() => this.geometry().width);
  /** Layout mode of the navigator relative to the file view. */
  protected readonly layoutMode = computed(() => this.geometry().mode);
  /** Whether the tree pane renders. */
  protected readonly treeShown = computed(
    () => !this.currentFile() || this.treeVisible()
  );
  /** Whether any directory has a failure state. */
  protected readonly hasLevelError = computed(() =>
    Object.values(this.entriesByPath()).some((record) => record.status === "error")
  );
  /** Search result tree children keyed by parent directory path. */
  protected readonly searchChildren = computed<
    Readonly<Record<string, readonly WorkspaceFilesListEntry[]>>
  >(() => this.buildSearchTree(this.searchResult()));
  /** Application chosen for `Open in <app>`. */
  protected readonly preferredApp = computed<
    WorkspaceFilesOpenWithApp | null
  >(() => this.resolvePreferredApp(this.openWithApps(), this.defaultEditor()));
  /** Hint keys naming the active search filters. */
  protected readonly filterHintKeys = computed<string[]>(() => {
    const keys: string[] = [];
    if (this.preferences().showHidden) {
      keys.push("harness.workspaces.files.search.filters.hidden");
    }
    if (enabledPaths(this.preferences().rules).length > 0) {
      keys.push("harness.workspaces.files.search.filters.excluded");
    }
    if (this.preferences().respectGitignore) {
      keys.push("harness.workspaces.files.search.filters.ignored");
    }
    return keys;
  });
  /** Whether the add-to-chat action is available. */
  protected readonly canUseChat = computed(() => !!this.chatReceiver);
  /** Whether the rule list differs from the default list. */
  protected readonly settingsRulesChanged = computed(
    () => !isDefaultRules(this.preferences().rules)
  );
  /** Watched directories: the root and every expanded directory in tree order, at most 64. */
  private readonly watchedDirs = computed<readonly string[]>(() => {
    const max = WORKSPACE_FILES_CHANGE_LIMITS.maxDirs;
    const expanded = this.expanded();
    const records = this.entriesByPath();
    const show = this.showHidden();
    const dirs: string[] = ["."];
    const visit = (path: string): void => {
      if (dirs.length >= max) return;
      const entries = visibleEntries(records[path]?.entries ?? [], show);
      for (const entry of entries) {
        if (entry.type !== "directory" || !expanded.has(entry.path)) continue;
        if (!dirs.includes(entry.path)) dirs.push(entry.path);
        if (dirs.length >= max) return;
        visit(entry.path);
      }
    };
    visit(".");
    return dirs.slice(0, max);
  });

  constructor() {
    this.destroyRef.onDestroy(() => this.releaseAll());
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
      const workspaceId = this.workspaceId();
      const root = this.storageRoot();
      untracked(() => this.handleWorkspaceChange(workspaceId, root));
    });
    effect(() => {
      const visible = this.visible();
      untracked(() => {
        const was = this.wasVisible;
        this.wasVisible = visible;
        if (visible && !was && this.workspaceId()) {
          void this.reloadExpanded();
        }
      });
    });
    effect(() => {
      const geometry = this.geometry();
      untracked(() => {
        this.preferredWidth.update((width) => clampNavigatorWidth(width, geometry));
      });
    });
    effect(() => {
      const workspaceId = this.workspaceId();
      const visible = this.visible();
      const disabled = this.filesPluginDisabled();
      const dirs = this.watchedDirs();
      untracked(() => this.syncWatch(workspaceId, visible, disabled, dirs));
    });
    effect(() => {
      const request = this.focusRequest();
      if (
        request === null ||
        request === undefined ||
        request === this.lastFocusRequest.value
      ) {
        return;
      }
      this.lastFocusRequest.value = request;
      untracked(() => {
        this.searchOpen.set(true);
        setTimeout(() => this.focusSearchField(), 0);
      });
    });
    this.observeSize();
  }

  private observeSize(): void {
    if (typeof ResizeObserver !== "function") return;
    const element = this.host.nativeElement;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      const width = entry?.contentRect?.width ?? element.getBoundingClientRect().width;
      this.updateWidth(width);
    });
    observer.observe(element);
    this.resizeCleanup = () => observer.disconnect();
    this.destroyRef.onDestroy(() => {
      this.resizeCleanup?.();
      this.resizeCleanup = null;
    });
  }

  private updateWidth(width: number): void {
    const safe = Number.isFinite(width) ? Math.max(0, width) : 0;
    this.containerWidth.set(safe);
    this.visible.set(safe > 0);
  }

  private handleWorkspaceChange(
    workspaceId: string | null,
    root: string
  ): void {
    const changed = workspaceId !== this.activeWorkspaceId;
    const rootChanged = root !== this.activeRoot;
    if (!changed && !rootChanged) return;
    this.activeWorkspaceId = workspaceId;
    this.activeRoot = root;
    if (changed) this.resetForWorkspace();
    const loaded = readWorkspaceSearchPreferences(root);
    this.storedPreferences = loaded;
    this.preferences.set(loaded);
    if (changed && workspaceId) {
      void this.listPath(".");
      this.loadApps();
    }
  }

  private resetForWorkspace(): void {
    this.workspaceGeneration += 1;
    this.workspaceController.abort();
    this.workspaceController = new AbortController();
    this.searchController?.abort();
    this.searchController = null;
    this.fileController?.abort();
    this.fileController = null;
    this.appsController?.abort();
    this.appsController = null;
    this.stopWatch();
    this.stopReconnect();
    this.revokeAllObjectUrls();
    this.listSeq.clear();
    this.revealSeq += 1;
    this.entriesByPath.set({});
    this.expanded.set(new Set());
    this.searchOpen.set(false);
    this.searchText.set("");
    this.searchResult.set(null);
    this.searchError.set(null);
    this.searching.set(false);
    this.searchSettingsOpen.set(false);
    this.newRuleText.set("");
    this.ruleErrorKey.set(null);
    this.filesPluginDisabled.set(false);
    this.pendingDisabledCheck = false;
    this.openWithApps.set([]);
    this.openWithAvailable.set(false);
    this.currentFile.set(null);
    this.fileText.set("");
    this.fileImageUrl.set(null);
    this.fileLoading.set(false);
    this.fileError.set(null);
    this.contextMenu.set(null);
    this.alertMessage.set(null);
    this.statusKey.set(null);
    this.treeVisible.set(true);
    this.preferredWidth.set(NAVIGATOR_DEFAULT_WIDTH);
    this.lastFocusRequest.value = undefined;
  }

  private releaseAll(): void {
    this.workspaceGeneration += 1;
    this.workspaceController.abort();
    this.searchController?.abort();
    this.fileController?.abort();
    this.appsController?.abort();
    this.stopWatch();
    this.stopReconnect();
    this.revokeAllObjectUrls();
    this.resizeCleanup?.();
    this.resizeCleanup = null;
    this.dragCleanup?.();
    this.dragCleanup = null;
  }

  protected recordFor(path: string): FilesTreeDirectoryRecord | undefined {
    return this.entriesByPath()[path];
  }

  protected rowsFor(path: string): readonly WorkspaceFilesListEntry[] {
    return visibleEntries(
      this.recordFor(path)?.entries ?? [],
      this.showHidden()
    );
  }

  protected levelStateFor(path: string) {
    return levelState(this.recordFor(path), this.showHidden());
  }

  protected levelErrorFor(path: string): FilesTreeError | null {
    const record = this.recordFor(path);
    if (record?.status !== "error") return null;
    return record.error ?? { kind: "other", message: "Request failed" };
  }

  protected levelErrorKey(error: FilesTreeError): string {
    return ERROR_KINDS[error.kind];
  }

  protected searchChildrenFor(
    path: string
  ): readonly WorkspaceFilesListEntry[] {
    return this.searchChildren()[path] ?? [];
  }

  protected isExpanded(path: string): boolean {
    return this.expanded().has(path);
  }

  protected isDirectoryExpanded(entry: WorkspaceFilesListEntry): boolean {
    if (entry.type !== "directory") return false;
    if (this.searchText().trim()) return true;
    return this.expanded().has(entry.path);
  }

  protected rowIcon(entry: WorkspaceFilesListEntry): string {
    return fileIconName(entry, this.isDirectoryExpanded(entry));
  }

  protected rowLabelParts(entry: WorkspaceFilesListEntry): HighlightPart[] {
    return highlightParts(entry.name, this.searchText().trim());
  }

  protected isCurrentFile(entry: WorkspaceFilesListEntry): boolean {
    return this.currentFile()?.path === entry.path;
  }

  protected isHiddenRow(entry: WorkspaceFilesListEntry): boolean {
    return entry.name.startsWith(".");
  }

  protected isRowDisabled(entry: WorkspaceFilesListEntry): boolean {
    return !isExpandableEntry(entry) && !isOpenableEntry(entry);
  }

  protected rowClass(entry: WorkspaceFilesListEntry): string {
    const classes: string[] = [this.theme.row];
    if (this.isRowDisabled(entry)) classes.push(this.theme.rowDisabled);
    if (this.isCurrentFile(entry)) classes.push(this.theme.rowActive);
    if (this.isHiddenRow(entry)) classes.push(this.theme.rowHidden);
    return classes.filter(Boolean).join(" ");
  }

  protected entryAriaExpanded(
    entry: WorkspaceFilesListEntry
  ): boolean | undefined {
    return entry.type === "directory"
      ? this.isDirectoryExpanded(entry)
      : undefined;
  }

  private patchRecord(
    path: string,
    record: FilesTreeDirectoryRecord
  ): void {
    this.entriesByPath.update((records) => ({
      ...records,
      [path]: record,
    }));
  }

  private async listPath(path: string): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const generation = this.workspaceGeneration;
    const seq = (this.listSeq.get(path) ?? 0) + 1;
    this.listSeq.set(path, seq);
    const previous = this.entriesByPath()[path];
    this.patchRecord(path, {
      status: "loading",
      entries: previous?.entries ?? [],
      truncated: previous?.truncated ?? false,
      error: null,
    });
    try {
      const result = await this.transport.list(
        workspaceId,
        path,
        this.workspaceController.signal
      );
      if (
        generation !== this.workspaceGeneration ||
        workspaceId !== this.workspaceId() ||
        this.listSeq.get(path) !== seq
      ) {
        return;
      }
      this.patchRecord(path, {
        status: "ready",
        entries: result.entries,
        truncated: result.truncated,
        error: null,
      });
      if (path === "." && this.pendingDisabledCheck) {
        this.pendingDisabledCheck = false;
        this.watchKey = "";
        this.filesPluginDisabled.set(true);
      }
    } catch (error) {
      if (
        generation !== this.workspaceGeneration ||
        workspaceId !== this.workspaceId() ||
        this.listSeq.get(path) !== seq
      ) {
        return;
      }
      if (isAbortError(error)) return;
      const classified = classifyFilesError(error);
      this.patchRecord(path, {
        status: "error",
        entries: previous?.entries ?? [],
        truncated: previous?.truncated ?? false,
        error: classified,
      });
      if (path === "." && this.pendingDisabledCheck) {
        this.pendingDisabledCheck = false;
        this.scheduleReconnect();
      }
    }
  }

  protected handleReload(): void {
    void this.reloadAll();
  }

  private async reloadAll(): Promise<void> {
    const lists = this.reloadExpanded();
    if (this.searchText().trim()) this.runSearch();
    await lists;
  }

  private async reloadExpanded(): Promise<void> {
    if (!this.workspaceId()) return;
    const paths = new Set<string>([".", ...this.expanded()]);
    await Promise.all([...paths].map((path) => this.listPath(path)));
  }

  private toggleFolder(entry: WorkspaceFilesListEntry): void {
    if (!isExpandableEntry(entry)) return;
    if (this.expanded().has(entry.path)) {
      this.revealSeq += 1;
      this.expanded.update((set) => {
        const next = new Set(set);
        for (const path of [...next]) {
          if (path === entry.path || path.startsWith(`${entry.path}/`)) {
            next.delete(path);
          }
        }
        return next;
      });
      return;
    }
    this.expanded.update((set) => new Set(set).add(entry.path));
    void this.listPath(entry.path);
  }

  protected handleEntryActivate(entry: WorkspaceFilesListEntry): void {
    if (!this.workspaceId()) return;
    if (isExpandableEntry(entry)) {
      this.toggleFolder(entry);
      return;
    }
    if (isOpenableEntry(entry)) {
      this.openFile(entry);
    }
  }

  private syncWatch(
    workspaceId: string | null,
    visible: boolean,
    disabled: boolean,
    dirs: readonly string[]
  ): void {
    if (!workspaceId || !visible || disabled) {
      this.stopWatch();
      return;
    }
    const key = dirs.join("\u0000");
    if (
      key === this.watchKey &&
      (this.watchController !== null ||
        this.reconnectTimer !== null ||
        this.pendingDisabledCheck)
    ) {
      return;
    }
    this.clearReconnectTimer();
    this.openWatch(workspaceId, dirs);
  }

  private openWatch(
    workspaceId: string,
    dirs: readonly string[]
  ): void {
    const key = dirs.join("\u0000");
    const controller = new AbortController();
    const previous = this.watchController;
    this.watchController = controller;
    this.watchKey = key;
    const generation = this.workspaceGeneration;
    const handlers: WorkspaceFilesWatchHandlers = {
      onReady: () => {
        if (this.watchController !== controller) return;
        if (this.reconnecting) {
          this.reconnecting = false;
          this.watchFailures = 0;
          void this.reloadExpanded();
        } else {
          this.watchFailures = 0;
        }
      },
      onChange: (changed) => {
        if (
          this.watchController !== controller ||
          generation !== this.workspaceGeneration
        ) {
          return;
        }
        this.handleWatchChange(changed);
      },
    };
    let promise: Promise<void>;
    try {
      promise = this.transport.watch(
        workspaceId,
        [...dirs],
        handlers,
        controller.signal
      );
    } catch (error) {
      previous?.abort();
      this.handleWatchFailure(controller, error);
      return;
    }
    previous?.abort();
    promise.then(
      () => {
        if (
          this.watchController !== controller ||
          controller.signal.aborted
        ) {
          return;
        }
        this.handleWatchFailure(
          controller,
          new WorkspaceFilesRequestError("The change stream closed")
        );
      },
      (error) => {
        if (
          this.watchController !== controller ||
          controller.signal.aborted
        ) {
          return;
        }
        this.handleWatchFailure(controller, error);
      }
    );
  }

  private handleWatchChange(dirs: readonly string[]): void {
    const expanded = this.expanded();
    for (const dir of dirs) {
      if (dir === "." || expanded.has(dir)) {
        void this.listPath(dir);
      }
    }
  }

  private handleWatchFailure(
    controller: AbortController,
    error: unknown
  ): void {
    if (this.watchController !== controller) return;
    this.watchController = null;
    const status = this.errorStatus(error);
    if (status === 404) {
      const root = this.entriesByPath()["."];
      if (!root || root.status === "loading") {
        this.pendingDisabledCheck = true;
        return;
      }
      if (root.status === "ready") {
        this.watchKey = "";
        this.filesPluginDisabled.set(true);
        return;
      }
    }
    this.scheduleReconnect();
  }

  private errorStatus(error: unknown): number | undefined {
    if (error instanceof WorkspaceFilesRequestError) return error.status;
    if (!error || typeof error !== "object") return undefined;
    const record = error as Record<string, unknown>;
    if (typeof record["status"] === "number") {
      return record["status"] as number;
    }
    if (typeof record["statusCode"] === "number") {
      return record["statusCode"] as number;
    }
    return undefined;
  }

  private scheduleReconnect(): void {
    this.reconnecting = true;
    this.clearReconnectTimer();
    const delay = Math.min(
      RECONNECT_BASE_MS * 2 ** Math.min(this.watchFailures, 10),
      RECONNECT_MAX_MS
    );
    this.watchFailures += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      const workspaceId = this.workspaceId();
      if (!workspaceId || !this.visible() || this.filesPluginDisabled()) {
        return;
      }
      this.openWatch(workspaceId, this.watchedDirs());
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private stopReconnect(): void {
    this.clearReconnectTimer();
    this.reconnecting = false;
    this.watchFailures = 0;
  }

  private stopWatch(): void {
    this.watchController?.abort();
    this.watchController = null;
    this.watchKey = "";
    this.stopReconnect();
  }

  protected handleToggleSearch(): void {
    const next = !this.searchOpen();
    this.searchOpen.set(next);
    if (next) {
      setTimeout(() => this.focusSearchField(), 0);
    } else {
      this.clearSearch();
    }
  }

  protected handleSearchEvent(value: string | undefined): void {
    this.searchText.set(value ?? "");
    this.runSearch();
  }

  protected handleRetrySearch(): void {
    this.runSearch();
  }

  private clearSearch(): void {
    this.searchController?.abort();
    this.searchController = null;
    this.searchText.set("");
    this.searchResult.set(null);
    this.searchError.set(null);
    this.searching.set(false);
    this.searchSettingsOpen.set(false);
  }

  private runSearch(): void {
    const workspaceId = this.workspaceId();
    const query = this.searchText().trim();
    this.searchController?.abort();
    this.searchController = null;
    if (!workspaceId || !query) {
      this.searchResult.set(null);
      this.searchError.set(null);
      this.searching.set(false);
      return;
    }
    const controller = new AbortController();
    this.searchController = controller;
    const generation = this.workspaceGeneration;
    const prefs = this.preferences();
    this.searching.set(true);
    this.searchError.set(null);
    this.transport
      .search(
        workspaceId,
        {
          query,
          exclude: enabledPaths(prefs.rules),
          hidden: prefs.showHidden,
          gitignore: prefs.respectGitignore,
        },
        controller.signal
      )
      .then((result) => {
        if (
          controller.signal.aborted ||
          generation !== this.workspaceGeneration ||
          workspaceId !== this.workspaceId()
        ) {
          return;
        }
        this.searchResult.set(result);
        this.searching.set(false);
      })
      .catch((error: unknown) => {
        if (
          controller.signal.aborted ||
          generation !== this.workspaceGeneration ||
          workspaceId !== this.workspaceId() ||
          isAbortError(error)
        ) {
          return;
        }
        this.searchResult.set(null);
        this.searchError.set(ignoreAbort(error));
        this.searching.set(false);
      });
  }

  protected handleToggleHidden(): void {
    const prefs = this.preferences();
    this.setPreferences(
      { ...prefs, showHidden: !prefs.showHidden },
      "immediate",
      true
    );
  }

  protected handleToggleSearchSettings(): void {
    if (this.searchSettingsOpen()) {
      this.handleCloseSearchSettings();
      return;
    }
    this.searchSettingsOpen.set(true);
  }

  protected handleCloseSearchSettings(): void {
    if (!this.searchSettingsOpen()) return;
    this.searchSettingsOpen.set(false);
    this.persistRuleEdits();
    this.focusAfterSearchSettingsClose();
    if (this.searchText().trim()) this.runSearch();
  }

  /** Returns focus from the removed settings panel to its toggle, or the search field. */
  private focusAfterSearchSettingsClose(): void {
    const toggle = this.host.nativeElement.querySelector<HTMLButtonElement>(
      '[data-testid="workspace-files-search-settings-toggle"] button'
    );
    if (toggle) {
      toggle.focus();
      return;
    }
    this.focusSearchField();
  }

  protected handleNewRuleInput(value: unknown): void {
    this.newRuleText.set(this.eventValue(value));
    this.ruleErrorKey.set(null);
  }

  protected handleAddRule(event?: Event): void {
    event?.preventDefault();
    const result = addRule(this.preferences().rules, this.newRuleText());
    if (result.kind === "invalid") {
      this.ruleErrorKey.set(RULE_ERROR_KEYS[result.reason]);
      return;
    }
    this.ruleErrorKey.set(null);
    this.newRuleText.set("");
    const prefs = this.preferences();
    this.preferences.set({ ...prefs, rules: result.rules });
  }

  protected handleToggleRule(rule: ExclusionRule): void {
    const prefs = this.preferences();
    this.preferences.set({
      ...prefs,
      rules: setRuleEnabled(prefs.rules, rule.path, !rule.enabled),
    });
  }

  protected handleRemoveRule(rule: ExclusionRule): void {
    const prefs = this.preferences();
    this.preferences.set({
      ...prefs,
      rules: removeRule(prefs.rules, rule.path),
    });
  }

  protected handleRestoreRules(): void {
    const prefs = this.preferences();
    this.preferences.set({ ...prefs, rules: defaultRules() });
  }

  protected handleToggleGitignore(): void {
    const prefs = this.preferences();
    this.setPreferences(
      { ...prefs, respectGitignore: !prefs.respectGitignore },
      "immediate",
      true
    );
  }

  private setPreferences(
    next: WorkspaceSearchPreferences,
    persist: "immediate" | "rules" | "none",
    rerun: boolean
  ): void {
    this.preferences.set(next);
    if (persist === "immediate") this.persistImmediateFields();
    else if (persist === "rules") this.persistRuleEdits();
    if (rerun) this.runSearch();
  }

  private persistImmediateFields(): void {
    const current = this.preferences();
    this.storedPreferences = {
      ...this.storedPreferences,
      showHidden: current.showHidden,
      respectGitignore: current.respectGitignore,
    };
    writeWorkspaceSearchPreferences(
      this.storageRoot(),
      this.storedPreferences
    );
  }

  private persistRuleEdits(): void {
    this.storedPreferences = this.preferences();
    writeWorkspaceSearchPreferences(
      this.storageRoot(),
      this.storedPreferences
    );
  }

  private eventValue(value: unknown): string {
    if (typeof value === "string") return value;
    if (value && typeof value === "object" && "value" in value) {
      const raw = (value as { value?: unknown }).value;
      return raw === undefined || raw === null ? "" : String(raw);
    }
    return value === undefined || value === null ? "" : String(value);
  }

  private buildSearchTree(
    result: WorkspaceFilesSearchResult | null
  ): Readonly<Record<string, readonly WorkspaceFilesListEntry[]>> {
    if (!result) return {};
    const map = new Map<string, Map<string, WorkspaceFilesListEntry>>();
    const ensure = (
      fullPath: string,
      type: "file" | "directory"
    ): void => {
      const normalized = fullPath.replace(/^\/+|\/+$/g, "");
      if (!normalized) return;
      const segments = normalized.split("/").filter(Boolean);
      let parent = ".";
      for (let index = 0; index < segments.length; index += 1) {
        const segment = segments[index];
        const currentPath = segments.slice(0, index + 1).join("/");
        const last = index === segments.length - 1;
        const entryType = last ? type : "directory";
        if (!map.has(parent)) map.set(parent, new Map());
        const siblings = map.get(parent)!;
        const existing = siblings.get(currentPath);
        if (!existing) {
          siblings.set(currentPath, {
            name: segment,
            path: currentPath,
            type: entryType,
          });
        } else if (!last || entryType === "directory") {
          if (existing.type !== "directory") {
            siblings.set(currentPath, { ...existing, type: "directory" });
          }
        }
        parent = currentPath;
      }
    };
    for (const match of result.matches) {
      ensure(match.path, match.type);
    }
    const out: Record<string, WorkspaceFilesListEntry[]> = {};
    for (const [dir, children] of map) {
      out[dir] = orderEntries([...children.values()]);
    }
    return out;
  }

  private loadApps(): void {
    if (!this.transport.apps) {
      this.openWithApps.set([]);
      this.openWithAvailable.set(false);
      return;
    }
    this.appsController?.abort();
    const controller = new AbortController();
    this.appsController = controller;
    const generation = this.workspaceGeneration;
    this.openWithAvailable.set(false);
    this.transport
      .apps(controller.signal)
      .then((result) => {
        if (
          controller.signal.aborted ||
          generation !== this.workspaceGeneration ||
          controller !== this.appsController
        ) {
          return;
        }
        const apps = Array.isArray(result?.apps)
          ? result.apps.filter(
              (app): app is WorkspaceFilesOpenWithApp =>
                !!app &&
                typeof app.id === "string" &&
                typeof app.name === "string" &&
                typeof app.kind === "string"
            )
          : [];
        this.openWithApps.set(apps);
        this.openWithAvailable.set(true);
      })
      .catch(() => {
        if (
          controller.signal.aborted ||
          generation !== this.workspaceGeneration ||
          controller !== this.appsController
        ) {
          return;
        }
        this.openWithApps.set([]);
        this.openWithAvailable.set(false);
      });
  }

  private resolvePreferredApp(
    apps: readonly WorkspaceFilesOpenWithApp[],
    defaultEditor: string | null
  ): WorkspaceFilesOpenWithApp | null {
    if (defaultEditor) {
      const preferred = apps.find((app) => app.id === defaultEditor);
      if (preferred) return preferred;
    }
    return apps.find((app) => app.kind === "file-manager") ?? null;
  }

  protected openFile(entry: WorkspaceFilesListEntry): void {
    if (!isOpenableEntry(entry) || !this.workspaceId()) return;
    this.fileSelected.emit(entry);
    this.currentFile.set(entry);
    if (this.layoutMode() === "fill") this.treeVisible.set(false);
    void this.revealCurrentFile(entry);
    this.loadCurrentFile(entry);
  }

  private loadCurrentFile(entry: WorkspaceFilesListEntry): void {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    this.fileController?.abort();
    this.revokeCurrentImage();
    const controller = new AbortController();
    this.fileController = controller;
    const generation = this.workspaceGeneration;
    const kind = filePreviewKind(entry.path);
    this.fileKind.set(kind);
    this.fileText.set("");
    this.fileImageUrl.set(null);
    this.fileError.set(null);
    this.fileLoading.set(true);
    const stale = (): boolean =>
      controller.signal.aborted ||
      generation !== this.workspaceGeneration ||
      workspaceId !== this.workspaceId() ||
      this.currentFile()?.path !== entry.path;
    if (kind === "image") {
      this.transport
        .blob(workspaceId, entry.path, controller.signal)
        .then((blob) => {
          if (stale()) return;
          if (
            typeof URL !== "undefined" &&
            typeof URL.createObjectURL === "function"
          ) {
            const url = URL.createObjectURL(blob);
            this.objectUrls.add(url);
            this.fileImageUrl.set(url);
          }
          this.fileLoading.set(false);
        })
        .catch((error: unknown) => {
          if (stale() || isAbortError(error)) return;
          this.fileError.set(ignoreAbort(error));
          this.fileLoading.set(false);
        });
      return;
    }
    this.transport
      .read(workspaceId, entry.path, undefined, controller.signal)
      .then((text) => {
        if (stale()) return;
        this.fileText.set(text.text);
        this.fileLoading.set(false);
      })
      .catch((error: unknown) => {
        if (stale() || isAbortError(error)) return;
        this.fileError.set(ignoreAbort(error));
        this.fileLoading.set(false);
      });
  }

  protected handleRetryFile(): void {
    const file = this.currentFile();
    if (file) this.loadCurrentFile(file);
  }

  protected handleCloseFile(): void {
    this.fileController?.abort();
    this.fileController = null;
    this.revokeCurrentImage();
    this.revealSeq += 1;
    this.currentFile.set(null);
    this.fileText.set("");
    this.fileError.set(null);
    this.fileLoading.set(false);
    this.treeVisible.set(true);
  }

  protected handleToggleTree(): void {
    this.treeVisible.update((visible) => !visible);
  }

  private async revealCurrentFile(
    file: WorkspaceFilesListEntry
  ): Promise<void> {
    const token = ++this.revealSeq;
    if (!this.workspaceId()) return;
    const segments = file.path.split("/").filter(Boolean);
    for (let index = 1; index < segments.length; index += 1) {
      if (token !== this.revealSeq || this.currentFile()?.path !== file.path) {
        return;
      }
      const ancestor = segments.slice(0, index).join("/");
      if (!this.expanded().has(ancestor)) {
        this.expanded.update((set) => new Set(set).add(ancestor));
        await this.listPath(ancestor);
      }
      if (
        token !== this.revealSeq ||
        !this.expanded().has(ancestor) ||
        this.currentFile()?.path !== file.path
      ) {
        return;
      }
    }
    if (token !== this.revealSeq || this.currentFile()?.path !== file.path) {
      return;
    }
    setTimeout(() => {
      if (token !== this.revealSeq || this.currentFile()?.path !== file.path) {
        return;
      }
      this.scrollRow(file.path);
    }, 0);
  }

  protected treePaneClass(): string {
    const mode = this.layoutMode();
    if (mode === "push") {
      return `${this.theme.treePane} ${this.theme.treePanePush}`;
    }
    if (mode === "overlay") {
      return `${this.theme.treePane} ${this.theme.treePaneOverlay}`;
    }
    return `${this.theme.treePane} ${this.theme.treePaneFill}`;
  }

  protected treePaneStyle(): Record<string, string> {
    if (this.layoutMode() === "fill") return {};
    return { width: `${this.treeWidth()}px` };
  }

  protected separatorStyle(): Record<string, string> {
    return { left: `${this.treeWidth()}px` };
  }

  protected menuStyle(): Record<string, string> {
    const menu = this.contextMenu();
    if (!menu) return {};
    return { left: `${menu.left}px`, top: `${menu.top}px` };
  }

  protected handleEntryContextMenu(
    event: MouseEvent,
    entry: WorkspaceFilesListEntry
  ): void {
    if (!this.workspaceId()) return;
    event.preventDefault();
    event.stopPropagation();
    this.openContextMenu(entry, event.clientX, event.clientY);
  }

  private openContextMenu(
    entry: WorkspaceFilesListEntry,
    x: number,
    y: number
  ): void {
    const viewportWidth =
      typeof window !== "undefined" && window.innerWidth
        ? window.innerWidth
        : 1024;
    const viewportHeight =
      typeof window !== "undefined" && window.innerHeight
        ? window.innerHeight
        : 768;
    const menuWidth = 224;
    const menuHeight = 284;
    const left = Math.max(
      4,
      Math.min(x, Math.max(4, viewportWidth - menuWidth - 4))
    );
    const top = Math.max(
      4,
      Math.min(y, Math.max(4, viewportHeight - menuHeight - 4))
    );
    this.alertMessage.set(null);
    this.statusKey.set(null);
    this.contextMenu.set({ entry, left, top });
  }

  protected handleCloseMenu(): void {
    const menu = this.contextMenu();
    if (!menu) return;
    this.contextMenu.set(null);
    this.focusRow(menu.entry.path);
  }

  protected handleMenuKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.handleCloseMenu();
    }
  }

  protected handleMenuAction(action: MenuAction): void {
    const menu = this.contextMenu();
    if (!menu) return;
    const entry = menu.entry;
    this.handleCloseMenu();
    void this.executeMenuAction(action, entry);
  }

  protected canAddToChat(entry: WorkspaceFilesListEntry): boolean {
    return (
      !!this.chatReceiver &&
      !this.filesPluginDisabled() &&
      canMentionPath(entry.path)
    );
  }

  private async executeMenuAction(
    action: MenuAction,
    entry: WorkspaceFilesListEntry
  ): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    this.alertMessage.set(null);
    this.statusKey.set(null);
    try {
      switch (action) {
        case "open":
          this.openFile(entry);
          return;
        case "reveal":
          await this.transport.reveal(workspaceId, entry.path);
          return;
        case "open-in": {
          const app = this.preferredApp();
          if (!app) return;
          await this.transport.launch(workspaceId, app.id, entry.path);
          return;
        }
        case "copy-path": {
          const absolute = this.absolutePath(entry.path);
          await navigator.clipboard.writeText(absolute);
          this.statusKey.set("harness.workspaces.files.copied");
          return;
        }
        case "add-to-chat":
          if (!this.chatReceiver || !canMentionPath(entry.path)) return;
          this.chatReceiver.addReference(entry.path);
          return;
        case "download":
          await this.saveDownload(workspaceId, entry);
          return;
        case "save-as":
          await this.saveFileAs(workspaceId, entry);
          return;
      }
    } catch (error: unknown) {
      if (isAbortError(error)) return;
      const app = this.preferredApp();
      this.alertMessage.set({
        actionKey: MENU_ACTION_KEYS[action],
        ...(action === "open-in" && app
          ? { params: { app: app.name } }
          : {}),
        reason: ignoreAbort(error) || this.errorReason(error),
      });
    }
  }

  private absolutePath(relative: string): string {
    const root = this.workspacePath().trim();
    if (!root) return relative;
    if (!relative || relative === ".") return root;
    const separator = root.includes("\\") ? "\\" : "/";
    const trimmed = root.replace(/[\\/]+$/u, "");
    if (!trimmed) return `${separator}${relative}`;
    return `${trimmed}${separator}${relative}`;
  }

  private async saveDownload(
    workspaceId: string,
    entry: WorkspaceFilesListEntry
  ): Promise<void> {
    const blob = await this.transport.download(workspaceId, entry.path);
    this.triggerDownload(blob, entry.name);
  }

  private triggerDownload(blob: Blob, filename: string): void {
    if (
      typeof document === "undefined" ||
      typeof URL === "undefined" ||
      typeof URL.createObjectURL !== "function"
    ) {
      return;
    }
    const url = URL.createObjectURL(blob);
    this.objectUrls.add(url);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    // The click has handed the blob to the browser; release the URL on the next turn.
    setTimeout(() => this.revokeObjectUrl(url), 0);
  }

  private async saveFileAs(
    workspaceId: string,
    entry: WorkspaceFilesListEntry
  ): Promise<void> {
    const picker = (
      globalThis as unknown as { showSaveFilePicker?: SaveFilePicker }
    ).showSaveFilePicker;
    if (typeof picker !== "function") {
      await this.saveDownload(workspaceId, entry);
      return;
    }
    const blob = await this.transport.download(workspaceId, entry.path);
    const handle = await picker({ suggestedName: entry.name });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
  }

  private errorReason(error: unknown): string {
    if (error instanceof Error && error.message) return error.message;
    return harnessErrorMessage(error);
  }

  private revokeCurrentImage(): void {
    const url = this.fileImageUrl();
    if (!url) return;
    this.fileImageUrl.set(null);
    this.revokeObjectUrl(url);
  }

  private revokeObjectUrl(url: string): void {
    this.objectUrls.delete(url);
    if (
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // The URL may already be revoked.
      }
    }
  }

  private revokeAllObjectUrls(): void {
    for (const url of [...this.objectUrls]) {
      this.revokeObjectUrl(url);
    }
    this.objectUrls.clear();
  }

  protected handleRootKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented) return;
    const target = event.target as HTMLElement | null;
    const inSearch = !!target?.closest("ngx-decaf-searchbar");
    if (event.key === "Escape") {
      if (this.searchSettingsOpen()) {
        event.preventDefault();
        this.handleCloseSearchSettings();
        return;
      }
      if (inSearch && this.searchText().trim()) {
        event.preventDefault();
        this.clearSearchField();
      }
      return;
    }
    if (!inSearch) return;
    if (
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      this.focusFirstRow();
    }
  }

  private clearSearchField(): void {
    const bar = this.searchbar();
    if (bar) {
      bar.handleClear();
      return;
    }
    this.searchText.set("");
    this.runSearch();
  }

  protected handleEntryKeydown(
    event: KeyboardEvent,
    entry: WorkspaceFilesListEntry
  ): void {
    if (
      event.key === "ContextMenu" ||
      (event.shiftKey && event.key === "F10")
    ) {
      event.preventDefault();
      event.stopPropagation();
      const host = this.rowHostFor(entry.path);
      const rect = host?.getBoundingClientRect();
      this.openContextMenu(
        entry,
        (rect?.left ?? 0) + 8,
        rect?.bottom ?? 0
      );
      return;
    }
    if (
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      this.handleEntryActivate(entry);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      this.moveRowFocus(entry.path, event.key === "ArrowDown" ? 1 : -1);
    }
  }

  protected handleSeparatorKeydown(event: KeyboardEvent): void {
    let next: number | null = null;
    if (event.key === "ArrowLeft") next = this.treeWidth() - NAVIGATOR_STEP;
    else if (event.key === "ArrowRight") next = this.treeWidth() + NAVIGATOR_STEP;
    else if (event.key === "Home") next = this.geometry().min;
    else if (event.key === "End") next = this.geometry().max;
    if (next === null) return;
    event.preventDefault();
    this.setClampedWidth(next);
  }

  protected handleSeparatorPointerDown(event: MouseEvent): void {
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = this.treeWidth();
    const move = (moveEvent: MouseEvent): void => {
      this.setClampedWidth(startWidth + (moveEvent.clientX - startX));
    };
    const up = (): void => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      this.dragCleanup = null;
    };
    this.dragCleanup?.();
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    this.dragCleanup = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
    };
  }

  private setClampedWidth(value: number): void {
    this.preferredWidth.set(clampNavigatorWidth(value, this.geometry()));
  }

  private focusSearchField(): void {
    const bar = this.searchbar();
    if (bar) {
      bar.setFocus();
      return;
    }
    this.host.nativeElement
      .querySelector<HTMLInputElement>("ngx-decaf-searchbar input")
      ?.focus();
  }

  private focusFirstRow(): void {
    const first = this.rowHosts()[0];
    first?.querySelector<HTMLButtonElement>("button")?.focus();
  }

  private moveRowFocus(path: string, delta: number): void {
    const hosts = this.rowHosts();
    const index = hosts.findIndex(
      (host) => host.getAttribute("data-path") === path
    );
    if (index < 0) return;
    if (delta < 0 && index === 0) {
      this.focusSearchField();
      return;
    }
    const targetIndex = Math.max(
      0,
      Math.min(hosts.length - 1, index + delta)
    );
    hosts[targetIndex]
      ?.querySelector<HTMLButtonElement>("button")
      ?.focus();
  }

  private rowHosts(): HTMLElement[] {
    return Array.from(
      this.host.nativeElement.querySelectorAll<HTMLElement>(
        '[data-testid="workspace-files-entry"]'
      )
    ).filter(
      (host) => !host.querySelector<HTMLButtonElement>("button")?.disabled
    );
  }

  private rowHostFor(path: string): HTMLElement | null {
    return (
      Array.from(
        this.host.nativeElement.querySelectorAll<HTMLElement>(
          '[data-testid="workspace-files-entry"]'
        )
      ).find((host) => host.getAttribute("data-path") === path) ?? null
    );
  }

  private focusRow(path: string): void {
    this.rowHostFor(path)?.querySelector<HTMLButtonElement>("button")?.focus();
  }

  private scrollRow(path: string): void {
    const host = this.rowHostFor(path);
    const target =
      host?.querySelector<HTMLElement>("button") ?? host ?? null;
    if (target && typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ block: "nearest" });
    }
  }
}
