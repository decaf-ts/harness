import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  TemplateRef,
  untracked,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfEmptyStateComponent,
  Dynamic,
  generateRandomValue,
  NgxMediaService,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import type { AgentChatDiffLine, AgentChatDiffRow } from '../../types';
import { DcfChatIconComponent } from '../chat-icon/chat-icon.component';
import { HarnessInnerAriaDirective } from '../../../harness/shell/harness-rail/harness-inner-aria.directive';
import { chatArtifactDiffTheme } from './theme';
import type { IChatArtifactDiffTheme } from './theme';

/** Diff layout mode: side-by-side columns or a single inline column. */
export type ChatArtifactDiffMode = 'side-by-side' | 'inline';

/** What a `lineTemplate` draws: one side of one row. */
export interface ChatArtifactDiffLineContext {
  readonly $implicit: AgentChatDiffLine;
  readonly side: 'previous' | 'current';
}

interface DiffOperation {
  kind: 'equal' | 'removed' | 'added';
  previous?: AgentChatDiffLine;
  current?: AgentChatDiffLine;
}

const MAX_DP_CELLS = 250_000;

function toLines(text: string | readonly string[]): readonly string[] {
  if (typeof text !== 'string') return text;
  return text.length === 0 ? [] : text.split('\n');
}

function buildOperations(previous: readonly string[], current: readonly string[]): DiffOperation[] {
  if (previous.length * current.length > MAX_DP_CELLS) {
    return [
      ...previous.map<DiffOperation>((text, index) => ({
        kind: 'removed',
        previous: { number: index + 1, text },
      })),
      ...current.map<DiffOperation>((text, index) => ({
        kind: 'added',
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
        kind: 'equal',
        previous: { number: i + 1, text: previous[i] },
        current: { number: j + 1, text: current[j] },
      });
      i += 1;
      j += 1;
      continue;
    }
    if (table[i + 1][j] >= table[i][j + 1]) {
      operations.push({
        kind: 'removed',
        previous: { number: i + 1, text: previous[i] },
      });
      i += 1;
    } else {
      operations.push({
        kind: 'added',
        current: { number: j + 1, text: current[j] },
      });
      j += 1;
    }
  }
  while (i < rows) {
    operations.push({
      kind: 'removed',
      previous: { number: i + 1, text: previous[i] },
    });
    i += 1;
  }
  while (j < columns) {
    operations.push({
      kind: 'added',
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
export function diffAgentChatArtifactText(
  previousText: string | readonly string[],
  currentText: string | readonly string[]
): AgentChatDiffRow[] {
  const operations = buildOperations(toLines(previousText), toLines(currentText));
  const rows: AgentChatDiffRow[] = [];
  let index = 0;
  while (index < operations.length) {
    const operation = operations[index];
    if (operation.kind === 'equal') {
      rows.push({
        kind: 'equal',
        previous: operation.previous,
        current: operation.current,
      });
      index += 1;
      continue;
    }
    const removed: AgentChatDiffLine[] = [];
    const added: AgentChatDiffLine[] = [];
    while (index < operations.length && operations[index].kind !== 'equal') {
      if (operations[index].kind === 'removed' && operations[index].previous) {
        removed.push(operations[index].previous as AgentChatDiffLine);
      }
      if (operations[index].kind === 'added' && operations[index].current) {
        added.push(operations[index].current as AgentChatDiffLine);
      }
      index += 1;
    }
    const length = Math.max(removed.length, added.length);
    for (let offset = 0; offset < length; offset += 1) {
      const previousLine = removed[offset];
      const currentLine = added[offset];
      if (previousLine && currentLine) {
        rows.push({ kind: 'changed', previous: previousLine, current: currentLine });
      } else if (previousLine) {
        rows.push({ kind: 'removed', previous: previousLine });
      } else if (currentLine) {
        rows.push({ kind: 'added', current: currentLine });
      }
    }
  }
  return rows;
}

/**
 * Reports whether a diff contains any non-equal row.
 *
 * @param rows - Diff rows produced by `diffAgentChatArtifactText`.
 * @returns `true` when at least one line was added, removed, or changed.
 */
export function hasAgentChatArtifactChanges(rows: AgentChatDiffRow[]): boolean {
  return rows.some((row) => row.kind !== 'equal');
}

/** Text diff viewer for artifact versions, supporting side-by-side and inline modes with line statistics and an LCS-based diff (falling back to whole-block replace for very large inputs). */
@Dynamic()
@Component({
  selector: 'ngx-decaf-chat-artifact-diff',
  templateUrl: './chat-artifact-diff.component.html',
  styleUrl: './chat-artifact-diff.component.scss',
  imports: [CommonModule, DcfButtonComponent, DcfEmptyStateComponent, TranslatePipe, DcfChatIconComponent, HarnessInnerAriaDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class DcfChatArtifactDiffComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  /** Previous artifact text, or its lines. */
  readonly previous = input<string | readonly string[]>('');
  /** Current artifact text, or its lines. */
  readonly current = input<string | readonly string[]>('');
  /** Controlled diff mode. */
  readonly mode = input<ChatArtifactDiffMode | null>(null);
  /** Whether the mode toggle is rendered. */
  readonly showToggle = input<boolean>(true);
  /** Number of the first line of the previous text, for one hunk of a larger file. */
  readonly previousStart = input(1);
  /** Number of the first line of the current text. */
  readonly currentStart = input(1);
  /** Whether the header with the caption, the statistics and the toggle is rendered. */
  readonly showHeader = input(true);
  /**
   * Draws the text of a line in inline mode. With it the rows show both line numbers, and equal
   * texts render their lines instead of the "no changes" state.
   */
  readonly lineTemplate = input<TemplateRef<ChatArtifactDiffLineContext> | null>(null);

  readonly className = input('');
  readonly uid = input(`dcf-chat-artifact-diff-${generateRandomValue()}`);
  readonly locale = model('');
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);
  readonly theme: IChatArtifactDiffTheme = chatArtifactDiffTheme;
  readonly elementClass = computed(() => `${chatArtifactDiffTheme.root} ${this.className()}`.trim());

  /** Emits the selected diff mode. */
  readonly modeChange = output<ChatArtifactDiffMode>();

  /** Uncontrolled diff mode. */
  readonly internalMode = signal<ChatArtifactDiffMode | null>(null);
  /** Effective diff mode. */
  readonly activeMode = computed<ChatArtifactDiffMode>(() => this.mode() ?? this.internalMode() ?? 'side-by-side');

  /** Diff rows computed from the two texts. */
  readonly rows = computed(() => {
    const rows = diffAgentChatArtifactText(this.previous(), this.current());
    const previous = this.previousStart() - 1;
    const current = this.currentStart() - 1;
    if (!previous && !current) return rows;
    return rows.map((row) => ({
      ...row,
      ...(row.previous ? { previous: { ...row.previous, number: row.previous.number + previous } } : {}),
      ...(row.current ? { current: { ...row.current, number: row.current.number + current } } : {}),
    }));
  });

  /** Whether the texts differ. */
  readonly changed = computed(() => hasAgentChatArtifactChanges(this.rows()));

  /** Added and removed line counts. */
  readonly stats = computed(() => {
    let added = 0;
    let removed = 0;
    for (const row of this.rows()) {
      if (row.kind === 'added') added += 1;
      else if (row.kind === 'removed') removed += 1;
      else if (row.kind === 'changed') {
        added += 1;
        removed += 1;
      }
    }
    return { added, removed };
  });

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
  }

  /** Sets the diff mode and emits the change. */
  setMode(mode: ChatArtifactDiffMode): void {
    this.internalMode.set(mode);
    this.modeChange.emit(mode);
  }
}
