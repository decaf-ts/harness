/**
 * @module harness-git/ui/components/changes-summary/changes-summary.component
 * @description The Changes group of the session info box: files, and lines added and removed.
 * @summary Staged and unstaged lines are added; a binary or untracked file counts as a file with no lines; a list cut by
 * the limit says "more than". Outside a repository nothing is drawn.
 */
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from "@angular/core";
import { Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessInfoGroupComponent, harnessInfoRowTheme } from "@decaf-ts/harness-core/ui";
import { TranslatePipe } from "@ngx-translate/core";
import type { GitLineCounts } from "../../../shared/index";
import { DcfHarnessGitInfoService } from "../../helpers/info.service";
import { DcfHarnessGitPullRequestButtonComponent } from "../pull-request-button/pull-request-button.component";
import { harnessGitChangesSummaryTheme } from "./theme";

/**
 * @description Changes of a workspace (`ngx-decaf-harness-git-changes-summary`)
 * @summary Also carries the pull-request button beside the files and lines; a clean tree keeps its
 * "No changes" row so the button is drawn too.
 * @class DcfHarnessGitChangesSummaryComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-changes-summary",
  standalone: true,
  imports: [TranslatePipe, DcfHarnessInfoGroupComponent, DcfHarnessGitPullRequestButtonComponent],
  templateUrl: "./changes-summary.component.html",
  styleUrl: "./changes-summary.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitChangesSummaryComponent {
  protected readonly info = inject(DcfHarnessGitInfoService);
  protected readonly rows = harnessInfoRowTheme;
  protected readonly theme = harnessGitChangesSummaryTheme;

  readonly workspaceId = input<string>();

  protected readonly summary = computed(() => {
    const status = this.info.status();
    if (!status?.isRepo) return null;
    let added = 0;
    let removed = 0;
    const count = (side?: GitLineCounts): void => {
      if (!side || "binary" in side) return;
      added += side.additions;
      removed += side.deletions;
    };
    for (const entry of status.entries) {
      count(entry.staged);
      count(entry.unstaged);
    }
    return { files: status.entries.length, added, removed, truncated: status.truncated };
  });

  constructor() {
    effect((onCleanup) => {
      const id = this.workspaceId();
      if (id) onCleanup(untracked(() => this.info.watch(id)));
    });
  }
}
