/**
 * @module harness-git/ui/components/graph
 * @description The Git Graph table: columns Graph, Description, Date, Author and Commit.
 */
import {
  afterEveryRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
} from "@angular/core";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { DcfButtonComponent, DcfIconComponent, DcfSelectComponent, Dynamic, DcfTooltipDirective } from "@decaf-ts/for-angular";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui";
import type { IHarnessMenuPoint, IHarnessMenuItem } from "@decaf-ts/harness-core/ui";
import { harnessMenuPoint } from "@decaf-ts/harness-core/ui";
import type { GitBranchRow, GitGraphEntry } from "../../../shared/index";
import { edgePath, layoutGraph } from "../../helpers/graph-layout";
import { harnessGitGraphTheme, type IHarnessGitGraphTheme } from "./theme";

const ROW_HEIGHT = 36;
/** Distance from the bottom of the scroll container that asks for the next page (px). */
const LOAD_MORE_THRESHOLD = 80;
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
 * While `hasMore` holds it asks for the next page through `more` when the scroll container of the
 * dialog (its own or an ancestor's, such as the modal body) reaches the bottom, when the first page
 * does not fill the viewport, or when Retry is pressed after a failed load. One request at a time.
 * @class DcfHarnessGitGraphComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-graph",
  standalone: true,
  imports: [TranslatePipe, DcfButtonComponent, DcfIconComponent, DcfSelectComponent, DcfHarnessMenuComponent, DcfTooltipDirective],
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
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  /** A page was asked and the parent has not finished it yet. */
  private readonly requested = signal(false);
  /** Entries length when the last page was asked; a page that adds nothing stops the bottom retry. */
  private requestedLength = 0;
  /** The scroller reached the bottom while a page was still loading. */
  private pendingBottom = false;
  private lastFillLength = -1;
  private readonly listened = new Set<EventTarget>();
  private readonly onScroll = (event: Event): void => this.handleScroll(event);

  constructor() {
    effect(() => {
      if (this.loadingMore() || this.loading()) return;
      untracked(() => {
        this.requested.set(false);
        if (this.pendingBottom && this.entries().length > this.requestedLength) {
          this.pendingBottom = false;
          this.requestMore();
        }
      });
    });
    afterEveryRender(() => {
      this.listenScroll();
      this.checkFill();
    });
    this.destroyRef.onDestroy(() => this.releaseScroll());
  }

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

  /** Asks again after a failed page; the parent clears its error when the request starts. */
  protected retry(): void {
    if (this.loading() || this.loadingMore()) return;
    this.requested.set(true);
    this.more.emit();
  }

  /** Listens on the table wrap and every ancestor (the modal body scrolls in both dialogs). */
  private listenScroll(): void {
    let current: HTMLElement | null = this.tableWrap();
    const stop = this.element.nativeElement.ownerDocument.documentElement;
    while (current) {
      if (!this.listened.has(current)) {
        current.addEventListener("scroll", this.onScroll);
        this.listened.add(current);
      }
      if (current === stop) break;
      current = current.parentElement;
    }
  }

  private releaseScroll(): void {
    for (const target of this.listened) target.removeEventListener("scroll", this.onScroll);
    this.listened.clear();
  }

  private handleScroll(event: Event): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const host = this.element.nativeElement;
    if (target !== host && !host.contains(target) && !target.contains(host)) return;
    if (target.scrollTop + target.clientHeight < target.scrollHeight - LOAD_MORE_THRESHOLD) return;
    if (this.loading() || this.loadingMore()) {
      this.pendingBottom = true;
      return;
    }
    this.requestMore();
  }

  /**
   * Keeps loading while the entries do not fill the scroll container. Runs once per entries change
   * so a backend that cannot grow the list (or an error) never loops.
   */
  private checkFill(): void {
    const entries = this.entries();
    if (!entries.length || entries.length === this.lastFillLength) return;
    if (!this.hasMore() || this.maxReached() || this.loading() || this.loadingMore() || this.error()) return;
    const scroller = this.scrollContainer();
    this.lastFillLength = entries.length;
    if (scroller) return;
    if (this.scrollerVisible()) this.requestMore();
  }

  private requestMore(): void {
    if (this.requested()) return;
    if (!this.hasMore() || this.maxReached() || this.loading() || this.loadingMore() || this.error()) return;
    this.requested.set(true);
    this.requestedLength = this.entries().length;
    this.pendingBottom = false;
    this.more.emit();
  }

  /** Nearest ancestor (the table wrap included) that is scrollable and actually overflows. */
  private scrollContainer(): HTMLElement | null {
    let current = this.tableWrap();
    const view = this.element.nativeElement.ownerDocument.defaultView;
    while (current) {
      const style = view?.getComputedStyle(current);
      const overflow = style?.overflowY;
      if ((overflow === "auto" || overflow === "scroll") && current.clientHeight > 0) {
        if (current.scrollHeight > current.clientHeight + 1) return current;
      }
      current = current.parentElement;
    }
    return null;
  }

  /** Whether a real layout is available (jsdom reports zero heights): only then auto-fill. */
  private scrollerVisible(): boolean {
    const wrap = this.tableWrap();
    if (!wrap || wrap.clientHeight === 0) return false;
    return !this.scrollContainer();
  }

  private tableWrap(): HTMLElement | null {
    return this.element.nativeElement.querySelector<HTMLElement>('[data-testid="git-graph-scroll"]');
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
