import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from "@angular/core";
import { DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import type {
  HarnessContributionCatalogLike,
  HarnessCostRow,
  HarnessCostTotals,
  HarnessUsageWidget,
} from "../ai/types";
import { collectUsageWidgets, summarizeCostRows } from "../ai/types";
import type { IHarnessUsageTheme } from "./theme";
import { harnessUsageTheme } from "./theme";

let nextUsageId = 0;

/**
 * @description Harness AI usage page (`ngx-decaf-harness-usage-page`).
 * @summary Presents AI cost/usage data: per-currency totals from
 * {@link summarizeCostRows}, an optional list of registered usage widgets from
 * {@link collectUsageWidgets}, and a table of the supplied cost rows. Supports
 * loading and error states and formats numbers, currency, and timestamps
 * locale-aware.
 *
 * @example
 * ```html
 * <ngx-decaf-harness-usage-page
 *   [rows]="costRows"
 *   [catalog]="catalog"
 *   [loading]="loading"
 *   [error]="error"
 * ></ngx-decaf-harness-usage-page>
 * ```
 *
 * @class HarnessUsagePage
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-usage-page",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfTranslatePipe],
  templateUrl: "./harness-usage.page.html",
  styleUrl: "./harness-usage.page.scss",
})
export class HarnessUsagePage {
  /** Theme slots of the usage page. */
  readonly theme: IHarnessUsageTheme = harnessUsageTheme;
  private readonly uid = `harness-usage-${nextUsageId++}`;
  readonly headingId = `${this.uid}-title`;
  readonly widgetsHeadingId = `${this.uid}-widgets`;

  /** Cost rows to display and aggregate. */
  readonly rows = input<readonly HarnessCostRow[]>([]);
  /** Contribution catalog whose usage-widget entries are rendered. */
  readonly catalog = input<HarnessContributionCatalogLike | null>(null);
  /** Additional raw usage-widget entries merged with the catalog. */
  readonly usageWidgets = input<readonly HarnessUsageWidget[]>([]);
  /** Whether a cost fetch is in flight (shows a status message). */
  readonly loading = input(false);
  /** Optional error message to surface instead of the row table. */
  readonly error = input<string | null>(null);

  /** Per-currency totals derived from {@link HarnessUsagePage.rows}. */
  readonly totals = computed<HarnessCostTotals[]>(() =>
    summarizeCostRows(this.rows())
  );

  /** Normalized, deduplicated usage widgets sorted for display. */
  readonly widgets = computed<HarnessUsageWidget[]>(() =>
    collectUsageWidgets(this.catalog(), this.usageWidgets())
  );

  /**
   * @description Format an integer-ish count for display.
   * @param {number} value - the value to format; non-finite input renders as 0.
   * @returns {string} the locale-formatted number.
   */
  formatNumber(value: number): string {
    return new Intl.NumberFormat().format(Number.isFinite(value) ? value : 0);
  }

  /**
   * @description Format a cost amount as currency.
   * @param {number} value - the amount; non-finite input renders as 0.
   * @param {string} currency - the ISO currency code (defaults to `USD`).
   * @returns {string} the locale-formatted currency, falling back to
   * `amount code` when the currency code is not recognized.
   */
  formatCost(value: number, currency: string): string {
    const amount = Number.isFinite(value) ? value : 0;
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: currency || "USD",
      }).format(amount);
    } catch {
      return `${amount.toFixed(2)} ${currency || "USD"}`;
    }
  }

  /**
   * @description Format a timestamp with medium date and short time.
   * @param {number|string|Date} value - the timestamp to format.
   * @returns {string} the locale-formatted timestamp, or an em dash when the
   * value does not parse into a valid date.
   */
  formatTimestamp(value: number | string | Date): string {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  }
}

export { HarnessUsagePage as HarnessUsageComponent };
