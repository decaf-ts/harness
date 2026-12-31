/**
 * @module harness-git/ui/components/branch
 * @description Branch selector of the chat footer and its four panels.
 * @summary Draws a trigger with the current branch and opens a searchable panel above it (the
 * markup and classes of the model selector, panel variant) with the uncommitted count, the local
 * branches and the four actions: create branch, Git graph, start a session in a worktree and
 * manage worktrees. With no repository, or while loading, it draws nothing. It follows the
 * workspace through the updates entry (`GitWorkspace`) and window focus (at most once per 5 s), so
 * a branch switched in a shell shows up without a reload. The dialog panels use `DcfHarnessModalComponent`; the graph and the worktree
 * manager ignore Escape, by design. A change of workspace closes every panel and drops the late
 * answers of the one left.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from "@angular/core";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfSelectComponent,
  Dynamic,
  getNgxToast,
} from "@decaf-ts/for-angular";
import {
  GIT_WORKSPACE_UPDATES,
  GIT_WORKTREE_BRANCH_PREFIX,
  sanitizeWorktreeName,
  validateBranchName,
  type GitBranchesView,
  type GitBranchRow,
  type GitGraphEntry,
  type GitRemovalLoss,
  type GitStatusResult,
  type GitSwitchResult,
  type GitWorktree,
  type GitWorktreeAddResult,
} from "../../../shared/index";
import { gitErrorMessage } from "../../helpers/error-copy";
import { layoutGraph } from "../../helpers/graph-layout";
import { DcfHarnessGitGraphComponent } from "../graph/graph.component";
import { GitClient } from "../../transport/git.client";
import { GIT_HOST } from "../../transport/git-host";
import { GIT_TRANSPORT, type IGitTransport } from "../../transport/git.transport";
import { HARNESS_WORKSPACE_PAGE } from "@decaf-ts/harness-core/ui/common";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { harnessGitBranchTheme } from "./theme";
import type { IHarnessGitBranchTheme } from "./theme";

/** Minimum gap between window-focus refreshes (ms). */
export const FOCUS_REFRESH_MIN_MS = 5_000;
/** How long the switch success text stays before the panel closes itself. */
export const SUCCESS_DISMISS_MS = 900;
/** First graph page. */
export const GRAPH_INITIAL = 200;
/** Commits added by each graph scroll page. */
export const GRAPH_STEP = 100;
/** Backend cap of the graph entry count (one request returns at most 1000). */
export const GRAPH_MAX = 1000;

