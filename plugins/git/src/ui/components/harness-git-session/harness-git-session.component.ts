/**
 * @module harness-git/ui/components/harness-git-session
 * @description The session side of the changes tab: file operations by file, newest first.
 */
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { DcfButtonComponent, Dynamic } from "@decaf-ts/for-angular";
import type { GitFileOp, GitFileOpKind } from "../../helpers/session-operations";
import { gitAge } from "../../helpers/time";
import { harnessGitSessionTheme } from "./theme";
import type { IHarnessGitSessionTheme } from "./theme";

type Filter = "all" | GitFileOpKind;

const FILTERS: readonly Filter[] = ["all", "write", "edit", "read"];

function size(op: GitFileOp): string | undefined {
  if (op.kind === "read" || op.isError) return undefined;
  const bytes = new Blob([op.edit?.newString ?? op.content ?? op.patch ?? ""]).size;
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * @description The session lens
 * @summary Draws the operations it is given, with a filter by kind, and emits the one pressed. The
 * changes tab owns the reading of the session.
 * @class DcfHarnessGitSessionComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-session",
  standalone: true,
  imports: [TranslatePipe, DcfButtonComponent],
  templateUrl: "./harness-git-session.component.html",
  styleUrl: "./harness-git-session.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitSessionComponent {
  /** Class slots. */
  readonly theme: IHarnessGitSessionTheme = harnessGitSessionTheme;
  /** Operations, newest first. */
  readonly operations = input<readonly GitFileOp[]>([]);
  /** Nothing could be read yet. */
  readonly failed = input(false);
  /** Id of the previewed operation. */
  readonly selected = input<string | undefined>(undefined);
  /** The operation pressed. */
  readonly pick = output<GitFileOp>();

  protected readonly filter = signal<Filter>("all");

  protected readonly filters = computed(() =>
    FILTERS.map((value) => ({
      value,
      count: value === "all" ? undefined : this.operations().filter((op) => op.kind === value).length,
    }))
  );

  protected readonly groups = computed(() => {
    const filter = this.filter();
    const groups = new Map<string, { op: GitFileOp; size: string | undefined; age: ReturnType<typeof gitAge> }[]>();
    for (const op of this.operations()) {
      if (filter !== "all" && op.kind !== filter) continue;
      const rows = groups.get(op.path) ?? [];
      rows.push({ op, size: size(op), age: gitAge(op.time) });
      groups.set(op.path, rows);
    }
    return [...groups].map(([path, rows]) => ({ path, rows }));
  });
}
