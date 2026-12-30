/**
 * @module harness-git/ui/components/branch-line/branch-line.component
 * @description The branch of the conversation, a line of the Environment group of the session info box.
 * @summary Nothing is drawn outside a repository or with no branch checked out.
 */
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from "@angular/core";
import { Dynamic } from "@decaf-ts/for-angular";
import { harnessInfoRowTheme } from "@decaf-ts/harness-core/ui";
import { TranslatePipe } from "@ngx-translate/core";
import { DcfHarnessGitInfoService } from "../../helpers/info.service";
import { harnessGitBranchLineTheme } from "./theme";

/**
 * @description Branch line (`ngx-decaf-harness-git-branch-line`)
 * @class DcfHarnessGitBranchLineComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-branch-line",
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: "./branch-line.component.html",
  styleUrl: "./branch-line.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitBranchLineComponent {
  protected readonly info = inject(DcfHarnessGitInfoService);
  protected readonly rows = harnessInfoRowTheme;
  protected readonly theme = harnessGitBranchLineTheme;

  readonly workspaceId = input<string>();

  protected readonly branch = computed(() => (this.info.status()?.isRepo ? this.info.status()?.branch : ""));

  constructor() {
    effect((onCleanup) => {
      const id = this.workspaceId();
      if (id) onCleanup(untracked(() => this.info.watch(id)));
    });
  }
}
