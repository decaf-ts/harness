/**
 * @module harness-usage/ui/components/account/account.component
 * @description The Account group of the session info box.
 * @summary What is left at the provider of the conversation: plan, balance or quotas with their renewal, and how old the
 * numbers are when they are old. A provider with no reader draws nothing.
 */
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from "@angular/core";
import { Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessInfoGroupComponent, harnessInfoRowTheme } from "@decaf-ts/harness-core/ui";
import { TranslatePipe } from "@ngx-translate/core";
import type { AccountStatus, UsageAccount, UsageBalance } from "../../../shared/accounts";
import {
  USAGE_ACCOUNT_TRANSPORT,
  UsageAccountClient,
  isDefaultUsageAccountTransport,
  type UsageAccountTransport,
} from "../../transport/account.client";
import { harnessUsageAccountTheme } from "./theme";

const STATUSES: readonly AccountStatus[] = ["unauthorized", "rate-limited", "timeout", "blocked", "unreadable", "unavailable"];
const WINDOW_KINDS: readonly string[] = ["week", "window", "quota"];

/**
 * @description Account of the provider of a conversation (`ngx-decaf-harness-usage-account`)
 * @class DcfHarnessUsageAccountComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-usage-account",
  standalone: true,
  imports: [TranslatePipe, DcfHarnessInfoGroupComponent],
  templateUrl: "./account.component.html",
  styleUrl: "./account.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessUsageAccountComponent {
  private readonly provided = inject(USAGE_ACCOUNT_TRANSPORT, { optional: true });
  protected readonly theme = harnessUsageAccountTheme;
  protected readonly rows = harnessInfoRowTheme;

  readonly provider = input<string>();
  readonly apiBaseUrl = input<string>("");
  readonly apiToken = input<string>();

  protected readonly account = signal<UsageAccount | null>(null);
  protected readonly failed = signal(false);
  protected readonly shown = computed(() => {
    const account = this.account();
    return account && account.status !== "unsupported" ? account : null;
  });
  /** Text of a status that is not `ok`; an unknown one reads as unavailable. */
  protected readonly statusKey = computed(() => {
    const status = this.shown()?.status;
    if (!status || status === "ok") return null;
    return `harness.ai.usage.account.status.${STATUSES.includes(status) ? status : "unavailable"}`;
  });
  private reading = 0;

  constructor() {
    effect(() => {
      this.provider();
      untracked(() => void this.load());
    });
  }

  protected money(amount: number, balance: UsageBalance): string {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: balance.currency }).format(amount);
    } catch {
      return `${amount} ${balance.currency}`;
    }
  }

  /** Translation key and values of a quota name; a length with no name of its own stays as given. */
  protected windowName(kind: string, model?: string): { key: string; params: Record<string, string> } {
    if (kind === "5h") return { key: "harness.ai.usage.account.window.5h", params: {} };
    if (kind === "week")
      return model
        ? { key: "harness.ai.usage.account.window.weekModel", params: { model } }
        : { key: "harness.ai.usage.account.window.week", params: {} };
    return WINDOW_KINDS.includes(kind) ? { key: `harness.ai.usage.account.window.${kind}`, params: {} } : { key: kind, params: {} };
  }

  protected date(value: string | number | null | undefined): string {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleString() : "";
  }

  protected async load(): Promise<void> {
    const provider = this.provider();
    const reading = ++this.reading;
    this.failed.set(false);
    this.account.set(null);
    if (!provider) return;
    const baseUrl = this.apiBaseUrl().trim();
    const custom =
      this.provided && !isDefaultUsageAccountTransport(this.provided) ? this.provided : null;
    const transport: UsageAccountTransport =
      custom ??
      (baseUrl || this.apiToken()
        ? new UsageAccountClient(baseUrl, this.apiToken())
        : (this.provided ?? new UsageAccountClient(baseUrl, this.apiToken())));
    try {
      const account = await transport.account(provider);
      if (reading === this.reading) this.account.set(account);
    } catch {
      if (reading === this.reading) this.failed.set(true);
    }
  }
}
