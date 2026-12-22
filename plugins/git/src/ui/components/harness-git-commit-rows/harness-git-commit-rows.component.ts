/**
 * @module harness-git/ui/components/harness-git-commit-rows
 * @description Commit rows with their rails.
 * @summary Used by the graph of the changes tab and by the graph panel.
 */
import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { Dynamic } from "@decaf-ts/for-angular";
import type { GitGraphEntry } from "../../../shared/index";
import { edgePath, layoutGraph } from "../../helpers/graph-layout";
import { gitAge } from "../../helpers/time";
import { harnessGitCommitRowsTheme } from "./theme";
import type { IHarnessGitCommitRowsTheme } from "./theme";

const ROW_HEIGHT = 36;
const laneX = (lane: number): number => 10 + lane * 12;

/**
 * @description Commit rows of a graph page
 * @summary Draws each commit with its rails, short hash, subject, refs, author and age, and emits
 * the one pressed.
 * @class DcfHarnessGitCommitRowsComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-commit-rows",
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: "./harness-git-commit-rows.component.html",
  styleUrl: "./harness-git-commit-rows.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitCommitRowsComponent {
  /** Class slots. */
  readonly theme: IHarnessGitCommitRowsTheme = harnessGitCommitRowsTheme;
  /** Commits, children before parents. */
  readonly entries = input<readonly GitGraphEntry[]>([]);
  /** Branch checked out, marked among the refs. */
  readonly currentBranch = input<string | undefined>(undefined);
  /** Full hash of the chosen commit. */
  readonly selected = input<string | undefined>(undefined);
  /** Accessible name of the list. */
  readonly label = input("");
  /** The commit pressed. */
  readonly pick = output<GitGraphEntry>();

  protected readonly rowHeight = ROW_HEIGHT;

  protected readonly rows = computed(() => {
    const entries = this.entries();
    const layout = layoutGraph(entries);
    const branch = this.currentBranch();
    return entries.map((entry, index) => {
      const row = layout[index];
      const head = entry.refs.includes("HEAD") || entry.refs.some((ref) => ref.startsWith("HEAD -> "));
      const refs = entry.refs
        .filter((ref) => ref !== "HEAD")
        .map((ref) => ref.replace(/^HEAD -> /, ""))
        .map((ref) => ({
          name: ref.replace(/^tag: /, ""),
          tag: ref.startsWith("tag: "),
          current: head && ref === branch,
        }));
      return {
        entry,
        refs,
        age: gitAge(entry.authorTime * 1000),
        x: laneX(row.lane),
        color: row.colorIndex % harnessGitCommitRowsTheme.rail.length,
        width: Math.max(28, laneX(row.laneCount) + 2),
        edges: row.segments.map((edge) => ({
          d: edgePath(edge, laneX, ROW_HEIGHT),
          color: edge.colorIndex % harnessGitCommitRowsTheme.rail.length,
        })),
      };
    });
  });

  protected readonly width = computed(() => Math.max(28, ...this.rows().map((row) => row.width)));
}
