import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  AngularEngineKeys,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCardComponent,
  DcfEmptyStateComponent,
  DcfIconComponent,
  Dynamic,
  NgxMediaService,
  mergeTheme,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { formatTurnDuration } from '@decaf-ts/harness/shared';
import type { TurnPanelEntry } from '@decaf-ts/harness/shared';
import { DcfChatIconComponent } from '../chat-icon/chat-icon.component';
import { HarnessInnerAriaDirective } from '../../../harness/shell/harness-rail/harness-inner-aria.directive';
import type { AgentChatRoundtripTelemetry } from '../../types';
import { chatTelemetryTheme } from './theme';
import type { IChatTelemetryTheme } from './theme';

let chatTelemetrySequence = 0;

/**
 * Turn view rendered by the `turn` variant of the telemetry component.
 * @interface ChatTelemetryTurn
 */
export interface ChatTelemetryTurn {
  /** Turn lifecycle status. */
  status: 'live' | 'completed' | 'stopped' | 'failed';
  /** Turn start timestamp in epoch milliseconds. */
  startedAt: number;
  /** Settled duration in milliseconds when the turn ended. */
  durationMs?: number;
  /** Folded turn panel entries in log order. */
  entries: TurnPanelEntry[];
  /** Provider error message of a failed turn, when recorded. */
  error?: string;
}

