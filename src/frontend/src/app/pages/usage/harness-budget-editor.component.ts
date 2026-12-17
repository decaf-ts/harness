import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { TranslateParamsPipe } from "../../utils/translate-params.pipe";
import type {
  HarnessBudgetState,
  HarnessBudgetUpdate,
  HarnessBudgetView,
} from "../../services/harness-api.client";

interface ProviderCapDraft {
  provider: string;
  cap: string;
}

interface DraftError {
  key: string;
}

interface BudgetDraft {
  limit: string;
  currency: string;
  warning: string;
  hardStop: string;
  caps: ProviderCapDraft[];
}

function toDraftString(value: string | number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

function syncDrafts(budget: HarnessBudgetView | null): BudgetDraft {
  if (!budget) {
    return {
      limit: "",
      currency: "USD",
      warning: "80",
      hardStop: "100",
      caps: [] as ProviderCapDraft[],
    };
  }
  const providers = new Set<string>([
    ...Object.keys(budget.providerCaps),
    ...budget.providerUsage.map((entry) => entry.provider),
  ]);
  return {
    limit: String(budget.limit),
    currency: budget.currency,
    warning: String(Math.round(budget.warningThreshold * 100)),
    hardStop: String(Math.round(budget.hardStopThreshold * 100)),
    caps: [...providers]
      .sort((left, right) => left.localeCompare(right))
      .map((provider) => ({
        provider,
        cap:
          budget.providerCaps[provider] !== undefined
            ? String(budget.providerCaps[provider])
            : "",
      })),
  };
}

@Component({
  selector: "ngx-harness-budget-editor",
  templateUrl: "./harness-budget-editor.component.html",
  styleUrls: ["./harness-budget-editor.component.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, DecafTranslatePipe, TranslateParamsPipe],
  standalone: true,
})
export class HarnessBudgetEditorComponent {
  readonly budget = input<HarnessBudgetView | null>(null);
  readonly loading = input(false);
  readonly saving = input(false);
  readonly error = input<string | null>(null);
  readonly saveError = input<string | null>(null);
  readonly saved = input(false);

  readonly save = output<HarnessBudgetUpdate>();
  readonly reload = output<void>();
  readonly fallback = output<void>();

  readonly limit = signal("");
  readonly currency = signal("USD");
  readonly warning = signal("80");
  readonly hardStop = signal("100");
  readonly caps = signal<ProviderCapDraft[]>([]);
  readonly newProvider = signal("");
  readonly newCap = signal("");
  readonly dirty = signal(false);

  private readonly sync = effect(() => {
    const draft = syncDrafts(this.budget());
    this.limit.set(draft.limit);
    this.currency.set(draft.currency);
    this.warning.set(draft.warning);
    this.hardStop.set(draft.hardStop);
    this.caps.set(draft.caps);
    this.dirty.set(false);
  });

  readonly showSaved = computed(() => this.saved() && !this.dirty());

  readonly state = computed<HarnessBudgetState>(
    () => this.budget()?.state ?? "unset",
  );

  readonly stateKey = computed(
    () => `harness.ai.budget.state.${this.state()}`,
  );

  readonly stateTone = computed(() => {
    const state = this.state();
    if (state === "hard-stop") return "fail";
    if (state === "warning") return "warn";
    if (state === "ok") return "ok";
    return "unset";
  });

  readonly scopeKey = computed(() =>
    this.budget()?.scope === "project"
      ? "harness.ai.budget.scope.project"
      : "harness.ai.budget.scope.company",
  );

  readonly warningAmount = computed(() =>
    this.formatMoney(Number(this.limit()) * (Number(this.warning()) / 100)),
  );

  readonly hardStopAmount = computed(() =>
    this.formatMoney(Number(this.limit()) * (Number(this.hardStop()) / 100)),
  );

  readonly draftError = computed<DraftError | null>(() => {
    const limit = Number(this.limit());
    if (!this.limit().trim() || !Number.isFinite(limit) || limit <= 0) {
      return { key: "harness.ai.budget.validation.limit" };
    }
    if (!/^[A-Za-z]{3}$/.test(this.currency().trim())) {
      return { key: "harness.ai.budget.validation.currency" };
    }
    const warning = Number(this.warning());
    if (!this.warning().trim() || !Number.isFinite(warning) || warning <= 0) {
      return { key: "harness.ai.budget.validation.warning" };
    }
    const hardStop = Number(this.hardStop());
    if (!this.hardStop().trim() || !Number.isFinite(hardStop) || hardStop <= 0) {
      return { key: "harness.ai.budget.validation.hardStop" };
    }
    if (warning > hardStop) {
      return { key: "harness.ai.budget.validation.order" };
    }
    for (const row of this.caps()) {
      if (!row.cap.trim()) continue;
      const cap = Number(row.cap);
      if (!Number.isFinite(cap) || cap < 0) {
        return { key: "harness.ai.budget.validation.cap" };
      }
    }
    return null;
  });

  protected setLimit(value: string | number | null): void {
    this.limit.set(toDraftString(value));
    this.dirty.set(true);
  }

  protected setCurrency(value: string): void {
    this.currency.set(value);
    this.dirty.set(true);
  }

  protected setWarning(value: string | number | null): void {
    this.warning.set(toDraftString(value));
    this.dirty.set(true);
  }

  protected setHardStop(value: string | number | null): void {
    this.hardStop.set(toDraftString(value));
    this.dirty.set(true);
  }

  protected setNewProvider(value: string): void {
    this.newProvider.set(value);
    this.dirty.set(true);
  }

  protected setNewCap(value: string | number | null): void {
    this.newCap.set(toDraftString(value));
    this.dirty.set(true);
  }

  protected updateCap(provider: string, value: string | number | null): void {
    const cap = toDraftString(value);
    this.caps.update((rows) =>
      rows.map((row) =>
        row.provider === provider ? { ...row, cap } : row,
      ),
    );
    this.dirty.set(true);
  }

  protected addCap(): void {
    const provider = this.newProvider().trim();
    const cap = this.newCap().trim();
    if (!provider) return;
    this.caps.update((rows) => {
      const existing = rows.find((row) => row.provider === provider);
      const next = existing
        ? rows.map((row) =>
            row.provider === provider ? { ...row, cap } : row,
          )
        : [...rows, { provider, cap }];
      return next.sort((left, right) =>
        left.provider.localeCompare(right.provider),
      );
    });
    this.newProvider.set("");
    this.newCap.set("");
    this.dirty.set(true);
  }

  protected removeCap(provider: string): void {
    this.caps.update((rows) => rows.filter((row) => row.provider !== provider));
    this.dirty.set(true);
  }

  protected submit(): void {
    if (this.saving() || this.loading() || this.draftError()) return;
    const providerCaps: Record<string, number> = {};
    for (const row of this.caps()) {
      const provider = row.provider.trim();
      if (!provider || !row.cap.trim()) continue;
      const cap = Number(row.cap);
      if (Number.isFinite(cap) && cap >= 0) providerCaps[provider] = cap;
    }
    const budget = this.budget();
    this.save.emit({
      scope: budget?.scope ?? "company",
      ...(budget?.projectId ? { projectId: budget.projectId } : {}),
      limit: Number(this.limit()),
      currency: this.currency().trim().toUpperCase(),
      warningThreshold: Number(this.warning()) / 100,
      hardStopThreshold: Number(this.hardStop()) / 100,
      providerCaps,
    });
  }

  protected reset(): void {
    const draft = syncDrafts(this.budget());
    this.limit.set(draft.limit);
    this.currency.set(draft.currency);
    this.warning.set(draft.warning);
    this.hardStop.set(draft.hardStop);
    this.caps.set(draft.caps);
    this.newProvider.set("");
    this.newCap.set("");
    this.dirty.set(false);
  }

  protected openFallback(): void {
    this.fallback.emit();
  }

  private formatMoney(value: number): string {
    if (!Number.isFinite(value)) return "\u2014";
    const currency = this.currency().trim().toUpperCase();
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: /^[A-Z]{3}$/.test(currency) ? currency : "USD",
      }).format(value);
    } catch {
      return `${value.toFixed(2)} ${currency || "USD"}`;
    }
  }
}
