/**
 * @module harness-core/ui/components/artifact-diff
 * @description A text diff, or one hunk of it, drawn inline with the line numbers of both sides.
 */
import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  type TemplateRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  untracked,
} from "@angular/core";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfIconComponent,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslatePipe } from "@ngx-translate/core";
import { DcfHarnessSettingsEmptyComponent } from "../empty/empty.component";
import { artifactDiffTheme, type IArtifactDiffTheme } from "./theme";

/** One numbered line on a side of a text diff. */
export interface GitDiffLine {
  /** One-based line number. */
  readonly number: number;
  /** Line text. */
  readonly text: string;
}

/** One aligned row of a text diff. */
export interface GitDiffRow {
  readonly kind: "equal" | "added" | "removed" | "changed";
  /** Previous-side line, when present. */
  readonly previous?: GitDiffLine;
  /** Current-side line, when present. */
  readonly current?: GitDiffLine;
}

/** What `lineTemplate` draws: one side of one row. */
export interface ArtifactDiffLineContext {
  readonly $implicit: GitDiffLine;
  readonly side: "previous" | "current";
}

/** The line whose `+` action was pressed. */
export interface ArtifactDiffLineAction {
  /** Key of the line in this diff (`<side>:<number>`). */
  readonly key: string;
  readonly side: "previous" | "current";
  readonly line: GitDiffLine;
}

/** Lines of one side marked from the line whose footer is open to the shift-clicked line. */
export interface ArtifactDiffLineRange {
  readonly side: "previous" | "current";
  /** First line of the range on that side. */
  readonly from: number;
  /** Last line of the range on that side. */
  readonly to: number;
}

/** What `lineFooter` draws under the line whose action is active. */
export interface ArtifactDiffLineFooterContext {
  readonly $implicit: GitDiffLine;
  readonly side: "previous" | "current";
  readonly key: string;
  /** Contiguous range on the footer's side; a single line when no second line was chosen. */
  readonly range: ArtifactDiffLineRange;
  /** Closes the footer under this line. */
  readonly close: () => void;
}

interface DiffOperation {
  kind: "equal" | "removed" | "added";
  previous?: GitDiffLine;
  current?: GitDiffLine;
}

const MAX_DP_CELLS = 250_000;

function toLines(text: string | readonly string[]): readonly string[] {
  if (typeof text !== "string") return text;
  return text.length === 0 ? [] : text.split("\n");
}

function buildOperations(previous: readonly string[], current: readonly string[]): DiffOperation[] {
  if (previous.length * current.length > MAX_DP_CELLS) {
    return [
      ...previous.map<DiffOperation>((text, index) => ({
        kind: "removed",
        previous: { number: index + 1, text },
      })),
      ...current.map<DiffOperation>((text, index) => ({
        kind: "added",
        current: { number: index + 1, text },
      })),
    ];
  }
  const rows = previous.length;
  const columns = current.length;
  const table: number[][] = Array.from({ length: rows + 1 }, () => new Array<number>(columns + 1).fill(0));
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = columns - 1; j >= 0; j -= 1) {
      table[i][j] = previous[i] === current[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const operations: DiffOperation[] = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < columns) {
    if (previous[i] === current[j]) {
      operations.push({
        kind: "equal",
        previous: { number: i + 1, text: previous[i] },
        current: { number: j + 1, text: current[j] },
      });
      i += 1;
      j += 1;
      continue;
    }
    if (table[i + 1][j] >= table[i][j + 1]) {
      operations.push({
        kind: "removed",
        previous: { number: i + 1, text: previous[i] },
      });
      i += 1;
    } else {
      operations.push({
        kind: "added",
        current: { number: j + 1, text: current[j] },
      });
      j += 1;
    }
  }
  while (i < rows) {
    operations.push({
      kind: "removed",
      previous: { number: i + 1, text: previous[i] },
    });
    i += 1;
  }
  while (j < columns) {
    operations.push({
      kind: "added",
      current: { number: j + 1, text: current[j] },
    });
    j += 1;
  }
  return operations;
}

/**
 * Computes a line diff between two artifact versions, grouping adjacent
 * removals and additions into `changed` rows.
 *
 * @param previousText - Previous artifact text, or its lines (which tell one empty line from none).
 * @param currentText - Current artifact text, or its lines.
 * @returns Diff rows ready for side-by-side or inline rendering.
 */
