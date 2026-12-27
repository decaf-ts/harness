/**
 * @module harness-chat/ui/components/context-meter/context-meter.component
 * @description Context-window occupancy ring with a two-line tooltip.
 */
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { DcfTooltipDirective, DcfTranslatePipe, Dynamic, generateRandomValue, mergeTheme } from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { chatContextMeterTheme } from './theme';
import type { IChatContextMeterTheme } from './theme';

/** Occupancy fraction where the ring switches from its normal colour to the warning colour. */
const CONTEXT_WARN = 0.7;
/** Occupancy fraction where the ring switches to the danger colour. */
const CONTEXT_CRITICAL = 0.9;

/** Formats a token count with one-decimal K/M compact units. */
export function formatTokenCount(value: number): string {
  const safe = Number.isFinite(value) && value > 0 ? value : 0;
  if (safe >= 1_000_000) return `${trimDecimal(safe / 1_000_000)}M`;
  if (safe >= 1_000) return `${trimDecimal(safe / 1_000)}K`;
  return `${Math.round(safe)}`;
}

function trimDecimal(value: number): string {
  const fixed = value.toFixed(1);
  return fixed.endsWith('.0') ? fixed.slice(0, -2) : fixed;
}

/** Compact context-window ring for the chat composer toolbar. */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-context-meter',
  standalone: true,
  imports: [CommonModule, DcfTooltipDirective, DcfTranslatePipe],
  templateUrl: './context-meter.component.html',
  styleUrl: './context-meter.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatContextMeterComponent implements IDecafComponent {
  /** Tokens currently used in the session context. */
  readonly used = input(0);
  /** Model context window size in tokens; a value <= 0 renders nothing. */
  readonly window = input(0);
  /** Ring colour below the warning band; unset keeps the brand-primary token. */
  readonly color = input<string>();
  readonly uid = input(`dcf-chat-context-meter-${generateRandomValue()}`);
  readonly locale = model('');
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);
  readonly theme = input<Partial<IChatContextMeterTheme>>();

  protected readonly resolvedTheme = computed<IChatContextMeterTheme>(() =>
    mergeTheme<IChatContextMeterTheme>(chatContextMeterTheme, this.theme())
  );
  /** Clamped occupancy fraction. */
  protected readonly fraction = computed(() => {
    const window = this.window();
    if (!Number.isFinite(window) || window <= 0) return 0;
    const used = Number.isFinite(this.used()) ? this.used() : 0;
    return Math.min(1, Math.max(0, used / window));
  });
  /** Rounded occupancy percent. */
  protected readonly percent = computed(() => Math.round(this.fraction() * 100));
  /** Arc length in percent of the circle; a positive reading keeps an 8% sliver. */
  protected readonly dash = computed(() => {
    const fraction = this.fraction();
    return fraction > 0 ? Math.max(fraction * 100, 8) : 0;
  });
  /** Colour slot of the current occupancy band. */
  protected readonly severityClass = computed(() => {
    const fraction = this.fraction();
    if (fraction >= CONTEXT_CRITICAL) return this.resolvedTheme().critical;
    if (fraction >= CONTEXT_WARN) return this.resolvedTheme().warn;
    return this.resolvedTheme().normal;
  });
  /** Caller colour, applied only below the warning band. */
  protected readonly ringColor = computed(() =>
    this.fraction() < CONTEXT_WARN ? this.color() || null : null
  );
  /** Translation parameters for the aria value text and tooltip. */
  protected readonly textParams = computed(() => ({
    used: formatTokenCount(this.used()),
    window: formatTokenCount(this.window()),
    percent: this.percent(),
  }));
}
