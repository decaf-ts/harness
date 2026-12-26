/**
 * @module harness-git/ui/components/pull-request-button/pull-request-button.component
 * @description The pull-request button of the Changes group of the session info box.
 * @summary Shows "Open PR #n" as a link when the branch already has an open pull request, and "Create PR"
 * otherwise. Nothing is drawn without a view (outside a repository, off this computer or while the first
 * read is pending). The state is read when the box opens and again when the branch, the upstream or the
 * counts of commits change; a change of the changed files alone reads nothing.
 */
import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, untracked } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { harnessInfoRowTheme } from "@decaf-ts/harness-core/ui";
import { DcfButtonComponent, Dynamic } from "@decaf-ts/for-angular";
import type { GitStatusResult } from "../../../shared/index";
import { DcfHarnessGitInfoService } from "../../helpers/info.service";
import { pullRequestLink } from "../../helpers/pull-request-link";
import { DcfHarnessGitPullRequestStore } from "../../helpers/pull-request.service";
import { harnessGitPullRequestButtonTheme } from "./theme";

/**
 * @description Pull-request action of the session info box (`ngx-decaf-harness-git-pull-request-button`)
 * @summary Without the plugin (a component drawn without it in another spec) it draws nothing.
 * @class DcfHarnessGitPullRequestButtonComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-pull-request-button",
  standalone: true,
  imports: [TranslatePipe, DcfButtonComponent],
  templateUrl: "./pull-request-button.component.html",
  styleUrl: "./pull-request-button.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitPullRequestButtonComponent {
  protected readonly info = inject(DcfHarnessGitInfoService);
  protected readonly rows = harnessInfoRowTheme;
  protected readonly theme = harnessGitPullRequestButtonTheme;
  private readonly store = inject(DcfHarnessGitPullRequestStore, { optional: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Workspace whose repository is read. */
  readonly workspaceId = input<string>();

  /** Last status key read; a change of the changed files alone keeps it. */
  private lastKey = "";
  private lastWorkspace: string | null = null;

  /** Open pull request of the branch, when there is one; `url` is `null` off the confirmed host. */
  protected readonly existing = computed(() => {
    const view = this.store?.view();
    if (!view?.existing) return null;
    return { number: view.existing.number, url: pullRequestLink(view.existing.url, view.host) };
  });
  /** Whether the branch has a view to act on. */
  protected readonly shown = computed(() => this.store?.view() !== null && this.store?.view() !== undefined);

  constructor() {
    effect((onCleanup) => {
      const id = this.workspaceId();
      if (id) onCleanup(untracked(() => this.info.watch(id)));
    });
    effect(() => {
      const id = this.workspaceId();
      if (!id || !this.store) return;
      if (this.lastWorkspace !== id) {
        this.lastWorkspace = id;
        this.lastKey = "";
        untracked(() => this.store!.enter(id));
      }
    });
    effect(() => {
      const id = this.workspaceId();
      const key = this.keyOf(this.info.status());
      if (!id || !this.store || key === "" || key === this.lastKey) return;
      this.lastKey = key;
      untracked(() => void this.store!.read(id));
    });
  }

  /** Opens the pull-request dialog outside the box. */
  protected open(): void {
    void this.store?.open(this.host.nativeElement);
  }

  /** Branch, upstream and commit counts; empty outside a repository. */
  private keyOf(status: GitStatusResult | null | undefined): string {
    if (!status?.isRepo) return "";
    return [status.branch ?? "", status.upstream ?? "", status.ahead ?? 0, status.behind ?? 0].join("\u0000");
  }
}
