/**
 * @module harness-git/ui/components/file-list
 * @description The file list column of the Changes panel, with the Commits section below it.
 */
import {
  afterEveryRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  output,
  signal,
  untracked,
  viewChild,
  type OnDestroy,
} from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { DcfButtonComponent, DcfIconComponent, Dynamic } from "@decaf-ts/for-angular";
import type { IHarnessMenuPoint } from "@decaf-ts/harness-core/ui";
import { harnessMenuPoint } from "@decaf-ts/harness-core/ui";
import type { GitLogEntry } from "../../../shared/index";
import { numericCounts, type GitPanelFile } from "../../helpers/git-panel";
import { gitAge } from "../../helpers/time";
import { VirtualRowObserver, windowRange } from "../../helpers/virtual-list";
import { harnessGitFileListTheme, type IHarnessGitFileListTheme } from "./theme";

const FILE_ROW_HEIGHT = 28;
const COMMIT_ROW_HEIGHT = 40;
const FALLBACK_VIEWPORT = 1200;
const OVERSCAN = 160;
/** Distance from the bottom of the Commits scroll that asks for the next page (px). */
const LOAD_MORE_THRESHOLD = 80;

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
 * @summary Lists the files of the filter (flat or grouped by folder) and the Commits section,
 * drawing only the rows around each scroll viewport; emits the picked file or commit and the menu asked.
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
export class DcfHarnessGitFileListComponent implements OnDestroy {
  /** Class slots. */
  readonly theme: IHarnessGitFileListTheme = harnessGitFileListTheme;
  readonly files = input<readonly GitPanelFile[]>([]);
  readonly activePath = input<string | undefined>(undefined);
  readonly tree = input(false);
  readonly commits = input<readonly GitLogEntry[]>([]);
  readonly commitCount = input(0);
  readonly hasMoreCommits = input(false);
  readonly loadingMore = input(false);
  /** Text of a failed Load more; draws the error row and the Retry button. */
  readonly commitsError = input<string | undefined>(undefined);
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
  protected readonly filesScrollTop = signal(0);
  private readonly filesViewport = signal(0);
  private readonly rowHeights = signal<ReadonlyMap<string, number>>(new Map());
  protected readonly commitsScrollTop = signal(0);
  private readonly commitsViewport = signal(0);
  private readonly commitHeights = signal<ReadonlyMap<string, number>>(new Map());
  private readonly filesSection = viewChild<ElementRef<HTMLElement>>("filesSection");
  private readonly commitsSection = viewChild<ElementRef<HTMLElement>>("commitsSection");
  private readonly filesObserver = new VirtualRowObserver({
    height: (key, height) => {
      const current = this.rowHeights();
      if (current.get(key) === height) return;
      this.rowHeights.set(new Map(current).set(key, height));
    },
    viewport: (height) => {
      if (height && height !== this.filesViewport()) this.filesViewport.set(height);
    },
  });
  private loadRequested = false;
  private lastCommitFill = "";
  private readonly commitsObserver = new VirtualRowObserver({
    height: (key, height) => {
      const current = this.commitHeights();
      if (current.get(key) === height) return;
      this.commitHeights.set(new Map(current).set(key, height));
    },
    viewport: (height) => {
      if (height && height !== this.commitsViewport()) this.commitsViewport.set(height);
    },
  });

  constructor() {
    afterEveryRender(() => {
      this.filesObserver.sync(this.filesSection()?.nativeElement);
      this.commitsObserver.sync(this.commitsSection()?.nativeElement);
      this.checkCommitsFill();
    });
    effect(() => {
      if (!this.loadingMore()) untracked(() => (this.loadRequested = false));
    });
  }

  ngOnDestroy(): void {
    this.filesObserver.disconnect();
    this.commitsObserver.disconnect();
  }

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

  protected readonly filesWindow = computed(() =>
    windowRange(
      this.rows().map((row) => row.key),
      this.rowHeights(),
      FILE_ROW_HEIGHT,
      this.filesScrollTop(),
      this.filesViewport() || FALLBACK_VIEWPORT,
      OVERSCAN
    )
  );
  protected readonly visibleRows = computed(() => {
    const window = this.filesWindow();
    return this.rows().slice(window.start, window.end);
  });
  protected readonly commitsWindow = computed(() =>
    windowRange(
      this.commitRows().map((row) => `commit:${row.entry.hashFull}`),
      this.commitHeights(),
      COMMIT_ROW_HEIGHT,
      this.commitsScrollTop(),
      this.commitsViewport() || FALLBACK_VIEWPORT,
      OVERSCAN
    )
  );
  protected readonly visibleCommits = computed(() => {
    const window = this.commitsWindow();
    return this.commitRows().slice(window.start, window.end);
  });

  protected onFilesScroll(event: Event): void {
    const target = event.target as HTMLElement;
    this.filesScrollTop.set(target.scrollTop);
    if (target.clientHeight) this.filesViewport.set(target.clientHeight);
  }

  protected onCommitsScroll(event: Event): void {
    const target = event.target as HTMLElement;
    this.commitsScrollTop.set(target.scrollTop);
    if (target.clientHeight) this.commitsViewport.set(target.clientHeight);
    if (target.scrollTop + target.clientHeight >= target.scrollHeight - LOAD_MORE_THRESHOLD) {
      this.requestLoadMore();
    }
  }

  /** Asks again after a failed page. */
  protected retry(): void {
    if (this.loadingMore()) return;
    this.loadRequested = true;
    this.loadMore.emit();
  }

  private requestLoadMore(): void {
    if (this.loadRequested || !this.hasMoreCommits() || this.loadingMore() || this.commitsError()) return;
    this.loadRequested = true;
    this.loadMore.emit();
  }

  /** Keeps loading while the commits do not fill their scroll; once per commits change, no loop. */
  private checkCommitsFill(): void {
    const commits = this.commits();
    const key = `${commits.length}:${commits[0]?.hashFull ?? ""}:${commits[commits.length - 1]?.hashFull ?? ""}`;
    if (!this.commitsOpen() || !commits.length || key === this.lastCommitFill) return;
    if (!this.hasMoreCommits() || this.loadingMore() || this.commitsError()) return;
    const section = this.commitsSection()?.nativeElement;
    if (!section || section.clientHeight === 0) return;
    this.lastCommitFill = key;
    if (section.scrollHeight <= section.clientHeight + 1) this.requestLoadMore();
  }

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
