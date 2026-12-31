/**
 * @module harness-git/ui/components/worktrees
 * @description The Worktrees section of the settings.
 * @summary One list of the worktrees of every registered workspace, each row in the workspace of its main repository
 * with branch, folder, workspace, who made it (a conversation with a link, the agent tool or a person), changes not
 * committed and last use, the last used first. The title with Remove the unused ones and Refresh, and the filter line
 * (workspace select, count and search) live in the `WorktreesLayoutModel`; the list draws one settings card with the
 * rows and their states. Row actions: Open conversation, Open in, Copy path and Remove, in a menu.
 * Remove always asks first, naming branch, folder and conversation, says when the conversations
 * could not be read, and reads the worktrees again before the question and before removing; it
 * asks again when the conversation changed, and a worktree with something to lose is refused with
 * `worktree-dirty` and asks again naming each loss before accepting it. "Remove the unused ones"
 * is enabled only when the conversations were read and something is unused, lists every unused
 * worktree whatever the filter and the search, reads again on confirm and removes only rows still
 * unused, leaving the worktree of the workspace the removals go through for last.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  OnInit,
  afterEveryRender,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
} from "@angular/core";
import { SlicePipe } from "@angular/common";
import { toSignal } from "@angular/core/rxjs-interop";
import { Router, RouterLink } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfTooltipDirective,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  getNgxToast,
  presentModalConfirm,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HarnessUiApi,
  harnessErrorMessage,
  isPluginActive,
  type SessionSummary,
  type TaskView,
  type WorkspaceView,
} from "@decaf-ts/harness-core/ui/common";
import { HARNESS_READS } from "@decaf-ts/harness-core/ui/shell";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsRowsComponent,
  harnessSettingsCardsClass,
  harnessSettingsRowButtonClass,
  harnessSettingsRowTheme,
  nameRefreshButton,
  nameSettingsSearch,
} from "@decaf-ts/harness-core/ui";
import { DcfHarnessModalComponent, DcfHarnessModalSectionComponent } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessMenuComponent, type IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import { OpenInAppClient, formatLaunchFailure, kindFallbackIcon, orderMenuApps } from "@decaf-ts/harness-open-in-app/ui/shell";
import { firstValueFrom } from "rxjs";
import { GIT_TRANSPORT, type IGitTransport } from "../../transport/git.transport";
import { GitClient } from "../../transport/git.client";
import { GIT_WORKTREE_BRANCH_PREFIX, type GitRemovalLoss, type GitWorktree } from "../../../shared/index";
import { WorktreesSectionHandler } from "../../handlers/worktrees-section.handler";
import { gitWorktreesTheme } from "./theme";
import type { IHarnessGitWorktreesTheme } from "./theme";

/** One worktree as the section draws it. */
interface IWorktreeRow {
  /** Workspace the removal goes through: the main checkout, never a worktree being removed. */
  readonly workspaceId: string;
  readonly worktree: GitWorktree;
  readonly registered?: WorkspaceView;
  readonly conversation?: SessionSummary;
  readonly maker: "conversation" | "agent" | "person" | "task" | "unknown";
  /** Whether the task that owns the folder is still open, or its tasks could not be read. */
  readonly taskOpen: boolean;
  readonly lastUse?: string | number;
  readonly running: boolean;
}

/** Worktrees of one registered workspace. */
interface IWorktreeGroup {
  readonly key: string;
  readonly workspaceId: string;
  readonly title: string;
  readonly rows: readonly IWorktreeRow[];
}

/** What one read of the section produced, with whether the conversations could be read. */
interface IWorktreesRead {
  readonly groups: readonly IWorktreeGroup[];
  readonly sessionsKnown: boolean;
}

/** Installed application offered by Open in. */
interface IOpenInEntry {
  readonly app: { readonly id: string; readonly name: string; readonly kind: string };
  readonly icon: string;
}

