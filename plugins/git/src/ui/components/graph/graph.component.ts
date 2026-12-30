/**
 * @module harness-git/ui/components/graph
 * @description The Git Graph table: columns Graph, Description, Date, Author and Commit.
 */
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from "@angular/core";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { DcfButtonComponent, DcfIconComponent, DcfSelectComponent, Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui";
import type { IHarnessMenuPoint, IHarnessMenuItem } from "@decaf-ts/harness-core/ui";
import { harnessMenuPoint } from "@decaf-ts/harness-core/ui";
import type { GitBranchRow, GitGraphEntry } from "../../../shared/index";
import { edgePath, layoutGraph } from "../../helpers/graph-layout";
import { harnessGitGraphTheme, type IHarnessGitGraphTheme } from "./theme";

const ROW_HEIGHT = 36;
const laneX = (lane: number): number => 10 + lane * 12;

function two(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** Date of a commit as `MM/DD, hh:mm`, by locale. */
export function graphDate(seconds: number, locale?: string): string {
  const date = new Date(seconds * 1000);
  if (locale && locale !== "en" && locale !== "en-US") {
    return date.toLocaleString(locale, { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  }
  return `${two(date.getMonth() + 1)}/${two(date.getDate())}, ${two(date.getHours())}:${two(date.getMinutes())}`;
}

type Menu = { readonly entry: GitGraphEntry; readonly point: IHarnessMenuPoint };

/**
 * @description Git Graph table (`ngx-decaf-harness-git-graph`)
 * @summary Draws the lanes, refs, subject, date, author and hash of each commit; a pressed row
 * shows its details. With `actions` the row menu offers View diff, the copies, Revert and Cherry-pick.
 * @class DcfHarnessGitGraphComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-graph",
  standalone: true,
  imports: [TranslatePipe, DcfButtonComponent, DcfIconComponent, DcfSelectComponent, DcfHarnessMenuComponent],
  templateUrl: "./graph.component.html",
  styleUrl: "./graph.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitGraphComponent {
  /** Class slots. */
  readonly theme: IHarnessGitGraphTheme = harnessGitGraphTheme;
  protected readonly translate = inject(TranslateService);
  protected readonly graphDate = graphDate;

  readonly entries = input<readonly GitGraphEntry[]>([]);
  readonly currentBranch = input<string | undefined>(undefined);
  /** Show the branch filter and the refresh action. */
  readonly toolbar = input(false);
  /** Offer the row menu (View diff, copies, Revert, Cherry-pick). */
  readonly actions = input(false);
  readonly branches = input<readonly GitBranchRow[]>([]);
  readonly branch = input("");
  readonly loading = input(false);
  readonly loadingMore = input(false);
  readonly error = input<string | null | undefined>(undefined);
  readonly hasMore = input(false);
  readonly maxReached = input(false);

  readonly accepted = output<void>();
  readonly pick = output<GitGraphEntry>();
  readonly viewDiff = output<GitGraphEntry>();
  readonly revert = output<GitGraphEntry>();
  readonly cherryPick = output<GitGraphEntry>();
  readonly filter = output<string>();
  readonly refresh = output<void>();
  readonly more = output<void>();

  protected readonly expanded = signal<string | null>(null);
  protected readonly menu = signal<Menu | null>(null);
  private lastMenu: Menu | null = null;
  protected readonly rowHeight = ROW_HEIGHT;

  protected readonly branchOptions = computed(() => [
    { value: "", text: this.translate.instant("harness.git.graph.allBranches") as string },
    ...this.branches().map((row) => ({ value: row.name, text: row.name })),
  ]);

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
        head,
        refs,
        date: graphDate(entry.authorTime, this.translate.currentLang),
        x: laneX(row.lane),
        color: row.colorIndex % harnessGitGraphTheme.rail.length,
        width: Math.max(28, laneX(row.laneCount) + 2),
        edges: row.segments.map((edge) => ({
          d: edgePath(edge, laneX, ROW_HEIGHT),
          color: edge.colorIndex % harnessGitGraphTheme.rail.length,
        })),
      };
    });
  });

  protected readonly width = computed(() => Math.max(28, ...this.rows().map((row) => row.width)));
  protected readonly details = computed(() => this.entries().find((entry) => entry.hashFull === this.expanded()) ?? null);

  protected readonly menuItems = computed<IHarnessMenuItem[]>(() => {
    const open = this.menu();
    if (!open) return [];
    return [
      { id: "view-diff", label: "harness.git.menu.viewDiff" },
      { id: "copy-short-hash", label: "harness.git.menu.copyShortHash" },
      { id: "copy-full-hash", label: "harness.git.copyFullHash" },
      { id: "copy-subject", label: "harness.git.menu.copySubject" },
      { id: "revert", label: "harness.git.revert.title", danger: true, separatorBefore: true },
      { id: "cherry-pick", label: "harness.git.cherryPick.title", danger: true },
    ];
  });

  protected pickRow(entry: GitGraphEntry): void {
    this.expanded.update((current) => (current === entry.hashFull ? null : entry.hashFull));
    this.pick.emit(entry);
  }

  protected rowKeydown(event: KeyboardEvent, entry: GitGraphEntry): void {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.pickRow(entry);
      return;
    }
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
      this.openMenu(event, entry);
    }
  }

  protected openMenu(event: Event, entry: GitGraphEntry): void {
    if (!this.actions()) return;
    const point = harnessMenuPoint(event as MouseEvent | KeyboardEvent);
    if (!point) return;
    event.preventDefault();
    event.stopPropagation();
    this.lastMenu = { entry, point };
    this.menu.set(this.lastMenu);
  }

  protected handleMenu(item: IHarnessMenuItem): void {
    const open = this.menu() ?? this.lastMenu;
    this.lastMenu = null;
    this.menu.set(null);
    if (!open) return;
    const entry = open.entry;
    switch (item.id) {
      case "view-diff":
        this.viewDiff.emit(entry);
        break;
      case "copy-short-hash":
        this.copy(entry.hash);
        break;
      case "copy-full-hash":
        this.copy(entry.hashFull);
        break;
      case "copy-subject":
        this.copy(entry.subject);
        break;
      case "revert":
        this.revert.emit(entry);
        break;
      case "cherry-pick":
        this.cherryPick.emit(entry);
        break;
    }
  }

  protected copy(text: string): void {
    void globalThis.navigator?.clipboard?.writeText(text);
  }

  protected copyDetails(): void {
    const entry = this.details();
    if (entry) this.copy(entry.hashFull);
  }

  protected handleFilter(event: unknown): void {
    const source = event as { value?: unknown; detail?: { value?: unknown } } | string | null;
    const value =
      typeof source === "string"
        ? source
        : String((source as { value?: unknown; detail?: { value?: unknown } } | null)?.value ?? (source as { detail?: { value?: unknown } } | null)?.detail?.value ?? "");
    this.filter.emit(value);
  }
}