export function diffArtifactText(
  previousText: string | readonly string[],
  currentText: string | readonly string[]
): GitDiffRow[] {
  const operations = buildOperations(toLines(previousText), toLines(currentText));
  const rows: GitDiffRow[] = [];
  let index = 0;
  while (index < operations.length) {
    const operation = operations[index];
    if (operation.kind === "equal") {
      rows.push({
        kind: "equal",
        previous: operation.previous,
        current: operation.current,
      });
      index += 1;
      continue;
    }
    const removed: GitDiffLine[] = [];
    const added: GitDiffLine[] = [];
    while (index < operations.length && operations[index].kind !== "equal") {
      if (operations[index].kind === "removed" && operations[index].previous) {
        removed.push(operations[index].previous as GitDiffLine);
      }
      if (operations[index].kind === "added" && operations[index].current) {
        added.push(operations[index].current as GitDiffLine);
      }
      index += 1;
    }
    const length = Math.max(removed.length, added.length);
    for (let offset = 0; offset < length; offset += 1) {
      const previousLine = removed[offset];
      const currentLine = added[offset];
      if (previousLine && currentLine) {
        rows.push({ kind: "changed", previous: previousLine, current: currentLine });
      } else if (previousLine) {
        rows.push({ kind: "removed", previous: previousLine });
      } else if (currentLine) {
        rows.push({ kind: "added", current: currentLine });
      }
    }
  }
  return rows;
}

