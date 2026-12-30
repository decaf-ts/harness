/**
 * @module harness-usage/ui/components/summary
 * @description The widgets the plugins registered and one line for each call.
 * @summary Two settings cards: the widgets, when there are any, and the calls with the table of the rows given and
 * its Show more button, which asks the caller for the next page while there are calls left. It only draws: the
 * calls come by input. It has no title: the page or the section that shows it has one.
 */
import { NgClass } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, model, output } from "@angular/core";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  collectUsageWidgets,
  type HarnessContributionCatalogLike,
  type HarnessCostRow,
  type HarnessUsageWidget,
} from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsEmptyComponent } from "@decaf-ts/harness-core/ui";
import { formatCount, formatMoney, formatTimestamp } from "../../helpers/format";
import { followTheme } from "../../helpers/theme";
import type { HarnessCostNames } from "../../transport/cost-client";
import { harnessUsageSummaryTheme, type IHarnessUsageSummaryTheme } from "./theme";

/**
 * @description Usage summary (`ngx-decaf-harness-usage-summary`)
 * @class DcfHarnessUsageSummaryComponent
 * @category Harness UI
 * @example
 * ```html
 * <ngx-decaf-harness-usage-summary
 *   [rows]="calls()"
 *   [total]="total()"
 *   [moreError]="moreError()"
 *   [moreLoading]="moreLoading()"
 *   (moreEvent)="more()"
 * />
 * ```
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-usage-summary",
  standalone: true,
  imports: [
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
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

  /** The calls drawn: the first page, and each next one read after Show more. */
  readonly rows = input<readonly HarnessCostRow[]>([]);
  /** How many calls the range has; without it the rows given are all of them. */
  readonly total = input<number | undefined>(undefined);
  /** Why the next page could not be read; drawn after the rows, which stay. */
  readonly moreError = input<string | null>(null);
  /** Whether the next page is being read: Show more is off until it answers. */
  readonly moreLoading = input(false);
  /** Catalogue whose usage widgets are named. */
  readonly catalog = input<HarnessContributionCatalogLike | null>(null);
  /** Usage widgets that are not in the catalogue. */
  readonly usageWidgets = input<readonly HarnessUsageWidget[]>([]);
  /** Names of the projects, tasks and agents; an id with no name is shown as it is. */
  readonly names = input<HarnessCostNames | null | undefined>(null);
  /** Whether the calls are being read. */
  readonly loading = input(false);
  /** Why the calls could not be read. */
  readonly error = input<string | null>(null);
  /** Retry was pressed in the card of the calls. */
  readonly retryEvent = output<void>();
  /** Show more was pressed, to read the next page of calls. */
  readonly moreEvent = output<void>();

  protected readonly widgets = computed(() => collectUsageWidgets(this.catalog(), this.usageWidgets()));
  /** Calls the range has: `total`, or the rows given when it is absent. */
  protected readonly totalCalls = computed(() => this.total() ?? this.rows().length);

  protected readonly count = formatCount;
  protected readonly money = formatMoney;
  protected readonly timestamp = formatTimestamp;

  /**
   * @description Name of a project, task or agent by its id
   * @param {"project" | "task" | "agent"} kind - what the id names.
   * @param {string | undefined} id - the id; a dash stays a dash.
   * @return {string} the name, or the id when there is no name.
   */
  protected nameOf(kind: "project" | "task" | "agent", id: string | undefined): string {
    if (!id) return "—";
    const names = this.names();
    if (kind === "project") {
      const project = names?.projects?.[id];
      return typeof project === "string" ? project : project?.name || id;
    }
    const map = kind === "task" ? names?.tasks : names?.agents;
    return map?.[id] || id;
  }

  constructor() {
    followTheme(this.enableDarkMode);
  }
}
