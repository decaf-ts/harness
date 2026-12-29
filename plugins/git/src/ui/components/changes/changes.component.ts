/**
 * @module harness-git/ui/components/changes
 * @description The changes tab: the repository side and the session side over one preview.
 */
import { NgStyle, NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  EnvironmentInjector,
  input,
  signal,
  untracked,
  type OnDestroy,
  type OnInit,
} from "@angular/core";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfSelectComponent,
  DcfTabComponent,
  Dynamic,
  presentModalConfirm,
} from "@decaf-ts/for-angular";
import { DcfHarnessMenuComponent, harnessMenuPoint } from "@decaf-ts/harness-core/ui";
import type { IHarnessMenuItem, IHarnessMenuPoint } from "@decaf-ts/harness-core/ui";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import type {
  GitGraphEntry,
  GitLogEntry,
  GitStatusEntry,
  GitStatusResult,
  GitSuggestInfo,
  GitWorktree,
} from "../../../shared/index";
import { buildChangeTree, type ChangeNode } from "../../helpers/change-tree";
import { diffTargetKey, type GitDiffTarget } from "../../helpers/diff-target";
import { contentBefore, fileOperations, type GitFileOp } from "../../helpers/session-operations";
import { gitSessionBadge } from "../../helpers/session-count";
import { gitAge } from "../../helpers/time";
import { gitErrorMessage, gitFailureText } from "../../helpers/error-copy";
import { GitClient } from "../../transport/git.client";
import { GIT_HOST, type GitDiffRef } from "../../transport/git-host";
import { GIT_TRANSPORT, type GitSessionEvent, type GitTarget, type IGitTransport } from "../../transport/git.transport";
import { DcfHarnessGitCommitRowsComponent } from "../commit-rows/commit-rows.component";
import { DcfHarnessGitDiffComponent } from "../diff/diff.component";
import { DcfHarnessGitSessionComponent } from "../session/session.component";
import {
  harnessGitChangesTheme,
  harnessGitHeaderButtonTheme,
  harnessGitRepositorySelectTheme,
  harnessGitTabTheme,
} from "./theme";
import type { IHarnessGitChangesTheme } from "./theme";

const STATUS_MS = 2000;
const SESSION_MS = 2500;
/** Every this many status reads, the worktrees are listed again. */
const WORKTREE_TICKS = 15;
const LOG_PAGE = 20;
const GRAPH_PAGE = 100;
const GRAPH_MAX = 1000;
const EVENTS_CAP = 4000;
const PANE_HEIGHT = 300;

type Lens = "git" | "session";

/** Index of the History tab; Changes is the first. */
const HISTORY_TAB = 1;

/** What the tab keeps with the layout. */
interface SavedState {
  readonly lens?: Lens;
  readonly height?: number;
}

/** One row of a band: a folder or a file, at its depth. */
interface TreeRow {
  readonly key: string;
  readonly depth: number;
  readonly name: string;
  readonly path: string;
  readonly changes?: number;
  readonly open?: boolean;
  readonly entry?: GitStatusEntry;
}

/** The menu opened on a file or on a commit of the history. */
type Menu = { readonly point: IHarnessMenuPoint } & (
  | { readonly kind: "file"; readonly entry: GitStatusEntry; readonly staged: boolean }
  | { readonly kind: "commit"; readonly commit: GitLogEntry }
);

/** A row of the menu, with what it does. */
interface MenuItem extends IHarnessMenuItem {
  readonly run: () => void;
}

function isStaged(entry: GitStatusEntry): boolean {
  return entry.xy[0] !== " " && entry.xy[0] !== "?";
}

function isUnstaged(entry: GitStatusEntry): boolean {
  return entry.xy === "??" || (entry.xy[1] !== " " && entry.xy[1] !== "?");
}

