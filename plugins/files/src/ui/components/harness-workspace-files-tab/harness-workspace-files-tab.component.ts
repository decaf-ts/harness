/**
 * @module harness-files/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component
 * @description Harness workspace files tab (`ngx-decaf-harness-workspace-files-tab`).
 * @summary Host-agnostic workspace files navigator built on the files plugin
 * transport. The tree hangs from a root row, lists through the tree route
 * (core list route when the plugin is off), opens a folder once it is listed,
 * remembers the folders open below a closed one, and sorts by name or type with
 * folders first. The header keeps the search field on screen with the hidden
 * entries, rules and sort controls, refresh and the open-with split button;
 * search covers the whole workspace with exclusions, `.gitignore` respect and
 * match highlights; reachable folders follow the change stream and are listed
 * again when the window gets the focus. With the optional tabs host, `openInPlace`
 * chooses between a tab per file (off, default) and opening in this tab. Installed
 * extras render Word, PowerPoint, spreadsheet and rich PDF documents in the
 * sandboxed frame, and name the missing extra when one is absent.
 * @class HarnessWorkspaceFilesTab
 * @category Harness Files
 */
import { CommonModule } from "@angular/common";
import { DomSanitizer } from "@angular/platform-browser";
import type { SafeResourceUrl } from "@angular/platform-browser";
import { TranslateService } from "@ngx-translate/core";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EnvironmentInjector,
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
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfSearchbarComponent,
  DcfTooltipDirective,
  DcfTranslatePipe,
  presentModalConfirm,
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
  WORKSPACE_FILES_UPLOAD_MAX_BYTES,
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
  DEFAULT_FILES_TREE_SORT,
  classifyFilesError,
  fileIconName,
  fileIconTone,
  highlightParts,
  isExpandableEntry,
  isOpenableEntry,
  levelState,
  orderEntries,
} from "../../helpers/files-tree";
import type {
  FilesTreeDirectoryRecord,
  FilesTreeEntry,
  FilesTreeSort,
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
import { uploadItemsFromDrop, uploadItemsFromFiles } from "../../helpers/upload-items";
import type { UploadItem } from "../../helpers/upload-items";
import { hasUnsavedText } from "../../helpers/file-buffers";
import { WORKSPACE_FILES_CHAT } from "../../transport/workspace-files-chat";
import { mediaTypeOf } from "../../helpers/markdown-media";
import { WORKSPACE_FILES_TABS } from "../../transport/workspace-files-tabs";
import { WORKSPACE_FILES_TRANSPORT } from "../../transport/workspace-files.transport";
import { WORKSPACE_FILES_EXTRAS } from "../../transport/files-extras.transport";
import { FILES_EXTRA_LABEL_KEYS } from "../../../shared/extras";
import type { FilesExtraId } from "../../../shared/extras";
import {
  documentExtraFiles,
  documentViewerForPath,
  missingExtraKey,
} from "../../helpers/document-frame";
import type { DocumentCodeFile, DocumentViewer } from "../../helpers/document-frame";
import { DcfHarnessFileEditorComponent } from "../harness-file-editor/harness-file-editor.component";
import type { FileEditorContent } from "../harness-file-editor/harness-file-editor.component";
import { DcfHarnessFileFrameComponent } from "../harness-file-frame/harness-file-frame.component";
import type { IHarnessWorkspaceFilesTabTheme } from "./theme";
import { harnessWorkspaceFilesTabTheme } from "./theme";

/** One row menu item. */
/** Most lines a large text shows; past it the file is downloaded. */
const PREVIEW_MAX_ROWS = 50_000;

interface MenuItem {
  readonly id: string;
  readonly icon: string;
  /** Translation key; absent for an application, shown by its `name`. */
  readonly key?: string;
  readonly name?: string;
  readonly separatorBefore?: boolean;
  readonly run: () => unknown;
}

interface ContextMenuState {
  readonly entry: WorkspaceFilesListEntry;
  readonly left: number;
  readonly top: number;
  /** Whether the menu shows the applications of `Open with`. */
  readonly apps: boolean;
}

interface AlertMessage {
  readonly actionKey: string;
  readonly params?: Readonly<Record<string, string>>;
  readonly reason: string;
}

type SaveFilePicker = (options: { suggestedName?: string }) => Promise<{
  createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
}>;

const RULE_ERROR_KEYS: Readonly<Record<RuleInvalidReason, string>> = {
  empty: "harness.workspaces.files.settings.invalid.empty",
  nul: "harness.workspaces.files.settings.invalid.nul",
  absolute: "harness.workspaces.files.settings.invalid.absolute",
  parent: "harness.workspaces.files.settings.invalid.parent",
  glob: "harness.workspaces.files.settings.invalid.glob",
};


/** How long the line of a successful upload stays. */
const UPLOAD_HINT_MS = 3500;

/** How long a row shows that its path was copied. */
const COPIED_MS = 1200;

const ERROR_KINDS: Readonly<
  Record<FilesTreeError["kind"], string>
> = {
  "not-found": "harness.workspaces.files.error.notFound",
  outside: "harness.workspaces.files.error.outside",
  "not-directory": "harness.workspaces.files.error.notDirectory",
  other: "harness.workspaces.files.error.other",
};

/** How long a folder waits for its listing before it opens with a loading line. */
const OPEN_WAIT_MS = 2000;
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
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfSearchbarComponent,
    DcfTooltipDirective,
    DcfTranslatePipe,
    DcfHarnessFileEditorComponent,
    DcfHarnessFileFrameComponent,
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
  private readonly extrasTransport = inject(WORKSPACE_FILES_EXTRAS);
  private readonly chatReceiver = inject(WORKSPACE_FILES_CHAT, {
    optional: true,
  });
  private readonly tabs = inject(WORKSPACE_FILES_TABS, { optional: true });
  private readonly translate = inject(TranslateService);
  /** With a tab host the strip closes the file; the header has no second close. */
  protected readonly hostedInTabs = !!this.tabs;
  private readonly injector = inject(EnvironmentInjector);
  /** Upload in progress; a second one waits until it ends. */
  protected readonly uploading = signal<{
    readonly done: number;
    readonly total: number;
    readonly name: string;
  } | null>(null);
  /** Result line of the last upload, as a translation key and its parameters. */
  protected readonly uploadResult = signal<{
    readonly key: string;
    readonly params: Readonly<Record<string, unknown>>;
    readonly failed: boolean;
  } | null>(null);
  /** Folder under a drag, or `null`. */
  protected readonly dropFolder = signal<string | null>(null);
  private uploadController: AbortController | null = null;
  private uploadFolderTarget = ".";
  private readonly filePicker = viewChild<ElementRef<HTMLInputElement>>("filePicker");
  private readonly folderPicker = viewChild<ElementRef<HTMLInputElement>>("folderPicker");
  /** The name field of the tree: a rename, or a new entry inside `path`. */
  protected readonly naming = signal<{
    readonly mode: "rename" | "file" | "directory";
    readonly path: string;
    readonly initial: string;
    readonly errorKey: string | null;
  } | null>(null);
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

  /** A file the host asks this tab to show; a new `token` asks again. */
  readonly openRequest = input<{
    readonly path: string;
    readonly line?: number;
    readonly lineEnd?: number;
    /** The shown file was renamed to `path`: follow it, keeping the unsaved text. */
    readonly renamedFrom?: string;
    readonly token: number;
  } | null>(null);
  private servedRequest: number | null = null;

  /** The file that was open in place when this tab was last shown. */
  readonly savedState = input<{ readonly path?: string } | undefined>(undefined);
  /** Keeps the file open in place with the tab. */
  readonly saveState = input<((state: unknown) => void) | undefined>(undefined);
  private restored = false;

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
  /** Sort order of the tree levels. */
  protected readonly sort = signal<FilesTreeSort>(DEFAULT_FILES_TREE_SORT);
  /** Whether the sort menu is open. */
  protected readonly sortMenuOpen = signal(false);
  private readonly pendingOpen = new Set<string>();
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
  /** Content the editor shows; `null` for an image, a preview-only read or a binary file. */
  protected readonly fileContent = signal<FileEditorContent | null>(null);
  /** Object URL of the current PDF, trusted for the viewer of the browser. */
  protected readonly filePdfUrl = signal<SafeResourceUrl | null>(null);
  private readonly sanitizer = inject(DomSanitizer);
  /** Why the current file cannot be shown as text, as a translation key. */
  protected readonly fileNoticeKey = signal<string | null>(null);
  private readonly editor = viewChild(DcfHarnessFileEditorComponent);
  /** Lines the last open request asked to show. */
  protected readonly revealLines = signal<{ start: number; end: number } | null>(null);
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
  /** Whether the tree is open beside a file; closed until the user opens it, then kept. */
  protected readonly treeVisible = signal(false);
  /** Preferred tree width in pixels; clamped by the geometry bounds. */
  private readonly preferredWidth = signal(NAVIGATOR_DEFAULT_WIDTH);
  /** Open context menu state, or `null`. */
  protected readonly contextMenu = signal<ContextMenuState | null>(null);
  /** Last action failure alert, or `null`. */
  protected readonly alertMessage = signal<AlertMessage | null>(null);
  /** Path whose row shows that it was copied, or `null`. */
  protected readonly copiedPath = signal<string | null>(null);
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;
  /** Application ids kept on the first level of the row menus. */
  protected readonly pinnedApps = signal<readonly string[]>([]);
  /** Whether a file opens in place in the tab instead of in a tab of its own. */
  protected readonly openInPlace = signal(false);
  /** State of each extra of the files plugin, as the last list read answered it. */
  protected readonly extrasState = signal<Readonly<Record<string, string>>>({});
  /** Document rendered in the sandboxed frame, or `null`. */
  protected readonly frameState = signal<{
    readonly viewer: DocumentViewer;
    readonly files: readonly DocumentCodeFile[];
    readonly data: ArrayBuffer;
    readonly filename: string;
  } | null>(null);
  /** Extra missing for the current document, as the notice names it. */
  protected readonly missingExtra = signal<FilesExtraId | null>(null);
  /** Whether the PDF uses the viewer of the browser instead of the rich one. */
  protected readonly pdfBrowser = signal(false);
  /** Whether the extras list was read since the workspace opened. */
  private extrasLoaded = false;
  /** Frame on screen: absent while the rich PDF asks for the browser viewer. */
  protected readonly shownFrame = computed(() => {
    const frame = this.frameState();
    return frame && !(frame.viewer === "pdf" && this.pdfBrowser()) ? frame : null;
  });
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

  /** A file tab with its tree closed shows the file alone. */
  protected readonly headerShown = computed(
    () => !this.tabs || !this.currentFile() || this.treeVisible()
  );
  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );
  /** Whether the search also looks into hidden entries (the eye); the tree always lists them. */
  protected readonly showHidden = computed(() => this.preferences().showHidden);
  /** Root path used as the preference key. */
  private readonly storageRoot = computed(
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
  /** Whether the editor renders: it then draws the single header row of the file. */
  protected readonly editorShown = computed(
    () =>
      !!this.fileContent() &&
      !this.fileLoading() &&
      !this.fileError() &&
      !this.fileNoticeKey() &&
      !this.filePdfUrl()
  );
  /** Where the next page of a large text starts; `null` for a file shown whole. */
  protected readonly paged = signal<{ next: number; eof: boolean; loading: boolean } | null>(null);
  /** Whether a large text stopped at the most lines the view holds. */
  protected readonly pagedFull = computed(
    () => !!this.paged() && this.fileText().split("\n").length > PREVIEW_MAX_ROWS
  );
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
  /** Whether rows offer the add-to-chat button. */
  protected readonly canUseChat = computed(
    () => !!this.chatReceiver && !this.filesPluginDisabled()
  );
  /** Items of the open row menu, in their fixed order (AC 210). */
  protected readonly menuItems = computed<readonly MenuItem[]>(() => {
    const menu = this.contextMenu();
    return menu ? this.itemsFor(menu.entry) : [];
  });
  /** Whether the rule list differs from the default list. */
  protected readonly settingsRulesChanged = computed(
    () => !isDefaultRules(this.preferences().rules)
  );
  /** Name of the workspace folder, shown on the root row. */
  protected readonly rootName = computed(() => {
    const path = (this.workspacePath() || this.workspaceId() || "").replace(/[\\/]+$/u, "");
    return path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
  });
  /** Workspace path split into subdued folders and the last segment. */
  protected readonly pathParts = computed(() => {
    const path = this.workspacePath() || this.workspaceId() || "";
    const index = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
    return { prefix: path.slice(0, index + 1), leaf: path.slice(index + 1) };
  });
  /** Watched directories: the root and every expanded directory in tree order, at most 64. */
  private readonly watchedDirs = computed<readonly string[]>(() => {
    return this.reachableDirs(".", WORKSPACE_FILES_CHANGE_LIMITS.maxDirs);
  });

  /**
   * The folder and every expanded folder reachable below it, in tree order. A
   * folder remembered as open under a closed parent is not reachable.
   */
  private reachableDirs(root: string, max = Number.MAX_SAFE_INTEGER): string[] {
    const expanded = this.expanded();
    const records = this.entriesByPath();
    const dirs: string[] = [root];
    const visit = (path: string): void => {
      for (const entry of orderEntries(records[path]?.entries ?? [], this.sort())) {
        if (dirs.length >= max) return;
        if (entry.type !== "directory" || !expanded.has(entry.path)) continue;
        if (!dirs.includes(entry.path)) dirs.push(entry.path);
        visit(entry.path);
      }
    };
    visit(root);
    return dirs;
  }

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
        setTimeout(() => this.focusSearchField(), 0);
      });
    });
    const onWindowFocus = (): void => {
      if (this.visible()) {
        void this.reloadExpanded();
        void this.loadExtras();
      }
    };
    window.addEventListener("focus", onWindowFocus);
    this.destroyRef.onDestroy(() => window.removeEventListener("focus", onWindowFocus));
    effect(() => {
      const request = this.openRequest();
      if (!request || !this.workspaceId() || request.token === this.servedRequest) return;
      this.servedRequest = request.token;
      const { path, line, lineEnd, renamedFrom } = request;
      const shown = untracked(() => this.currentFile()?.path);
      if (renamedFrom && shown === renamedFrom) {
        untracked(() => this.followRename(renamedFrom, path));
        return;
      }
      this.revealLines.set(line ? { start: line, end: lineEnd ?? line } : null);
      untracked(() =>
        this.openHere({ name: path.slice(path.lastIndexOf("/") + 1), path, type: "file" })
      );
    });
    effect(() => {
      // Once, when the workspace is known: the file opened in place comes back.
      if (!this.workspaceId() || this.restored) return;
      this.restored = true;
      untracked(() => {
        const path = this.savedState()?.path;
        if (path && !this.openRequest()) {
          this.openHere({ name: path.slice(path.lastIndexOf("/") + 1), path, type: "file" });
        }
      });
    });
    effect(() => {
      const path = this.currentFile()?.path;
      const save = this.saveState();
      // A tab of one file says which by its request.
      if (!this.restored || this.openRequest()) return;
      untracked(() => save?.(path ? { path } : undefined));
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
      this.loadPinnedApps();
      void this.loadExtras();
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
    this.sortMenuOpen.set(false);
    this.naming.set(null);
    this.uploadController?.abort();
    this.uploading.set(null);
    this.uploadResult.set(null);
    this.dropFolder.set(null);
    this.pendingOpen.clear();
    this.searchbar()?.handleClear();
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
    this.fileContent.set(null);
    this.fileNoticeKey.set(null);
    this.paged.set(null);
    this.filePdfUrl.set(null);
    this.fileImageUrl.set(null);
    this.fileLoading.set(false);
    this.fileError.set(null);
    this.contextMenu.set(null);
    this.alertMessage.set(null);
    this.clearCopied();
    this.pinnedApps.set([]);
    this.openInPlace.set(false);
    this.extrasLoaded = false;
    this.extrasState.set({});
    this.frameState.set(null);
    this.missingExtra.set(null);
    this.pdfBrowser.set(false);
    this.treeVisible.set(false);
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
    this.clearCopied();
    this.revokeAllObjectUrls();
    this.resizeCleanup?.();
    this.resizeCleanup = null;
    this.dragCleanup?.();
    this.dragCleanup = null;
  }

  protected recordFor(path: string): FilesTreeDirectoryRecord | undefined {
    return this.entriesByPath()[path];
  }

  protected rowsFor(path: string): readonly FilesTreeEntry[] {
    return orderEntries(this.recordFor(path)?.entries ?? [], this.sort());
  }

  protected levelStateFor(path: string) {
    return levelState(this.recordFor(path), true);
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

  /** Colour classes of the row's type icon. */
  protected rowTone(entry: WorkspaceFilesListEntry): string {
    return `${this.theme.rowIcon} ${fileIconTone(entry)}`;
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

  protected isRowDisabled(entry: FilesTreeEntry): boolean {
    return !entry.broken && !isExpandableEntry(entry) && !isOpenableEntry(entry);
  }

  protected rowClass(entry: WorkspaceFilesListEntry): string {
    const classes: string[] = [this.theme.row];
    if (this.isRowDisabled(entry)) classes.push(this.theme.rowDisabled);
    if (this.isCurrentFile(entry)) classes.push(this.theme.rowActive);
    if (this.dropFolder() === entry.path) classes.push(this.theme.rowDrop);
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
      const result = await this.fetchLevel(workspaceId, path);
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

  /**
   * Lists one folder with the plugin tree route (excluded patterns, links); a
   * `404` falls back to the core list route, which works while the plugin is off.
   */
  private async fetchLevel(
    workspaceId: string,
    path: string
  ): Promise<{ entries: readonly FilesTreeEntry[]; truncated: boolean }> {
    const signal = this.workspaceController.signal;
    if (!this.filesPluginDisabled()) {
      try {
        return await this.transport.tree(workspaceId, path, signal);
      } catch (error) {
        if (this.errorStatus(error) !== 404) throw error;
      }
    }
    return this.transport.list(workspaceId, path, signal);
  }

  /** Entries of the sort menu, in their fixed order. */
  protected readonly sortOptions = [
    { id: "name", key: "harness.workspaces.files.sort.name" },
    { id: "type", key: "harness.workspaces.files.sort.type" },
    { id: "dirsFirst", key: "harness.workspaces.files.sort.foldersFirst" },
  ] as const;

  protected isSortSelected(id: "name" | "type" | "dirsFirst"): boolean {
    return id === "dirsFirst" ? this.sort().dirsFirst : this.sort().key === id;
  }

  protected handleSort(change: "name" | "type" | "dirsFirst"): void {
    this.sort.update((sort) =>
      change === "dirsFirst"
        ? { ...sort, dirsFirst: !sort.dirsFirst }
        : { ...sort, key: change }
    );
    this.sortMenuOpen.set(false);
  }

  protected handleToggleSortMenu(): void {
    this.sortMenuOpen.update((open) => !open);
  }

  protected handleReload(): void {
    void this.reloadAll();
  }

  private async reloadAll(): Promise<void> {
    const lists = this.reloadExpanded();
    void this.loadExtras();
    if (this.searchText().trim()) this.runSearch();
    await lists;
  }

  private async reloadExpanded(): Promise<void> {
    if (!this.workspaceId()) return;
    await Promise.all(this.reachableDirs(".").map((path) => this.listPath(path)));
  }

  private toggleFolder(entry: WorkspaceFilesListEntry): void {
    if (!isExpandableEntry(entry)) return;
    if (this.expanded().has(entry.path)) {
      this.revealSeq += 1;
      this.expanded.update((set) => {
        const next = new Set(set);
        next.delete(entry.path);
        return next;
      });
      return;
    }
    void this.openFolder(entry.path);
  }

  /**
   * Opens a folder once its listing answers, or after {@link OPEN_WAIT_MS} with
   * a loading line; a folder that lists empty stays closed (AC 203). Folders
   * remembered as open below it are listed again.
   */
  private async openFolder(path: string): Promise<void> {
    const generation = this.workspaceGeneration;
    const expand = (): void => {
      this.expanded.update((set) => new Set(set).add(path));
    };
    const cached = this.recordFor(path);
    if (cached?.status === "ready" && cached.entries.length > 0) {
      expand();
      for (const dir of this.reachableDirs(path)) void this.listPath(dir);
      return;
    }
    if (this.pendingOpen.has(path)) return;
    this.pendingOpen.add(path);
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      this.listPath(path),
      new Promise<void>((resolve) => (timer = setTimeout(resolve, OPEN_WAIT_MS))),
    ]);
    clearTimeout(timer);
    this.pendingOpen.delete(path);
    if (generation !== this.workspaceGeneration) return;
    const record = this.recordFor(path);
    if (record?.status === "ready" && record.entries.length === 0) return;
    expand();
    for (const dir of this.reachableDirs(path).slice(1)) void this.listPath(dir);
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
    const shown = new Set(this.reachableDirs("."));
    for (const dir of dirs) {
      if (shown.has(dir)) {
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

  private loadPinnedApps(): void {
    const generation = this.workspaceGeneration;
    Promise.resolve()
      .then(() => this.transport.settings(this.workspaceController.signal))
      .then((settings) => {
        if (generation !== this.workspaceGeneration) return;
        this.pinnedApps.set(settings?.pinnedApps ?? []);
        this.openInPlace.set(settings?.openInPlace === true);
      })
      // Off with the plugin: the menus then have no pinned application.
      .catch(() => undefined);
  }

  /** Reads the state of the extras (viewers and grammars) of the files plugin. */
  private async loadExtras(): Promise<void> {
    if (!this.workspaceId()) return;
    const generation = this.workspaceGeneration;
    try {
      const list = await this.extrasTransport.list(this.workspaceController.signal);
      if (generation !== this.workspaceGeneration) return;
      const byId: Record<string, string> = {};
      for (const extra of list) byId[extra.id] = extra.state;
      this.extrasState.set(byId);
      this.extrasLoaded = true;
    } catch {
      // The plugin is off or the route is absent: no extra is then available.
      if (generation === this.workspaceGeneration) {
        this.extrasState.set({});
        this.extrasLoaded = true;
      }
    }
  }

  /** Opens the workspace file a link of a preview names. */
  protected openPathFromView(path: string): void {
    this.openFile({ name: path.slice(path.lastIndexOf("/") + 1), path, type: "file" });
  }

  /** Opens a file the user chose: in a tab of its own when the host has tabs. */
  protected openFile(entry: WorkspaceFilesListEntry): void {
    if (!isOpenableEntry(entry) || !this.workspaceId()) return;
    if (!this.tabs || this.openInPlace()) {
      this.openHere(entry);
      return;
    }
    this.fileSelected.emit(entry);
    this.tabs.openFile(entry.path);
  }

  private openHere(entry: WorkspaceFilesListEntry): void {
    const editor = this.editor();
    if (!editor?.dirty()) {
      this.showFile(entry);
    } else if (entry.path !== this.currentFile()?.path) {
      void editor.confirmDiscard().then((discard) => discard && this.showFile(entry));
    }
  }

  /**
   * Asked by a host before it closes the tab: unsaved text is confirmed first.
   * @returns {boolean | Promise<boolean>} whether the tab may close.
   */
  canClose(): boolean | Promise<boolean> {
    const editor = this.editor();
    return editor?.dirty() ? editor.confirmDiscard() : true;
  }

  /** Asked before a workspace is left: the question alone, nothing is discarded yet. */
  confirmClose(): boolean | Promise<boolean> {
    return this.editor()?.askDiscard() ?? true;
  }

  /** Every tab agreed: the unsaved text goes. */
  discard(): void {
    this.editor()?.discard();
  }

  private showFile(entry: WorkspaceFilesListEntry): void {
    if (!this.tabs) this.fileSelected.emit(entry);
    const fromTree = !!(document.activeElement as HTMLElement | null)?.closest(
      '[data-testid="workspace-files-tree-pane"]'
    );
    this.currentFile.set(entry);
    if (this.layoutMode() === "cover") this.treeVisible.set(false);
    void this.revealCurrentFile(entry);
    void this.loadCurrentFile(entry);
    // The row that had the focus leaves with the tree; hand the focus to the view.
    if (fromTree && !this.treeVisible()) {
      setTimeout(() =>
        this.host.nativeElement
          .querySelector<HTMLButtonElement>('[data-testid="workspace-files-tree-toggle"] button')
          ?.focus()
      );
    }
  }

  private async loadCurrentFile(entry: WorkspaceFilesListEntry): Promise<void> {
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
    this.fileContent.set(null);
    this.fileNoticeKey.set(null);
    this.paged.set(null);
    this.filePdfUrl.set(null);
    this.fileImageUrl.set(null);
    this.frameState.set(null);
    this.missingExtra.set(null);
    this.pdfBrowser.set(false);
    this.fileError.set(null);
    this.fileLoading.set(true);
    const stale = (): boolean =>
      controller.signal.aborted ||
      generation !== this.workspaceGeneration ||
      workspaceId !== this.workspaceId() ||
      this.currentFile()?.path !== entry.path;
    if (!this.extrasLoaded) await this.loadExtras();
    if (stale()) return;
    const documentSpec = this.filesPluginDisabled()
      ? null
      : documentViewerForPath(entry.path);
    const editableSheets =
      documentSpec?.extra === "sheets" && /\.(csv|tsv)$/i.test(entry.path);
    if (documentSpec && documentSpec.viewer !== "pdf" && !editableSheets) {
      const installed = this.extrasState()[documentSpec.extra] === "installed";
      if (installed) {
        void this.loadDocumentFrame(
          documentSpec.viewer,
          documentSpec.extra,
          entry.path,
          controller.signal,
          stale
        );
        return;
      }
      this.missingExtra.set(documentSpec.extra);
      this.fileLoading.set(false);
      return;
    }
    const pdfRich =
      documentSpec?.viewer === "pdf" && this.extrasState()["pdf"] === "installed";
    const media = this.filesPluginDisabled() ? undefined : mediaTypeOf(entry.path);
    if (media || kind === "image") {
      // Bytes through the proved folder of the plugin; the core raw route only while it is off.
      const read = media
        ? this.transport.download(workspaceId, entry.path, controller.signal)
        : this.transport.blob(workspaceId, entry.path, controller.signal);
      read
        .then((blob) => {
          if (stale()) return;
          // The type comes from the name, so the browser never renders the bytes as a page.
          const url = URL.createObjectURL(media ? new Blob([blob], { type: media }) : blob);
          this.objectUrls.add(url);
          if (media === "application/pdf") {
            this.fileKind.set("image");
            this.filePdfUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
            if (pdfRich) {
              void this.loadDocumentFrame(
                "pdf",
                "pdf",
                entry.path,
                controller.signal,
                stale,
                blob.arrayBuffer()
              );
              return;
            }
          } else {
            this.fileKind.set("image");
            this.fileImageUrl.set(url);
          }
          this.fileLoading.set(false);
        })
        .catch((error: unknown) => {
          if (stale() || isAbortError(error)) return;
          if (this.errorStatus(error) === 413) {
            this.fileNoticeKey.set("harness.workspaces.files.editor.tooLargeToShow");
          } else {
            this.fileError.set(ignoreAbort(error));
          }
          this.fileLoading.set(false);
        });
      return;
    }
    this.fetchText(workspaceId, entry.path, controller.signal)
      .then((show) => {
        if (stale()) return;
        show();
        this.fileLoading.set(false);
      })
      .catch((error: unknown) => {
        if (stale() || isAbortError(error)) return;
        this.fileError.set(ignoreAbort(error));
        this.fileLoading.set(false);
      });
  }

  /**
   * Reads a text file through the content route (text, version, writability); a
   * `404` falls back to the core read, which shows it read-only.
   */
  /** Appends the next page of a large text, or every page up to the row limit. */
  protected async loadPages(all = false): Promise<void> {
    const workspaceId = this.workspaceId();
    const file = this.currentFile();
    const controller = this.fileController;
    if (!workspaceId || !file || !controller) return;
    do {
      const page = this.paged();
      if (!page || page.eof || page.loading || this.pagedFull()) return;
      this.paged.set({ ...page, loading: true });
      try {
        const next = await this.transport.page(workspaceId, file.path, page.next, controller.signal);
        if (controller.signal.aborted || this.currentFile()?.path !== file.path) return;
        // Never more lines than the view holds; the last page is cut there.
        this.fileText.update((text) => {
          const lines = (text + next.text).split("\n");
          return lines.length > PREVIEW_MAX_ROWS
            ? `${lines.slice(0, PREVIEW_MAX_ROWS).join("\n")}\n`
            : lines.join("\n");
        });
        this.paged.set({ next: next.nextOffset, eof: next.eof, loading: false });
      } catch (error: unknown) {
        if (!controller.signal.aborted && !isAbortError(error)) this.fileError.set(ignoreAbort(error));
        return;
      }
    } while (all);
  }

  private async fetchText(
    workspaceId: string,
    path: string,
    signal: AbortSignal
  ): Promise<() => void> {
    try {
      const file = await this.transport.content(workspaceId, path, signal);
      if (file.kind === "too-large") {
        const first = await this.transport.page(workspaceId, path, 0, signal);
        return () => {
          this.fileKind.set(/\.(jsonl|ndjson)$/i.test(path) ? "jsonl" : "lines");
          this.fileText.set(first.text);
          this.paged.set({ next: first.nextOffset, eof: first.eof, loading: false });
        };
      }
      return () => {
        if (file.kind !== "text") {
          this.fileNoticeKey.set("harness.workspaces.files.editor.binary");
          return;
        }
        const content = file.content ?? "";
        this.fileText.set(content);
        this.fileContent.set({ content, version: file.version, writable: file.writable });
      };
    } catch (error) {
      if (this.errorStatus(error) !== 404) throw error;
    }
    const read = await this.transport.read(workspaceId, path, undefined, signal);
    return () => this.fileText.set(read.text);
  }

  /**
   * Loads the code files of one extra and the document bytes, then shows the frame.
   * @param {DocumentViewer} viewer - viewer of the frame.
   * @param {FilesExtraId} extra - installed extra that renders the document.
   * @param {string} path - workspace-relative path of the document.
   * @param {AbortSignal} signal - cancels the reads.
   * @param {function(): boolean} stale - whether this read is no longer the open file.
   * @param {Promise<ArrayBuffer>} [bytes] - already downloaded document bytes.
   * @returns {Promise<void>} resolves when the frame state is set or the failure shown.
   */
  private async loadDocumentFrame(
    viewer: DocumentViewer,
    extra: FilesExtraId,
    path: string,
    signal: AbortSignal,
    stale: () => boolean,
    bytes?: Promise<ArrayBuffer>
  ): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    try {
      const names = documentExtraFiles(extra);
      const [files, data] = await Promise.all([
        Promise.all(
          names.map((name) =>
            this.extrasTransport.file(extra, name, signal).then((blob) => blob.text())
          )
        ),
        bytes ?? this.transport.download(workspaceId, path, signal).then((blob) => blob.arrayBuffer()),
      ]);
      if (stale()) return;
      this.frameState.set({
        viewer,
        files: names.map((name, index) => ({ name, source: files[index] as string })),
        data,
        filename: path.slice(path.lastIndexOf("/") + 1),
      });
      this.fileLoading.set(false);
    } catch (error: unknown) {
      if (stale() || isAbortError(error)) return;
      if (this.errorStatus(error) === 413) {
        this.fileNoticeKey.set("harness.workspaces.files.editor.tooLargeToShow");
      } else {
        this.fileError.set(ignoreAbort(error));
      }
      this.fileLoading.set(false);
    }
  }

  /** The PDF switches to the viewer of the browser. */
  protected handlePdfBrowser(): void {
    this.pdfBrowser.set(true);
    if (!this.filePdfUrl()) void this.loadCurrentFilePdf();
  }

  /** Reads the PDF again for the viewer of the browser after the rich one. */
  private async loadCurrentFilePdf(): Promise<void> {
    const workspaceId = this.workspaceId();
    const file = this.currentFile();
    if (!workspaceId || !file) return;
    try {
      const blob = await this.transport.download(workspaceId, file.path);
      if (this.currentFile()?.path !== file.path) return;
      const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
      this.objectUrls.add(url);
      this.filePdfUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
    } catch (error: unknown) {
      if (!isAbortError(error)) this.fileError.set(ignoreAbort(error));
    }
  }

  /** Translation key of the notice for a document whose extra cannot be used. */
  protected readonly missingExtraKey = missingExtraKey;

  /** Translation key naming the extra of a document notice. */
  protected extraNameKey(id: FilesExtraId): string {
    return FILES_EXTRA_LABEL_KEYS[id].name;
  }

  /** Downloads the open file, or opens it with the application of the system. */
  protected handleFileAction(action: "download" | "openDefault"): void {
    const workspaceId = this.workspaceId();
    const file = this.currentFile();
    if (!workspaceId || !file) return;
    void this.runAction(
      action === "download"
        ? "harness.workspaces.files.menu.download"
        : "harness.workspaces.files.menu.openDefault",
      () =>
        action === "download"
          ? this.saveDownload(workspaceId, file)
          : this.transport.openDefault(workspaceId, file.path)
    );
  }

  /** Reads the file again; unsaved text is always asked about first. */
  protected handleRetryFile(): void {
    this.extrasLoaded = false;
    void this.loadExtras();
    const editor = this.editor();
    void Promise.resolve(editor?.dirty() ? editor.confirmReload() : true).then((discard) => {
      const file = this.currentFile();
      if (discard && file) void this.loadCurrentFile(file);
    });
  }

  protected handleCloseFile(): void {
    const answer = this.canClose();
    if (answer === true) this.closeFile();
    else if (answer !== false) void answer.then((discard) => discard && this.closeFile());
  }

  private closeFile(): void {
    this.fileController?.abort();
    this.fileController = null;
    this.revokeCurrentImage();
    this.revealSeq += 1;
    this.currentFile.set(null);
    this.fileText.set("");
    this.fileContent.set(null);
    this.fileNoticeKey.set(null);
    this.paged.set(null);
    this.filePdfUrl.set(null);
    this.frameState.set(null);
    this.missingExtra.set(null);
    this.pdfBrowser.set(false);
    this.fileError.set(null);
    this.fileLoading.set(false);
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

  /** Tree pane: the whole body with no file, docked on the right or covering with one. */
  protected treePaneClass(): string {
    const pane = !this.currentFile()
      ? this.theme.treePaneAlone
      : this.layoutMode() === "side"
        ? this.theme.treePaneSide
        : this.theme.treePaneCover;
    return `${this.theme.treePane} ${pane}`;
  }

  protected treePaneStyle(): Record<string, string> {
    if (!this.currentFile() || this.layoutMode() === "cover") return {};
    return { width: `${this.treeWidth()}px` };
  }

  protected separatorStyle(): Record<string, string> {
    return { right: `${this.treeWidth()}px` };
  }

  /**
   * Enter in the path field opens the typed path, relative to the root (AC 217).
   * A path that cannot be read shows the failure in the view.
   */
  protected handlePathEnter(event: Event): void {
    const field = event.target as HTMLInputElement;
    const root = this.workspacePath().replace(/[\\/]+$/u, "");
    let path = field.value.trim();
    if (root && path.startsWith(`${root}/`)) path = path.slice(root.length + 1);
    path = path.replace(/^(\.\/)+/u, "").replace(/\/+$/u, "");
    if (!path || path === this.currentFile()?.path) {
      this.handlePathReset(event);
      return;
    }
    this.openFile({ name: path.slice(path.lastIndexOf("/") + 1), path, type: "file" });
  }

  /** Escape or leaving the path field shows the open path again. */
  protected handlePathReset(event: Event): void {
    (event.target as HTMLInputElement).value = this.currentFile()?.path ?? "";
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

  /** Opens the menu of the root row, on click position or below the row. */
  protected handleRootContextMenu(event: MouseEvent): void {
    this.handleEntryContextMenu(event, this.rootEntry());
  }

  protected handleRootRowKeydown(event: KeyboardEvent): void {
    this.handleEntryKeydown(event, this.rootEntry());
  }

  protected rootEntry(): WorkspaceFilesListEntry {
    return { name: this.rootName(), path: ".", type: "directory" };
  }

  private openContextMenu(
    entry: WorkspaceFilesListEntry,
    x: number,
    y: number
  ): void {
    const viewportWidth = window.innerWidth || 1024;
    const viewportHeight = window.innerHeight || 768;
    // Width of the panel class; the height is that of the longest menu (a file).
    const menuWidth = 256;
    const menuHeight = 470;
    const left = Math.max(4, Math.min(x, viewportWidth - menuWidth - 4));
    const top = Math.max(4, Math.min(y, viewportHeight - menuHeight - 4));
    this.alertMessage.set(null);
    this.contextMenu.set({ entry, left, top, apps: false });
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

  private itemsFor(entry: WorkspaceFilesListEntry): readonly MenuItem[] {
    const enabled = !this.filesPluginDisabled();
    const file = entry.type === "file";
    const apps = enabled && this.openWithAvailable() ? this.openWithApps() : [];
    const pinned = apps.filter((app) => this.pinnedApps().includes(app.id));
    const items: MenuItem[] = [];
    const push = (item: MenuItem, separator = false): void => {
      items.push({ ...item, separatorBefore: separator && items.length > 0 });
    };
    const action = (id: string, icon: string, key: string, run: () => unknown): MenuItem => ({
      id,
      icon,
      key,
      run: () => this.runAction(key, run),
    });
    const workspaceId = this.workspaceId() ?? "";
    const tabs = this.tabs;
    if (file && tabs) {
      push({ id: "open-tab", icon: "plus", key: "harness.workspaces.files.menu.openInTab", run: () => tabs.openFile(entry.path) });
      push({ id: "open-side", icon: "layout-columns", key: "harness.workspaces.files.menu.openToSide", run: () => tabs.openFile(entry.path, true) });
    }
    if (file && enabled) {
      push(action("open-default", "external-link", "harness.workspaces.files.menu.openDefault", () =>
        this.transport.openDefault(workspaceId, entry.path)
      ));
    }
    for (const app of pinned) {
      push({
        id: `app-${app.id}`,
        icon: "pinned",
        name: app.name,
        run: () => this.launchApp(app, entry.path),
      });
    }
    if (apps.length > 0) {
      push(
        {
          id: "open-with",
          icon: "chevron-right",
          key: "harness.workspaces.files.menu.openWith",
          run: () => this.showApps(),
        },
        pinned.length > 0
      );
    }
    if (enabled) {
      push(action("reveal", "folder-open", "harness.workspaces.files.menu.showInFolder", () =>
        this.transport.reveal(workspaceId, entry.path)
      ));
    }
    if (file && enabled) {
      push(action("download", "download", "harness.workspaces.files.menu.download", () =>
        this.saveDownload(workspaceId, entry)
      ));
    }
    // Kept from the first delivery beside the specified items (owner, 2026-12-22).
    // With tabs, "Open in new tab" above already does this.
    if (file && !tabs) {
      push(
        action("open", "file-text", "harness.workspaces.files.menu.open", () =>
          this.openFile(entry)
        ),
        true
      );
    }
    if (this.canUseChat() && canMentionPath(entry.path)) {
      push(
        action("chat", "at", "harness.workspaces.files.menu.addToChat", () =>
          this.addToChat(entry)
        ),
        !file
      );
    }
    if (file && enabled) {
      push(action("save-as", "device-floppy", "harness.workspaces.files.menu.saveAs", () =>
        this.saveFileAs(workspaceId, entry)
      ));
    }
    push(action("copy-relative", "copy", "harness.workspaces.files.menu.copyRelativePath", () =>
      this.copyPath(entry.path, entry.path)
    ));
    push(action("copy-absolute", "copy", "harness.workspaces.files.menu.copyAbsolutePath", () =>
      this.copyPath(entry.path, this.absolutePath(entry.path))
    ));
    if (enabled && !file) {
      push(
        { id: "upload", icon: "upload", key: "harness.workspaces.files.menu.uploadHere", run: () => this.pickUpload(entry.path, false) },
        true
      );
      push(
        { id: "new-file", icon: "file-plus", key: "harness.workspaces.files.menu.newFile", run: () => this.startCreate(entry, "file") },
        true
      );
      push({ id: "new-folder", icon: "folder-plus", key: "harness.workspaces.files.menu.newFolder", run: () => this.startCreate(entry, "directory") });
    }
    if (enabled && entry.path !== ".") {
      push(
        { id: "rename", icon: "pencil", key: "harness.workspaces.files.menu.rename", run: () => this.startRename(entry) },
        true
      );
      push({ id: "delete", icon: "trash", key: "harness.workspaces.files.menu.delete", run: () => this.requestDelete(entry) });
    }
    return items;
  }

  /** Opens the file or folder picker for an upload into `folder`. */
  protected pickUpload(folder: string, directory: boolean): void {
    this.uploadFolderTarget = folder;
    (directory ? this.folderPicker() : this.filePicker())?.nativeElement.click();
  }

  protected handlePicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const items = uploadItemsFromFiles(input.files ?? []);
    input.value = "";
    void this.startUpload(this.uploadFolderTarget, items);
  }

  /** The folder a drag points at: a folder row, the folder of a file row, else the root. */
  private dropTargetOf(event: DragEvent): string {
    const row = (event.target as HTMLElement).closest<HTMLElement>("[data-path]");
    const path = row?.getAttribute("data-path");
    if (!path) return ".";
    if (row?.getAttribute("data-entry-type") === "directory") return path;
    return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";
  }

  protected handleDrag(event: DragEvent): void {
    if (this.filesPluginDisabled() || !event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    this.dropFolder.set(this.dropTargetOf(event));
  }

  protected handleDrop(event: DragEvent): void {
    if (this.filesPluginDisabled() || !event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    const folder = this.dropTargetOf(event);
    this.dropFolder.set(null);
    void uploadItemsFromDrop(event.dataTransfer).then((items) => this.startUpload(folder, items));
  }

  protected handleCancelUpload(): void {
    this.uploadController?.abort();
    this.uploading.set(null);
  }

  /**
   * Sends one request per file. An existing file is asked about once, with the
   * names; a failure does not stop the rest (AC 234 to 236).
   */
  private async startUpload(folder: string, items: readonly UploadItem[]): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || !items.length || this.uploading()) return;
    const controller = new AbortController();
    this.uploadController = controller;
    this.uploadResult.set(null);
    const taken: UploadItem[] = [];
    let sent = 0;
    let failure = "";
    const send = async (list: readonly UploadItem[], replace: boolean): Promise<void> => {
      for (const [done, item] of list.entries()) {
        if (controller.signal.aborted) return;
        this.uploading.set({ done, total: list.length, name: item.path });
        const target = folder === "." ? item.path : `${folder}/${item.path}`;
        try {
          if (item.file.size > WORKSPACE_FILES_UPLOAD_MAX_BYTES) {
            throw new WorkspaceFilesRequestError(`${item.path}: over 128 MiB`, 413);
          }
          await this.transport.upload(workspaceId, target, item.file, replace, controller.signal);
          sent += 1;
        } catch (error) {
          if (isAbortError(error) || controller.signal.aborted) return;
          if (!replace && this.errorStatus(error) === 409) taken.push(item);
          else failure = this.errorReason(error);
        }
      }
      this.uploading.set(null);
    };
    await send(items, false);
    if (taken.length && !controller.signal.aborted) {
      if (await this.confirmReplace(taken.map((item) => item.path).join(", "))) {
        await send(taken, true);
      }
    }
    if (workspaceId !== this.workspaceId()) return;
    void this.reloadExpanded();
    if (controller.signal.aborted) return;
    this.uploadResult.set(
      failure
        ? { key: "harness.workspaces.files.upload.failed", params: { reason: failure }, failed: true }
        : { key: "harness.workspaces.files.upload.done", params: { count: sent }, failed: false }
    );
    if (!failure) setTimeout(() => this.uploadResult.set(null), UPLOAD_HINT_MS);
  }

  protected async confirmReplace(names: string): Promise<boolean> {
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant("harness.workspaces.files.upload.replaceTitle"),
        message: this.translate.instant("harness.workspaces.files.upload.replaceMessage", { names }),
        translatable: false,
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    return (await modal.onDidDismiss()).role === "confirm";
  }

  private startRename(entry: WorkspaceFilesListEntry): void {
    this.naming.set({ mode: "rename", path: entry.path, initial: entry.name, errorKey: null });
    this.focusNameField();
  }

  private async startCreate(
    folder: WorkspaceFilesListEntry,
    mode: "file" | "directory"
  ): Promise<void> {
    if (folder.path !== "." && !this.expanded().has(folder.path)) {
      this.expanded.update((set) => new Set(set).add(folder.path));
      await this.listPath(folder.path);
    }
    this.naming.set({ mode, path: folder.path, initial: "", errorKey: null });
    this.focusNameField();
  }

  /** Focuses the field with the name selected, after the closing menu gave focus back. */
  private focusNameField(): void {
    setTimeout(() => {
      const field = this.host.nativeElement.querySelector<HTMLInputElement>(
        '[data-testid="workspace-files-name"]'
      );
      field?.focus();
      field?.select();
    });
  }

  protected handleNameKeydown(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      void this.commitName((event.target as HTMLInputElement).value);
    } else if (event.key === "Escape") {
      event.preventDefault();
      this.naming.set(null);
    }
  }

  /** Leaving the field renames; it drops a new entry that was never confirmed. */
  protected handleNameBlur(event: Event): void {
    if (this.naming()?.mode === "rename") {
      void this.commitName((event.target as HTMLInputElement).value);
    } else {
      this.naming.set(null);
    }
  }

  private async commitName(name: string): Promise<void> {
    const naming = this.naming();
    const workspaceId = this.workspaceId();
    if (!naming || !workspaceId) return;
    if (naming.mode === "rename" && name === naming.initial) {
      this.naming.set(null);
      return;
    }
    if (!name || name === "." || name === ".." || /[\\/\0]/u.test(name)) {
      this.naming.set({ ...naming, errorKey: "harness.workspaces.files.badName" });
      return;
    }
    this.naming.set(null);
    const parentOf = (path: string): string =>
      path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";
    if (naming.mode === "rename") {
      const root = this.workspacePath();
      await this.runAction("harness.workspaces.files.menu.rename", async () => {
        const result = await this.transport.rename(workspaceId, naming.path, name);
        this.followRename(naming.path, result.path);
        this.tabs?.moved?.(naming.path, result.path, { workspaceId, root });
        await this.listPath(parentOf(naming.path));
      });
      return;
    }
    const path = naming.path === "." ? name : `${naming.path}/${name}`;
    const action =
      naming.mode === "file"
        ? "harness.workspaces.files.menu.newFile"
        : "harness.workspaces.files.menu.newFolder";
    await this.runAction(action, async () => {
      await this.transport.create(workspaceId, path, naming.mode as "file" | "directory");
      await this.listPath(naming.path);
      if (naming.mode === "file") this.openFile({ name, path, type: "file" });
    });
  }

  /** The open file and the open folders follow a renamed entry (AC 233). */
  private followRename(from: string, to: string): void {
    const moved = (path: string): string =>
      path === from || path.startsWith(`${from}/`) ? to + path.slice(from.length) : path;
    this.expanded.update((set) => new Set([...set].map(moved)));
    const file = this.currentFile();
    if (!file || moved(file.path) === file.path) return;
    const path = moved(file.path);
    this.currentFile.set({ ...file, path, name: path.slice(path.lastIndexOf("/") + 1) });
  }

  /** Deletes after a confirmation that says it is permanent (AC 231). */
  private async requestDelete(entry: WorkspaceFilesListEntry): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const root = this.workspacePath();
    const unsaved = hasUnsavedText(`${root || workspaceId}::${entry.path}`);
    const [whole, one] = unsaved
      ? ["harness.workspaces.files.deleteUnsavedFolderMessage", "harness.workspaces.files.deleteUnsavedFileMessage"]
      : ["harness.workspaces.files.deleteFolderMessage", "harness.workspaces.files.deleteFileMessage"];
    const message = entry.type === "directory" ? whole : one;
    if (!(await this.confirmDelete(entry.name, message))) return;
    // A tab of the file, in this session or another, may hold unsaved text.
    if (!((await this.tabs?.mayRemove?.(entry.path, workspaceId)) ?? true)) return;
    await this.runAction("harness.workspaces.files.menu.delete", async () => {
      await this.transport.remove(workspaceId, entry.path);
      this.tabs?.moved?.(entry.path, null, { workspaceId, root });
      const file = this.currentFile()?.path;
      if (file === entry.path || file?.startsWith(`${entry.path}/`)) this.closeFile();
      await this.listPath(
        entry.path.includes("/") ? entry.path.slice(0, entry.path.lastIndexOf("/")) : "."
      );
    });
  }

  protected async confirmDelete(name: string, messageKey: string): Promise<boolean> {
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant("harness.workspaces.files.deleteTitle", { name }),
        message: this.translate.instant(messageKey, { name }),
        translatable: false,
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    return (await modal.onDidDismiss()).role === "confirm";
  }

  protected handleMenuItem(item: MenuItem, event: Event): void {
    if (item.id === "open-with") {
      // The dropdown closes on an item click that reaches it; this one swaps the list.
      event.stopPropagation();
    } else {
      this.handleCloseMenu();
    }
    void item.run();
  }

  private showApps(): void {
    this.contextMenu.update((menu) => menu && { ...menu, apps: true });
  }

  protected handleLaunch(app: WorkspaceFilesOpenWithApp): void {
    const entry = this.contextMenu()?.entry;
    if (!entry) return;
    this.handleCloseMenu();
    void this.launchApp(app, entry.path);
  }

  private launchApp(app: WorkspaceFilesOpenWithApp, path: string): Promise<void> {
    return this.runAction("harness.workspaces.files.menu.openWith", () =>
      this.transport.launch(this.workspaceId() ?? "", app.id, path)
    );
  }

  protected isPinned(app: WorkspaceFilesOpenWithApp): boolean {
    return this.pinnedApps().includes(app.id);
  }

  /** Puts an application on the first level, or takes it off, and keeps the list. */
  protected handleTogglePin(app: WorkspaceFilesOpenWithApp): void {
    const next = this.isPinned(app)
      ? this.pinnedApps().filter((id) => id !== app.id)
      : [...this.pinnedApps(), app.id];
    this.pinnedApps.set(next);
    void this.runAction("harness.workspaces.files.menu.openWith", () =>
      this.transport.saveSetting({ field: "pinnedApps", value: next })
    );
  }

  /** Runs one menu action; a failure shows an alert naming it. */
  private async runAction(key: string, run: () => unknown): Promise<void> {
    this.alertMessage.set(null);
    try {
      await run();
    } catch (error: unknown) {
      if (isAbortError(error)) return;
      this.alertMessage.set({
        actionKey: key,
        reason: ignoreAbort(error) || this.errorReason(error),
      });
    }
  }

  protected handleCloseAlert(): void {
    this.alertMessage.set(null);
  }

  /** Whether the row's chat button can name the path (no whitespace, no `@`). */
  protected canMention(entry: WorkspaceFilesListEntry): boolean {
    return canMentionPath(entry.path);
  }

  /**
   * Adds a `file` or `folder` chip for the row; a host without chips gets the
   * `@path` mention (AC 213).
   */
  protected handleAddToChat(entry: WorkspaceFilesListEntry, event: Event): void {
    event.stopPropagation();
    this.addToChat(entry);
  }

  private addToChat(entry: WorkspaceFilesListEntry): void {
    const chat = this.chatReceiver;
    if (!chat || !this.canMention(entry)) return;
    const folder = entry.type === "directory";
    const path = entry.path === "." ? "./" : folder ? `${entry.path}/` : entry.path;
    if (chat.addQuote) {
      chat.addQuote({
        kind: folder ? "folder" : "file",
        path: entry.path,
        text: `@${path}`,
      });
    } else {
      chat.addReference(path);
    }
  }

  private async copyPath(row: string, text: string): Promise<void> {
    await navigator.clipboard.writeText(text);
    this.clearCopied();
    this.copiedPath.set(row);
    this.copiedTimer = setTimeout(() => this.copiedPath.set(null), COPIED_MS);
  }

  private clearCopied(): void {
    if (this.copiedTimer !== null) clearTimeout(this.copiedTimer);
    this.copiedTimer = null;
    this.copiedPath.set(null);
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

  /** Writes the file where the user picks, or downloads it where no picker exists. */
  private async saveFileAs(
    workspaceId: string,
    entry: WorkspaceFilesListEntry
  ): Promise<void> {
    const picker = (globalThis as unknown as { showSaveFilePicker?: SaveFilePicker })
      .showSaveFilePicker;
    if (typeof picker !== "function") {
      await this.saveDownload(workspaceId, entry);
      return;
    }
    const blob = await this.transport.download(workspaceId, entry.path);
    const writable = await (await picker({ suggestedName: entry.name })).createWritable();
    await writable.write(blob);
    await writable.close();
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
      if (this.uploading()) {
        event.preventDefault();
        this.handleCancelUpload();
        return;
      }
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
    if (event.key === "ArrowLeft") next = this.treeWidth() + NAVIGATOR_STEP;
    else if (event.key === "ArrowRight") next = this.treeWidth() - NAVIGATOR_STEP;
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
      this.setClampedWidth(startWidth - (moveEvent.clientX - startX));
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
    if (path === ".") {
      this.host.nativeElement
        .querySelector<HTMLElement>('[data-testid="workspace-files-root"]')
        ?.focus();
      return;
    }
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
