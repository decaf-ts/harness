/**
 * @module harness-git/ui/components/changes
 * @description The Changes panel of the right side: one header, filters, file list, diffs, commits and dialogs.
 * @summary Reads the status each two seconds while on screen, lists the files of the chosen filter,
 * reads the diff of a file only when its row is open, draws only the rows around the scroll viewport,
 * keeps viewed marks and view options, commits and pushes from the commit dialog, opens the graph
 * dialog and the session history.
 */
import {
  afterEveryRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EnvironmentInjector,
  inject,
  input,
  signal,
  computed,
  effect,
  untracked,
  viewChild,
  type OnDestroy,
  type OnInit,
} from "@angular/core";
import { Router } from "@angular/router";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { DcfSelectComponent, Dynamic, presentModalConfirm } from "@decaf-ts/for-angular";
import {
  DcfHarnessComposerInsertService,
  DcfHarnessModalComponent,
  HARNESS_WORKSPACE_PAGE,
  ShellResizeHandleComponent,
} from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui";
import { HarnessWorkspaceFilesTab } from "@decaf-ts/harness-files/ui";
import type { IHarnessMenuItem, IHarnessMenuPoint } from "@decaf-ts/harness-core/ui";
import type { OpenInApp } from "@decaf-ts/harness-open-in-app/shared";
import type {
  GitBranchChanges,
  GitBranchRow,
  GitFeatureConfig,
  GitGraphEntry,
  GitLogEntry,
  GitPushState,
  GitStatusResult,
  GitSuggestInfo,
  GitViewOptions,
  GitWorktree,
} from "../../../shared/index";
import { DEFAULT_GIT_VIEW_OPTIONS } from "../../../shared/index";
import {
  branchFiles,
  commentMessage,
  commitFiles,
  isLargeDiff,
  isSavedFilter,
  isStagedEntry,
  lastTurnFiles,
  lastTurnOperations,
  stagedFiles,
  trimViewed,
  unstagedFiles,
  uncommittedFiles,
  viewedKey,
  type GitChangesSavedState,
  type GitFilterKey,
  type GitPanelFile,
} from "../../helpers/git-panel";
import { contentBefore, fileOperations, type GitFileOp } from "../../helpers/session-operations";
import { gitSessionBadge } from "../../helpers/session-count";
import { gitFailureText } from "../../helpers/error-copy";
import { startsOpenPath } from "../../helpers/diff-view";
import { rowOffset, VirtualRowObserver, windowRange } from "../../helpers/virtual-list";
import { DcfHarnessGitDiffStateStore } from "../../helpers/diff-state";
import { launchOpenInApp, loadOpenInApps, openInAppIcon } from "../../helpers/open-in-app";
import { GitClient } from "../../transport/git.client";
import { GIT_HOST } from "../../transport/git-host";
import { GIT_TRANSPORT, type GitSessionEvent, type GitTarget, type IGitTransport } from "../../transport/git.transport";
import { DcfHarnessGitHeaderComponent } from "../header/header.component";
import { DcfHarnessGitFileListComponent } from "../file-list/file-list.component";
import { DcfHarnessGitFileRowComponent } from "../file-row/file-row.component";
import { DcfHarnessGitFindBarComponent } from "../find-bar/find-bar.component";
import { DcfHarnessGitCommitDialogComponent } from "../commit-dialog/commit-dialog.component";
import { DcfHarnessGitGraphComponent } from "../graph/graph.component";
import { DcfHarnessGitDiffComponent, type GitEmbeddedDiff } from "../diff/diff.component";
import { DcfHarnessGitCommentBoxComponent } from "../comment-box/comment-box.component";
import { DcfHarnessGitCommentsService } from "../../helpers/comments.service";
import { DcfHarnessGitSessionComponent } from "../session/session.component";
import { harnessGitChangesTheme, type IHarnessGitChangesTheme } from "./theme";

const STATUS_MS = 2000;
const SESSION_MS = 2500;
const LOG_PAGE = 20;
const GRAPH_PAGE = 100;
const GRAPH_MAX = 1000;
const EVENTS_CAP = 4000;
const PANE_HEIGHT = 300;
const COLLAPSED_ROW_HEIGHT = 33;
const EXPANDED_ROW_HEIGHT = 400;
const FALLBACK_VIEWPORT = 1200;
const DIFF_OVERSCAN = 160;

interface MenuItem extends IHarnessMenuItem {
  readonly run?: () => void;
}

type ViewOption = keyof GitViewOptions;