/**
 * Collapsible telemetry strip for per-roundtrip duration, token counts, function/trace ids and
 * runtime context, plus the `turn` variant for the turn timer header, injected
 * context group and expandable Input, Thinking, Usage and Request bodies. A turn with no panel
 * entries renders only the timer label without a chevron or expanded-state trigger.
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-chat-telemetry',
  standalone: true,
  imports: [
    CommonModule,
    DcfChatIconComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCardComponent,
    DcfEmptyStateComponent,
    DcfIconComponent,
    TranslatePipe,
    HarnessInnerAriaDirective,
  ],
  templateUrl: './chat-telemetry.component.html',
  styleUrl: './chat-telemetry.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfChatTelemetryComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly translate = inject(TranslateService, { optional: true });
  /** Optional theme override merged over {@link chatTelemetryTheme}. */
  readonly theme = input<Partial<IChatTelemetryTheme>>();
  /** Effective theme map: component default merged with the `theme` override. */
  readonly resolvedTheme = computed<IChatTelemetryTheme>(() =>
    mergeTheme<IChatTelemetryTheme>(chatTelemetryTheme, this.theme())
  );
  /** Rendering variant: the default strip or the per-turn timer and panel. */
  readonly variant = input<'strip' | 'turn'>('strip');
  /** Turn data for the `turn` variant, or `null` when no turn is projected. */
  readonly turn = input<ChatTelemetryTurn | null>(null);
  /** Roundtrip telemetry rows. */
  readonly roundtrips = input<AgentChatRoundtripTelemetry[]>([]);
  /** Controlled expanded state. */
  readonly open = input<boolean>(false);
  /** Optional title override. */
  readonly title = input<string | null>(null);

  /** Emits every expanded/collapsed transition. */
  // Public event name is already in use.
  readonly toggle = output<boolean>();
  /** Emits when the user activates Retry on a failed turn. */
  readonly retryEvent = output<void>();
  readonly className = input('');
  readonly uid = input('');
  readonly locale = model('');
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);

  /** Stable id linking the trigger to the collapsible content. */
  readonly contentId = computed(() => `${this.uid() || `dcf-chat-telemetry-${chatTelemetrySequence}`}--details`);
  /** Effective expanded state, initialized from `open`. */
  readonly expanded = linkedSignal(() => this.open());
  /** Whether any roundtrips are available. */
  readonly hasRows = computed(() => this.roundtrips().length > 0);
  readonly elementClass = computed(() => `${this.resolvedTheme().root} ${this.className()}`.trim());
  /** Root classes of the `turn` variant. */
  readonly turnRootClass = computed(() =>
    `${this.resolvedTheme().turnRoot} ${this.className()}`.trim()
  );

  /** Whether the turn panel is expanded. */
  readonly panelOpen = signal(false);
  /** Whether the injected-context group is expanded. */
  readonly contextOpen = signal(true);
  /** Keys of injection rows whose body is expanded. */
  private readonly expandedRows = signal<ReadonlySet<string>>(new Set<string>());
  /** Last tick instant used for the live timer label. */
  private readonly now = signal(Date.now());
  /** Injected rows of the current turn in log order. */
  readonly injections = computed<TurnPanelEntry[]>(() =>
    (this.turn()?.entries ?? []).filter(
      (entry) =>
        entry.kind === 'context' || entry.kind === 'skills' || entry.kind === 'system'
    )
  );
  /** Non-tool, non-context turn rows in log order (Input, Thinking, Usage, Request). */
  readonly entryRows = computed<TurnPanelEntry[]>(() =>
    (this.turn()?.entries ?? []).filter(
      (entry) =>
        entry.kind !== 'context' &&
        entry.kind !== 'skills' &&
        entry.kind !== 'system' &&
        entry.kind !== 'tool'
    )
  );
  /** Whether the turn has any panel entries to expand. */
  readonly hasEntries = computed<boolean>(
    () => this.injections().length > 0 || this.entryRows().length > 0
  );
  /** Timer header label: live seconds or the settled duration/label. */
  readonly turnLabel = computed<string>(() => {
    const turn = this.turn();
    if (!turn) return '';
    switch (turn.status) {
      case 'live': {
        const seconds = Math.max(1, Math.floor((this.now() - turn.startedAt) / 1000));
        return this.translateText('component.agent.chat_telemetry.turn.working', { seconds });
      }
      case 'completed': {
        const duration = turn.durationMs ?? Math.max(1000, this.now() - turn.startedAt);
        return this.translateText('component.agent.chat_telemetry.turn.completed', {
          duration: formatTurnDuration(duration),
        });
      }
      case 'stopped':
        return this.translateText('component.agent.chat_telemetry.turn.stopped');
      case 'failed':
        return this.translateText('component.agent.chat_telemetry.turn.failed');
    }
  });
  /** Live-region announcement: once at start, once at the settled status. */
  readonly announcement = computed<string>(() => {
    const status = this.turn()?.status;
    if (!status) return '';
    const key =
      status === 'live'
        ? 'announce_working'
        : status === 'completed'
          ? 'announce_completed'
          : status === 'stopped'
            ? 'announce_stopped'
            : 'announce_failed';
    return this.translateText(`component.agent.chat_telemetry.turn.${key}`);
  });
  /** Failed-turn error text, falling back to the translated unknown message. */
  readonly errorText = computed<string>(() => {
    const error = this.turn()?.error;
    if (typeof error === 'string' && error.trim().length > 0) {
      return error.startsWith('harness.') ? this.translateText(error) : error;
    }
    return this.translateText('harness.workspace.turn.error_unknown');
  });

  constructor() {
    chatTelemetrySequence++;
    effect(() => {
      const isDark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark));
    });
    effect((onCleanup) => {
      const live = this.variant() === 'turn' && this.turn()?.status === 'live';
      if (!live) return;
      this.now.set(Date.now());
      const handle = setInterval(() => this.now.set(Date.now()), 1000);
      onCleanup(() => clearInterval(handle));
    });
  }

  /** Sets the expanded state and emits the change. */
  setExpanded(expanded: boolean): void {
    this.expanded.set(expanded);
    this.toggle.emit(expanded);
  }

  /** Toggles the expanded state from the header trigger. */
  handleToggle(): void {
    this.setExpanded(!this.expanded());
  }

  /** Toggles the turn panel; opening it expands the injected-context group with bodies collapsed. */
  handleTogglePanel(): void {
    if (!this.hasEntries()) return;
    const next = !this.panelOpen();
    this.panelOpen.set(next);
    if (next) {
      this.contextOpen.set(true);
      this.expandedRows.set(new Set<string>());
    }
  }

  /** Toggles the injected-context group. */
  handleToggleContext(): void {
    this.contextOpen.update((value) => !value);
  }

  /** Stable row key for one injection entry. */
  rowKey(entry: TurnPanelEntry, index: number): string {
    return `${entry.seq}:${index}:${entry.kind}`;
  }

  /** Whether an injection row body is expanded. */
  isRowOpen(key: string): boolean {
    return this.expandedRows().has(key);
  }

  /** Toggles one injection row body. */
  handleToggleRow(key: string): void {
    this.expandedRows.update((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  /** Per-render id of a turn panel control derived from the component uid. */
  rowId(index: number, suffix: string): string {
    return `${this.contentId()}-${suffix}-${index}`;
  }

  /** Row label: translated injection prefix followed by the producer title. */
  rowLabel(entry: TurnPanelEntry): string {
    return `${this.translateText('component.agent.chat_telemetry.turn.injected_context')} · ${entry.title}`;
  }

  /** Row label for a non-context entry: translated entry kind, falling back to its title. */
  entryLabel(entry: TurnPanelEntry): string {
    const key = `component.agent.chat_telemetry.turn.entry.${entry.kind}`;
    const translated = this.translateText(key);
    return translated !== key ? translated : entry.title;
  }

  /** Expanded body text of a non-context entry: its text, or its stringified data. */
  entryBody(entry: TurnPanelEntry): string {
    if (typeof entry.text === 'string') return entry.text;
    if (entry.data === undefined) return '';
    return this.contextText(entry.data);
  }

  /** Expanded body header: producer title followed by the translated loaded label. */
  loadedLabel(entry: TurnPanelEntry): string {
    return `${entry.title} · ${this.translateText('component.agent.chat_telemetry.turn.loaded')}`;
  }

  /** Emits the retry request for a failed turn. */
  handleRetry(): void {
    this.retryEvent.emit();
  }

  /** Formatted duration for a roundtrip, or `null` when unknown. */
  durationOf(row: AgentChatRoundtripTelemetry): {
    value: string;
    unitKey: string;
    unitFallback: string;
  } | null {
    if (typeof row.durationMs === 'number') {
      return formatDuration(row.durationMs);
    }
    if (!row.startedAt || !row.finishedAt) return null;
    const started = Date.parse(row.startedAt);
    const finished = Date.parse(row.finishedAt);
    if (Number.isNaN(started) || Number.isNaN(finished)) return null;
    return formatDuration(Math.max(0, finished - started));
  }

  /** Whether a roundtrip exposes any metadata worth expanding. */
  hasMetadata(row: AgentChatRoundtripTelemetry): boolean {
    return (
      !!row.functionId ||
      !!row.traceId ||
      row.runtimeContext !== undefined ||
      row.promptTokens !== undefined ||
      row.completionTokens !== undefined ||
      row.totalTokens !== undefined
    );
  }

  /** Serializes runtime context for display. */
  contextText(value: unknown): string {
    if (typeof value === 'string') return value;
    try {
      return JSON.stringify(value, null, 2) ?? String(value);
    } catch {
      return String(value);
    }
  }

  /** Resolves a telemetry status tone with a neutral fallback for future statuses. */
  handleStatusTone(status: string): string {
    const tones = this.resolvedTheme().statusTone;
    return tones[status as keyof typeof chatTelemetryTheme.statusTone] ?? tones.queued;
  }

  /** Translates a key with optional params, falling back to the key when translations are absent. */
  private translateText(key: string, params?: Record<string, unknown>): string {
    const translated = this.translate?.instant(key, params);
    return typeof translated === 'string' && translated !== key ? translated : key;
  }
}

function formatDuration(durationMs: number): {
  value: string;
  unitKey: string;
  unitFallback: string;
} {
  if (durationMs < 1000) {
    return {
      value: `${Math.round(durationMs)}`,
      unitKey: 'component.agent.chat_telemetry.milliseconds_short',
      unitFallback: 'ms',
    };
  }
  return {
    value: `${(durationMs / 1000).toFixed(1)}`,
    unitKey: 'component.agent.chat_telemetry.seconds_short',
    unitFallback: 's',
  };
}
