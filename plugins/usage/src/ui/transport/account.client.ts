/**
 * @module harness-usage/ui/transport/account.client
 * @description How the session info box reads the account of one provider.
 */
import { InjectionToken } from "@angular/core";
import { HarnessError } from "@decaf-ts/harness/shared";
import type { UsageAccount } from "../../shared/accounts";

/** `GET /usage/accounts/:id`, never with `refresh`. */
export interface UsageAccountTransport {
  /** The account, or `null` when the usage plugin knows no provider of this id. */
  account(provider: string): Promise<UsageAccount | null>;
}

/** Application-wide replacement of the default client. */
export const USAGE_ACCOUNT_TRANSPORT = new InjectionToken<UsageAccountTransport>("harness.usage.accountTransport");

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
}
