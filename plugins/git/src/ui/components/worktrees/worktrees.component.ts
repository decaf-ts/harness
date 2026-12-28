/**
 * @module harness-git/ui/components/worktrees
 * @description The Worktrees section of the settings.
 * @summary The worktrees of every registered workspace: branch, folder, who made it (a
 * conversation with a link, the agent tool or a person), changes not committed and last use. Row
 * actions: Open conversation, Open in, Copy path and Remove. Remove goes through the git plugin
 * transport; a worktree with something to lose is refused with `worktree-dirty` and asks again
 * naming each loss before accepting it. "Remove the unused ones" lists the worktrees with no
 * change, no commit of their own and no conversation before removing them. The worktree folder and
 * the isolation stay in the Git section, linked here.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EnvironmentInjector,
  OnInit,
  computed,
  inject,
  input,
  model,
  signal,
} from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfCardComponent,
  DcfIconComponent,
  DcfSpinnerComponent,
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
  type WorkspaceView,
} from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessSettingsEmptyComponent } from "@decaf-ts/harness-core/ui";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessMenuComponent, type IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import { OpenInAppClient, formatLaunchFailure, kindFallbackIcon, orderMenuApps } from "@decaf-ts/harness-open-in-app/ui/shell";
import { firstValueFrom } from "rxjs";
import { GIT_TRANSPORT, type IGitTransport } from "../../transport/git.transport";
import { GitClient } from "../../transport/git.client";
import type { GitRemovalLoss, GitWorktree } from "../../../shared/index";
import { gitWorktreesTheme } from "./theme";
import type { IHarnessGitWorktreesTheme } from "./theme";

/** One worktree as the section draws it. */
interface IWorktreeRow {
  readonly workspaceId: string;
  readonly worktree: GitWorktree;
  readonly registered?: WorkspaceView;
  readonly conversation?: SessionSummary;
  readonly maker: "conversation" | "agent" | "person";
  readonly lastUse?: string | number;
}