/**
 * @description The Changes panel (`ngx-decaf-harness-git-changes`)
 * @class DcfHarnessGitChangesComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-changes",
  standalone: true,
  imports: [
    TranslatePipe,
    DcfSelectComponent,
    DcfHarnessMenuComponent,
    DcfHarnessModalComponent,
    ShellResizeHandleComponent,
    DcfHarnessGitHeaderComponent,
    DcfHarnessGitFileListComponent,
    DcfHarnessGitFileRowComponent,
    DcfHarnessGitFindBarComponent,
    DcfHarnessGitCommitDialogComponent,
    DcfHarnessGitGraphComponent,
    DcfHarnessGitDiffComponent,
    DcfHarnessGitCommentBoxComponent,
    DcfHarnessGitSessionComponent,
    HarnessWorkspaceFilesTab,
  ],
  templateUrl: "./changes.component.html",
  styleUrl: "./changes.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [DcfHarnessGitDiffStateStore],
})
export class DcfHarnessGitChangesComponent implements OnInit, OnDestroy {
  /** Class slots. */
  readonly theme: IHarnessGitChangesTheme = harnessGitChangesTheme;

  readonly workspaceId = input<string | undefined>(undefined);
  readonly workspacePath = input("");
  readonly sessionId = input<string | undefined>(undefined);
  readonly apiBaseUrl = input("");
  readonly apiToken = input<string | undefined>(undefined);
  readonly transport = input<IGitTransport | undefined>(undefined);
  /** What an earlier visit saved through `saveState`. */
  readonly savedState = input<unknown>(undefined);
  readonly saveState = input<((state: unknown) => void) | undefined>(undefined);

  private readonly appTransport = inject(GIT_TRANSPORT, { optional: true });
  protected readonly host = inject(GIT_HOST, { optional: true });
  private readonly page = inject(HARNESS_WORKSPACE_PAGE, { optional: true });
  private readonly composerInsert = inject(DcfHarnessComposerInsertService);
  private readonly comments = inject(DcfHarnessGitCommentsService);
  private readonly diffStates = inject(DcfHarnessGitDiffStateStore);
  private readonly router = inject(Router, { optional: true });
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly translate = inject(TranslateService);
  private client: IGitTransport | undefined;

  // ── filters, view options and files ─────────────────────────────────────────
  protected readonly filter = signal<GitFilterKey>("unstaged");
  protected readonly commitView = signal<{ hash: string; hashFull: string; subject: string } | undefined>(undefined);
  protected readonly view = signal<GitViewOptions>({ ...DEFAULT_GIT_VIEW_OPTIONS });
  protected readonly hideSecrets = signal(true);
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly viewed = signal<Readonly<Record<string, string>>>({});
  protected readonly activePath = signal<string | undefined>(undefined);
  /** File whose comment box is open, if any. */
  protected readonly fileComment = signal<string | undefined>(undefined);
  /** Text typed in the open file comment box; kept while its row leaves the window. */
  protected readonly fileCommentDraft = signal("");
  protected readonly fileListWidth = signal(240);
  protected readonly previewHeight = signal(PANE_HEIGHT);
  protected readonly drawerOpen = signal(false);
  protected readonly narrow640 = signal(false);
  protected readonly narrow480 = signal(false);
  protected readonly diffScrollTop = signal(0);
  private readonly diffViewport = signal(0);
  private readonly rowHeights = signal<ReadonlyMap<string, number>>(new Map());
  private readonly diffScrollEl = viewChild<ElementRef<HTMLElement>>("diffScroll");
  private readonly rowObserver = new VirtualRowObserver({
    height: (key, height) => {
      const current = this.rowHeights();
      if (current.get(key) === height) return;
      this.rowHeights.set(new Map(current).set(key, height));
    },
    viewport: (height) => {
      if (height && height !== this.diffViewport()) this.diffViewport.set(height);
    },
  });
  private pendingReveal: { path: string; focus: boolean } | undefined;
  /** Modal showing one changed file with the Files viewer; open while true. */
  protected readonly fileModalOpen = signal(false);
  /** Workspace-relative path of the file in the modal, also its title. */
  protected readonly fileModalPath = signal("");
  /** Open request handed to the Files tab in the modal; a new token asks it to open again. */
  protected readonly fileModalRequest = signal<{ readonly path: string; readonly token: number } | null>(null);
  private fileModalSequence = 0;
  private closingFileModal = false;
  private readonly fileTab = viewChild<HarnessWorkspaceFilesTab>("fileTab");
  private lastExpanded: ReadonlySet<string> = new Set();
  private rowFocused = false;
  private checkoutKey = "";

  protected readonly status = signal<GitStatusResult | undefined>(undefined);
  protected readonly loading = signal(false);
  protected readonly failure = signal<string | undefined>(undefined);
  protected readonly actionError = signal<string | undefined>(undefined);
  protected readonly busy = signal(false);
  protected readonly worktrees = signal<readonly GitWorktree[]>([]);
  protected readonly worktree = signal<string | undefined>(undefined);
  protected readonly repo = signal<string | undefined>(undefined);
  protected readonly branchesView = signal<readonly GitBranchRow[]>([]);
  protected readonly branchChanges = signal<GitBranchChanges | undefined>(undefined);
  protected readonly pushState = signal<GitPushState | undefined>(undefined);
  protected readonly suggestInfo = signal<GitSuggestInfo | undefined>(undefined);
  protected readonly config = signal<GitFeatureConfig | undefined>(undefined);

  protected readonly log = signal<readonly GitLogEntry[]>([]);
  protected readonly logEnded = signal(false);
  protected readonly logLoading = signal(false);
  protected readonly logLoadError = signal<string | undefined>(undefined);
  protected readonly logMenu = signal<{ commit: GitLogEntry; point: IHarnessMenuPoint } | undefined>(undefined);
  private logMenuContext: { commit: GitLogEntry; point: IHarnessMenuPoint } | undefined;
  private readonly commitPatch = signal<string>("");

  protected readonly events = signal<readonly GitSessionEvent[]>([]);
  protected readonly sessionFailed = signal(false);
  protected readonly historyOpen = signal(false);
  protected readonly sessionPick = signal<GitFileOp | undefined>(undefined);
  private cursor = -1;
  private pulling = false;

  protected readonly commitOpen = signal(false);
  protected readonly commitMessage = signal("");
  protected readonly commitsOpen = signal(true);
  protected readonly commitDialogFiles = computed(() => uncommittedFiles(this.status()));

  // find
  protected readonly findOpen = signal(false);
  protected readonly findQuery = signal("");
  protected readonly findIndex = signal(0);
  private readonly findWhole = signal<string | undefined>(undefined);
  protected readonly findOpenedOnly = signal(false);
  private readonly findPatches = signal<ReadonlyMap<string, string>>(new Map());

  // menus
  protected readonly panelOpen = signal(false);
  protected readonly panelAnchor = signal<HTMLElement | null>(null);
  protected readonly fileMenu = signal<{ file: GitPanelFile; point: IHarnessMenuPoint } | undefined>(undefined);
  private fileMenuContext: { file: GitPanelFile; point: IHarnessMenuPoint } | undefined;
  private readonly openInApps = signal<readonly OpenInApp[] | undefined>(undefined);
  private openInLoaded = false;
  protected readonly goToFileOpen = signal(false);
  protected readonly goToFileAnchor = signal<HTMLElement | null>(null);

  // graph
  protected readonly graphOpen = signal(false);
  protected readonly graph = signal<readonly GitGraphEntry[]>([]);
  protected readonly graphMore = signal(false);
  protected readonly graphFull = signal(false);
  protected readonly graphBranch = signal("");
  private readonly graphCount = signal(GRAPH_PAGE);
  protected readonly graphLoading = signal(false);
  protected readonly graphError = signal<string | undefined>(undefined);

  private generation = 0;
  private graphSeq = 0;
  private sessionGeneration = 0;
  private viewGeneration = 0;
  private reading = false;
  private ticks = 0;
  private timers: ReturnType<typeof setInterval>[] = [];
  private observer: ResizeObserver | undefined;
  private lastViewKey = "";
  private knownPaths = new Set<string>();
  private lastLarge = false;
  private embeddedCache = new Map<string, { key: string; target: GitEmbeddedDiff }>();
  private reloadVersion = 0;
  /** Line totals read from the expanded diff of a file whose status has no counts (untracked). */
  private readonly diffCounts = signal<ReadonlyMap<string, { readonly additions: number; readonly deletions: number }>>(
    new Map()
  );

  /** Filter text of the header. */
  protected readonly filterLabel = computed(() => {
    const filter = this.filter();
    if (filter === "commit") return this.commitView()?.hash ?? this.translate.instant("harness.git.filter.commit");
    return this.translate.instant(`harness.git.filter.${filter}`);
  });

  protected readonly repository = computed(() => this.status()?.isRepo === true);
  protected readonly base = computed(() => this.branchChanges()?.base ?? null);
  protected readonly upstream = computed(() => this.status()?.upstream);
  protected readonly ahead = computed(() => this.status()?.ahead);
  protected readonly behind = computed(() => this.status()?.behind);
  protected readonly operations = computed(() => fileOperations(this.events()));
  protected readonly lastTurnOps = computed(() => lastTurnOperations(this.events()));

  protected readonly files = computed<readonly GitPanelFile[]>(() => {
    const filter = this.filter();
    switch (filter) {
      case "unstaged":
        return unstagedFiles(this.status());
      case "staged":
        return stagedFiles(this.status());
      case "branch":
        return branchFiles(this.branchChanges());
      case "lastTurn":
        return lastTurnFiles(this.lastTurnOps());
      case "uncommitted":
        return uncommittedFiles(this.status());
      case "commit":
        return commitFiles(this.commitPatch());
    }
  });

  private readonly estimateDiffRow = (path: string): number =>
    this.expanded().has(path) ? EXPANDED_ROW_HEIGHT : COLLAPSED_ROW_HEIGHT;

  protected readonly diffWindow = computed(() =>
    windowRange(
      this.files().map((file) => file.path),
      this.rowHeights(),
      this.estimateDiffRow,
      this.diffScrollTop(),
      this.diffViewport() || FALLBACK_VIEWPORT,
      DIFF_OVERSCAN
    )
  );
  protected readonly visibleFiles = computed(() => {
    const window = this.diffWindow();
    return this.files().slice(window.start, window.end);
  });
  protected readonly largeDiff = computed(() => isLargeDiff(this.files()));
  protected readonly allOpen = computed(() => {
    const files = this.files();
    return files.length > 0 && files.every((file) => this.expanded().has(file.path));
  });
  protected readonly viewKey = computed(
    () => `${this.repo() ?? this.status()?.root ?? ""}|${this.worktree() ?? ""}|${this.filter()}|${this.commitView()?.hashFull ?? ""}`
  );

  protected readonly worktreeOptions = computed(() =>
    this.worktrees().map((entry) => ({
      value: entry.path,
      text: `${entry.branch} · ${entry.path.slice(entry.path.lastIndexOf("/") + 1)} (${entry.changes ?? 0})`,
    }))
  );
  protected readonly repoOptions = computed(() =>
    (this.status()?.repositories ?? []).map((root) => ({
      value: root,
      text: root.slice(root.lastIndexOf("/") + 1),
    }))
  );
  protected readonly showWorktreeSelect = computed(() => this.worktreeOptions().length > 1);
  protected readonly showRepoSelect = computed(() => this.repoOptions().length > 1);
  protected readonly showSelectors = computed(() => this.showWorktreeSelect() || this.showRepoSelect());
  protected readonly showMessage = computed(() => this.loading() || (this.status() !== undefined && !this.repository()));
  protected readonly messageText = computed(() => {
    if (this.loading()) return "harness.git.loading";
    if (this.status() !== undefined && !this.repository()) return "harness.git.notRepo";
    return "";
  });
  protected readonly truncated = computed(() => this.status()?.truncated === true || this.branchChanges()?.truncated === true);
  protected readonly emptyText = computed(() => {
    const filter = this.filter();
    if (filter === "unstaged") return this.translate.instant("harness.git.list.emptyUnstaged");
    if (filter === "staged") return this.translate.instant("harness.git.list.emptyStaged");
    if (filter === "branch") return this.translate.instant("harness.git.list.emptyBranch", { base: this.base()?.name ?? "" });
    if (filter === "lastTurn") return this.translate.instant("harness.git.list.emptyLastTurn");
    if (filter === "uncommitted") return this.translate.instant("harness.git.noChanges");
    return this.translate.instant("harness.git.noChanges");
  });
  protected readonly emptyLink = computed(() => {
    if (this.filter() !== "unstaged") return undefined;
    const staged = stagedFiles(this.status()).length;
    return staged > 0 ? this.translate.instant("harness.git.list.stagedLink", { n: staged }) : undefined;
  });
  protected readonly savedFileListOpen = computed(() => this.view().fileListOpen);
  protected readonly commitAiEnabled = computed(() => this.suggestInfo()?.enabled === true);
  protected readonly stagedPaths = computed(() =>
    (this.status()?.entries ?? []).filter(isStagedEntry).map((entry) => entry.path)
  );
  protected readonly sessionTarget = computed(() => {
    const op = this.sessionPick();
    if (!op) return undefined;
    return { kind: "op" as const, op, prior: contentBefore(this.operations(), op) };
  });
  protected readonly panelItems = computed<MenuItem[]>(() => {
    const view = this.view();
    const positionLabel = this.translate.instant(`harness.git.menu.position${view.fileListPosition === "auto" ? "Auto" : view.fileListPosition === "left" ? "Left" : "Right"}`);
    const unstagedEmpty = unstagedFiles(this.status()).length === 0;
    const stagedEmpty = stagedFiles(this.status()).length === 0;
    const positionChildren: MenuItem[] = [
      { id: "position:auto", label: "harness.git.menu.positionAuto", checked: view.fileListPosition === "auto" },
      { id: "position:left", label: "harness.git.menu.positionLeft", checked: view.fileListPosition === "left" },
      { id: "position:right", label: "harness.git.menu.positionRight", checked: view.fileListPosition === "right" },
    ];
    const moreChildren: MenuItem[] = [
      { id: "group-folder", label: "harness.git.menu.groupByFolder", checked: view.fileTree },
      { id: "hide-secrets", label: "harness.git.menu.hideSecrets", checked: this.hideSecrets() },
      { id: "git-settings", label: "harness.git.menu.gitSettings" },
    ];
    return [
      { id: "go-to-file", label: "harness.git.menu.goToFile", hint: "Ctrl+P" },
      {
        id: "show-file-list",
        label: "harness.git.menu.showFileList",
        hint: "Ctrl+Shift+Y",
        checked: this.listVisible(),
        separatorBefore: true,
      },
      {
        id: "position",
        label: "harness.git.menu.filePosition",
        hint: positionLabel,
        children: positionChildren,
      },
      { id: "find", label: "harness.git.menu.find", hint: "Ctrl+F", separatorBefore: true },
      { id: "collapse-all", label: "harness.git.menu.collapseAll" },
      {
        id: "expand-all",
        label: "harness.git.menu.expandAll",
        disabled: this.largeDiff() || this.allOpen(),
      },
      { id: "side-by-side", label: "harness.git.menu.sideBySide", checked: view.diffSideBySide, separatorBefore: true },
      { id: "line-wrap", label: "harness.git.menu.wrap", checked: view.diffWrap },
      { id: "hide-whitespace", label: "harness.git.menu.hideWhitespace", checked: view.diffHideWhitespace },
      { id: "more-settings", label: "harness.git.menu.moreSettings", children: moreChildren },
      {
        id: "stage-all",
        label: "harness.git.stageAll",
        disabled: unstagedEmpty || this.busy(),
        separatorBefore: true,
      },
      { id: "unstage-all", label: "harness.git.unstageAll", disabled: stagedEmpty || this.busy() },
      { id: "session-history", label: "harness.git.menu.sessionHistory" },
      { id: "reload", label: "harness.git.menu.reload", separatorBefore: true },
    ];
  });

  protected readonly fileMenuItems = computed<MenuItem[]>(() => {
    const open = this.fileMenu();
    if (!open) return [];
    const file = open.file;
    const relative = this.workspaceRelative(file.path);
    const deleted = file.letter === "D";
    const apps = this.openInApps() ?? [];
    const fileManager = apps.find((app) => app.kind === "file-manager");
    const inCommit = this.filter() === "commit";
    const inLastTurn = this.filter() === "lastTurn";
    const items: MenuItem[] = [];
    items.push({
      id: "attach",
      label: "harness.git.fileMenu.attach",
      disabled: deleted || relative === undefined,
      run: () => this.composerInsert.addReference(relative ?? file.path),
    });
    if (this.page?.openSideConversation) {
      items.push({
        id: "side-conversation",
        label: "harness.git.fileMenu.sideConversation",
        run: () => void this.askInSide(file),
      });
    }
    if (this.filter() !== "lastTurn") {
      items.push({
        id: "copy",
        label: "harness.git.fileMenu.copy",
        children: [
          { id: "copy:relative", label: "harness.git.fileMenu.relative" },
          { id: "copy:absolute", label: "harness.git.fileMenu.absolute" },
          { id: "copy:name", label: "harness.git.fileMenu.fileName" },
          { id: "copy:diff", label: "harness.git.fileMenu.diff" },
        ],
      });
    }
    items.push({
      id: "mark-viewed",
      label: "harness.git.fileMenu.markViewed",
      checked: this.isViewed(file),
      separatorBefore: true,
      run: () => this.setViewed(file, !this.isViewed(file)),
    });
    if (this.canOpenFile(file)) {
      items.push({
        id: "open-file",
        label: "harness.git.fileMenu.openFile",
        disabled: deleted,
        separatorBefore: true,
        run: () => this.openFile(file),
      });
    }
    if (apps.length) {
      items.push({
        id: "open-in",
        label: "harness.git.fileMenu.openIn",
        children: apps.map((app) => ({
          id: `open-in:${app.id}`,
          label: app.name,
          literal: true,
          icon: openInAppIcon(app),
        })),
      });
      if (fileManager) {
        items.push({
          id: "file-manager",
          label: "harness.git.fileMenu.showInFileManager",
          icon: openInAppIcon(fileManager),
        });
      }
    }
    if (!inCommit && !inLastTurn) {
      items.push({
        id: this.filter() === "staged" ? "unstage-file" : "stage-file",
        label: this.filter() === "staged" ? "harness.git.fileMenu.unstageFile" : "harness.git.fileMenu.stageFile",
        separatorBefore: true,
        run: () => void this.stageFile(file),
      });
      if (!file.untracked) {
        items.push({
          id: "discard",
          label: "harness.git.discard.title",
          danger: true,
          run: () => void this.discard(file),
        });
      }
    }
    items.push({
      id: "open-diff-tab",
      label: "harness.git.fileMenu.openDiffTab",
      disabled: !this.host?.openDiff,
      run: () => this.openDiffInTab(file),
    });
    return items;
  });

  protected readonly goToFileItems = computed<MenuItem[]>(() =>
    this.files().map((file) => ({
      id: file.path,
      label: file.path,
      literal: true,
    }))
  );

  private readonly findMatches = computed<{ path: string; count: number }[]>(() => {
    const query = this.findQuery().trim().toLowerCase();
    if (!query || !this.findOpen()) return [];
    const matches: { path: string; count: number }[] = [];
    const whole = this.findWhole();
    const openedOnly = this.findOpenedOnly();
    const patches = this.findPatches();
    const sections = whole !== undefined ? this.sectionsOf(whole) : new Map<string, string>();
    const countOf = (text: string): number => {
      let count = 0;
      let at = 0;
      const lower = text.toLowerCase();
      while (true) {
        const next = lower.indexOf(query, at);
        if (next < 0) break;
        count += 1;
        at = next + query.length;
      }
      return count;
    };
    for (const file of this.files()) {
      let count = countOf(file.path);
      if (openedOnly) {
        const patch = patches.get(file.path);
        if (patch) count += countOf(patch);
      } else if (whole !== undefined) {
        count += countOf(sections.get(file.path) ?? "");
      }
      if (count > 0) matches.push({ path: file.path, count });
    }
    return matches;
  });
  protected readonly findTotal = computed(() => this.findMatches().reduce((sum, entry) => sum + entry.count, 0));
  protected readonly findCurrent = computed(() => {
    const total = this.findTotal();
    return total ? this.findIndex() % total : 0;
  });

  protected bodyClass(): string {
    const position = this.view().fileListPosition;
    const style = position === "left" ? this.theme.bodyLeft : position === "right" ? this.theme.bodyRight : this.theme.bodyAuto;
    return `${this.theme.body} ${style}`;
  }

  protected fileListClass(): string {
    const position = this.view().fileListPosition;
    const side = position === "right" ? this.theme.fileListRight : this.theme.fileListLeft;
    const stacked = position === "auto" ? ` ${this.theme.fileListStacked}` : "";
    const overlay = this.narrow480() ? ` ${this.theme.fileListOverlay}` : "";
    return `${this.theme.fileList} ${side}${stacked}${overlay}`;
  }

  protected commitSelection(): string | undefined {
    if (this.filter() === "branch") return "branch";
    if (this.filter() === "uncommitted") return "uncommitted";
    if (this.filter() === "commit" && this.commitView()) return `commit:${this.commitView()!.hashFull}`;
    return undefined;
  }

  private firstReset = true;

  constructor() {
    effect(() => {
      this.workspaceId();
      const first = this.firstReset;
      this.firstReset = false;
      untracked(() => this.reset(first));
    });
    effect(() => {
      this.sessionId();
      untracked(() => this.resetSession());
    });
    effect(() => {
      const files = this.files();
      const key = this.viewKey();
      const large = this.largeDiff();
      untracked(() => this.syncFiles(files, key, large));
    });
    effect(() => {
      if (this.savedFileListOpen()) untracked(() => this.drawerOpen.set(true));
    });
    // A row whose open state changed lost its measured height, even while it is off screen.
    effect(() => {
      const next = this.expanded();
      const heights = untracked(() => this.rowHeights());
      const previous = this.lastExpanded;
      let map: Map<string, number> | undefined;
      const drop = (path: string): void => {
        if (!heights.has(path)) return;
        map ??= new Map(heights);
        map.delete(path);
      };
      for (const path of next) if (!previous.has(path)) drop(path);
      for (const path of previous) if (!next.has(path)) drop(path);
      this.lastExpanded = new Set(next);
      if (map) this.rowHeights.set(map);
    });
    afterEveryRender(() => {
      this.rowObserver.sync(this.diffScrollEl()?.nativeElement);
      this.revealPending();
      this.keepFocus();
    });
  }

  ngOnInit(): void {
    const saved = (this.savedState() ?? {}) as GitChangesSavedState;
    if (saved.filter && isSavedFilter(saved.filter)) this.filter.set(saved.filter);
    if (typeof saved.fileListWidth === "number" && saved.fileListWidth >= 180) this.fileListWidth.set(Math.min(360, saved.fileListWidth));
    if (typeof saved.previewHeight === "number" && saved.previewHeight >= 140) this.previewHeight.set(saved.previewHeight);
    if (saved.viewed) this.viewed.set({ ...saved.viewed });
    this.timers = [
      setInterval(() => this.visible() && void this.pollStatus(), STATUS_MS),
      setInterval(() => this.visible() && void this.pullSession(), SESSION_MS),
    ];
    const doc = this.element.nativeElement.ownerDocument;
    doc.defaultView?.addEventListener("keydown", this.onKeydown, true);
    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect?.width ?? 0;
        this.measure(width);
      });
      this.observer.observe(this.element.nativeElement);
    }
  }

  ngOnDestroy(): void {
    this.timers.forEach(clearInterval);
    this.observer?.disconnect();
    this.rowObserver.disconnect();
    this.element.nativeElement.ownerDocument.defaultView?.removeEventListener("keydown", this.onKeydown, true);
  }

  private measure(width: number): void {
    if (!width) return;
    this.narrow640.set(width < 640);
    this.narrow480.set(width < 480);
  }

  private syncFiles(files: readonly GitPanelFile[], key: string, large: boolean): void {
    const present = new Set(files.map((file) => file.path));
    for (const path of this.knownPaths) if (!present.has(path)) this.dropFileState(path);
    if (key !== this.lastViewKey) {
      this.lastViewKey = key;
      this.knownPaths = new Set();
      const initial = large ? [] : files.filter((file) => startsOpenPath(file.path) && !this.isViewed(file)).map((file) => file.path);
      this.expanded.set(new Set(initial));
    } else {
      const current = new Set(this.expanded());
      const paths = new Set(files.map((file) => file.path));
      for (const path of [...current]) if (!paths.has(path)) current.delete(path);
      if (large && !this.lastLarge) current.clear();
      for (const file of files) {
        if (!this.knownPaths.has(file.path)) {
          if (!large && startsOpenPath(file.path) && !this.isViewed(file)) current.add(file.path);
        }
      }
      this.expanded.set(current);
    }
    this.knownPaths = present;
    this.lastLarge = large;
    this.pruneViewed(files);
    this.save();
  }

  private pruneViewed(files: readonly GitPanelFile[]): void {
    const current = { ...this.viewed() };
    let changed = false;
    for (const file of files) {
      const key = this.viewedKeyFor(file);
      if (key in current && current[key] !== file.signature) {
        delete current[key];
        changed = true;
      }
    }
    if (changed) this.viewed.set(trimViewed(current));
  }

  private viewedKeyFor(file: GitPanelFile): string {
    return viewedKey(
      this.repo() ?? this.status()?.root ?? "",
      this.worktree(),
      this.filter(),
      file.path
    );
  }

  protected isViewed(file: GitPanelFile): boolean {
    return this.viewed()[this.viewedKeyFor(file)] === file.signature;
  }

  protected setViewed(file: GitPanelFile, on: boolean): void {
    const next = { ...this.viewed() };
    const key = this.viewedKeyFor(file);
    if (on) {
      next[key] = file.signature;
      const paths = new Set(this.expanded());
      paths.delete(file.path);
      this.expanded.set(paths);
    } else {
      delete next[key];
    }
    this.viewed.set(trimViewed(next));
    this.save();
  }

  protected isExpanded(path: string): boolean {
    return this.expanded().has(path);
  }

  protected toggleFile(file: GitPanelFile): void {
    const next = new Set(this.expanded());
    if (!next.delete(file.path)) next.add(file.path);
    this.expanded.set(next);
  }

  protected collapseAll(): void {
    this.expanded.set(new Set());
  }

  protected expandAll(): void {
    if (this.largeDiff()) return;
    this.expanded.set(new Set(this.files().map((file) => file.path)));
  }

  protected canOpenFile(file: GitPanelFile): boolean {
    return !!this.host?.openFile && this.workspaceRelative(file.path) !== undefined;
  }

  /** Opens the file of a change in the large modal with the Files viewer. */
  protected openFile(file: GitPanelFile): void {
    const relative = this.workspaceRelative(file.path);
    if (relative === undefined) return;
    this.showFileModal(relative);
  }

  /** Opens the file modal for one workspace-relative path, asking the Files tab to show it. */
  private showFileModal(path: string): void {
    this.fileModalSequence += 1;
    this.fileModalPath.set(path);
    this.fileModalRequest.set({ path, token: this.fileModalSequence });
    this.fileModalOpen.set(true);
  }

  /**
   * The modal asked to close: the Files tab answers first whether unsaved text may be left
   * (`canClose`). When it refuses, the modal opens again so the text stays on screen.
   */
  protected onFileModalOpen(open: boolean): void {
    if (open) {
      this.fileModalOpen.set(true);
      return;
    }
    void this.requestCloseFileModal();
  }

  private async requestCloseFileModal(): Promise<void> {
    if (this.closingFileModal) return;
    this.closingFileModal = true;
    const path = this.fileModalPath();
    try {
      const allowed = (await this.fileTab()?.canClose()) ?? true;
      if (allowed) {
        this.fileModalOpen.set(false);
        this.fileModalRequest.set(null);
        return;
      }
      // The modal closed itself before the answer; open it again on the same file.
      this.fileModalOpen.set(false);
      setTimeout(() => this.showFileModal(path), 0);
    } finally {
      this.closingFileModal = false;
    }
  }

  protected toggleFileComment(file: GitPanelFile): void {
    if (this.fileComment() === file.path) return this.closeFileComment();
    this.fileCommentDraft.set("");
    this.fileComment.set(file.path);
  }

  protected closeFileComment(): void {
    this.fileComment.set(undefined);
    this.fileCommentDraft.set("");
  }

  protected canSubmitComment(): boolean {
    return this.composerInsert.canSubmit();
  }

  protected sendFileComment(file: GitPanelFile, text: string): void {
    if (this.composerInsert.submit(commentMessage(file.path, undefined, text))) this.closeFileComment();
  }

  protected addFileComment(file: GitPanelFile, text: string): void {
    this.comments.add(file.path, undefined, text);
    this.closeFileComment();
  }

  protected workspaceRelative(path: string): string | undefined {
    const workspace = this.workspacePath().replace(/\/+$/, "");
    const absolute = this.absolute(path);
    if (!workspace) return path;
    return absolute.startsWith(`${workspace}/`) ? absolute.slice(workspace.length + 1) : undefined;
  }

  protected absolute(path: string): string {
    const base = this.worktree() ?? this.status()?.root ?? "";
    return `${base.replace(/\/+$/, "")}/${path}`;
  }

  protected openDiffInTab(file: GitPanelFile): void {
    const workspaceId = this.workspaceId();
    if (!workspaceId || !this.host?.openDiff) return;
    if (this.filter() === "commit" && this.commitView()) {
      const view = this.commitView()!;
      this.host.openDiff(workspaceId, {
        kind: "commit",
        hash: view.hash,
        hashFull: view.hashFull,
        subject: view.subject,
        repo: this.repo(),
        worktree: this.worktree(),
      });
      return;
    }
    this.host.openDiff(workspaceId, {
      kind: "worktree",
      path: file.path,
      staged: this.filter() === "staged",
      untracked: file.untracked,
      repo: this.repo(),
      worktree: this.worktree(),
      root: this.worktree() ?? this.status()?.root,
    });
  }

  /** File as drawn in its row: adds the diff totals when the status carries none. */
  protected fileView(file: GitPanelFile): GitPanelFile {
    if (file.counts || file.binary) return file;
    const counts = this.diffCounts().get(file.path);
    return counts ? { ...file, counts: { additions: counts.additions, deletions: counts.deletions } } : file;
  }

  /** Keeps the line totals of an embedded diff for its row. */
  protected recordDiffCounts(path: string, counts: { readonly added: number; readonly removed: number }): void {
    const current = this.diffCounts();
    const existing = current.get(path);
    if (existing && existing.additions === counts.added && existing.deletions === counts.removed) return;
    const next = new Map(current);
    next.set(path, { additions: counts.added, deletions: counts.removed });
    this.diffCounts.set(next);
  }

  protected embeddedFor(file: GitPanelFile): GitEmbeddedDiff | undefined {
    const filter = this.filter();
    if (filter === "lastTurn") return undefined;
    const options = this.view();
    const base = filter === "branch" ? this.base()?.hash : filter === "uncommitted" ? "HEAD" : undefined;
    const staged = filter === "staged";
    const commit = filter === "commit" ? this.commitView()?.hashFull : undefined;
    const key = [
      filter,
      file.path,
      file.from ?? "",
      file.signature,
      base ?? "",
      staged ? "1" : "0",
      commit ?? "",
      this.repo() ?? "",
      this.worktree() ?? "",
      this.checkoutIdentity(this.status(), this.worktrees()),
      options.diffSideBySide && !this.narrow640() ? "split" : "inline",
      options.diffWrap ? "wrap" : "nowrap",
      options.diffHideWhitespace ? "ws" : "",
      String(this.reloadVersion),
      this.hideSecrets() ? "redact" : "",
    ].join("|");
    const cached = this.embeddedCache.get(file.path);
    if (cached && cached.key === key) return cached.target;
    const target: GitEmbeddedDiff = {
      path: file.path,
      ...(file.from ? { from: file.from } : {}),
      staged,
      ...(base ? { base } : {}),
      ...(commit ? { commit } : {}),
      ...(file.untracked ? { untracked: true } : {}),
      repo: this.repo(),
      worktree: this.worktree(),
      sideBySide: options.diffSideBySide && !this.narrow640(),
      wrap: options.diffWrap,
      reload: key,
      comments: true,
    };
    this.embeddedCache.set(file.path, { key, target });
    return target;
  }

  protected opFor(file: GitPanelFile): { kind: "op"; op: GitFileOp; prior: string | undefined } | undefined {
    const op = this.lastTurnOps().find((entry) => entry.path === file.path);
    return op ? { kind: "op", op, prior: contentBefore(this.operations(), op) } : undefined;
  }

  protected scrollToPath(path: string, focus = false): void {
    const paths = new Set(this.expanded());
    paths.add(path);
    this.expanded.set(paths);
    this.activePath.set(path);
    const keys = this.files().map((file) => file.path);
    const index = keys.indexOf(path);
    if (index >= 0) {
      const top = rowOffset(keys, this.rowHeights(), this.estimateDiffRow, index);
      const container = this.diffScrollEl()?.nativeElement;
      if (container) container.scrollTop = top;
      this.diffScrollTop.set(top);
    }
    this.pendingReveal = { path, focus };
    queueMicrotask(() => this.revealPending());
  }

  protected onDiffScroll(event: Event): void {
    const target = event.target as HTMLElement;
    this.diffScrollTop.set(target.scrollTop);
    if (target.clientHeight) this.diffViewport.set(target.clientHeight);
  }

  private revealPending(): void {
    const pending = this.pendingReveal;
    if (!pending) return;
    const block = this.element.nativeElement.querySelector<HTMLElement>(
      `[data-testid="git-diff-file"][data-path="${cssEscape(pending.path)}"]`
    );
    if (!block) return;
    this.pendingReveal = undefined;
    block.scrollIntoView?.({ block: "start" });
    if (pending.focus) {
      const name = block.querySelector<HTMLElement>('[data-testid="git-file-name"]');
      (name?.querySelector<HTMLElement>("button") ?? name)?.focus();
    }
  }

  /** Keeps the focus in the panel when the focused row leaves the window. */
  private keepFocus(): void {
    const root = this.element.nativeElement;
    const doc = root.ownerDocument;
    const active = doc.activeElement as HTMLElement | null;
    const inRow = active !== null && root.contains(active) && active.closest('[data-testid="git-diff-file"]') !== null;
    if (inRow) {
      this.rowFocused = true;
      return;
    }
    if (!this.rowFocused) return;
    this.rowFocused = false;
    if (!active || active === doc.body || !active.isConnected) {
      this.diffScrollEl()?.nativeElement.focus({ preventScroll: true });
    }
  }

  /** Forgets everything kept for a file that left the list, so its return starts fresh. */
  private dropFileState(path: string): void {
    this.diffStates.drop(path);
    this.embeddedCache.delete(path);
    const heights = this.rowHeights();
    if (heights.has(path)) {
      const next = new Map(heights);
      next.delete(path);
      this.rowHeights.set(next);
    }
    if (this.fileComment() === path) this.closeFileComment();
  }

  /** Identity of the checked-out branch and HEAD; a change drops every kept diff state. */
  private checkoutIdentity(status: GitStatusResult | undefined, worktrees = this.worktrees()): string {
    const current = worktrees.find((entry) => entry.current);
    return `${status?.branch ?? ""}|${current?.branch ?? ""}|${current?.head ?? ""}`;
  }

  private noteCheckout(status: GitStatusResult | undefined, worktrees = this.worktrees()): void {
    const key = this.checkoutIdentity(status, worktrees);
    if (this.checkoutKey && key !== this.checkoutKey) this.dropCheckout();
    this.checkoutKey = key;
  }

  private dropCheckout(): void {
    this.diffStates.clear();
    this.embeddedCache.clear();
    this.rowHeights.set(new Map());
    this.closeFileComment();
  }

  protected pickFileFromList(path: string): void {
    if (!path) return;
    this.scrollToPath(path);
    if (this.narrow480()) this.drawerOpen.set(false);
  }

  // ── header actions ──────────────────────────────────────────────────────────
  protected toggleFileList(): void {
    if (this.narrow480()) {
      this.drawerOpen.update((open) => !open);
      return;
    }
    this.setView("fileListOpen", !this.view().fileListOpen);
  }

  protected listVisible(): boolean {
    return this.narrow480() ? this.drawerOpen() : this.view().fileListOpen;
  }

  protected openPanelMenu(anchor: HTMLElement | null): void {
    this.panelAnchor.set(anchor);
    this.panelOpen.set(!this.panelOpen());
  }

  protected setView<K extends ViewOption>(key: K, value: GitViewOptions[K]): void {
    const next = { ...this.view(), [key]: value };
    this.view.set(next);
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    // A failed save keeps the choice on screen.
    void this.api().setViewOptions(workspaceId, { [key]: value } as Partial<GitViewOptions>).catch(() => undefined);
  }

  protected chooseFilter(filter: GitFilterKey): void {
    if (filter === "branch" && !this.base()) return;
    this.viewGeneration += 1;
    this.closeFileComment();
    this.diffStates.clear();
    this.filter.set(filter);
    if (filter !== "commit") this.commitView.set(undefined);
    if (filter === "lastTurn") void this.pullSession();
    if (filter === "branch" && !this.branchChanges()) void this.loadBranchChanges();
    this.save();
  }

  protected async chooseBranch(branch: string): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || !branch || branch === this.status()?.branch || this.busy()) return;
    const generation = this.generation;
    await this.act(async () => {
      const result = await this.api().switchBranch(workspaceId, branch, this.target());
      if (!result.ok && generation === this.generation) {
        this.actionError.set(`${this.translate.instant("harness.git.checkoutError")}: ${result.error ?? ""}`);
      }
    }, "harness.git.checkoutError");
  }

  protected handlePanelMenu(item: IHarnessMenuItem): void {
    const id = item.id;
    this.panelOpen.set(false);
    if (id.startsWith("position:")) {
      this.setView("fileListPosition", id.split(":")[1] as GitViewOptions["fileListPosition"]);
      return;
    }
    switch (id) {
      case "go-to-file":
        this.goToFileAnchor.set(this.panelAnchor());
        this.goToFileOpen.set(true);
        break;
      case "show-file-list":
        this.setView("fileListOpen", !this.view().fileListOpen);
        break;
      case "find":
        this.openFind();
        break;
      case "collapse-all":
        this.collapseAll();
        break;
      case "expand-all":
        this.expandAll();
        break;
      case "side-by-side":
        this.setView("diffSideBySide", !this.view().diffSideBySide);
        break;
      case "line-wrap":
        this.setView("diffWrap", !this.view().diffWrap);
        break;
      case "hide-whitespace":
        this.setView("diffHideWhitespace", !this.view().diffHideWhitespace);
        break;
      case "group-folder":
        this.setView("fileTree", !this.view().fileTree);
        break;
      case "hide-secrets":
        void this.toggleSecrets();
        break;
      case "git-settings":
        void this.router?.navigate(["/settings", "git"]);
        break;
      case "stage-all":
        void this.stage(undefined, false);
        break;
      case "unstage-all":
        void this.stage(undefined, true);
        break;
      case "session-history":
        this.historyOpen.set(true);
        void this.pullSession();
        break;
      case "reload":
        this.reloadVersion += 1;
        this.embeddedCache.clear();
        this.diffStates.clear();
        this.rowHeights.set(new Map());
        void this.refresh();
        break;
    }
  }

  private async toggleSecrets(): Promise<void> {
    const workspaceId = this.workspaceId();
    const next = !this.hideSecrets();
    this.hideSecrets.set(next);
    if (workspaceId) void this.api().setRedaction(workspaceId, next).catch(() => undefined);
  }

  protected chooseGoToFile(item: IHarnessMenuItem): void {
    this.goToFileOpen.set(false);
    this.scrollToPath(item.id, true);
  }

  // ── find ────────────────────────────────────────────────────────────────────
  protected openFind(): void {
    this.findOpen.set(true);
    void this.loadFindScope();
  }

  protected closeFind(): void {
    this.findOpen.set(false);
    this.findQuery.set("");
    this.findIndex.set(0);
  }

  protected setFindQuery(query: string): void {
    this.findQuery.set(query);
    this.findIndex.set(0);
    if (query.trim()) void this.stepFind(0);
  }

  protected async stepFind(direction: 1 | -1 | 0): Promise<void> {
    const total = this.findTotal();
    if (!total) return;
    const next = direction === 0 ? this.findIndex() : (this.findIndex() + direction + total) % total;
    this.findIndex.set(next);
    const target = this.matchAt(next);
    if (target) this.scrollToPath(target);
  }

  private matchAt(index: number): string | undefined {
    let remaining = index;
    for (const entry of this.findMatches()) {
      if (remaining < entry.count) return entry.path;
      remaining -= entry.count;
    }
    return undefined;
  }

  private async loadFindScope(): Promise<void> {
    const workspaceId = this.workspaceId();
    const filter = this.filter();
    this.findWhole.set(undefined);
    this.findOpenedOnly.set(false);
    this.findPatches.set(new Map());
    if (!workspaceId || filter === "lastTurn") {
      this.findOpenedOnly.set(true);
      this.loadedPatches();
      return;
    }
    const generation = this.viewGeneration;
    try {
      let diff: string;
      if (filter === "commit") {
        const hash = this.commitView()?.hashFull;
        diff = hash ? (await this.api().commitDiff(workspaceId, hash, this.target(), { ignoreWhitespace: this.view().diffHideWhitespace })).diff : "";
      } else {
        const base = filter === "branch" ? this.base()?.hash : filter === "uncommitted" ? "HEAD" : undefined;
        const staged = filter === "staged";
        diff = (await this.api().diff(workspaceId, undefined, staged, this.target(), {
          base,
          ignoreWhitespace: this.view().diffHideWhitespace,
        })).diff;
      }
      if (generation !== this.viewGeneration) return;
      this.findWhole.set(diff);
    } catch (error) {
      if (generation !== this.viewGeneration) return;
      if ((error as { code?: number }).code === 413) {
        this.findOpenedOnly.set(true);
        this.loadedPatches();
      } else {
        this.actionError.set(gitFailureText(error));
      }
    }
  }

  private loadedPatches(): void {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const patches = new Map<string, string>();
    const generation = this.viewGeneration;
    for (const file of this.files()) {
      if (!this.expanded().has(file.path)) continue;
      const embedded = this.embeddedFor(file);
      if (!embedded) continue;
      const load = embedded.commit
        ? this.api().commitDiff(workspaceId, embedded.commit, this.target(), { ignoreWhitespace: this.view().diffHideWhitespace })
        : this.api().diff(workspaceId, embedded.path, embedded.staged, this.target(), {
            base: embedded.base,
            from: embedded.from,
            ignoreWhitespace: this.view().diffHideWhitespace,
          });
      void load
        .then((result) => {
          if (generation !== this.viewGeneration) return;
          patches.set(file.path, result.diff);
          this.findPatches.set(new Map(patches));
        })
        .catch(() => undefined);
    }
  }

  private sectionsOf(patch: string): Map<string, string> {
    const sections = new Map<string, string>();
    for (const part of patch.split(/(?=^diff --git )/m)) {
      const next = /^\+\+\+ b\/(.+)$/m.exec(part)?.[1];
      const previous = /^--- a\/(.+)$/m.exec(part)?.[1];
      const path = next ?? previous ?? "";
      if (path) sections.set(path, (sections.get(path) ?? "") + part);
    }
    return sections;
  }

  // ── file actions ────────────────────────────────────────────────────────────
  protected openFileMenuAt(file: GitPanelFile, point: IHarnessMenuPoint): void {
    this.fileMenuContext = { file, point };
    this.fileMenu.set(this.fileMenuContext);
    if (!this.openInLoaded) {
      this.openInLoaded = true;
      void loadOpenInApps(this.apiBaseUrl(), this.apiToken()).then((apps) => this.openInApps.set(apps));
    }
  }

  protected handleFileMenu(item: IHarnessMenuItem): void {
    const open = this.fileMenu() ?? this.fileMenuContext;
    this.fileMenuContext = undefined;
    this.fileMenu.set(undefined);
    if (!open) return;
    if (item.id.startsWith("open-in:")) {
      const appId = item.id.slice("open-in:".length);
      const relative = this.workspaceRelative(open.file.path);
      void launchOpenInApp(this.apiBaseUrl(), this.apiToken(), this.workspaceId() ?? "", appId, relative).catch((error) =>
        this.actionError.set(gitFailureText(error))
      );
      return;
    }
    if (item.id.startsWith("copy:")) {
      void this.copyFromMenu(open.file, item.id.slice("copy:".length));
      return;
    }
    if (item.id === "file-manager") {
      const app = (this.openInApps() ?? []).find((entry) => entry.kind === "file-manager");
      if (!app) return;
      const relative = this.workspaceRelative(open.file.path);
      const slash = relative?.lastIndexOf("/") ?? -1;
      const folder = slash > 0 ? relative!.slice(0, slash) : undefined;
      void launchOpenInApp(this.apiBaseUrl(), this.apiToken(), this.workspaceId() ?? "", app.id, folder).catch((error) =>
        this.actionError.set(gitFailureText(error))
      );
      return;
    }
    (item as MenuItem).run?.();
  }

  private async copyFromMenu(file: GitPanelFile, kind: string): Promise<void> {
    if (kind === "relative") return this.copy(this.workspaceRelative(file.path) ?? file.path);
    if (kind === "absolute") return this.copy(this.absolute(file.path));
    if (kind === "name") return this.copy(file.path.slice(file.path.lastIndexOf("/") + 1));
    if (kind === "diff") return this.copy(await this.patchOf(file));
  }

  private async patchOf(file: GitPanelFile): Promise<string> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return "";
    try {
      const filter = this.filter();
      if (filter === "commit" && this.commitView()) {
        const patch = this.commitPatch();
        const sections = this.sectionsOf(patch);
        return sections.get(file.path) ?? patch;
      }
      const base = filter === "branch" ? this.base()?.hash : filter === "uncommitted" ? "HEAD" : undefined;
      return (await this.api().diff(workspaceId, file.path, filter === "staged", this.target(), {
        base,
        from: file.from,
        ignoreWhitespace: this.view().diffHideWhitespace,
      })).diff;
    } catch {
      return "";
    }
  }

  protected copy(text: string): void {
    void globalThis.navigator?.clipboard?.writeText(text);
  }

  private async askInSide(file: GitPanelFile): Promise<void> {
    const relative = this.workspaceRelative(file.path);
    await this.page?.openSideConversation?.();
    this.composerInsert.addReference(relative ?? file.path);
  }

  private async stageFile(file: GitPanelFile): Promise<void> {
    await this.stage(file.path, this.filter() === "staged");
  }

  private async discard(file: GitPanelFile): Promise<void> {
    await this.confirmed("discard", { path: file.path }, (workspaceId, target) => this.api().discard(workspaceId, file.path, target));
  }

  protected async stage(path: string | undefined, staged: boolean): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    await this.act(() =>
      staged ? this.api().unstage(workspaceId, path, this.target()) : this.api().stage(workspaceId, path, this.target())
    );
  }

  // ── commits ─────────────────────────────────────────────────────────────────
  protected pickAllChanges(): void {
    this.chooseFilter("branch");
  }

  protected pickUncommitted(): void {
    this.viewGeneration += 1;
    this.closeFileComment();
    this.diffStates.clear();
    this.commitView.set(undefined);
    this.filter.set("uncommitted");
    this.save();
  }

  protected async pickCommit(entry: GitLogEntry): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    this.viewGeneration += 1;
    this.closeFileComment();
    this.diffStates.clear();
    this.commitView.set({ hash: entry.hash, hashFull: entry.hashFull, subject: entry.subject });
    this.filter.set("commit");
    const generation = this.viewGeneration;
    try {
      const { diff } = await this.api().commitDiff(workspaceId, entry.hashFull, this.target(), {
        ignoreWhitespace: this.view().diffHideWhitespace,
      });
      if (generation === this.viewGeneration) this.commitPatch.set(diff);
    } catch (error) {
      if (generation === this.viewGeneration) this.actionError.set(gitFailureText(error));
    }
  }

  protected openLogMenu(commit: GitLogEntry, point: IHarnessMenuPoint): void {
    this.logMenuContext = { commit, point };
    this.logMenu.set(this.logMenuContext);
  }

  protected readonly logMenuItems: IHarnessMenuItem[] = [
    { id: "view-diff", label: "harness.git.menu.viewDiff" },
    { id: "copy-short-hash", label: "harness.git.menu.copyShortHash" },
    { id: "copy-full-hash", label: "harness.git.copyFullHash" },
    { id: "copy-subject", label: "harness.git.menu.copySubject" },
    { id: "revert", label: "harness.git.revert.title", danger: true, separatorBefore: true },
    { id: "cherry-pick", label: "harness.git.cherryPick.title", danger: true },
  ];

  protected handleLogMenu(item: IHarnessMenuItem): void {
    const open = this.logMenu() ?? this.logMenuContext;
    this.logMenuContext = undefined;
    this.logMenu.set(undefined);
    if (!open) return;
    const commit = open.commit;
    switch (item.id) {
      case "view-diff":
        this.commitView.set({ hash: commit.hash, hashFull: commit.hashFull, subject: commit.subject });
        this.host?.openDiff?.(this.workspaceId() ?? "", {
          kind: "commit",
          hash: commit.hash,
          hashFull: commit.hashFull,
          subject: commit.subject,
          repo: this.repo(),
          worktree: this.worktree(),
        });
        break;
      case "copy-short-hash":
        this.copy(commit.hash);
        break;
      case "copy-full-hash":
        this.copy(commit.hashFull);
        break;
      case "copy-subject":
        this.copy(commit.subject);
        break;
      case "revert":
        void this.revert(commit.hashFull, commit.subject);
        break;
      case "cherry-pick":
        void this.cherryPick(commit.hashFull, commit.subject);
        break;
    }
  }

  protected openCommitDialog(): void {
    this.commitOpen.set(true);
    void this.loadPushState();
  }

  protected async loadMoreCommits(): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || this.logLoading() || this.logEnded()) return;
    const generation = this.generation;
    this.logLoading.set(true);
    this.logLoadError.set(undefined);
    try {
      const next = await this.api().log(workspaceId, LOG_PAGE, this.log().length, this.target());
      if (generation !== this.generation) return;
      this.log.update((entries) => [...entries, ...next]);
      this.logEnded.set(next.length < LOG_PAGE);
    } catch (error) {
      if (generation === this.generation) this.logLoadError.set(gitFailureText(error));
    } finally {
      if (generation === this.generation) this.logLoading.set(false);
    }
  }

  protected async onCommitted(): Promise<void> {
    this.commitMessage.set("");
    await this.refresh();
    await this.loadPushState();
  }

  protected onCommitOpen(open: boolean): void {
    this.commitOpen.set(open);
    if (!open) void this.refresh();
  }

  // ── graph ───────────────────────────────────────────────────────────────────
  protected openGraph(): void {
    this.graphOpen.set(true);
    this.graphFull.set(false);
    void this.loadGraph();
  }

  protected filterGraph(branch: string): void {
    if (branch === this.graphBranch()) return;
    this.graphBranch.set(branch);
    this.graphCount.set(GRAPH_PAGE);
    void this.loadGraph();
  }

  protected refreshGraph(): void {
    this.graphCount.set(GRAPH_PAGE);
    void this.loadGraph();
  }

  protected moreGraph(): void {
    const loaded = this.graph().length;
    if (this.graphLoading() || this.graphFull() || loaded >= GRAPH_MAX) return;
    this.graphCount.set(Math.min(loaded + GRAPH_PAGE, GRAPH_MAX));
    void this.loadGraph();
  }

  protected viewCommitFromGraph(entry: GitGraphEntry): void {
    this.graphOpen.set(false);
    void this.pickCommit({
      hash: entry.hash,
      hashFull: entry.hashFull,
      subject: entry.subject,
      author: entry.author,
      date: new Date(entry.authorTime * 1000).toISOString(),
      refs: entry.refs.join(", "),
    });
  }

  protected revertFromGraph(entry: GitGraphEntry): void {
    void this.revert(entry.hashFull, entry.subject);
  }

  protected cherryPickFromGraph(entry: GitGraphEntry): void {
    void this.cherryPick(entry.hashFull, entry.subject);
  }

  private async revert(hashFull: string, subject: string): Promise<void> {
    await this.confirmed("revert", { subject }, (workspaceId, target) => this.api().revert(workspaceId, hashFull, target));
  }

  private async cherryPick(hashFull: string, subject: string): Promise<void> {
    await this.confirmed("cherryPick", { subject }, (workspaceId, target) => this.api().cherryPick(workspaceId, hashFull, target));
  }

  // ── loading ─────────────────────────────────────────────────────────────────
  private async pollStatus(): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || this.reading) return;
    this.reading = true;
    const generation = this.generation;
    try {
      const status = await this.api().status(workspaceId, this.target());
      if (generation !== this.generation) return;
      const before = this.status();
      const changed = JSON.stringify(status) !== JSON.stringify(before);
      if (changed) {
        this.status.set(status);
        this.noteCheckout(status);
        if (before?.branch !== status.branch) await this.load(true);
        else if (this.filter() === "branch" || this.filter() === "uncommitted") await this.loadBranchChanges();
      }
    } catch (error) {
      if (generation === this.generation) this.failure.set(gitFailureText(error));
    } finally {
      this.reading = false;
    }
  }

  async refresh(): Promise<void> {
    await this.load(false);
  }

  private async load(silent: boolean): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const generation = this.generation;
    if (!silent) this.loading.set(true);
    try {
      const status = await this.api().status(workspaceId, this.target());
      if (generation !== this.generation) return;
      this.status.set(status);
      this.noteCheckout(status);
      this.failure.set(undefined);
      if (!status.isRepo) return;
      const target = this.target();
      const [worktrees, branches, changes, log] = await Promise.all([
        this.api().worktrees(workspaceId, target).catch(() => undefined),
        this.api().branches(workspaceId, target).catch(() => null),
        this.api().branchChanges(workspaceId, target).catch(() => undefined),
        this.api().log(workspaceId, LOG_PAGE, 0, target).catch(() => undefined),
      ]);
      if (generation !== this.generation) return;
      if (worktrees) {
        this.worktrees.set(worktrees.worktrees);
        const current = worktrees.worktrees.find((entry) => entry.current)?.path;
        if (this.worktree() === undefined && current) this.worktree.set(current);
        this.noteCheckout(status, this.worktrees());
      }
      this.branchesView.set(branches?.branches ?? []);
      if (changes) this.branchChanges.set(changes);
      if (log) {
        this.log.set(log);
        this.logEnded.set(log.length < LOG_PAGE);
        this.logLoadError.set(undefined);
      }
      void this.loadGraph();
    } catch (error) {
      if (generation === this.generation) this.failure.set(gitFailureText(error));
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  private async loadBranchChanges(): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const generation = this.generation;
    try {
      const changes = await this.api().branchChanges(workspaceId, this.target());
      if (generation === this.generation) this.branchChanges.set(changes);
    } catch {
      // The filter keeps its empty list when the base cannot be read.
    }
  }

  private async loadPushState(): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    try {
      this.pushState.set(await this.api().pushState(workspaceId, this.target()));
    } catch {
      this.pushState.set(undefined);
    }
  }

  private async loadGraph(): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || !this.graphOpen() || !this.repository()) return;
    const generation = this.generation;
    const seq = ++this.graphSeq;
    const count = this.graphCount();
    const branch = this.graphBranch();
    const current = (): boolean =>
      generation === this.generation &&
      seq === this.graphSeq &&
      count === this.graphCount() &&
      branch === this.graphBranch();
    this.graphLoading.set(true);
    this.graphError.set(undefined);
    try {
      const page = await this.api().graph(workspaceId, count, branch || undefined, this.target());
      if (!current()) return;
      this.graph.set(page.entries);
      this.graphMore.set(page.hasMore);
      this.graphFull.set(count >= GRAPH_MAX || page.entries.length >= GRAPH_MAX);
    } catch (error) {
      if (current()) this.graphError.set(gitFailureText(error));
    } finally {
      if (current()) this.graphLoading.set(false);
    }
  }

  private async confirmed(
    action: "discard" | "revert" | "cherryPick",
    params: Record<string, string>,
    run: (workspaceId: string, target: GitTarget) => Promise<void>
  ): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const generation = this.generation;
    const target = this.target();
    const branch = this.status()?.branch;
    const headOf = async (): Promise<string | undefined> =>
      action === "discard" ? "" : (await this.api().log(workspaceId, 1, 0, target))[0]?.hashFull;
    const head = headOf().catch(() => undefined);
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant(`harness.git.${action}.title`),
        message: this.translate.instant(`harness.git.${action}.message`, params),
        translatable: false,
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    const { role } = await modal.onDidDismiss();
    if (role !== "confirm" || generation !== this.generation) return;
    this.busy.set(true);
    const [now, headBefore, headNow] = await Promise.all([
      this.api().status(workspaceId, target).catch(() => undefined),
      head,
      headOf().catch(() => undefined),
    ]);
    if (generation !== this.generation) return;
    if (!now || now.branch !== branch || headNow === undefined || headNow !== headBefore) {
      this.busy.set(false);
      this.actionError.set(this.translate.instant("harness.git.targetChanged"));
      return void this.load(true);
    }
    await this.act(() => run(workspaceId, target));
  }

  private async act(run: () => Promise<unknown>, prefix?: string): Promise<void> {
    const generation = this.generation;
    this.busy.set(true);
    this.actionError.set(undefined);
    try {
      await run();
    } catch (error) {
      if (generation === this.generation) {
        const text = gitFailureText(error);
        this.actionError.set(prefix ? `${this.translate.instant(prefix)}: ${text}` : text);
      }
    }
    if (generation !== this.generation) return;
    this.busy.set(false);
    await this.load(true);
  }

  protected chooseWorktree(event: unknown): void {
    const path = valueOf(event);
    if (!path || path === this.worktree()) return;
    this.clearCheckout();
    this.worktree.set(path);
    void this.load(false);
  }

  protected chooseRepo(event: unknown): void {
    const repo = valueOf(event);
    if (!repo || repo === (this.repo() ?? this.status()?.repositories[0])) return;
    this.clearCheckout();
    this.worktree.set(undefined);
    this.repo.set(repo);
    void this.refresh();
  }

  // ── session ─────────────────────────────────────────────────────────────────
  private async pullSession(): Promise<void> {
    const sessionId = this.sessionId();
    if (!sessionId || this.pulling) return;
    const generation = this.sessionGeneration;
    this.pulling = true;
    try {
      let more = true;
      const next: GitSessionEvent[] = [...this.events()];
      let added = false;
      while (more) {
        const page = await this.api().history(sessionId, this.cursor);
        if (generation !== this.sessionGeneration) return;
        next.push(...page.records.filter((event) => event.type.startsWith("tool/") || event.type === "turn/start"));
        added ||= page.records.length > 0;
        more = page.hasMore && page.cursor > this.cursor;
        this.cursor = Math.max(this.cursor, page.cursor);
      }
      if (next.length > EVENTS_CAP) next.splice(0, next.length - EVENTS_CAP);
      this.sessionFailed.set(false);
      if (added) {
        this.events.set(next);
        gitSessionBadge.set(fileOperations(next).length);
      }
    } catch (error) {
      const absent = (error as { code?: number }).code === 404;
      if (generation === this.sessionGeneration) this.sessionFailed.set(!absent && !this.events().length);
    } finally {
      this.pulling = false;
    }
  }

  protected pickSession(op: GitFileOp): void {
    this.sessionPick.set(op);
  }

  protected backToChanges(): void {
    this.historyOpen.set(false);
  }

  // ── lifecycle helpers ───────────────────────────────────────────────────────
  private async loadConfig(): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    try {
      const config = await this.api().config(workspaceId);
      this.config.set(config);
      const options: GitViewOptions = {
        diffSideBySide: config.diffSideBySide ?? DEFAULT_GIT_VIEW_OPTIONS.diffSideBySide,
        diffWrap: config.diffWrap ?? DEFAULT_GIT_VIEW_OPTIONS.diffWrap,
        diffHideWhitespace: config.diffHideWhitespace ?? DEFAULT_GIT_VIEW_OPTIONS.diffHideWhitespace,
        fileListOpen: config.fileListOpen ?? DEFAULT_GIT_VIEW_OPTIONS.fileListOpen,
        fileListPosition: config.fileListPosition ?? DEFAULT_GIT_VIEW_OPTIONS.fileListPosition,
        fileTree: config.fileTree ?? DEFAULT_GIT_VIEW_OPTIONS.fileTree,
      };
      this.view.set(options);
      this.hideSecrets.set(config.redactDiff !== false);
    } catch {
      // Defaults stay when the configuration cannot be read.
    }
  }

  private async probeSuggest(): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    try {
      const info = await this.api().suggestInfo(workspaceId);
      if (workspaceId === this.workspaceId()) this.suggestInfo.set(info);
    } catch {
      if (workspaceId === this.workspaceId()) this.suggestInfo.set(undefined);
    }
  }

  private reset(keepSaved = false): void {
    this.generation += 1;
    this.viewGeneration += 1;
    this.sessionGeneration += 1;
    this.repo.set(undefined);
    this.worktree.set(undefined);
    this.worktrees.set([]);
    this.status.set(undefined);
    this.branchChanges.set(undefined);
    this.branchesView.set([]);
    this.log.set([]);
    this.logEnded.set(false);
    this.logLoadError.set(undefined);
    this.commitView.set(undefined);
    this.commitPatch.set("");
    this.closeFileComment();
    this.commitMessage.set("");
    this.expanded.set(new Set());
    if (!keepSaved) this.viewed.set({});
    this.knownPaths = new Set();
    this.lastViewKey = "";
    this.embeddedCache.clear();
    this.diffCounts.set(new Map());
    this.diffStates.clear();
    this.rowHeights.set(new Map());
    this.diffScrollTop.set(0);
    this.lastExpanded = new Set();
    this.checkoutKey = "";
    this.events.set([]);
    this.cursor = -1;
    this.operationsCursor?.();
    this.historyOpen.set(false);
    this.sessionPick.set(undefined);
    this.panelOpen.set(false);
    this.fileMenu.set(undefined);
    this.logMenu.set(undefined);
    this.findOpen.set(false);
    this.graphOpen.set(false);
    this.commitOpen.set(false);
    this.openInLoaded = false;
    this.openInApps.set(undefined);
    this.suggestInfo.set(undefined);
    this.actionError.set(undefined);
    this.failure.set(undefined);
    void this.loadConfig();
    void this.probeSuggest();
    void this.refresh();
  }

  private readonly operationsCursor = (): void => {
    gitSessionBadge.set(0);
  };

  private resetSession(): void {
    this.sessionGeneration += 1;
    this.events.set([]);
    this.cursor = -1;
    this.pulling = false;
    this.sessionFailed.set(false);
    this.sessionPick.set(undefined);
    gitSessionBadge.set(0);
    void this.pullSession();
  }

  private clearCheckout(): void {
    this.generation += 1;
    this.viewGeneration += 1;
    this.ticks = 0;
    this.status.set(undefined);
    this.branchesView.set([]);
    this.branchChanges.set(undefined);
    this.log.set([]);
    this.logEnded.set(false);
    this.logLoadError.set(undefined);
    this.actionError.set(undefined);
    this.embeddedCache.clear();
    this.diffCounts.set(new Map());
    this.expanded.set(new Set());
    this.knownPaths = new Set();
    this.lastViewKey = "";
    this.commitMessage.set("");
    this.closeFileComment();
    this.diffStates.clear();
    this.rowHeights.set(new Map());
    this.diffScrollTop.set(0);
    this.lastExpanded = new Set();
    this.checkoutKey = "";
  }

  private target(): GitTarget {
    return { repo: this.repo(), worktree: this.worktree() };
  }

  protected save(): void {
    const filter = this.filter();
    const state: GitChangesSavedState = {
      ...(isSavedFilter(filter) ? { filter } : {}),
      fileListWidth: this.fileListWidth(),
      previewHeight: this.previewHeight(),
      viewed: trimViewed(this.viewed()),
    };
    this.saveState()?.(state);
  }

  private visible(): boolean {
    return !globalThis.document?.hidden && !this.element.nativeElement.closest("[hidden]");
  }

  private api(): IGitTransport {
    this.client ??=
      this.transport() ??
      this.appTransport ??
      new GitClient(this.apiBaseUrl().trim(), { token: this.apiToken() });
    return this.client;
  }

  private readonly onKeydown = (event: KeyboardEvent): void => {
    const active = this.element.nativeElement.ownerDocument.activeElement;
    if (!active || !this.element.nativeElement.contains(active)) return;
    const mod = event.ctrlKey || event.metaKey;
    if (mod && !event.altKey && event.key.toLowerCase() === "p" && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      this.goToFileAnchor.set(active as HTMLElement);
      this.goToFileOpen.set(true);
      return;
    }
    if (mod && event.shiftKey && event.key.toLowerCase() === "y") {
      event.preventDefault();
      event.stopPropagation();
      this.toggleFileList();
      return;
    }
    if (mod && !event.shiftKey && event.key.toLowerCase() === "f") {
      event.preventDefault();
      event.stopPropagation();
      this.openFind();
      return;
    }
    if (event.key === "Escape" && this.narrow480() && this.drawerOpen()) {
      this.drawerOpen.set(false);
    }
  };
}

function cssEscape(value: string): string {
  return value.replace(/["\\]/g, "\\$&");
}

function valueOf(event: unknown): string {
  if (typeof event === "string") return event;
  const source = event as { value?: unknown; detail?: { value?: unknown }; target?: { value?: unknown } } | null;
  return String(source?.value ?? source?.detail?.value ?? source?.target?.value ?? "");
}
