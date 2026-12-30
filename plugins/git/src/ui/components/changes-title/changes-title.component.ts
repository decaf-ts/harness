/**
 * @module harness-git/ui/components/changes-title
 * @description What the changes tab adds to its title: the number of file operations of the session.
 */
import { ChangeDetectionStrategy, Component } from "@angular/core";
import { Dynamic } from "@decaf-ts/for-angular";
import { gitSessionBadge } from "../../helpers/session-count";
import { changesTitleTheme, type IChangesTitleTheme } from "./theme";

/**
 * @description Count beside the title of the changes tab (`ngx-decaf-harness-git-changes-title`)
 * @class DcfHarnessGitChangesTitleComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-changes-title",
  standalone: true,
  templateUrl: "./changes-title.component.html",
  styleUrl: "./changes-title.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitChangesTitleComponent {
  /** Class slots. */
  protected readonly theme: IChangesTitleTheme = changesTitleTheme;
  /** File operations of the session on screen. */
  protected readonly count = gitSessionBadge;
}
