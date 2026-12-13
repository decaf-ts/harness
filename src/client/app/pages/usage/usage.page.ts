import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from "@angular/core";
import { Router } from "@angular/router";
import {
  HarnessCostAttributionPage,
  HarnessUiApi,
  harnessErrorMessage,
  type HarnessCostRow,
  type HarnessProviderLimit,
} from "@decaf-ts/for-angular/harness-ui";
import { Logging } from "@decaf-ts/logging";
import {
  HarnessApiClient,
  type HarnessBudgetUpdate,
  type HarnessBudgetView,
} from "../../services/harness-api.client";
import { HarnessBudgetEditorComponent } from "./harness-budget-editor.component";
import { HarnessCreatorModeComponent } from "./harness-creator-mode.component";

interface MeterBudget {
  currency: string;
  limit: number;
  spent: number;
}

/**
 * @description Usage and cost route composition
 * @summary Reads the folded AI cost rows from `GET /ai/cost` and the effective
 * budget/cap view from `GET /ai/budget`, then renders the
 * {@link HarnessCostAttributionPage} attribution surface (spend, tokens, calls,
 * budget meter, project → model attribution, provider limits) plus the
 * {@link HarnessBudgetEditorComponent} editor. The editor persists through
 * `PUT /ai/budget` and the meter is re-fed from the server's recomputed view, so
 * no fixture-only or hard-coded budget path remains. Model fallback editing is
 * delegated to the UI-119 routing editor via the editor's fallback action.
 * @class UsagePage
 * @category Client
 */
@Component({
  selector: "ngx-harness-usage-page-host",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HarnessCostAttributionPage, HarnessBudgetEditorComponent, HarnessCreatorModeComponent],
  template: `
    <ngx-decaf-harness-cost-page
      data-testid="usage-cost-page-host"
      [rows]="rows()"
      [error]="error()"
      [budget]="meterBudget()"
      [providerLimits]="providerLimits()"
    />
    <ngx-harness-creator-mode data-testid="usage-creator-mode-host" />
    <ngx-harness-budget-editor
      data-testid="usage-budget-host"
      [budget]="budget()"
      [loading]="budgetLoading()"
      [saving]="saving()"
      [error]="budgetError()"
      [saveError]="saveError()"
      [saved]="saveState() === 'saved'"
      (save)="saveBudget($event)"
      (reload)="loadBudget()"
      (fallback)="openFallback()"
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
export class UsagePage implements OnInit {
  private readonly api = inject(HarnessUiApi);
  private readonly budgetApi = inject(HarnessApiClient);
  private readonly router = inject(Router);
  private readonly log = Logging.for("HarnessUsagePage");

  readonly rows = signal<readonly HarnessCostRow[]>([]);
  readonly error = signal<string | null>(null);

  readonly budget = signal<HarnessBudgetView | null>(null);
  readonly budgetLoading = signal(true);
  readonly budgetError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly saveState = signal<"idle" | "saved">("idle");

  readonly meterBudget = computed<MeterBudget | null>(() => {
    const budget = this.budget();
    if (!budget || budget.limit <= 0) return null;
    return {
      currency: budget.currency,
      limit: budget.limit,
      spent: budget.spent,
    };
  });

  readonly providerLimits = computed<HarnessProviderLimit[]>(() => {
    const budget = this.budget();
    if (!budget) return [];
    return budget.providerUsage
      .filter((entry) => typeof entry.cap === "number" && entry.cap > 0)
      .map((entry) => ({
        id: entry.provider,
        label: entry.provider,
        used: entry.spent,
        limit: entry.cap as number,
        unit: entry.currency,
      }));
  });

  ngOnInit(): void {
    this.loadRows();
    this.loadBudget();
  }

  loadRows(): void {
    this.api.aiCostRows().subscribe({
      next: (rows) => this.rows.set(rows ?? []),
      error: (error: unknown) => this.error.set(harnessErrorMessage(error)),
    });
  }

  loadBudget(): void {
    this.budgetLoading.set(true);
    this.budgetError.set(null);
    this.budgetApi
      .aiBudget()
      .then((budget) => {
        this.budget.set(budget);
        this.budgetLoading.set(false);
      })
      .catch((error: unknown) => {
        const detail = harnessErrorMessage(error);
        this.log.warn(`Budget view unavailable: ${detail}`);
        this.budgetError.set(detail);
        this.budgetLoading.set(false);
      });
  }

  saveBudget(update: HarnessBudgetUpdate): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.saveError.set(null);
    this.saveState.set("idle");
    this.budgetApi
      .updateAiBudget(update)
      .then((budget) => {
        this.budget.set(budget);
        this.saveState.set("saved");
      })
      .catch((error: unknown) => {
        const detail = harnessErrorMessage(error);
        this.log.warn(`Budget update failed: ${detail}`);
        this.saveError.set(detail);
      })
      .finally(() => this.saving.set(false));
  }

  openFallback(): void {
    void this.router.navigate(["/routing"]);
  }
}
