/**
 * @module harness-ui/workspaces/harness-workspace-inspector/harness-workspace-inspector.component
 * @description Right slot of the Workspace page.
 * @summary Info panel with the sections that have real data: workspace, active session,
 * model/effort/approval selection, session cost and budget usage (`/ai/cost/totals`,
 * `/ai/budget`). Sections without an API (git branch, account) render a library empty state.
 * @class HarnessWorkspaceInspectorComponent
 * @memberOf module:harness-ui/workspaces/harness-workspace-inspector/harness-workspace-inspector.component
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import {
  DcfCardTitleComponent,
  DcfEmptyStateComponent,
  DcfProgressComponent,
  DcfSpinnerComponent,
  Dynamic,
} from "@decaf-ts/for-angular";
import { WorkspaceService } from "../workspace.service";
import { HARNESS_WORKSPACE_API } from "../workspace-api";
import type { CostTotals, HarnessBudgetView } from "../workspace-api";
import { harnessWorkspaceInspectorTheme } from "./theme";
import type { IHarnessWorkspaceInspectorTheme } from "./theme";

/** Extracts a readable message from an unknown rejection. */
function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspace-inspector",
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    DcfCardTitleComponent,
    DcfEmptyStateComponent,
    DcfProgressComponent,
    DcfSpinnerComponent,
  ],
  templateUrl: "./harness-workspace-inspector.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarnessWorkspaceInspectorComponent {
  /** Tailwind class slots of the component. */
  readonly theme: IHarnessWorkspaceInspectorTheme =
    harnessWorkspaceInspectorTheme;

  private readonly page = inject(WorkspaceService);
  private readonly api = inject(HARNESS_WORKSPACE_API);
  private readonly translate = inject(TranslateService);

  /** Session/global cost totals, or `null` while unavailable. */
  protected readonly cost = signal<CostTotals | null>(null);
  /** Effective budget view, or `null` while unavailable. */
  protected readonly budget = signal<HarnessBudgetView | null>(null);
  /** Whether the usage endpoints are loading. */
  protected readonly usageLoading = signal(false);
  /** Last usage load failure, if any. */
  protected readonly usageError = signal<string | null>(null);

  /** Active workspace descriptor, or `null`. */
  protected readonly workspace = this.page.activeWorkspace;
  /** Active workspace id. */
  protected readonly activeWorkspaceId = this.page.activeWorkspaceId;
  /** Active session row, or `null`. */
  protected readonly session = this.page.activeSession;
  /** Active session id. */
  protected readonly activeSessionId = this.page.activeSessionId;
  /** Selected model. */
  protected readonly selectedModel = this.page.selectedModel;
  /** Selected reasoning effort id. */
  protected readonly selectedEffort = this.page.selectedEffort;
  /** Selected approval mode. */
  protected readonly approvalMode = this.page.approvalMode;
  /** Available models (non-empty means the catalogue loaded). */
  protected readonly hasModels = computed(() => this.page.models().length > 0);

  /** Budget usage ratio scaled to a 0-100 progress value. */
  protected readonly budgetPercent = computed(() => {
    const budget = this.budget();
    if (!budget || !Number.isFinite(budget.usageRatio)) return 0;
    return Math.min(100, Math.max(0, budget.usageRatio * 100));
  });

  /** Providers with a configured cap. */
  protected readonly cappedProviders = computed(() =>
    (this.budget()?.providerUsage ?? []).filter(
      (entry) => entry.cap !== null && entry.cap > 0
    )
  );

  private usageSeq = 0;

  constructor() {
    effect(() => {
      const sessionId = this.page.activeSessionId();
      untracked(() => void this.loadUsage(sessionId));
    });
    inject(DestroyRef).onDestroy(() => {
      this.usageSeq += 1;
    });
  }

  /** Selected effort label, or the translated provider default. */
  protected effortLabel(): string {
    const effort = this.selectedEffort();
    const model = this.selectedModel();
    const resolved = effort ?? model?.reasoning?.defaultEffort ?? null;
    if (!resolved)
      return this.translate.instant(
        "harness.workspace.inspector.providerDefault"
      );
    const match = model?.reasoning?.efforts.find(
      (item) => item.id === resolved
    );
    return match?.name ?? resolved;
  }

  /** Translation key of the current approval mode label. */
  protected approvalLabelKey(): string {
    return `harness.workspace.approval.mode.${this.approvalMode()}`;
  }

  /** Formats an amount in its currency. */
  protected formatMoney(amount: number, currency: string): string {
    const value = Number.isFinite(amount) ? amount : 0;
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: currency || "USD",
        maximumFractionDigits: 4,
      }).format(value);
    } catch {
      return `${value} ${currency || "USD"}`;
    }
  }

  /** Formats an integer count. */
  protected formatCount(value: number): string {
    return new Intl.NumberFormat(undefined).format(
      Number.isFinite(value) ? value : 0
    );
  }

  /** Formats a timestamp as a local date/time. */
  protected formatDate(raw: string | Date | undefined): string {
    if (raw === undefined || raw === null) return "";
    const date = raw instanceof Date ? raw : new Date(raw);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
  }

  private async loadUsage(sessionId: string | null): Promise<void> {
    const seq = ++this.usageSeq;
    this.usageLoading.set(true);
    this.usageError.set(null);
    try {
      const [cost, budget] = await Promise.all([
        this.api.costTotals(sessionId ?? undefined),
        this.api.aiBudget(),
      ]);
      if (seq !== this.usageSeq) return;
      this.cost.set(cost);
      this.budget.set(budget);
    } catch (error) {
      if (seq !== this.usageSeq) return;
      this.usageError.set(errorMessageOf(error));
    } finally {
      if (seq === this.usageSeq) this.usageLoading.set(false);
    }
  }
}
