/**
 * @module harness-usage/ui/components/screens
 * @description The usage: what the calls cost and, under it, the calls.
 * @summary Reads the saved calls once and gives them to the two screens. The usage page and the tab of the providers
 * settings draw this same component; it has no title of its own.
 */
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, model, signal } from "@angular/core";
import { DcfTranslatePipe, Dynamic, generateRandomValue, mergeTheme } from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { HarnessCostRow } from "@decaf-ts/harness-core/ui/common";
import { lastDays } from "../../helpers/period";
import { followTheme } from "../../helpers/theme";
import { USAGE_COST_CLIENT } from "../../transport/cost.client";
import { DcfHarnessUsageAttributionComponent } from "../attribution/attribution.component";
import { DcfHarnessUsageSummaryComponent } from "../summary/summary.component";
import { harnessUsageScreensTheme, type IHarnessUsageScreensTheme } from "./theme";

/** Days on screen, today included. */
const DAYS = 92;

/**
 * @description The two usage screens (`ngx-decaf-harness-usage-screens`)
 * @class DcfHarnessUsageScreensComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-usage-screens",
  standalone: true,
  imports: [DcfHarnessUsageAttributionComponent, DcfHarnessUsageSummaryComponent, DcfTranslatePipe],
  templateUrl: "./screens.component.html",
  styleUrl: "./screens.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessUsageScreensComponent implements IDecafComponent, OnInit {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessUsageScreensTheme>>();
  protected readonly resolvedTheme = computed<IHarnessUsageScreensTheme>(() =>
    mergeTheme<IHarnessUsageScreensTheme>(harnessUsageScreensTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-usage-screens-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  private readonly client = inject(USAGE_COST_CLIENT);
  protected readonly rows = signal<readonly HarnessCostRow[]>([]);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);

  constructor() {
    followTheme(this.enableDarkMode);
  }

  /** Reads the calls. */
  ngOnInit(): void {
    this.client
      .list(lastDays(DAYS))
      .then(
        (rows) => this.rows.set(rows),
        () => this.failed.set(true)
      )
      .finally(() => this.loading.set(false));
  }
}
