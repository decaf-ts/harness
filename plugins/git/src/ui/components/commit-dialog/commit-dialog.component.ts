/**
 * @module harness-git/ui/components/commit-dialog
 * @description Commit dialog of the Changes panel: message, Generate, chosen files and commit/push.
 */
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal } from "@angular/core";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfTooltipDirective,
  DcfTextAreaComponent,
  Dynamic,
  getNgxToast,
} from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui";
import type { GitBranchRow, GitPushCode, GitPushState } from "../../../shared/index";
import { gitFailureText } from "../../helpers/error-copy";
import { numericCounts, type GitPanelFile } from "../../helpers/git-panel";
import { GitClient } from "../../transport/git.client";
import { GIT_TRANSPORT, type GitTarget, type IGitTransport } from "../../transport/git.transport";
import { harnessGitCommitDialogTheme, type IHarnessGitCommitDialogTheme } from "./theme";

type Action = "commit" | "commitPush" | "push";

/**
 * @description Commit dialog (`ngx-decaf-harness-git-commit-dialog`)
 * @summary Shows the branch, the totals of what would be committed, the message with Generate,
 * the unstaged checkbox with the file list when off, and the three actions.
 * @class DcfHarnessGitCommitDialogComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-commit-dialog",
  standalone: true,
  imports: [TranslatePipe, DcfButtonComponent, DcfCheckboxComponent, DcfIconComponent, DcfTooltipDirective, DcfTextAreaComponent, DcfHarnessModalComponent, DcfHarnessMenuComponent],
  templateUrl: "./commit-dialog.component.html",
  styleUrl: "./commit-dialog.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitCommitDialogComponent {
  /** Class slots. */
  readonly theme: IHarnessGitCommitDialogTheme = harnessGitCommitDialogTheme;
  private readonly translate = inject(TranslateService);
  protected readonly Math = Math;
  private readonly appTransport = inject(GIT_TRANSPORT, { optional: true });
  private client: IGitTransport | undefined;

  readonly open = input(false);
  readonly workspaceId = input<string | undefined>(undefined);
  readonly repo = input<string | undefined>(undefined);
  readonly worktree = input<string | undefined>(undefined);
  readonly transport = input<IGitTransport | undefined>(undefined);
  readonly apiBaseUrl = input("");
  readonly apiToken = input<string | undefined>(undefined);
  readonly branch = input("");
  readonly base = input<{ readonly name: string; readonly hash: string } | null>(null);
  readonly branches = input<readonly GitBranchRow[]>([]);
  /** Every changed file of the checkout. */
  readonly files = input<readonly GitPanelFile[]>([]);
  /** Paths staged in the index: checked first when the unstaged checkbox is off. */
  readonly stagedPaths = input<readonly string[]>([]);
  readonly commitAiEnabled = input(true);
  readonly pushState = input<GitPushState | undefined>(undefined);
  /** Message kept by the panel across opens and checkouts. */
  readonly message = model("");

  readonly openChange = output<boolean>();
  readonly chooseBranch = output<string>();
  /** A commit was made: the panel reads the status and push state again. */
  readonly committed = output<void>();
  /** An action finished and closed the dialog. */
  readonly done = output<Action>();

  protected readonly includeUnstaged = signal(true);
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly visible = signal(100);
  protected readonly busy = signal<Action | null>(null);
  protected readonly suggesting = signal(false);
  protected readonly failure = signal<string | null>(null);
  protected readonly branchOpen = signal(false);
  protected readonly branchAnchor = signal<HTMLElement | null>(null);

  protected readonly branchLabel = computed(() => {
    const branch = this.branch();
    return !branch || branch === "HEAD" ? this.translate.instant("harness.git.selector.detached") : branch;
  });

  protected readonly branchItems = computed<IHarnessMenuItem[]>(() =>
    this.branches().map((row) => ({
      id: row.name,
      label: row.name,
      literal: true,
      checked: row.name === this.branch(),
    }))
  );

  protected readonly stagedSet = computed(() => new Set(this.stagedPaths()));
  protected readonly listed = computed(() => (this.includeUnstaged() ? this.files() : this.files()));
  protected readonly shownFiles = computed(() => this.listed().slice(0, this.visible()));
  protected readonly chosen = computed<readonly GitPanelFile[]>(() =>
    this.includeUnstaged()
      ? this.files()
      : this.files().filter((file) => this.selected().has(file.path))
  );
  protected readonly totals = computed(() =>
    this.chosen().reduce(
      (sum, file) => {
        const counts = numericCounts(file.counts);
        return { additions: sum.additions + (counts?.additions ?? 0), deletions: sum.deletions + (counts?.deletions ?? 0) };
      },
      { additions: 0, deletions: 0 }
    )
  );
  protected readonly nothingToCommit = computed(() => this.chosen().length === 0);
  protected readonly commitDisabled = computed(
    () => this.busy() !== null || this.nothingToCommit() || this.message().trim() === ""
  );
  protected readonly pushBlocked = computed(() => {
    const state = this.pushState();
    if (!state) return false;
    if (state.blocked) return true;
    return !!state.upstream && (state.ahead ?? 0) <= 0;
  });
  protected readonly pushTitle = computed(() => {
    const state = this.pushState();
    if (!state?.blocked) return null;
    return this.translate.instant(
      state.blocked === "detached" ? "harness.git.commitDialog.blockedDetached" : "harness.git.commitDialog.blockedNoRemote"
    );
  });
  protected readonly pushDisabled = computed(() => this.busy() !== null || this.pushBlocked());
  protected readonly commitPushDisabled = computed(() => this.commitDisabled() || this.pushDisabled());
  protected readonly selectionDiffers = computed(() => {
    const staged = this.stagedSet();
    const chosen = new Set(this.chosen().map((file) => file.path));
    return staged.size !== chosen.size || [...staged].some((path) => !chosen.has(path));
  });
  protected readonly fileCount = computed(() => this.files().length);
  protected readonly selectionLabel = computed(() =>
    this.translate.instant("harness.git.commitDialog.selected", { n: this.selected().size, m: this.files().length })
  );

  constructor() {
    effect(() => {
      if (!this.open()) return;
      this.includeUnstaged.set(true);
      this.selected.set(new Set(this.stagedPaths()));
      this.visible.set(100);
      this.failure.set(null);
      this.busy.set(null);
      this.suggesting.set(false);
    });
  }

  protected partial(file: GitPanelFile): boolean {
    const xy = file.xy ?? "";
    return xy.length === 2 && xy[0] !== " " && xy[0] !== "?" && xy[1] !== " " && xy[1] !== "?";
  }

  protected checked(path: string): boolean {
    return this.selected().has(path);
  }

  private checkedValue(event: unknown): boolean {
    const source = event as { value?: unknown; detail?: { value?: unknown } } | null;
    const value = source?.value ?? source?.detail?.value;
    return value === true || value === "true";
  }

  protected toggleFile(path: string, event: unknown): void {
    const next = new Set(this.selected());
    if (this.checkedValue(event)) next.add(path);
    else next.delete(path);
    this.selected.set(next);
  }

  protected handleInclude(event: unknown): void {
    const on = this.checkedValue(event);
    this.includeUnstaged.set(on);
    if (!on) this.selected.set(new Set(this.stagedPaths()));
  }

  protected handleScroll(event: Event): void {
    const host = event.target as HTMLElement;
    if (host.scrollTop + host.clientHeight >= host.scrollHeight - 24) {
      this.visible.update((count) => count + 100);
    }
  }

  protected openBranch(event: Event): void {
    this.branchAnchor.set(event.currentTarget as HTMLElement);
    this.branchOpen.set(!this.branchOpen());
  }

  protected pickBranch(item: IHarnessMenuItem): void {
    this.branchOpen.set(false);
    if (item.id !== this.branch()) this.chooseBranch.emit(item.id);
  }

  private target(): GitTarget {
    return { repo: this.repo(), worktree: this.worktree() };
  }

  private api(): IGitTransport {
    this.client ??=
      this.transport() ??
      this.appTransport ??
      new GitClient(this.apiBaseUrl().trim(), { token: this.apiToken() });
    return this.client;
  }

  private selection(): { includeUnstaged?: boolean; paths?: string[] } {
    if (this.includeUnstaged()) return { includeUnstaged: true };
    return { paths: this.chosen().map((file) => file.path) };
  }

  protected async generate(): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || this.busy() || this.suggesting()) return;
    this.suggesting.set(true);
    this.failure.set(null);
    try {
      const result = await this.api().suggest(workspaceId, this.target(), this.selection());
      this.message.set(result.message);
    } catch (error) {
      this.message.set("");
      this.failure.set(gitFailureText(error));
    } finally {
      this.suggesting.set(false);
    }
  }

  protected async run(action: Action): Promise<void> {
    const workspaceId = this.workspaceId();
    if (!workspaceId || this.busy()) return;
    if (action !== "push" && this.commitDisabled()) return;
    if (action !== "commit" && this.pushDisabled()) return;
    this.busy.set(action);
    this.failure.set(null);
    let committed = false;
    try {
      if (action === "commit" || action === "commitPush") {
        await this.api().commit(workspaceId, this.message().trim(), this.target(), this.selection());
        committed = true;
        this.message.set("");
        this.committed.emit();
      }
      if (action === "commitPush" || action === "push") {
        const result = await this.api().push(workspaceId, this.target());
        if (!result.ok) {
          const reason = this.pushReason(result.code);
          this.failure.set(
            committed
              ? this.translate.instant("harness.git.commitDialog.pushFailed", { reason })
              : reason
          );
          return;
        }
      }
      const key = action === "push" ? "harness.git.commitDialog.toastPush" : action === "commitPush" ? "harness.git.commitDialog.toastPushed" : "harness.git.commitDialog.toastCommitted";
      void getNgxToast().success(this.translate.instant(key));
      this.openChange.emit(false);
      this.done.emit(action);
    } catch (error) {
      this.failure.set(gitFailureText(error));
    } finally {
      this.busy.set(null);
    }
  }

  private pushReason(code: GitPushCode): string {
    return this.translate.instant(`harness.git.commitDialog.pushFailedReason.${code}`);
  }

  protected handleKey(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      void this.run("commit");
    }
  }

  protected handleOpen(open: boolean): void {
    if (!open && this.busy()) return;
    this.openChange.emit(open);
  }

  protected close(): void {
    if (this.busy()) return;
    this.openChange.emit(false);
  }
}
