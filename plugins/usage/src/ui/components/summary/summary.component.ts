/**
 * @module harness-usage/ui/components/summary
 * @description The calls and what they cost in each currency.
 * @summary Totals of each currency, the widgets the plugins registered and one line for each call. It only draws:
 * the calls come by input. It has no title: the page or the section that shows it has one.
 */
import { NgClass } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, model } from "@angular/core";
import {
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfCardComponent,
  DcfCardDescriptionComponent,
  DcfCardTitleComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  collectUsageWidgets,
  summarizeCostRows,
  type HarnessContributionCatalogLike,
  type HarnessCostRow,
  type HarnessUsageWidget,
} from "@decaf-ts/harness-core/ui/common";
import { formatCount, formatMoney, formatTimestamp } from "../../helpers/format";
import { followTheme } from "../../helpers/theme";
import { harnessUsageSummaryTheme, type IHarnessUsageSummaryTheme } from "./theme";
import { DcfHarnessSettingsEmptyComponent } from "@decaf-ts/harness-core/ui";

/**
 * @description Usage summary (`ngx-decaf-harness-usage-summary`)
 * @class DcfHarnessUsageSummaryComponent
 * @category Harness UI
 * @example
 * ```html
 * <ngx-decaf-harness-usage-summary [rows]="rows()" [loading]="loading()" [error]="error()" />
 * ```
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-usage-summary",
  standalone: true,
  imports: [
    DcfHarnessSettingsEmptyComponent,
    DcfAlertComponent,
    DcfBadgeComponent,
    DcfCardComponent,
    DcfCardDescriptionComponent,
    DcfCardTitleComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    NgClass,
  ],
  templateUrl: "./summary.component.html",
  styleUrl: "./summary.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessUsageSummaryComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessUsageSummaryTheme>>();
  protected readonly resolvedTheme = computed<IHarnessUsageSummaryTheme>(() =>
    mergeTheme<IHarnessUsageSummaryTheme>(harnessUsageSummaryTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-usage-summary-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** The calls. */
  readonly rows = input<readonly HarnessCostRow[]>([]);
  /** Catalogue whose usage widgets are named. */
  readonly catalog = input<HarnessContributionCatalogLike | null>(null);
  /** Usage widgets that are not in the catalogue. */
  readonly usageWidgets = input<readonly HarnessUsageWidget[]>([]);
  /** Whether the calls are being read. */
  readonly loading = input(false);
  /** Why the calls could not be read. */
  readonly error = input<string | null>(null);

  protected readonly totals = computed(() => summarizeCostRows(this.rows()));
  protected readonly widgets = computed(() => collectUsageWidgets(this.catalog(), this.usageWidgets()));

  protected readonly count = formatCount;
  protected readonly money = formatMoney;
  protected readonly timestamp = formatTimestamp;

  constructor() {
    followTheme(this.enableDarkMode);
  }
}
