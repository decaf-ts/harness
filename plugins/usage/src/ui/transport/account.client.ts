/**
 * @module harness-usage/ui/transport/account.client
 * @description How the session info box reads the account of one provider.
 */
import { InjectionToken, inject } from "@angular/core";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { HarnessError } from "@decaf-ts/harness/shared";
import type { UsageAccount } from "../../shared/accounts";

/** `GET /usage/accounts` and `GET /usage/accounts/:id`, never with `refresh`. */
export interface UsageAccountTransport {
  /** The account, or `null` when the usage plugin knows no provider of this id. */
  account(provider: string): Promise<UsageAccount | null>;
  /** Every account that is on, or an empty list when the providers plugin is off. */
  accounts(): Promise<UsageAccount[]>;
}

const DEFAULT_TRANSPORTS = new WeakSet<UsageAccountTransport>();

/**
 * @description Whether a transport is the one the root factory created for {@link USAGE_ACCOUNT_TRANSPORT}.
 * @param {UsageAccountTransport | null | undefined} transport - transport to check.
 * @return {boolean} true for the root one, false for a provided replacement.
 * @function isDefaultUsageAccountTransport
 */
export function isDefaultUsageAccountTransport(transport: UsageAccountTransport | null | undefined): boolean {
  return !!transport && DEFAULT_TRANSPORTS.has(transport);
}

/**
 * @description Transport of the provider accounts (`/usage/accounts`)
 * @summary The one of the harness, on the address and the token the application already gives to its components;
 * provide another one to replace it. In the root because the page draws the screens outside the plugin.
 * @const USAGE_ACCOUNT_TRANSPORT
 */
export const USAGE_ACCOUNT_TRANSPORT = new InjectionToken<UsageAccountTransport>("harness.usage.accountTransport", {
  providedIn: "root",
  factory: () => {
    const base = inject(HARNESS_UI_API_BASE, { optional: true }) ?? "";
    const token = inject(HARNESS_UI_API_TOKEN, { optional: true })?.();
    const transport = new UsageAccountClient(base, token);
    DEFAULT_TRANSPORTS.add(transport);
    return transport;
  },
});

/**
 * @description HTTP implementation of {@link UsageAccountTransport}
 * @param {string} baseUrl - harness server base URL; empty means same origin.
 * @param {string} [token] - bearer token.
 * @class UsageAccountClient
 */
export class UsageAccountClient implements UsageAccountTransport {
  constructor(
    private readonly baseUrl: string,
    private readonly token?: string
  ) {}

  async account(provider: string): Promise<UsageAccount | null> {
    const response = await fetch(`${this.baseUrl}/usage/accounts/${encodeURIComponent(provider)}`, {
      headers: { accept: "application/json", ...(this.token && { Authorization: `Bearer ${this.token}` }) },
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new HarnessError(`The account did not answer (${response.status})`, "UsageAccountError", response.status);
    return (await response.json()) as UsageAccount;
  }

  async accounts(): Promise<UsageAccount[]> {
    const response = await fetch(`${this.baseUrl}/usage/accounts`, {
      headers: { accept: "application/json", ...(this.token && { Authorization: `Bearer ${this.token}` }) },
    });
    if (!response.ok) throw new HarnessError(`The accounts did not answer (${response.status})`, "UsageAccountError", response.status);
    const body = (await response.json()) as { accounts?: unknown } | null;
    if (!body || !Array.isArray(body.accounts)) {
      throw new HarnessError("The accounts answer had no list", "UsageAccountError", response.status);
    }
    return body.accounts as UsageAccount[];
  }
}