/** Worktrees of one registered workspace. */
interface IWorktreeGroup {
  readonly key: string;
  readonly workspaceId: string;
  readonly title: string;
  readonly rows: readonly IWorktreeRow[];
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
    RouterLink,
    DcfButtonComponent,
    DcfCardComponent,
    DcfIconComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    DcfHarnessModalComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessMenuComponent,
  ],
  templateUrl: "./worktrees.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitWorktreesComponent implements IDecafComponent, OnInit {
  /** Theme slots of the section. */
  readonly theme: IHarnessGitWorktreesTheme = gitWorktreesTheme;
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
  protected readonly openInFor = signal<string | null>(null);
  protected readonly openInApps = signal<readonly IOpenInEntry[]>([]);
  protected readonly unusedOpen = signal(false);

  private readonly api = inject(HarnessUiApi);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly appTransport = inject(GIT_TRANSPORT, { optional: true });
  private readonly baseUrl = inject(HARNESS_UI_API_BASE, { optional: true }) ?? "";
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private client: IGitTransport | undefined;
  private openInClient: OpenInAppClient | null = null;
  private openInLoaded = false;

  /** Worktrees with no change, no commit of their own and no conversation. */
  protected readonly unused = computed<IWorktreeRow[]>(() =>
    this.groups()
      .flatMap((group) => group.rows)
      .filter((row) => this.isUnused(row))
  );

  constructor() {
    this.destroyRef.onDestroy(() => undefined);
  }

  /** Reads the registered workspaces, their conversations and their worktrees. */
  ngOnInit(): void {
    this.load();
  }

  /** Reads everything again. */
  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    void this.fetch()
      .then((groups) => {
        this.groups.set(groups);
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

  private async fetch(): Promise<IWorktreeGroup[]> {
    const [baselineResult, sessionsResult] = await Promise.allSettled([
      firstValueFrom(this.api.workspaceBaseline()),
      firstValueFrom(this.api.sessions()),
    ]);
    if (baselineResult.status === "rejected" && sessionsResult.status === "rejected") {
      throw baselineResult.reason;
    }
    const workspaces = baselineResult.status === "fulfilled" ? (baselineResult.value?.items ?? []) : [];
    const sessions = sessionsResult.status === "fulfilled" ? (sessionsResult.value ?? []) : [];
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
    const groups: IWorktreeGroup[] = [];
    for (const result of results) {
      if (result.status !== "fulfilled") continue;
      const { workspace, list } = result.value;
      const rows: IWorktreeRow[] = [];
      for (const worktree of list?.worktrees ?? []) {
        if (worktree.main) continue;
        if (seen.has(worktree.path)) continue;
        seen.add(worktree.path);
        rows.push(this.rowOf(workspace, worktree, workspaces, sessions));
      }
      if (rows.length) {
        groups.push({
          key: workspace.workspaceId,
          workspaceId: workspace.workspaceId,
          title: workspace.title || workspace.path || workspace.workspaceId,
          rows,
        });
      }
    }
    return groups;
  }

  private rowOf(
    source: WorkspaceView,
    worktree: GitWorktree,
    workspaces: readonly WorkspaceView[],
    sessions: readonly SessionSummary[]
  ): IWorktreeRow {
    const registered = workspaces.find((workspace) => workspace.path.replace(/\/+$/, "") === worktree.path.replace(/\/+$/, ""));
    const bound = registered
      ? sessions
          .filter((session) => session.workspaceId === registered.workspaceId)
          .sort((left, right) => millis(right.updatedAt) - millis(left.updatedAt))
      : [];
    const conversation = bound[0];
    const maker: IWorktreeRow["maker"] = conversation
      ? "conversation"
      : registered?.title?.startsWith("wt:")
        ? "agent"
        : "person";
    const lastUse = conversation?.updatedAt ?? registered?.updatedAt ?? undefined;
    return {
      workspaceId: source.workspaceId,
      worktree,
      registered,
      conversation,
      maker,
      lastUse,
    };
  }

  private loadOpenInApps(): void {
    if (this.openInLoaded || !isPluginActive("open-in-app")) return;
    const client = (this.openInClient ??= new OpenInAppClient(this.baseUrl, { token: this.token?.() }));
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

  /** Whether a worktree may be removed: a linked checkout under the worktrees folder. */
  protected removable(row: IWorktreeRow): boolean {
    return !row.worktree.main && row.worktree.managed !== false;
  }

  /** A worktree with no change, no commit of its own, no conversation and removable. */
  protected isUnused(row: IWorktreeRow): boolean {
    return (
      this.removable(row) &&
      row.worktree.changes === 0 &&
      (row.worktree.ownCommits ?? 0) === 0 &&
      row.maker !== "conversation"
    );
  }

  /** Branch name, or the detached text. */
  protected branchLabel(row: IWorktreeRow): string {
    const branch = row.worktree.branch;
    return !branch || branch === "HEAD"
      ? this.translate.instant("harness.git.worktrees.branchDetached")
      : branch;
  }

  /** Translation key and params of who made the worktree. */
  protected makerText(row: IWorktreeRow): string {
    if (row.maker === "conversation") return "harness.git.worktrees.madeByConversation";
    if (row.maker === "agent") return "harness.git.worktrees.madeByAgent";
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
    this.openInFor.set(null);
    if (!item.id.startsWith("open-in:") || !row.registered) return;
    const appId = item.id.slice("open-in:".length);
    const entry = this.openInApps().find(({ app }) => app.id === appId);
    if (!entry) return;
    const client = this.openInClient ?? new OpenInAppClient(this.baseUrl, { token: this.token?.() });
    void client
      .launch(row.registered.workspaceId, appId)
      .then((reason) => {
        if (reason) void getNgxToast().error(formatLaunchFailure(entry.app.name, reason));
      })
      .catch((error: unknown) => {
        void getNgxToast().error(formatLaunchFailure(entry.app.name, harnessErrorMessage(error)));
      });
  }

  /** Asks to remove one worktree; a worktree with losses asks again naming them. */
  protected async remove(row: IWorktreeRow): Promise<void> {
    if (this.busy() || !this.removable(row)) return;
    this.busy.set(true);
    try {
      const result = await this.apiClient().removeWorktree(row.workspaceId, row.worktree.path, {});
      if (result.ok) {
        await this.removed(row, result.keptBranch);
        return;
      }
      if (result.error.code === "worktree-dirty") {
        const losses = result.error.losses ?? [];
        const confirmed = await this.askRemoveLosses(row, losses);
        if (!confirmed) return;
        const forced = await this.apiClient().removeWorktree(row.workspaceId, row.worktree.path, {
          acceptLosses: losses,
        });
        if (forced.ok) {
          await this.removed(row, forced.keptBranch);
          return;
        }
        void getNgxToast().error(this.errorText(forced.error.code, forced.error.message));
        return;
      }
      void getNgxToast().error(this.errorText(result.error.code, result.error.message));
    } catch (error: unknown) {
      void getNgxToast().error(harnessErrorMessage(error));
    } finally {
      this.busy.set(false);
    }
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
    void getNgxToast().success(
      keptBranch
        ? this.translate.instant("harness.git.worktrees.removedKeptBranch", { branch: keptBranch })
        : this.translate.instant("harness.git.worktrees.removed")
    );
    this.load();
  }

  /** Opens the question that lists the unused worktrees before removing them. */
  protected openUnused(): void {
    if (!this.unused().length) return;
    this.unusedOpen.set(true);
  }

  /** Removes every unused worktree the person confirmed. */
  protected async removeUnused(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.unusedOpen.set(false);
    let removed = 0;
    let skipped = 0;
    for (const row of this.unused()) {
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
    this.busy.set(false);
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
