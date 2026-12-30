/**
 * @module harness-workspaces/ui/components/conversation/conversation.component
 * @description The Conversation and Cost groups of the session info box.
 * @summary Conversation comes from the workspace page (`WorkspaceService`), read through the focused pane; cost from `GET /ai/cost/totals` and
 * `GET /ai/budget`, read when the group is drawn.
 */
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from "@angular/core";
import { DcfProgressComponent, Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessInfoGroupComponent, harnessInfoRowTheme } from "@decaf-ts/harness-core/ui";
import { HARNESS_WORKSPACE_API, type CostTotals, type HarnessBudgetView } from "@decaf-ts/harness-core/ui/common";
import { WorkspaceService } from "../../services/workspace.service";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { harnessWorkspacesConversationTheme } from "./theme";

/** Session states that have a text. */
const STATES: readonly string[] = ["active", "archived"];

/**
 * @description Conversation and cost (`ngx-decaf-harness-workspaces-conversation`)
 * @class DcfHarnessWorkspacesConversationComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-conversation",
  standalone: true,
  imports: [TranslatePipe, DcfProgressComponent, DcfHarnessInfoGroupComponent],
  templateUrl: "./conversation.component.html",
  styleUrl: "./conversation.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesConversationComponent {
  private readonly page = inject(WorkspaceService);
  private readonly api = inject(HARNESS_WORKSPACE_API);
  private readonly translate = inject(TranslateService);
  protected readonly theme = harnessWorkspacesConversationTheme;
  protected readonly rows = harnessInfoRowTheme;

  readonly sessionId = input<string>();

  protected readonly session = computed(() => this.page.activeSession());
  protected readonly model = computed(() => this.page.selectedModel());
  protected readonly approvalKey = computed(() => `harness.workspace.approval.mode.${this.page.approvalMode()}`);
  protected readonly stateKey = computed(() => {
    const status = this.session()?.status;
    return status && STATES.includes(status) ? `harness.workspace.info.state.${status}` : null;
  });

  protected readonly cost = signal<CostTotals | null>(null);
  protected readonly budget = signal<HarnessBudgetView | null>(null);
  protected readonly failed = signal(false);
  protected readonly loading = signal(false);
  protected readonly budgetPercent = computed(() => {
    const ratio = this.budget()?.usageRatio;
    return ratio !== undefined && Number.isFinite(ratio) ? Math.min(100, Math.max(0, ratio * 100)) : 0;
  });
  protected readonly cappedProviders = computed(() =>
    (this.budget()?.providerUsage ?? []).filter((entry) => entry.cap !== null && entry.cap > 0)
  );
  private reading = 0;

  constructor() {
    effect(() => {
      this.sessionId();
      untracked(() => void this.load());
    });
  }

  /** Selected effort, or the text for the default of the provider. */
  protected effortLabel(): string {
    const model = this.model();
    const effort = this.page.selectedEffort() ?? model?.reasoning?.defaultEffort ?? null;
    if (!effort) return this.translate.instant("harness.workspace.info.providerDefault");
    return model?.reasoning?.efforts.find((item) => item.id === effort)?.name ?? effort;
  }

  protected formatMoney(amount: number, currency: string): string {
    const value = Number.isFinite(amount) ? amount : 0;
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "USD", maximumFractionDigits: 4 }).format(value);
    } catch {
      return `${value} ${currency || "USD"}`;
    }
  }

  protected formatCount(value: number): string {
    return new Intl.NumberFormat(undefined).format(Number.isFinite(value) ? value : 0);
  }

  protected formatDate(raw: string | Date | undefined): string {
    if (!raw) return "";
    const date = raw instanceof Date ? raw : new Date(raw);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
  }

  /** Reads cost and budget; a late answer of an earlier read is dropped. */
  protected async load(): Promise<void> {
    const reading = ++this.reading;
    this.failed.set(false);
    this.loading.set(true);
    try {
      const [cost, budget] = await Promise.all([this.api.costTotals(this.sessionId()), this.api.aiBudget()]);
      if (reading !== this.reading) return;
      this.cost.set(cost);
      this.budget.set(budget);
    } catch {
      if (reading === this.reading) this.failed.set(true);
    } finally {
      if (reading === this.reading) this.loading.set(false);
    }
  }
}
