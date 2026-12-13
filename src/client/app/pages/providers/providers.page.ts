import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  signal,
} from "@angular/core";
import {
  HarnessProvidersPage,
  type HarnessContributionCatalogLike,
  type HarnessProviderSettingsSave,
} from "@decaf-ts/for-angular/harness-ui";
import { Logging } from "@decaf-ts/logging";
import {
  HarnessApiClient,
  type HarnessBudgetView,
} from "../../services/harness-api.client";

/**
 * @description Providers route composition
 * @summary Loads the revisioned plugin contribution catalog and hands its
 * `llmProviders` / `byKind.modelProvider` entries to the presentational
 * {@link HarnessProvidersPage}, plus the effective budget/cap view from
 * `GET /ai/budget` so the header spend chip and per-provider spend meters are
 * fed from real data. Provider settings saves and import-config requests are
 * logged until their persistence slice is wired by the owning plugin.
 * @class ProvidersPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-providers-page-host",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HarnessProvidersPage],
  template: `
    <ngx-decaf-harness-providers-page
      data-testid="providers-page"
      [catalog]="catalog()"
      [budget]="budget()"
      (settingsSave)="onSettingsSave($event)"
      (importConfig)="onImportConfig()"
    />
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
        overflow: auto;
      }
    `,
  ],
})
export class ProvidersPage implements OnInit {
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessProvidersPage");
  readonly catalog = signal<HarnessContributionCatalogLike | null>(null);
  readonly budget = signal<HarnessBudgetView | null>(null);

  ngOnInit(): void {
    this.api
      .uiContributions()
      .then((catalog) => this.catalog.set(catalog))
      .catch((error: unknown) =>
        this.log.warn(`Provider catalog unavailable: ${String(error)}`),
      );
    this.api
      .aiBudget()
      .then((budget) => this.budget.set(budget))
      .catch((error: unknown) =>
        this.log.warn(`Budget view unavailable: ${String(error)}`),
      );
  }

  onSettingsSave(save: HarnessProviderSettingsSave): void {
    this.log.info(
      `Provider settings save requested for ${save.providerId} (${Object.keys(save.values).length} fields)`,
    );
  }

  onImportConfig(): void {
    this.log.info("Provider import-config requested");
  }
}
