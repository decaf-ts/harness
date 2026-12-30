/**
 * @module harness-git/ui/components/file-list
 * @description The file list column of the Changes panel, with the Commits section below it.
 */
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { DcfButtonComponent, DcfIconComponent, Dynamic } from "@decaf-ts/for-angular";
import type { IHarnessMenuPoint } from "@decaf-ts/harness-core/ui";
import { harnessMenuPoint } from "@decaf-ts/harness-core/ui";
import type { GitLogEntry } from "../../../shared/index";
import { numericCounts, type GitPanelFile } from "../../helpers/git-panel";
import { gitAge } from "../../helpers/time";
import { harnessGitFileListTheme, type IHarnessGitFileListTheme } from "./theme";

/** One row of the flat or grouped list: a folder or a file. */
interface ListRow {
  readonly kind: "folder" | "file";
  readonly key: string;
  readonly depth: number;
  readonly name: string;
  readonly path: string;
  readonly file?: GitPanelFile;
  readonly open?: boolean;
}

/**
 * @description File list column of the Changes panel (`ngx-decaf-harness-git-file-list`)
 * @summary Lists the files of the filter (flat or grouped by folder) and the Commits section;
 * emits the picked file or commit and the menu asked.
 * @class DcfHarnessGitFileListComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-file-list",
  standalone: true,
  imports: [TranslatePipe, DcfButtonComponent, DcfIconComponent],
  templateUrl: "./file-list.component.html",
  styleUrl: "./file-list.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitFileListComponent {
  /** Class slots. */
  readonly theme: IHarnessGitFileListTheme = harnessGitFileListTheme;
  readonly files = input<readonly GitPanelFile[]>([]);
  readonly activePath = input<string | undefined>(undefined);
  readonly tree = input(false);
  readonly commits = input<readonly GitLogEntry[]>([]);
  readonly commitCount = input(0);
  readonly hasMoreCommits = input(false);
  readonly loadingMore = input(false);
  /** Filter shown: `branch` and `uncommitted` mark their row, `commit:<hash>` marks a commit. */
  readonly commitSelection = input<string | undefined>(undefined);
  readonly loading = input(false);
  readonly failure = input<string | undefined>(undefined);
  readonly emptyText = input("");
  readonly emptyLink = input<string | undefined>(undefined);
  readonly commitsOpen = input(true);
  /** True when there is no base branch: All changes is disabled. */
  readonly allChangesDisabled = input(false);

  readonly pickFile = output<string>();
  readonly fileMenu = output<{ readonly file: GitPanelFile; readonly point: IHarnessMenuPoint }>();
  readonly commitsToggle = output<boolean>();
  readonly pickAllChanges = output<void>();
  readonly pickUncommitted = output<void>();
  readonly pickCommit = output<GitLogEntry>();
  readonly commitMenu = output<{ readonly commit: GitLogEntry; readonly point: IHarnessMenuPoint }>();
  readonly loadMore = output<void>();
  readonly emptyLinkClick = output<void>();

  private readonly folded = signal<ReadonlySet<string>>(new Set());

  protected readonly rows = computed<ListRow[]>(() => {
    const files = this.files();
    if (!this.tree()) {
      return files.map((file) => ({
        kind: "file" as const,
        key: file.path,
        depth: 0,
        name: file.path.slice(file.path.lastIndexOf("/") + 1),
        path: file.path,
        file,
      }));
    }
    const folders = new Map<string, GitPanelFile[]>();
    for (const file of files) {
      const slash = file.path.lastIndexOf("/");
      const folder = slash > 0 ? file.path.slice(0, slash) : "";
      const list = folders.get(folder) ?? [];
      list.push(file);
      folders.set(folder, list);
    }
    const rows: ListRow[] = [];
    for (const folder of [...folders.keys()].sort()) {
      const key = `folder:${folder || "."}`;
      const open = !this.folded().has(key);
      rows.push({ kind: "folder", key, depth: 0, name: folder || ".", path: folder, open });
      if (open) {
        for (const file of folders.get(folder)!) {
          rows.push({
            kind: "file",
            key: file.path,
            depth: 1,
            name: file.path.slice(file.path.lastIndexOf("/") + 1),
            path: file.path,
            file,
          });
        }
      }
    }
    return rows;
  });

  protected readonly commitRows = computed(() =>
    this.commits().map((entry) => ({
      entry,
      age: gitAge(Date.parse(entry.date)),
      refs: [
        ...new Set(
          entry.refs
            .split(",")
            .map((ref) => ref.trim().replace(/^.* -> /, "").replace(/^tag: /, ""))
            .filter(Boolean)
        ),
      ],
    }))
  );

  protected toggleFolder(key: string): void {
    this.folded.update((keys) => {
      const next = new Set(keys);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  protected sums(file: GitPanelFile): { additions: number; deletions: number } | undefined {
    return numericCounts(file.counts);
  }

  protected binary(file: GitPanelFile): boolean {
    return !!file.counts && "binary" in file.counts;
  }

  protected tone(file: GitPanelFile): string {
    if (file.letter === "D") return "deleted";
    if (file.letter === "A" || file.untracked) return "added";
    if (file.letter === "U" && !file.untracked) return "deleted";
    return "neutral";
  }

  protected fileTitle(file: GitPanelFile): string {
    return file.from ? `${file.from} → ${file.path}` : file.path;
  }

  protected openFileMenu(event: Event, file: GitPanelFile): void {
    const point = harnessMenuPoint(event as MouseEvent | KeyboardEvent);
    if (!point) return;
    event.preventDefault();
    event.stopPropagation();
    this.fileMenu.emit({ file, point });
  }

  protected openCommitMenu(event: Event, commit: GitLogEntry): void {
    const point = harnessMenuPoint(event as MouseEvent | KeyboardEvent);
    if (!point) return;
    event.preventDefault();
    event.stopPropagation();
    this.commitMenu.emit({ commit, point });
  }

  protected commitActive(entry: GitLogEntry): boolean {
    return this.commitSelection() === `commit:${entry.hashFull}`;
  }
}