/** Milliseconds of a session timestamp. */
function millis(value: number | string): number {
  if (typeof value === "number") return value;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** Path without its trailing separators, for comparisons. */
function pathKey(path: string): string {
  return path.replace(/\/+$/, "");
}

/**
 * @description Worktrees section (`ngx-decaf-harness-git-worktrees`).
 * @class DcfHarnessGitWorktreesComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-worktrees",
  standalone: true,
  imports: [
    SlicePipe,
    RouterLink,
    DcfButtonComponent,
    DcfIconComponent,
    DcfTooltipDirective,
    DcfTranslatePipe,
    DcfHarnessModalComponent,
    DcfHarnessModalSectionComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsRowsComponent,
    DcfHarnessMenuComponent,
  ],
  templateUrl: "./worktrees.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitWorktreesComponent implements IDecafComponent, OnInit {
  /** Theme slots of the section. */
  readonly theme: IHarnessGitWorktreesTheme = gitWorktreesTheme;
  /** Theme of a row of the settings list. */
  protected readonly rowTheme = harnessSettingsRowTheme;
  /** Class of the column of the section: one card. */
  protected readonly cardsClass = harnessSettingsCardsClass;
  /** Class of a row's icon button. */
  protected readonly rowButtonClass = harnessSettingsRowButtonClass;
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-git-worktrees-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette. */
  readonly enableDarkMode = input(true);
  /** Server base URL of the git client. */
  readonly apiBaseUrl = input("");
  /** Bearer token of the git client. */
  readonly apiToken = input<string | undefined>(undefined);
  /** Transport override (tests); otherwise the app transport or a `GitClient`. */
  readonly transport = input<IGitTransport | undefined>(undefined);

  protected readonly groups = signal<readonly IWorktreeGroup[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly menuFor = signal<string | null>(null);
  protected readonly openInApps = signal<readonly IOpenInEntry[]>([]);
  protected readonly unusedOpen = signal(false);
  /** Whether the conversations were read in the last load: unknown is never unused. */
  protected readonly sessionsRead = signal(true);
  private readonly unusedListed = signal<readonly string[]>([]);

  /** Search term over branch, folder and workspace; written by the filter line of the layout. */
  readonly search = signal("");
  /** Workspace chosen in the filter line: the key of a group, or "all". */
  readonly workspaceFilter = signal("all");
  /** Choices of the filter: every workspace with a worktree. Their names are of the user. */
  readonly workspaceOptions = computed(() => [
    { value: "all", text: this.translate.instant("harness.git.worktrees.allWorkspaces") as string },
    ...this.groups()
      .map(({ key, title }) => ({ value: key, text: title }))
      .sort((left, right) => left.text.localeCompare(right.text)),
  ]);
  /** The filter in force: a workspace whose last worktree went away counts as "all". */
  readonly workspace = computed(() =>
    this.workspaceOptions().some(({ value }) => value === this.workspaceFilter()) ? this.workspaceFilter() : "all"
  );
  /** The rows on screen, the last used first and the never used last. */
  protected readonly visible = computed<readonly IWorktreeRow[]>(() => {
    const term = this.search().trim().toLowerCase();
    const workspace = this.workspace();
    return this.groups()
      .filter(({ key }) => workspace === "all" || key === workspace)
      .flatMap(({ title, rows }) =>
        rows.filter((row) => `${row.worktree.branch ?? ""} ${row.worktree.path} ${title}`.toLowerCase().includes(term))
      )
      .sort((left, right) => millis(right.lastUse ?? 0) - millis(left.lastUse ?? 0));
  });
  /** How many worktrees match; read by the filter line. */
  readonly count = computed(() => this.visible().length);
  /** Whether there is an unused worktree to remove now. Unknown conversations are never unused. */
  readonly canRemoveUnused = computed(() => this.sessionsRead() && !this.busy() && this.unused().length > 0);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly api = inject(HarnessUiApi);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly appTransport = inject(GIT_TRANSPORT, { optional: true });
  private readonly baseUrl = inject(HARNESS_UI_API_BASE, { optional: true }) ?? "";
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private readonly reads = inject(HARNESS_READS);
  private client: IGitTransport | undefined;
  private openInClient: OpenInAppClient | null = null;
  private openInLoaded = false;

  /** Worktrees with no change, no commit of their own and no conversation, after the conversations were read. */
  protected readonly unused = computed<IWorktreeRow[]>(() =>
    this.groups()
      .flatMap((group) => group.rows)
      .filter((row) => this.isUnused(row))
  );

  constructor() {
    WorktreesSectionHandler.list.set(this);
    // The refresh button and the search field are drawn by the layout, outside this card: the library
    // icon translates no label and the input takes no accessible name from the model, so both are
    // named here, in the language of the moment.
    const refreshLabel = toSignal(this.translate.stream("harness.git.worktrees.refresh"), { initialValue: "" });
    const searchLabel = toSignal(this.translate.stream("harness.git.worktrees.search"), { initialValue: "" });
    afterEveryRender(() => {
      nameRefreshButton(this.host.nativeElement, refreshLabel());
      nameSettingsSearch(this.host.nativeElement, searchLabel());
    });
    effect(() => WorktreesSectionHandler.unusedButton()?.disabled.set(!this.canRemoveUnused()));
    this.destroyRef.onDestroy(() => {
      WorktreesSectionHandler.list.update((list) => (list === this ? undefined : list));
    });
  }

  /** Reads the registered workspaces, their conversations and their worktrees. */
  ngOnInit(): void {
    this.load();
  }

  /** Reads everything again. */
  load(): void {
    this.loading.set(true);
    this.error.set(null);
    void this.fetch()
      .then((read) => {
        this.groups.set(read.groups);
        this.sessionsRead.set(read.sessionsKnown);
        this.loading.set(false);
        this.loadOpenInApps();
      })
      .catch((error: unknown) => {
        this.error.set(harnessErrorMessage(error));
        this.loading.set(false);
      });
  }

  private apiClient(): IGitTransport {
    this.client ??=
      this.transport() ??
      this.appTransport ??
      new GitClient(this.apiBaseUrl().trim() || this.baseUrl, { token: this.apiToken() ?? this.token?.() });
    return this.client;
  }

  private async fetch(): Promise<IWorktreesRead> {
    const [baselineResult, sessionsResult, tasksResult] = await Promise.allSettled([
      firstValueFrom(this.api.workspaceBaseline()),
      firstValueFrom(this.api.sessions()),
      firstValueFrom(this.api.tasks()),
    ]);
    if (baselineResult.status === "rejected" && sessionsResult.status === "rejected") {
      throw baselineResult.reason;
    }
    const workspaces = baselineResult.status === "fulfilled" ? (baselineResult.value?.items ?? []) : [];
    const sessions = sessionsResult.status === "fulfilled" ? (sessionsResult.value ?? []) : [];
    const sessionsKnown = sessionsResult.status === "fulfilled";
    const tasks = tasksResult.status === "fulfilled" ? (tasksResult.value ?? []) : undefined;
    const seen = new Set<string>();
    const results = await Promise.allSettled(
      workspaces.map(async (workspace) => {
        const list = await this.apiClient().worktrees(workspace.workspaceId);
        return { workspace, list };
      })
    );
    const failures = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
    if (workspaces.length > 0 && failures.length === workspaces.length) {
      throw failures[0].reason;
    }
    const groups = new Map<string, { key: string; workspaceId: string; title: string; rows: IWorktreeRow[] }>();
    for (const result of results) {
      if (result.status !== "fulfilled") continue;
      const { workspace, list } = result.value;
      const entries = list?.worktrees ?? [];
      const mainPath = entries.find((entry) => entry.main)?.path ?? list?.root;
      const owner =
        mainPath === undefined
          ? workspace
          : workspaces.find((candidate) => pathKey(candidate.path) === pathKey(mainPath)) ??
            workspaces.find(
              (candidate) => !entries.some((entry) => pathKey(entry.path) === pathKey(candidate.path))
            ) ??
            workspace;
      let group = groups.get(owner.workspaceId);
      if (!group) {
        group = {
          key: owner.workspaceId,
          workspaceId: owner.workspaceId,
          title: owner.title || owner.path || owner.workspaceId,
          rows: [],
        };
        groups.set(owner.workspaceId, group);
      }
      for (const worktree of entries) {
        if (worktree.main) continue;
        const key = pathKey(worktree.path);
        if (seen.has(key)) continue;
        seen.add(key);
        group.rows.push(this.rowOf(owner, worktree, workspaces, sessions, sessionsKnown, tasks));
      }
    }
    return {
      groups: [...groups.values()].filter((group) => group.rows.length),
      sessionsKnown,
    };
  }

  private rowOf(
    owner: WorkspaceView,
    worktree: GitWorktree,
    workspaces: readonly WorkspaceView[],
    sessions: readonly SessionSummary[],
    sessionsKnown: boolean,
    tasks: readonly TaskView[] | undefined
  ): IWorktreeRow {
    const taskOpen = this.isTaskOpen(worktree.taskId, tasks);
    const registered = workspaces.find((workspace) => pathKey(workspace.path) === pathKey(worktree.path));
    const bound = registered
      ? sessions
          .filter((session) => session.workspaceId === registered.workspaceId)
          .sort((left, right) => millis(right.updatedAt) - millis(left.updatedAt))
      : [];
    const conversation = bound[0];
    const activeSessions = registered?.activity?.activeSessions ?? [];
    const running = activeSessions.some(
      (entry) => entry.running === true || entry.state === "running" || entry.state === "waiting"
    );
    const maker: IWorktreeRow["maker"] = taskOpen
      ? "task"
      : !sessionsKnown
        ? "unknown"
        : conversation
          ? "conversation"
          : registered?.title?.startsWith("wt:")
            ? "agent"
            : "person";
    const lastUse = conversation?.updatedAt ?? registered?.updatedAt ?? undefined;
    return {
      workspaceId: owner.workspaceId,
      worktree,
      registered,
      conversation,
      maker,
      taskOpen,
      lastUse,
      running,
    };
  }

  /** Whether the task of a folder is not done nor cancelled; unreadable tasks count as open. */
  private isTaskOpen(taskId: string | undefined, tasks: readonly TaskView[] | undefined): boolean {
    if (!taskId) return false;
    if (!tasks) return true;
    const task = tasks.find((entry) => entry.id === taskId);
    return Boolean(task && task.status !== "done" && task.status !== "cancelled");
  }

  private loadOpenInApps(): void {
    if (this.openInLoaded || !isPluginActive("open-in-app")) return;
    const client = (this.openInClient ??= new OpenInAppClient(this.baseUrl, { token: this.token?.(), reads: this.reads }));
    void client
      .apps()
      .then(async (apps) => {
        if (!apps) return;
        const ordered = orderMenuApps(apps);
        const entries = await Promise.all(
          ordered.map(async (app) => ({
            app,
            icon: (await client.icon(app).catch(() => undefined)) ?? kindFallbackIcon(app.kind),
          }))
        );
        this.openInApps.set(entries);
        this.openInLoaded = true;
      })
      .catch(() => undefined);
  }

  /** Whether a worktree may be removed: a linked checkout under the worktrees folder, not of an open task. */
  protected removable(row: IWorktreeRow): boolean {
    return !row.worktree.main && row.worktree.managed !== false && !row.taskOpen;
  }

  /** A worktree with no change, no commit of its own, no conversation and removable; unknown is never unused. */
  protected isUnused(row: IWorktreeRow): boolean {
    return (
      this.sessionsRead() &&
      this.removable(row) &&
      row.maker !== "unknown" &&
      row.maker !== "conversation" &&
      !row.running &&
      row.worktree.changes === 0 &&
      row.worktree.ownCommits === 0
    );
  }

  /** Branch name, or the detached text. */
  protected branchLabel(row: IWorktreeRow): string {
    const branch = row.worktree.branch;
    return !branch || branch === "HEAD"
      ? this.translate.instant("harness.git.worktrees.branchDetached")
      : branch;
  }

  /** Name of the workspace of a row. */
  protected workspaceOf(row: IWorktreeRow): string {
    return this.groups().find(({ key }) => key === row.workspaceId)?.title ?? "";
  }

  /** Translation key and params of who made the worktree. */
  protected makerText(row: IWorktreeRow): string {
    if (row.maker === "conversation") return "harness.git.worktrees.madeByConversation";
    if (row.maker === "agent") return "harness.git.worktrees.madeByAgent";
    if (row.maker === "task") return "harness.git.worktrees.madeByTask";
    if (row.maker === "unknown") return "harness.git.worktrees.makerUnknown";
    return "harness.git.worktrees.madeByPerson";
  }

  /** Conversation title, when there is one. */
  protected conversationTitle(row: IWorktreeRow): string {
    return row.conversation?.title || row.conversation?.sessionId || "";
  }

  /** Formatted date of the last use. */
  protected dateOf(value: number | string): string {
    const millisValue = millis(value);
    if (!millisValue) return "";
    return new Intl.DateTimeFormat(this.translate.currentLang || undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(millisValue));
  }

  /** Opens the conversation that made the worktree. */
  protected openConversation(row: IWorktreeRow): void {
    const workspaceId = row.registered?.workspaceId;
    const sessionId = row.conversation?.sessionId;
    if (!workspaceId || !sessionId) return;
    void this.router.navigate(["/workspace", workspaceId], { queryParams: { sessionId } });
  }

  /** Copies the worktree folder. */
  protected async copyPath(row: IWorktreeRow): Promise<void> {
    try {
      await navigator.clipboard.writeText(row.worktree.path);
      void getNgxToast().success(this.translate.instant("harness.git.worktrees.copied"));
    } catch {
      // Without clipboard access the path stays visible in the row.
    }
  }

  /** Opens or closes the row menu. */
  protected toggleMenu(row: IWorktreeRow): void {
    this.menuFor.update((current) => (current === row.worktree.path ? null : row.worktree.path));
  }

  /** Rows of the menu of one worktree. */
  protected menuItems(row: IWorktreeRow): readonly IHarnessMenuItem[] {
    const apps = this.openInItems(row);
    return [
      { id: "open", icon: "message", label: "harness.git.worktrees.openConversation", disabled: !row.conversation || !row.registered },
      ...(apps.length ? [{ id: "open-in", icon: "apps", label: "harness.git.worktrees.openIn", children: apps }] : []),
      { id: "copy", icon: "copy", label: "harness.git.worktrees.copyPath", separatorBefore: true },
      ...(this.removable(row)
        ? [{ id: "remove", icon: "trash", label: "harness.git.worktrees.remove", danger: true, separatorBefore: true, disabled: this.busy() }]
        : []),
    ];
  }

  /** Runs the chosen row of a worktree menu. */
  protected runMenu(row: IWorktreeRow, item: IHarnessMenuItem): void {
    this.menuFor.set(null);
    if (item.id.startsWith("open-in:")) {
      this.runOpenIn(row, item);
      return;
    }
    switch (item.id) {
      case "open":
        this.openConversation(row);
        break;
      case "copy":
        void this.copyPath(row);
        break;
      case "remove":
        void this.remove(row);
        break;
    }
  }

  /** Rows of the Open in menu of one worktree. */
  protected openInItems(row: IWorktreeRow): readonly IHarnessMenuItem[] {
    if (!row.registered || !isPluginActive("open-in-app")) return [];
    return this.openInApps().map(({ app, icon }) => ({
      id: `open-in:${app.id}`,
      icon,
      label: app.name,
      literal: true,
    }));
  }

  /** Launches a worktree folder in one installed application. */
  protected runOpenIn(row: IWorktreeRow, item: IHarnessMenuItem): void {
    this.menuFor.set(null);
    if (!item.id.startsWith("open-in:") || !row.registered) return;
    const appId = item.id.slice("open-in:".length);
    const entry = this.openInApps().find(({ app }) => app.id === appId);
    if (!entry) return;
    const client = this.openInClient ?? new OpenInAppClient(this.baseUrl, { token: this.token?.(), reads: this.reads });
    void client
      .launch(row.registered.workspaceId, appId)
      .then((reason) => {
        if (reason) void getNgxToast().error(formatLaunchFailure(entry.app.name, reason));
      })
      .catch((error: unknown) => {
        void getNgxToast().error(formatLaunchFailure(entry.app.name, harnessErrorMessage(error)));
      });
  }

  /** Whether the row is the worktree of the workspace the removal goes through. */
  private isOwnerWorktree(row: IWorktreeRow): boolean {
    return row.registered?.workspaceId === row.workspaceId;
  }

  /** Identity of the conversation state a question names: a session id, none, or unknown when unreadable. */
  private conversationState(row: IWorktreeRow): string {
    return row.maker === "unknown" ? "unknown" : `known:${row.conversation?.sessionId ?? ""}`;
  }

  /**
   * Asks to remove one worktree, reading the section again before the question and before the
   * removal; a worktree with losses asks again naming them. The question asks again when the
   * conversation state changed while it was open, and says when the conversations cannot be read.
   */
  protected async remove(row: IWorktreeRow): Promise<void> {
    if (this.busy() || !this.removable(row)) return;
    this.busy.set(true);
    try {
      let current = await this.freshRow(row.worktree.path);
      if (!current) {
        this.load();
        return;
      }
      for (;;) {
        if (current.running) {
          void getNgxToast().error(this.translate.instant("harness.git.worktrees.runningConversation"));
          return;
        }
        if (!(await this.askRemove(current))) return;
        const checked = await this.freshRow(row.worktree.path);
        if (!checked) {
          this.load();
          return;
        }
        if (checked.running) {
          void getNgxToast().error(this.translate.instant("harness.git.worktrees.runningConversation"));
          return;
        }
        if (this.conversationState(checked) !== this.conversationState(current)) {
          current = checked;
          continue;
        }
        const result = await this.apiClient().removeWorktree(checked.workspaceId, checked.worktree.path, {});
        if (result.ok) {
          await this.removed(checked, result.keptBranch);
          return;
        }
        if (result.error.code === "worktree-dirty") {
          const losses = result.error.losses ?? [];
          if (!(await this.askRemoveLosses(checked, losses))) return;
          const confirmed = await this.freshRow(row.worktree.path);
          if (!confirmed) {
            this.load();
            return;
          }
          if (confirmed.running) {
            void getNgxToast().error(this.translate.instant("harness.git.worktrees.runningConversation"));
            return;
          }
          if (this.conversationState(confirmed) !== this.conversationState(checked)) {
            current = confirmed;
            continue;
          }
          const forced = await this.apiClient().removeWorktree(confirmed.workspaceId, confirmed.worktree.path, {
            acceptLosses: losses,
          });
          if (forced.ok) {
            await this.removed(confirmed, forced.keptBranch);
            return;
          }
          void getNgxToast().error(this.errorText(forced.error.code, forced.error.message));
          return;
        }
        void getNgxToast().error(this.errorText(result.error.code, result.error.message));
        return;
      }
    } catch (error: unknown) {
      void getNgxToast().error(harnessErrorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  /** Reads the section again and returns the row of one worktree path, or `undefined`. */
  private async freshRow(path: string): Promise<IWorktreeRow | undefined> {
    const read = await this.fetch();
    this.groups.set(read.groups);
    this.sessionsRead.set(read.sessionsKnown);
    const key = pathKey(path);
    return read.groups.flatMap((group) => group.rows).find((row) => pathKey(row.worktree.path) === key);
  }

  /** Asks before removing a worktree, naming its branch, folder and conversation; says when conversations are unknown. */
  private async askRemove(row: IWorktreeRow): Promise<boolean> {
    const branch = this.branchLabel(row);
    const path = row.worktree.path;
    const known = row.maker !== "unknown";
    const conversation = known ? this.conversationTitle(row) : "";
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant("harness.git.worktrees.removeConfirmTitle"),
        message: !known
          ? this.translate.instant("harness.git.worktrees.removeConfirmUnknownConversations", { branch, path })
          : conversation
            ? this.translate.instant("harness.git.worktrees.removeConfirmWithConversation", {
                branch,
                path,
                conversation,
              })
            : this.translate.instant("harness.git.worktrees.removeConfirmMessage", { branch, path }),
        translatable: false,
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    const { role } = await modal.onDidDismiss();
    return role === "confirm";
  }

  private async askRemoveLosses(row: IWorktreeRow, losses: readonly GitRemovalLoss[]): Promise<boolean> {
    const names = losses.map((loss) =>
      this.translate.instant(
        loss === "own-commits" ? "harness.git.worktrees.lossOwnCommits" : "harness.git.worktrees.lossUncommitted"
      )
    );
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant("harness.git.worktrees.removeLossesTitle"),
        message: this.translate.instant("harness.git.worktrees.removeLossesMessage", {
          branch: this.branchLabel(row),
          losses: names.join(", "),
        }),
        translatable: false,
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    const { role } = await modal.onDidDismiss();
    return role === "confirm";
  }

  private async removed(row: IWorktreeRow, keptBranch?: string): Promise<void> {
    if (row.registered) {
      try {
        await firstValueFrom(this.api.deleteWorkspace(row.registered.workspaceId));
      } catch {
        // The folder is gone; an orphan registration is reported on the next read.
      }
    }
    const branch = row.worktree.branch;
    const message = keptBranch
      ? this.translate.instant("harness.git.worktrees.removedKeptBranch", { branch: keptBranch })
      : branch && branch.startsWith(GIT_WORKTREE_BRANCH_PREFIX)
        ? this.translate.instant("harness.git.worktrees.removedBranchStays", { branch })
        : this.translate.instant("harness.git.worktrees.removed");
    void getNgxToast().success(message);
    this.load();
  }

  /** Opens the question that lists the unused worktrees before removing them. */
  openUnused(): void {
    if (!this.canRemoveUnused()) return;
    const listed = this.unused();
    this.unusedListed.set(listed.map((row) => row.worktree.path));
    this.unusedOpen.set(true);
  }

  /** Removes every listed worktree that is still unused after reading the section again. */
  protected async removeUnused(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.unusedOpen.set(false);
    const listed = [...this.unusedListed()];
    let removed = 0;
    let skipped = 0;
    let sessionsFailed = false;
    try {
      const read = await this.fetch();
      this.groups.set(read.groups);
      this.sessionsRead.set(read.sessionsKnown);
      if (!read.sessionsKnown) {
        sessionsFailed = true;
      } else {
        const rows = new Map(read.groups.flatMap((group) => group.rows).map((row) => [pathKey(row.worktree.path), row]));
        const candidates = listed.map((path) => rows.get(pathKey(path)));
        const ordered = candidates
          .filter((row): row is IWorktreeRow => row !== undefined)
          .sort((left, right) => Number(this.isOwnerWorktree(left)) - Number(this.isOwnerWorktree(right)));
        skipped += candidates.length - ordered.length;
        for (const row of ordered) {
          if (!this.isUnused(row)) {
            skipped += 1;
            continue;
          }
          try {
            const result = await this.apiClient().removeWorktree(row.workspaceId, row.worktree.path, {});
            if (!result.ok) {
              skipped += 1;
              continue;
            }
            removed += 1;
            if (row.registered) {
              try {
                await firstValueFrom(this.api.deleteWorkspace(row.registered.workspaceId));
              } catch {
                // Left for the next read.
              }
            }
          } catch {
            skipped += 1;
          }
        }
      }
    } catch (error: unknown) {
      void getNgxToast().error(harnessErrorMessage(error));
      skipped += listed.length;
    } finally {
      this.busy.set(false);
    }
    if (sessionsFailed) {
      void getNgxToast().error(this.translate.instant("harness.git.worktrees.sessionsUnknown"));
      this.load();
      return;
    }
    if (removed > 0) {
      void getNgxToast().success(this.translate.instant("harness.git.worktrees.unusedRemoved", { count: removed }));
    }
    if (skipped > 0) {
      void getNgxToast().error(this.translate.instant("harness.git.worktrees.unusedSkipped", { count: skipped }));
    }
    this.load();
  }

  /** Closes the unused question. */
  protected closeUnused(): void {
    if (this.busy()) return;
    this.unusedOpen.set(false);
  }

  private errorText(code: string, message: string): string {
    const known: Record<string, string> = {
      "worktree-not-found": "harness.git.selector.error.worktreeNotFound",
      "worktree-is-main": "harness.git.selector.error.worktreeIsMain",
      "operation-in-progress": "harness.git.selector.error.internal",
    };
    const key = known[code];
    return key ? this.translate.instant(key) : message;
  }
}