function rowsOf(nodes: readonly ChangeNode[], band: string, folded: ReadonlySet<string>, depth = 0): TreeRow[] {
  return nodes.flatMap((node): TreeRow[] => {
    const key = `${band}:${node.path}`;
    if (node.kind === "file") {
      return [{ key, depth, name: node.name, path: node.path, entry: node.entry }];
    }
    const open = !folded.has(key);
    return [
      { key, depth, name: node.name, path: node.path, changes: node.changes, open },
      ...(open ? rowsOf(node.children, band, folded, depth + 1) : []),
    ];
  });
}


/**
 * @description The changes tab of the right panel
 * @summary The Git side reads the status each two seconds while the tab is on screen, stages,
 * commits and reverts, and lists history and graph. The Session side lists the file operations of
 * the active session. A pressed change, commit or operation is previewed at the bottom; nothing
 * else opens a tab.
 * @class DcfHarnessGitChangesComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-changes",
  standalone: true,
  imports: [
    NgStyle,
    NgTemplateOutlet,
    TranslatePipe,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfHarnessMenuComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfSelectComponent,
    DcfTabComponent,
    DcfHarnessGitCommitRowsComponent,
    DcfHarnessGitDiffComponent,
    DcfHarnessGitSessionComponent,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./changes.component.html",
  styleUrl: "./changes.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitChangesComponent implements OnInit, OnDestroy {
  /** Class slots. */
  readonly theme: IHarnessGitChangesTheme = harnessGitChangesTheme;
  protected readonly tabTheme = harnessGitTabTheme;
  protected readonly headerButton = harnessGitHeaderButtonTheme;
  protected readonly repositorySelectTheme = harnessGitRepositorySelectTheme;
  protected readonly tabs = [{ title: "harness.git.changes" }, { title: "harness.git.history" }];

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
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly translate = inject(TranslateService);
  private client: IGitTransport | undefined;

  protected readonly lens = signal<Lens>("git");
  protected readonly height = signal(PANE_HEIGHT);
  protected readonly preview = signal<GitDiffTarget | undefined>(undefined);
  protected readonly previewKey = computed(() => {
    const target = this.preview();
    return target ? diffTargetKey(target) : "";
  });

  protected readonly status = signal<GitStatusResult | undefined>(undefined);
  protected readonly loading = signal(false);
  protected readonly failure = signal<string | undefined>(undefined);
  protected readonly actionError = signal<string | undefined>(undefined);
  protected readonly busy = signal(false);
  protected readonly worktrees = signal<readonly GitWorktree[]>([]);
  protected readonly worktree = signal<string | undefined>(undefined);
  protected readonly repo = signal<string | undefined>(undefined);
  private readonly branchNames = signal<readonly string[]>([]);

  protected readonly message = signal("");
  protected readonly suggestInfo = signal<GitSuggestInfo | undefined>(undefined);
  protected readonly suggesting = signal(false);

  protected readonly stagedOpen = signal(true);
  protected readonly unstagedOpen = signal(true);
  protected readonly tab = signal(0);
  /** The history of this checkout was shown: from then on it is read with the rest. */
  private logShown = false;
  private readonly folded = signal<ReadonlySet<string>>(new Set());

  private readonly log = signal<readonly GitLogEntry[]>([]);
  protected readonly logEnded = signal(false);
  protected readonly logLoading = signal(false);

  protected readonly graphOpen = signal(true);
  protected readonly graph = signal<readonly GitGraphEntry[]>([]);
  protected readonly graphMore = signal(false);
  protected readonly graphFull = signal(false);
  protected readonly graphBranch = signal("");
  private readonly graphCount = signal(GRAPH_PAGE);
  protected readonly graphLoading = signal(false);
  protected readonly graphError = signal<string | undefined>(undefined);
  protected readonly commit = signal<GitGraphEntry | undefined>(undefined);

  protected readonly menu = signal<Menu | undefined>(undefined);

  protected readonly menuItems = computed<readonly MenuItem[]>(() => {
    const open = this.menu();
    if (!open) return [];
    if (open.kind === "file") {
      const entry = open.entry;
      const items: MenuItem[] = [];
      if (this.canOpen(entry.path)) {
        items.push({
          id: "open-editor",
          icon: "code",
          label: "harness.git.menu.openEditor",
          run: () => this.openFile(entry.path),
        });
      }
      items.push({
        id: "stage",
        icon: open.staged ? "trash" : "plus",
        label: open.staged ? "harness.git.menu.unstageItem" : "harness.git.menu.stageItem",
        run: () => this.stageFromMenu(entry.path, open.staged),
      });
      if (entry.xy !== "??") {
        items.push({
          id: "discard",
          icon: "trash",
          label: "harness.git.discard.title",
          danger: true,
          run: () => this.discard(entry.path),
        });
      }
      items.push(
        {
          id: "copy-relative",
          icon: "copy",
          label: "harness.git.menu.copyRelative",
          separatorBefore: true,
          run: () => this.copy(entry.path),
        },
        {
          id: "copy-absolute",
          icon: "copy",
          label: "harness.git.menu.copyAbsolute",
          run: () => this.copy(this.absolute(entry.path)),
        }
      );
      return items;
    }
    const commit = open.commit;
    return [
      { id: "view-diff", label: "harness.git.menu.viewDiff", run: () => this.viewCommit(commit) },
      { id: "copy-short-hash", label: "harness.git.menu.copyShortHash", run: () => this.copy(commit.hash) },
      { id: "copy-full-hash", label: "harness.git.copyFullHash", run: () => this.copy(commit.hashFull) },
      { id: "copy-subject", label: "harness.git.menu.copySubject", run: () => this.copy(commit.subject) },
      {
        id: "revert",
        label: "harness.git.revert.title",
        danger: true,
        separatorBefore: true,
        run: () => this.revert(commit),
      },
      { id: "cherry-pick", label: "harness.git.cherryPick.title", danger: true, run: () => this.cherryPick(commit) },
    ];
  });

  private readonly events: GitSessionEvent[] = [];
  private cursor = -1;
  protected readonly operations = signal<readonly GitFileOp[]>([]);
  protected readonly sessionFailed = signal(false);

  /** Bumped when the checkout changes: answers for an older one are dropped. */
  private generation = 0;
  private sessionGeneration = 0;
  private chosenByUser = false;
  private ticks = 0;
  private reading = false;
  private pulling = false;
  private timers: ReturnType<typeof setInterval>[] = [];

  protected readonly repository = computed(() => this.status()?.isRepo === true);
  /** Top of the checkout the rows belong to: `status.root` is the repository, not the worktree. */
  private readonly base = computed(() => this.worktree() ?? this.status()?.root ?? "");
  protected readonly staged = computed(() => (this.status()?.entries ?? []).filter(isStaged));
  protected readonly unstaged = computed(() => (this.status()?.entries ?? []).filter(isUnstaged));
  protected readonly stagedRows = computed(() => rowsOf(buildChangeTree(this.staged()), "s", this.folded()));
  protected readonly unstagedRows = computed(() => rowsOf(buildChangeTree(this.unstaged()), "u", this.folded()));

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
  private readonly branches = computed(() => {
    const current = this.status()?.branch;
    return [...new Set([...(current ? [current] : []), ...this.branchNames()])];
  });
  protected readonly branchOptions = computed(() => this.branches().map((name) => ({ value: name, text: name })));
  protected readonly graphOptions = computed(() => [
    { value: "", text: this.translate.instant("harness.git.graph.allBranches") as string },
    ...this.branchOptions(),
  ]);

  protected readonly history = computed(() =>
    this.log().map((entry) => ({
      entry,
      age: gitAge(Date.parse(entry.date)),
      refs: [
        ...new Set(
          entry.refs
            .split(",")
            .map((ref) => ref.trim().replace(/^.* -> /, "").replace(/^tag: /, ""))
            .filter(Boolean)
        ),
      ],
    }))
  );

  protected readonly commitDate = computed(() => {
    const commit = this.commit();
    return commit ? new Date(commit.authorTime * 1000).toLocaleString() : "";
  });

  constructor() {
    effect(() => {
      this.workspaceId();
      untracked(() => this.reset());
    });
    effect(() => {
      this.sessionId();
      untracked(() => this.resetSession());
    });
  }

  ngOnInit(): void {
    const saved = (this.savedState() ?? {}) as SavedState;
    if (saved.lens === "session") this.lens.set("session");
    if (typeof saved.height === "number" && saved.height >= 140) this.height.set(saved.height);
    this.timers = [
      setInterval(() => this.visible() && void this.refresh(true), STATUS_MS),
      setInterval(() => this.visible() && void this.pullSession(), SESSION_MS),
    ];
    globalThis.addEventListener?.("focus", this.probeSuggest);
  }

  ngOnDestroy(): void {
    this.timers.forEach(clearInterval);
    globalThis.removeEventListener?.("focus", this.probeSuggest);
  }

  protected chooseLens(lens: Lens): void {
    if (lens === this.lens()) return;
    this.lens.set(lens);
    this.save();
  }

  protected resize(height: number): void {
    this.height.set(height);
    this.save();
  }

  protected chooseWorktree(event: unknown): void {
    const path = valueOf(event);
    if (!path || path === this.worktree()) return;
    this.chosenByUser = true;
    this.clearCheckout();
    this.worktree.set(path);
    void this.load();
  }

  protected async chooseRepo(event: unknown): Promise<void> {
    const repo = valueOf(event);
    if (!repo || repo === (this.repo() ?? this.status()?.repositories[0])) return;
    this.chosenByUser = false;
    this.clearCheckout();
    this.worktree.set(undefined);
    this.repo.set(repo);
    await this.refresh();
    // The row is drawn again while the checkout loads: the selector gives the focus back once
    // the new one is on screen, and only when the choice lost it.
    afterNextRender(
      () => {
        const root = this.element.nativeElement;
        const doc = root.ownerDocument;
        const active = doc.activeElement as HTMLElement | null;
        if (active && active !== doc.body && active !== doc.documentElement && active.isConnected) return;
        root.querySelector<HTMLElement>('[data-testid="git-repository"] [role="combobox"]')?.focus();
      },
      { injector: this.injector }
    );
  }

  protected async chooseBranch(event: unknown): Promise<void> {
    const branch = valueOf(event);
    const workspaceId = this.workspaceId();
    if (!branch || !workspaceId || branch === this.status()?.branch || this.busy()) return;
    const generation = this.generation;
    await this.act(async () => {
      const result = await this.api().switchBranch(workspaceId, branch, this.target());
      if (!result.ok && generation === this.generation) {
        const why = gitErrorMessage(result.error, (key, params) => this.translate.instant(key, params));
        this.actionError.set(`${this.translate.instant("harness.git.checkoutError")}: ${why}`);
      }
    }, "harness.git.checkoutError");
    void this.loadGraph();
  }

  protected toggleFolder(key: string): void {
    this.folded.update((keys) => {
      const next = new Set(keys);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  protected chooseTab(tab: number): void {
    this.tab.set(tab);
    if (tab !== HISTORY_TAB || this.logShown) return;
    this.logShown = true;
    void this.loadLog();
  }

  protected toggleGraph(): void {
    this.graphOpen.update((open) => !open);
    void this.loadGraph();
  }

  protected iconOf(path: string): string {
    if (/\.(md|txt|rst)$/i.test(path)) return "file-text";
    return /\.(ts|tsx|js|jsx|json|html|css|scss|py|go|rs|java|php|sh|yml|yaml)$/i.test(path) ? "file-code" : "file";
  }

  protected letterOf(entry: GitStatusEntry): string {
    if (entry.xy === "??") return "?";
    return isStaged(entry) ? entry.xy[0] : entry.xy[1];
  }

  protected isPreviewed(entry: GitStatusEntry, staged: boolean): boolean {
    const target = this.preview();
    return (
      target?.kind === "git" &&
      target.ref.kind === "worktree" &&
      target.ref.path === entry.path &&
      target.ref.staged === staged &&
      target.ref.worktree === this.worktree()
    );
  }

  protected previewedCommit(): string | undefined {
    const target = this.preview();
    return target?.kind === "git" && target.ref.kind === "commit" ? target.ref.hashFull : undefined;
  }

  protected previewedOperation(): string | undefined {
    const target = this.preview();
    return target?.kind === "op" ? target.op.id : undefined;
  }

  protected previewFile(entry: GitStatusEntry, staged: boolean): void {
    this.show({
      kind: "worktree",
      path: entry.path,
      staged,
      untracked: entry.xy === "??",
      repo: this.repo(),
      worktree: this.worktree(),
      root: this.base(),
    });
  }

  protected previewCommit(entry: { hash: string; hashFull: string; subject: string }): void {
    this.show({
      kind: "commit",
      hash: entry.hash,
      hashFull: entry.hashFull,
      subject: entry.subject,
      repo: this.repo(),
      worktree: this.worktree(),
    });
  }

  protected previewOperation(op: GitFileOp): void {
    this.preview.set({ kind: "op", op, prior: contentBefore(this.operations(), op) });
  }

  /** In the graph a press selects, for the details; only the history rows preview. */
  protected pickCommit(entry: GitGraphEntry): void {
    this.commit.set(entry);
  }

  protected async stage(path: string | undefined, staged: boolean): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    await this.act(() =>
      staged
        ? this.api().unstage(workspaceId, path, this.target())
        : this.api().stage(workspaceId, path, this.target())
    );
  }

  protected canCommit(): boolean {
    return !this.busy() && this.message().trim() !== "" && this.staged().length > 0;
  }

  protected typeMessage(event: unknown): void {
    this.message.set(valueOf(event));
    this.actionError.set(undefined);
  }

  protected handleMessageKey(event: KeyboardEvent): void {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void this.commitStaged();
    }
  }

  protected async commitStaged(): Promise<void> {
    const workspaceId = this.workspaceId();
    const text = this.message().trim();
    if (!workspaceId || !this.canCommit()) return;
    await this.act(async () => {
      await this.api().commit(workspaceId, text, this.target());
      if (workspaceId === this.workspaceId()) this.message.set("");
    });
    void this.loadGraph();
  }

  /** Fills the message field; never commits. */
  protected async suggest(): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || this.suggesting() || this.busy()) return;
    const generation = this.generation;
    this.suggesting.set(true);
    this.actionError.set(undefined);
    try {
      const result = await this.api().suggest(workspaceId, this.target());
      if (generation === this.generation) this.message.set(result.message);
    } catch (error) {
      if (generation === this.generation) this.actionError.set(gitFailureText(error));
    } finally {
      this.suggesting.set(false);
    }
  }

  protected openMenu(event: MouseEvent, menu: { kind: "file"; entry: GitStatusEntry; staged: boolean } | { kind: "commit"; commit: GitLogEntry }): void {
    event.preventDefault();
    event.stopPropagation();
    const point = harnessMenuPoint(event);
    if (point) this.menu.set({ ...menu, point });
  }

  /** Runs the chosen row; the menu already asked to close. */
  protected handleMenuItem(item: IHarnessMenuItem): void {
    void (item as MenuItem).run?.();
  }

  /** Whether the file of the menu is inside the workspace, where the editor may open it. */
  protected canOpen(path: string): boolean {
    return !!this.host?.openFile && this.workspaceRelative(path) !== undefined;
  }

  private workspaceRelative(path: string): string | undefined {
    const workspace = this.workspacePath().replace(/\/+$/, "");
    const absolute = this.absolute(path);
    return workspace && absolute.startsWith(`${workspace}/`)
      ? absolute.slice(workspace.length + 1)
      : undefined;
  }

  protected openFile(path: string): void {
    const relative = this.workspaceRelative(path);
    if (relative !== undefined) this.host?.openFile?.(relative);
  }

  protected stageFromMenu(path: string, staged: boolean): void {
    void this.stage(path, staged);
  }

  protected copy(text: string): void {
    void globalThis.navigator?.clipboard?.writeText(text);
  }

  protected absolute(path: string): string {
    return `${this.base()}/${path}`;
  }

  protected viewCommit(commit: GitLogEntry): void {
    this.previewCommit(commit);
  }

  protected discard(path: string): void {
    void this.confirmed("discard", { path }, (workspaceId, target) => this.api().discard(workspaceId, path, target));
  }

  protected revert(commit: GitLogEntry): void {
    void this.confirmed("revert", { subject: commit.subject }, (workspaceId, target) =>
      this.api().revert(workspaceId, commit.hashFull, target)
    );
  }

  protected cherryPick(commit: GitLogEntry): void {
    void this.confirmed("cherryPick", { subject: commit.subject }, (workspaceId, target) =>
      this.api().cherryPick(workspaceId, commit.hashFull, target)
    );
  }

  protected async loadMore(): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || this.logLoading() || this.logEnded()) return;
    const generation = this.generation;
    this.logLoading.set(true);
    try {
      const next = await this.api().log(workspaceId, LOG_PAGE, this.log().length, this.target());
      if (generation !== this.generation) return;
      this.log.update((entries) => [...entries, ...next]);
      this.logEnded.set(next.length < LOG_PAGE);
    } catch (error) {
      if (generation === this.generation) this.logFailed(error);
    } finally {
      if (generation === this.generation) this.logLoading.set(false);
    }
  }

  protected filterGraph(event: unknown): void {
    const branch = valueOf(event);
    if (branch === this.graphBranch()) return;
    this.graphBranch.set(branch);
    this.graphCount.set(GRAPH_PAGE);
    this.commit.set(undefined);
    void this.loadGraph();
  }

  protected moreGraph(): void {
    this.graphCount.update((count) => Math.min(count + GRAPH_PAGE, GRAPH_MAX));
    void this.loadGraph();
  }

  protected refreshGraph(): void {
    this.graphCount.set(GRAPH_PAGE);
    void this.loadGraph();
  }

  /**
   * Reads the repository. A silent read asks only for the status, and every fifteenth time for the
   * worktrees; any other reads status, branches, history and graph.
   */
  async refresh(silent = false): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || (silent && (this.reading || this.lens() !== "git"))) return;
    this.reading = true;
    try {
      const list = !silent || this.worktree() === undefined || ++this.ticks % WORKTREE_TICKS === 0;
      const changed = list && !(await this.listWorktrees(workspaceId));
      if (silent && !changed) {
        const branch = this.status()?.branch;
        await this.readStatus(workspaceId);
        if (branch !== undefined && this.status()?.branch !== branch) await this.load(true);
        return;
      }
      await this.load();
    } finally {
      this.reading = false;
    }
  }

  /** Lists the checkouts and picks one; answers true when the choice stayed the same. */
  private async listWorktrees(workspaceId: string): Promise<boolean> {
    const generation = this.generation;
    let listed: readonly GitWorktree[];
    try {
      listed = (await this.api().worktrees(workspaceId, { repo: this.repo() })).worktrees;
    } catch {
      return true;
    }
    if (generation !== this.generation) return true;
    this.ticks = 0;
    this.worktrees.set(listed);
    const current = listed.find((entry) => entry.current);
    const dirty = listed.filter((entry) => !entry.current && (entry.changes ?? 0) > 0);
    let chosen = listed.some((entry) => entry.path === this.worktree()) ? this.worktree() : current?.path;
    // A typed commit message belongs to the checkout on screen: the automatic pick waits.
    if (!this.chosenByUser && !this.message()) {
      chosen = (current?.changes ?? 0) === 0 && dirty.length === 1 ? dirty[0].path : current?.path;
    }
    if (chosen === this.worktree()) return true;
    const changed = this.worktree() !== undefined;
    if (changed) this.clearCheckout();
    this.worktree.set(chosen);
    return !changed;
  }

  private async readStatus(workspaceId: string): Promise<void> {
    const generation = this.generation;
    try {
      const status = await this.api().status(workspaceId, this.target());
      if (generation !== this.generation) return;
      this.failure.set(undefined);
      if (JSON.stringify(status) !== JSON.stringify(this.status())) this.status.set(status);
    } catch (error) {
      if (generation === this.generation) this.failure.set(gitFailureText(error));
    }
  }

  /** Status, branches, history and graph of the selected checkout. */
  private async load(silent = false): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const generation = this.generation;
    if (!silent) this.loading.set(true);
    await this.readStatus(workspaceId);
    if (generation !== this.generation) return;
    this.loading.set(false);
    if (!this.status()?.isRepo) return;
    const target = this.target();
    const [branches] = await Promise.all([
      this.api().branches(workspaceId, target).catch(() => null),
      this.loadLog(),
    ]);
    if (generation !== this.generation) return;
    this.branchNames.set(branches?.branches.map((row) => row.name) ?? []);
    void this.loadGraph();
  }

  /** First page of the history, once its tab was shown. */
  private async loadLog(): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || !this.logShown || !this.repository()) return;
    const generation = this.generation;
    this.logLoading.set(true);
    try {
      const log = await this.api().log(workspaceId, LOG_PAGE, 0, this.target());
      if (generation !== this.generation) return;
      this.log.set(log);
      this.logEnded.set(log.length < LOG_PAGE);
    } catch (error) {
      if (generation === this.generation) this.logFailed(error);
    } finally {
      if (generation === this.generation) this.logLoading.set(false);
    }
  }

  private logFailed(error: unknown): void {
    this.actionError.set(`${this.translate.instant("harness.git.historyError")}: ${gitFailureText(error)}`);
  }

  private async loadGraph(): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || !this.graphOpen() || !this.repository()) return;
    const generation = this.generation;
    const count = this.graphCount();
    const branch = this.graphBranch();
    this.graphLoading.set(true);
    this.graphError.set(undefined);
    try {
      const page = await this.api().graph(workspaceId, count, branch || undefined, this.target());
      if (generation !== this.generation || count !== this.graphCount() || branch !== this.graphBranch()) return;
      this.graph.set(page.entries);
      this.graphMore.set(page.hasMore);
      this.graphFull.set(count >= GRAPH_MAX);
      const chosen = this.commit()?.hashFull;
      this.commit.set(page.entries.find((entry) => entry.hashFull === chosen));
    } catch (error) {
      if (generation === this.generation) this.graphError.set(gitFailureText(error));
    } finally {
      if (generation === this.generation) this.graphLoading.set(false);
    }
  }

  private async confirmed(
    action: "discard" | "revert" | "cherryPick",
    params: Record<string, string>,
    run: (workspaceId: string, target: GitTarget) => Promise<void>
  ): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    // The checkout of the row, kept: a poll may select another while the question is open.
    const generation = this.generation;
    const target = this.target();
    const branch = this.status()?.branch;
    // A revert or a cherry-pick applies on HEAD: the same branch name may hold another commit.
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
    // A branch switched elsewhere while the question was open is another target.
    // Busy from here on, so that no second action starts during the check.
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
    void this.loadGraph();
  }

  private async act(run: () => Promise<unknown>, prefix?: string): Promise<void> {
    const generation = this.generation;
    this.busy.set(true);
    this.actionError.set(undefined);
    try {
      await run();
    } catch (error) {
      const text = gitFailureText(error);
      if (generation === this.generation) {
        this.actionError.set(prefix ? `${this.translate.instant(prefix)}: ${text}` : text);
      }
    }
    // The checkout was left meanwhile: nothing of this action belongs on the new one.
    if (generation !== this.generation) return;
    this.busy.set(false);
    // History and branches are read again: the action may have moved them.
    await this.load(true);
  }

  private async pullSession(): Promise<void> {
    const sessionId = this.sessionId();
    if (!sessionId || this.pulling) return;
    const generation = this.sessionGeneration;
    this.pulling = true;
    try {
      let more = true;
      let added = false;
      while (more) {
        const page = await this.api().history(sessionId, this.cursor);
        if (generation !== this.sessionGeneration) return;
        this.events.push(...page.records.filter((event) => event.type.startsWith("tool/")));
        added ||= page.records.length > 0;
        more = page.hasMore && page.cursor > this.cursor;
        this.cursor = Math.max(this.cursor, page.cursor);
      }
      if (this.events.length > EVENTS_CAP) this.events.splice(0, this.events.length - EVENTS_CAP);
      this.sessionFailed.set(false);
      if (added) this.operations.set(fileOperations(this.events));
      gitSessionBadge.set(this.operations().length);
    } catch (error) {
      // A session that holds no message yet has no history: that is not a failure.
      const absent = (error as { code?: number }).code === 404;
      if (generation === this.sessionGeneration) this.sessionFailed.set(!absent && !this.events.length);
    } finally {
      this.pulling = false;
    }
  }

  private show(ref: GitDiffRef): void {
    this.preview.set({ kind: "git", ref });
  }

  private reset(): void {
    this.repo.set(undefined);
    this.worktree.set(undefined);
    this.worktrees.set([]);
    this.chosenByUser = false;
    this.clearCheckout();
    this.preview.set(undefined);
    this.message.set("");
    this.failure.set(undefined);
    this.reading = false;
    void this.refresh();
    this.probeSuggest();
  }

  private resetSession(): void {
    this.sessionGeneration += 1;
    this.events.length = 0;
    this.cursor = -1;
    this.pulling = false;
    this.operations.set([]);
    gitSessionBadge.set(0);
    this.sessionFailed.set(false);
    if (this.preview()?.kind === "op") this.preview.set(undefined);
    void this.pullSession();
  }

  /** Drops everything that belongs to the checkout being left. */
  private clearCheckout(): void {
    this.generation += 1;
    this.ticks = 0;
    this.status.set(undefined);
    this.branchNames.set([]);
    this.log.set([]);
    this.logEnded.set(false);
    this.logLoading.set(false);
    this.logShown = this.tab() === HISTORY_TAB;
    this.graph.set([]);
    this.commit.set(undefined);
    this.graphBranch.set("");
    this.graphCount.set(GRAPH_PAGE);
    this.menu.set(undefined);
    this.actionError.set(undefined);
    this.busy.set(false);
    if (this.preview()?.kind === "git") this.preview.set(undefined);
  }

  private readonly probeSuggest = (): void => {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    this.api()
      .suggestInfo(workspaceId)
      .then(
        (info) => workspaceId === this.workspaceId() && this.suggestInfo.set(info),
        () => workspaceId === this.workspaceId() && this.suggestInfo.set(undefined)
      );
  };

  private target(): GitTarget {
    return { repo: this.repo(), worktree: this.worktree() };
  }

  private save(): void {
    this.saveState()?.({ lens: this.lens(), height: this.height() } satisfies SavedState);
  }

  /** Whether the tab is on screen: a hidden tab of the panel does not read. */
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
}

function valueOf(event: unknown): string {
  if (typeof event === "string") return event;
  const source = event as { value?: unknown; detail?: { value?: unknown }; target?: { value?: unknown } } | null;
  return String(source?.value ?? source?.detail?.value ?? source?.target?.value ?? "");
}