/**
 * @description Inline text diff with the numbers of both sides (`ngx-decaf-harness-git-artifact-diff`)
 * @summary An LCS diff that falls back to a whole-block replacement for very large inputs.
 * @class DcfHarnessGitArtifactDiffComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-artifact-diff",
  standalone: true,
  imports: [NgTemplateOutlet, TranslatePipe, DcfButtonComponent, DcfHarnessSettingsEmptyComponent, DcfIconComponent],
  templateUrl: "./artifact-diff.component.html",
  styleUrl: "./artifact-diff.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitArtifactDiffComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  /** Optional theme override merged over {@link artifactDiffTheme}. */
  readonly theme = input<Partial<IArtifactDiffTheme>>();
  /** Effective class slots. */
  protected readonly slots = computed<IArtifactDiffTheme>(() =>
    mergeTheme<IArtifactDiffTheme>(artifactDiffTheme, this.theme())
  );

  /** Previous text, or its lines (which tell one empty line from none). */
  readonly previous = input<string | readonly string[]>("");
  /** Current text, or its lines. */
  readonly current = input<string | readonly string[]>("");
  /** Number of the first line of the previous text, for one hunk of a larger file. */
  readonly previousStart = input(1);
  /** Number of the first line of the current text. */
  readonly currentStart = input(1);
  /** Draws the text of a line; without it the plain text is shown. */
  readonly lineTemplate = input<TemplateRef<ArtifactDiffLineContext>>();
  /** Draws a header with the added and removed line counts, and a notice instead of the lines of two equal texts. */
  readonly showHeader = input(false);
  /** Two columns: previous at the left, current at the right, filler rows where one side has none. */
  readonly sideBySide = input(false);
  /** Wraps long lines; off lets the file scroll sideways. */
  readonly wrap = input(true);
  /** Draws a 3 px bar at the left of added and removed lines. */
  readonly gutterBar = input(false);
  /** Accessible name and tooltip of the round `+` shown on the hovered or focused line. */
  readonly lineAction = input<string | undefined>(undefined);
  /** Drawn under the line whose action was pressed; gets the line, its side, its key and `close`. */
  readonly lineFooter = input<TemplateRef<ArtifactDiffLineFooterContext> | undefined>(undefined);
  /** Key (`<side>:<number>`) of the line whose footer is open, or `null`. */
  readonly activeLine = model<string | null>(null);
  /** Key (`<side>:<number>`) of the last line of the range, on the side of `activeLine`; `null` for one line. */
  readonly rangeEnd = model<string | null>(null);
  /** The line action was pressed. */
  readonly lineActionEvent = output<ArtifactDiffLineAction>();

  readonly className = input("");
  readonly uid = input(`dcf-harness-git-artifact-diff-${generateRandomValue()}`);
  readonly locale = model("");
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);
  readonly elementClass = computed(() => `${this.slots().root} ${this.className()}`.trim());

  /** Diff rows of the two texts, numbered from the first line of each. */
  protected readonly rows = computed(() => {
    const rows = diffArtifactText(this.previous(), this.current());
    const previous = this.previousStart() - 1;
    const current = this.currentStart() - 1;
    if (!previous && !current) return rows;
    return rows.map((row) => ({
      ...row,
      ...(row.previous ? { previous: { ...row.previous, number: row.previous.number + previous } } : {}),
      ...(row.current ? { current: { ...row.current, number: row.current.number + current } } : {}),
    }));
  });

  /** Added and removed line counts; a changed row counts on both. */
  protected readonly stats = computed(() => {
    const rows = this.rows();
    return {
      added: rows.filter((row) => row.kind !== "equal" && row.current).length,
      removed: rows.filter((row) => row.kind !== "equal" && row.previous).length,
    };
  });

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
  }

  /** Key of one side of a line in this diff. */
  protected lineKey(side: "previous" | "current", number: number): string {
    return `${side}:${number}`;
  }

  /** Range of the open footer: anchor line to shift-clicked line on the same side. */
  protected readonly range = computed<ArtifactDiffLineRange | null>(() => {
    const active = this.activeLine();
    if (!active) return null;
    const [side, number] = active.split(":");
    if (side !== "previous" && side !== "current") return null;
    const from = Number(number);
    if (!Number.isFinite(from)) return null;
    const end = this.rangeEnd();
    const [endSide, endNumber] = (end ?? active).split(":");
    const to = endSide === side && Number.isFinite(Number(endNumber)) ? Number(endNumber) : from;
    return { side, from: Math.min(from, to), to: Math.max(from, to) };
  });

  /** Whether a line of one side is inside the marked range. */
  protected inRange(side: "previous" | "current", number: number): boolean {
    const range = this.range();
    return !!range && range.side === side && number >= range.from && number <= range.to;
  }

  /**
   * Opens the footer of that line, closes it when it is the open anchor, or extends the open
   * range to that line when Shift is held and the line is on the same side. A shift-click on the
   * other side starts a new single-line selection there.
   */
  protected toggleLine(side: "previous" | "current", line: GitDiffLine, event?: unknown): void {
    const key = this.lineKey(side, line.number);
    const shift = (event as { shiftKey?: boolean } | undefined)?.shiftKey === true;
    const anchor = this.activeLine();
    if (shift && anchor?.startsWith(`${side}:`)) {
      this.rangeEnd.set(key);
      return;
    }
    const next = anchor === key ? null : key;
    this.activeLine.set(next);
    this.rangeEnd.set(null);
    if (next) this.lineActionEvent.emit({ key, side, line });
  }

  /** Shift+Enter or Shift+Space on a focused line action extends the range like a shift-click. */
  protected handleLineKeydown(event: KeyboardEvent, side: "previous" | "current", line: GitDiffLine): void {
    if (!event.shiftKey || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    event.stopPropagation();
    this.toggleLine(side, line, event);
  }

  protected readonly closeFooter = (): void => {
    const key = this.activeLine();
    this.activeLine.set(null);
    this.rangeEnd.set(null);
    if (!key) return;
    const [side, number] = key.split(":");
    const host = this.host.nativeElement.querySelector<HTMLElement>(
      `[data-testid="artifact-diff-action-${side}-${number}"]`
    );
    const button = host?.querySelector<HTMLElement>("button, a") ?? host;
    queueMicrotask(() => button?.focus());
  };

  /** Line kind drawn on one side of a row. */
  protected cellKind(row: GitDiffRow, side: "previous" | "current"): "equal" | "added" | "removed" {
    if (row.kind === "equal") return "equal";
    return side === "previous" ? "removed" : "added";
  }

  /** Classes of an inline line, marked when inside the open comment range. */
  protected lineClass(kind: "equal" | "added" | "removed", side: "previous" | "current", number: number): string {
    const t = this.slots();
    return [
      t.line,
      this.lineAction() ? t.lineColsAction : t.lineCols,
      this.wrap() ? t.lineWrap : t.lineNoWrap,
      this.gutterBar() && kind !== "equal" ? (kind === "added" ? t.barAdded : t.barRemoved) : "",
      t.lineState[kind],
      this.inRange(side, number) ? t.lineRange : "",
    ]
      .filter(Boolean)
      .join(" ");
  }

  /** Classes of one cell of a side-by-side row, marked when inside the open comment range. */
  protected cellClass(kind: "equal" | "added" | "removed", side: "previous" | "current", number: number): string {
    const t = this.slots();
    return [
      t.cell,
      this.lineAction() ? t.cellColsAction : t.cellCols,
      this.wrap() ? t.lineWrap : t.lineNoWrap,
      this.gutterBar() && kind !== "equal" ? (kind === "added" ? t.barAdded : t.barRemoved) : "",
      t.lineState[kind],
      this.inRange(side, number) ? t.lineRange : "",
    ]
      .filter(Boolean)
      .join(" ");
  }

  /** The line of this row whose footer is open. */
  protected footerOf(row: GitDiffRow): { side: "previous" | "current"; line: GitDiffLine; key: string } | null {
    const active = this.activeLine();
    if (!active) return null;
    if (row.previous && this.lineKey("previous", row.previous.number) === active) {
      return { side: "previous", line: row.previous, key: active };
    }
    if (row.current && this.lineKey("current", row.current.number) === active) {
      return { side: "current", line: row.current, key: active };
    }
    return null;
  }
}