/**
 * @description Git branch selector for the Workspace chat footer
 * @summary Reads the repository status and local branches of its workspace, switches branches
 * and opens the create-branch, Git graph, create-worktree and worktree-manager dialogs.
 * @class DcfHarnessGitBranchComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-branch",
  standalone: true,
  imports: [
    TranslatePipe,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfSelectComponent,
    DcfHarnessModalComponent,
    DcfHarnessGitGraphComponent,
  ],
  templateUrl: "./branch.component.html",
  styleUrl: "./branch.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitBranchComponent {
  /** Class slots. */
  readonly theme: IHarnessGitBranchTheme = harnessGitBranchTheme;

  /** Registered workspace whose repository is read. */
  readonly workspaceId = input<string | undefined>(undefined);
  /** Harness server base URL. */
  readonly apiBaseUrl = input("");
  /** Bearer token, when configured. */
  readonly apiToken = input<string | undefined>(undefined);
  /** Transport override (tests); otherwise the app transport or a `GitClient`. */
  readonly transport = input<IGitTransport | undefined>(undefined);

  private readonly appTransport = inject(GIT_TRANSPORT, { optional: true });
  private readonly host = inject(GIT_HOST, { optional: true });
  /** The page of the chat or pane this seat is drawn in, when one is above it. */
  private readonly page = inject(HARNESS_WORKSPACE_PAGE, { optional: true });
  private readonly updates = inject(HARNESS_UPDATES);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private client: IGitTransport | undefined;
  private unsubscribe: (() => void) | undefined;
  private seq = 0;
  private graphSeq = 0;
  /** Bumped with the workspace: answers to actions of the one left are dropped. */
  private epoch = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private lastFocusRefetch = 0;
  private readonly onFocus = (): void => {
    const now = Date.now();
    if (now - this.lastFocusRefetch < FOCUS_REFRESH_MIN_MS) return;
    this.lastFocusRefetch = now;
    this.refetch();
  };

  /** Repository snapshot: `undefined` loading, `null` not a repository. */
  protected readonly status = signal<GitStatusResult | null | undefined>(undefined);
  protected readonly branchesView = signal<GitBranchesView | null>(null);
  protected readonly branchOpen = signal(false);
  protected readonly query = signal("");
  protected readonly pendingBranch = signal<string | null>(null);
  protected readonly popoverError = signal<string | null>(null);
  protected readonly success = signal<string | null>(null);

  protected readonly createOpen = signal(false);
  protected readonly createName = signal("");
  protected readonly createPending = signal(false);
  protected readonly createError = signal<string | null>(null);

  protected readonly graphOpen = signal(false);
  protected readonly graphEntries = signal<readonly GitGraphEntry[]>([]);
  protected readonly graphBranch = signal("");
  protected readonly graphHasMore = signal(false);
  protected readonly graphLoading = signal(false);
  protected readonly graphLoaded = signal(false);
  protected readonly graphError = signal<string | null>(null);

  protected readonly worktreeCreateOpen = signal(false);
  protected readonly worktreeName = signal("");
  protected readonly worktreeBase = signal("");
  protected readonly worktreePending = signal(false);
  protected readonly worktreeError = signal<string | null>(null);

  protected readonly managerOpen = signal(false);
  protected readonly worktrees = signal<readonly GitWorktree[]>([]);
  protected readonly managerLoading = signal(false);
  protected readonly managerError = signal<string | null>(null);
  protected readonly managerPending = signal<string | null>(null);
  /** Row asking to force its removal, with what that would lose. */
  protected readonly force = signal<{
    readonly path: string;
    readonly branch: string;
    readonly losses: readonly GitRemovalLoss[];
  } | null>(null);
  /** What the server said about a removal that went through. */
  protected readonly managerWarning = signal<string | null>(null);
  protected readonly branchDelete = signal<ReadonlySet<string>>(new Set());

  /** Repository snapshot when the workspace is a repository; otherwise `null`. */
  protected readonly repo = computed<GitStatusResult | null>(() => {
    const status = this.status();
    return status && status.isRepo ? status : null;
  });
  /** Current branch name, empty when detached. */
  protected readonly branchName = computed(() => this.repo()?.branch ?? "");
  protected readonly dirtyCount = computed(
    () => this.branchesView()?.dirtyFiles ?? 0
  );
  protected readonly filteredBranches = computed<readonly GitBranchRow[]>(() => {
    const branches = this.branchesView()?.branches ?? [];
    const needle = this.query().trim().toLowerCase();
    if (!needle) return branches;
    return branches.filter((branch) =>
      branch.name.toLowerCase().includes(needle)
    );
  });
  protected readonly baseOptions = computed(() =>
    (this.branchesView()?.branches ?? []).map((branch) => ({
      value: branch.name,
      text: branch.name,
    }))
  );
  protected readonly graphMaxReached = computed(() => this.graphEntries().length >= GRAPH_MAX);
  protected readonly graphSubtitle = computed(() => {
    const entries = this.graphEntries();
    const lanes = layoutGraph(entries).reduce(
      (most, row) => Math.max(most, row.laneCount),
      0
    );
    return this.translate.instant("harness.git.selector.graphDialog.subtitle", {
      count: entries.length,
      lanes,
    });
  });
  protected readonly createDisabled = computed(
    () => this.createPending() || this.createName().trim() === ""
  );
  protected readonly worktreeDisabled = computed(
    () => this.worktreePending() || this.worktreeName().trim() === ""
  );

  constructor() {
    effect(() => {
      const workspaceId = this.workspaceId();
      untracked(() => this.start(workspaceId));
    });
    this.element.nativeElement.ownerDocument.defaultView?.addEventListener(
      "focus",
      this.onFocus
    );
    this.destroyRef.onDestroy(() => {
      this.stop();
      this.element.nativeElement.ownerDocument.defaultView?.removeEventListener(
        "focus",
        this.onFocus
      );
      this.clearTimers();
    });
  }

  /** Current branch label, or the detached-HEAD text. */
  protected branchLabel(): string {
    const branch = this.branchName();
    return branch === "" || branch === "HEAD"
      ? this.translate.instant("harness.git.selector.detached")
      : branch;
  }

  /** Toggles the popover from the trigger. */
  protected togglePopover(): void {
    if (this.branchOpen()) this.closePanel(true);
    else this.openPanel();
  }

  /** Opens the popover, clearing the notices, re-reading the branches and focusing the search. */
  protected openPanel(): void {
    this.branchOpen.set(true);
    this.query.set("");
    this.popoverError.set(null);
    this.success.set(null);
    this.loadBranches();
    setTimeout(() => this.focusFirst("input[type='search']"), 0);
  }

  /** Closes the popover, clearing the notices and optionally returning focus to the trigger. */
  protected closePanel(returnFocus = false): void {
    if (!this.branchOpen()) return;
    this.branchOpen.set(false);
    this.query.set("");
    this.popoverError.set(null);
    this.clearTimers();
    if (returnFocus) {
      queueMicrotask(() => this.trigger()?.focus());
    }
  }

  /** Closes the popover when a pointer click lands outside the selector. */
  @HostListener("document:click", ["$event"])
  protected onDocumentClick(event: MouseEvent): void {
    if (!this.branchOpen()) return;
    const target = event.target as Node | null;
    if (target && this.element.nativeElement.contains(target)) return;
    this.closePanel();
  }

  /** Updates the branch filter. */
  protected handleQuery(value: string | null | undefined): void {
    this.query.set(value ?? "");
  }

  /** Keyboard handling of the popover panel: Escape closes it, Tab closes it, arrows move through its controls. */
  protected onPanelKeydown(event: KeyboardEvent): void {
    const inSearch =
      (event.target as HTMLElement | null)?.matches("input[type='search']") ??
      false;
    if (inSearch && [" ", "Home", "End"].includes(event.key)) {
      event.stopPropagation();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.closePanel(true);
      return;
    }
    if (event.key === "Tab") {
      this.closePanel();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      this.moveFocus(event.key === "ArrowDown" ? 1 : -1, event.target as HTMLElement);
    }
  }

  /** Switches to one branch; a refusal shows the text of its code. */
  protected switchTo(branch: string): void {
    if (this.pendingBranch() !== null) return;
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    this.pendingBranch.set(branch);
    this.popoverError.set(null);
    this.success.set(null);
    const epoch = this.epoch;
    this.api()
      .switchBranch(workspaceId, branch)
      .then((result: GitSwitchResult) => {
        if (epoch !== this.epoch) return;
        if (result.ok) {
          this.refetch();
          this.success.set(
            this.translate.instant("harness.git.selector.toast.switchSuccess", {
              branchName: result.branch,
            })
          );
          this.after(SUCCESS_DISMISS_MS, () => this.closePanel());
          return;
        }
        this.popoverError.set(this.errorText(result.error));
      })
      .catch((error: unknown) => {
        if (epoch === this.epoch) this.popoverError.set(this.messageOf(error));
      })
      .finally(() => {
        if (epoch === this.epoch) this.pendingBranch.set(null);
      });
  }

  /** Opens the create-branch dialog. */
  protected openCreate(): void {
    this.closePanel();
    this.createName.set("");
    this.createError.set(null);
    this.createPending.set(false);
    this.createOpen.set(true);
  }

  /** Updates the new branch name. */
  protected handleCreateInput(value: unknown): void {
    this.createName.set(String(value ?? ""));
  }

  /** Creates the branch from HEAD and switches to it. */
  protected submitCreate(): void {
    if (this.createPending()) return;
    const trimmed = this.createName().trim();
    if (validateBranchName(trimmed) !== null) {
      this.createError.set(
        this.translate.instant("harness.git.selector.error.invalidBranchName")
      );
      return;
    }
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    this.createPending.set(true);
    this.createError.set(null);
    const epoch = this.epoch;
    this.api()
      .createBranch(workspaceId, trimmed)
      .then((result) => {
        if (epoch !== this.epoch) return;
        if (result.ok) {
          this.createOpen.set(false);
          this.refetch();
          return;
        }
        this.createError.set(this.errorText(result.error));
      })
      .catch((error: unknown) => {
        if (epoch === this.epoch) this.createError.set(this.messageOf(error));
      })
      .finally(() => {
        if (epoch === this.epoch) this.createPending.set(false);
      });
  }

  /** Opens the Git graph dialog and loads its first page. */
  protected openGraph(): void {
    this.closePanel();
    this.graphEntries.set([]);
    this.graphBranch.set("");
    this.graphHasMore.set(false);
    this.graphError.set(null);
    this.graphLoaded.set(false);
    this.graphOpen.set(true);
    this.loadGraph(GRAPH_INITIAL);
  }

  /** Loads the next graph page (`GRAPH_STEP` more commits, capped at the backend limit). */
  protected loadMoreGraph(): void {
    if (this.graphLoading() || this.graphMaxReached()) return;
    const entries = this.graphEntries().length;
    this.loadGraph(entries === 0 ? GRAPH_INITIAL : Math.min(entries + GRAPH_STEP, GRAPH_MAX));
  }

  /** Loads `limit` commits of the graph. */
  protected loadGraph(limit: number): void {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const seq = ++this.graphSeq;
    this.graphLoading.set(true);
    this.graphError.set(null);
    this.api()
      .graph(workspaceId, limit)
      .then((result) => {
        if (seq !== this.graphSeq) return;
        this.graphEntries.set(result.entries);
        this.graphBranch.set(result.branch);
        this.graphHasMore.set(result.hasMore);
      })
      .catch(() => {
        if (seq !== this.graphSeq) return;
        this.graphError.set(
          this.translate.instant("harness.git.selector.error.internal")
        );
      })
      .finally(() => {
        if (seq !== this.graphSeq) return;
        this.graphLoaded.set(true);
        this.graphLoading.set(false);
      });
  }

  /** Opens the create-worktree dialog. */
  protected openWorktreeCreate(): void {
    this.closePanel();
    this.worktreeName.set("");
    this.worktreeBase.set(this.branchesView()?.branch ?? "");
    this.worktreeError.set(null);
    this.worktreePending.set(false);
    this.worktreeCreateOpen.set(true);
  }

  /** Updates the new worktree name. */
  protected handleWorktreeName(value: unknown): void {
    this.worktreeName.set(String(value ?? ""));
  }

  /** Updates the base branch of the new worktree. */
  protected handleWorktreeBase(event: unknown): void {
    const value = (event as { value?: unknown } | null)?.value;
    this.worktreeBase.set(String(value ?? ""));
  }

  /** Creates the worktree, registers it as a workspace and starts a session there. */
  protected submitWorktree(): void {
    if (this.worktreePending()) return;
    const sanitized = sanitizeWorktreeName(this.worktreeName());
    if (sanitized === null) {
      this.worktreeError.set(
        this.translate.instant("harness.git.selector.error.invalidWorktreeName")
      );
      return;
    }
    const base = this.worktreeBase();
    this.worktreePending.set(true);
    this.worktreeError.set(null);
    const epoch = this.epoch;
    void this.createWorktreeSession(sanitized, base === "" ? undefined : base)
      .then((result) => {
        // Shown even when the new session already moved the selector to its own workspace.
        if (result.ok && result.warning) void getNgxToast().warn(result.warning);
        if (epoch !== this.epoch) return;
        if (result.ok) {
          this.worktreeCreateOpen.set(false);
          this.refetch();
          return;
        }
        this.worktreeError.set(this.errorText(result.error));
      })
      .finally(() => {
        if (epoch === this.epoch) this.worktreePending.set(false);
      });
  }

  /** Opens the worktree manager and reads the worktree list. */
  protected openManager(): void {
    this.closePanel();
    this.worktrees.set([]);
    this.managerError.set(null);
    this.managerWarning.set(null);
    this.force.set(null);
    this.branchDelete.set(new Set());
    this.managerOpen.set(true);
    this.loadWorktrees();
  }

  /** Reads the worktree list again. */
  protected loadWorktrees(): void {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    this.managerLoading.set(true);
    const epoch = this.epoch;
    this.api()
      .worktrees(workspaceId)
      .then((result) => {
        if (epoch !== this.epoch) return;
        this.worktrees.set(result.worktrees);
        // A question about another branch than the row now has was not about this removal.
        const ask = this.force();
        if (ask && !result.worktrees.some((item) => item.path === ask.path && item.branch === ask.branch)) {
          this.force.set(null);
        }
      })
      .catch(() => {
        if (epoch !== this.epoch) return;
        this.managerError.set(
          this.translate.instant("harness.git.selector.error.internal")
        );
      })
      .finally(() => {
        if (epoch === this.epoch) this.managerLoading.set(false);
      });
  }

  /** Toggles deleting the `wt/` branch with its worktree. */
  protected toggleBranchDelete(path: string): void {
    // The question named the losses of the other choice.
    if (this.force()?.path === path) this.force.set(null);
    this.branchDelete.update((previous) => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  /**
   * Removes a managed worktree. One with something to lose asks in its row, naming each loss;
   * the answer accepts those losses only, so the server asks again when there is another. A
   * warning of the server stays under the list.
   */
  protected removeWorktree(item: GitWorktree, accepted?: readonly GitRemovalLoss[]): void {
    if (this.managerPending() !== null) return;
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    this.managerPending.set(item.path);
    this.managerError.set(null);
    this.managerWarning.set(null);
    const epoch = this.epoch;
    this.api()
      .removeWorktree(workspaceId, item.path, {
        ...(accepted ? { acceptLosses: accepted } : {}),
        deleteBranch: this.branchDelete().has(item.path),
      })
      .then((result) => {
        const current = epoch === this.epoch;
        if (result.ok) {
          if (current) {
            this.force.set(null);
            // A kept branch is worded here; another warning is shown as the server sent it.
            this.managerWarning.set(
              result.keptBranch
                ? this.translate.instant("harness.git.selector.worktree.manager.branchKept", {
                    branch: result.keptBranch,
                  })
                : (result.warning ?? null)
            );
            this.loadWorktrees();
          }
          // Unregistered only after the folder is gone, so a refusal orphans nothing.
          return this.host?.forgetWorkspace?.(item.path);
        }
        if (!current) return undefined;
        if (result.error.code === "worktree-dirty") {
          this.force.set({ path: item.path, branch: item.branch, losses: result.error.losses ?? [] });
          return undefined;
        }
        this.managerError.set(this.errorText(result.error));
        return undefined;
      })
      .catch((error: unknown) => {
        if (epoch === this.epoch) this.managerError.set(this.messageOf(error));
      })
      .finally(() => {
        if (epoch === this.epoch) this.managerPending.set(null);
      });
  }

  /** Whether a worktree row is removable: a linked checkout the harness created. */
  protected removable(item: GitWorktree): boolean {
    return !item.main && item.managed !== false;
  }

  /** Whether a worktree branch is one this harness manages (`wt/`). */
  protected managedBranch(item: GitWorktree): boolean {
    return item.branch.startsWith(GIT_WORKTREE_BRANCH_PREFIX);
  }

  /** Worktree row label, or the detached text. */
  protected worktreeBranch(item: GitWorktree): string {
    return item.branch === "" || item.branch === "HEAD"
      ? this.translate.instant("harness.git.selector.worktree.manager.detached")
      : item.branch;
  }

  /** Resets and follows the repository of a workspace. */
  private start(workspaceId: string | undefined): void {
    // The new workspace is observed before the old one leaves: the connection stays open.
    const following = workspaceId
      ? this.updates.observe(GIT_WORKSPACE_UPDATES, workspaceId, () =>
          this.refetch()
        )
      : undefined;
    this.stop();
    this.unsubscribe = following;
    this.status.set(undefined);
    this.branchesView.set(null);
    this.branchOpen.set(false);
    this.closeAll();
    if (!workspaceId) return;
    this.refetch();
  }

  /** Drops the change subscription of the previous workspace. */
  private stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.seq++;
    this.graphSeq++;
    this.epoch++;
  }

  /** Closes every dialog and drops the notices and pending marks of the workspace left. */
  private closeAll(): void {
    this.clearTimers();
    for (const open of [this.createOpen, this.graphOpen, this.worktreeCreateOpen, this.managerOpen]) {
      open.set(false);
    }
    this.pendingBranch.set(null);
    this.popoverError.set(null);
    this.success.set(null);
    this.createPending.set(false);
    this.worktreePending.set(false);
    this.managerPending.set(null);
    this.managerWarning.set(null);
    this.force.set(null);
    this.worktrees.set([]);
  }

  /** Reads the repository status and branches; answers of an older read are dropped. */
  private refetch(): void {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const seq = ++this.seq;
    this.api()
      .status(workspaceId)
      .then((status) => {
        if (seq === this.seq) this.status.set(status);
      })
      .catch(() => {
        if (seq === this.seq) this.status.set(null);
      });
    this.api()
      .branches(workspaceId)
      .then((view) => {
        if (seq === this.seq) this.branchesView.set(view);
      })
      .catch(() => undefined);
  }

  /** Re-reads the branch list when the popover opens. */
  private loadBranches(): void {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const seq = this.seq;
    this.api()
      .branches(workspaceId)
      .then((view) => {
        if (seq === this.seq) this.branchesView.set(view);
      })
      .catch(() => undefined);
  }

  /** Adds the worktree, registers it as a workspace and starts a session there; rolls back on failure. */
  private async createWorktreeSession(
    name: string,
    baseRef: string | undefined
  ): Promise<GitWorktreeAddResult> {
    const workspaceId = this.workspaceId();
    if (!workspaceId) {
      return {
        ok: false,
        error: {
          code: "workspace-unknown",
          message: "session has no workspace",
        },
      };
    }
    try {
      const created = await this.api().addWorktree(workspaceId, name, baseRef);
      if (!created.ok) return created;
      if (!this.host?.openSessionAt) {
        await this.api().removeWorktree(workspaceId, created.path, {
          acceptLosses: ["uncommitted-files"],
        });
        return {
          ok: false,
          error: { code: "internal", message: "workspace registration failed" },
        };
      }
      try {
        await (this.page ? this.host.openSessionAt(created.path, this.page) : this.host.openSessionAt(created.path));
      } catch (error: unknown) {
        // The session may have failed after the folder was registered.
        await this.host.forgetWorkspace?.(created.path);
        await this.api().removeWorktree(workspaceId, created.path, {
          acceptLosses: ["uncommitted-files"],
        });
        return {
          ok: false,
          error: {
            code: "internal",
            message: `workspace registration failed: ${this.messageOf(error)}`,
          },
        };
      }
      return created;
    } catch (error: unknown) {
      return {
        ok: false,
        error: { code: "internal", message: this.messageOf(error) },
      };
    }
  }

  private errorText(error: Parameters<typeof gitErrorMessage>[0]): string {
    return gitErrorMessage(error, (key, params) =>
      this.translate.instant(key, params)
    );
  }

  private messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  private after(ms: number, action: () => void): void {
    this.timers.push(setTimeout(action, ms));
  }

  private clearTimers(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }

  private focusFirst(selector: string): void {
    this.panel()?.querySelector<HTMLElement>(selector)?.focus();
  }

  private moveFocus(delta: number, current: HTMLElement): void {
    const panel = this.panel();
    if (!panel) return;
    const items = Array.from(
      panel.querySelectorAll<HTMLElement>('input[type="search"], button')
    );
    if (!items.length) return;
    const index = items.indexOf(current);
    const next = index < 0 ? 0 : (index + delta + items.length) % items.length;
    items[next]?.focus();
  }

  private panel(): HTMLElement | null {
    return this.element.nativeElement.querySelector<HTMLElement>(
      '[data-testid="git-branch-popover"]'
    );
  }

  private trigger(): HTMLButtonElement | null {
    return this.element.nativeElement.querySelector<HTMLButtonElement>(
      '[data-testid="git-branch-trigger"]'
    );
  }

  private api(): IGitTransport {
    this.client ??=
      this.transport() ??
      this.appTransport ??
      new GitClient(this.apiBaseUrl().trim(), { token: this.apiToken() });
    return this.client;
  }
}

