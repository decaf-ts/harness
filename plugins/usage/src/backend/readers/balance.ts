/**
 * @module harness-usage/backend/readers/balance
 * @description The providers that answer money or credit. Unlike the readers they come from, a missing
 * number is never a balance of zero.
 */
import { list, number, record, text, type AccountReader } from "./common";

export const deepseek: AccountReader = {
  hosts: ["api.deepseek.com"],
  path: "/user/balance",
  read(body) {
    const infos = list(record(body).balance_infos);
    // It may send both: CNY comes first.
    const info = infos.find((entry) => entry.currency === "CNY") ?? infos[0] ?? {};
    const total = number(info.total_balance);
    if (total === undefined) return undefined;
    return {
      balance: {
        remaining: total,
        total,
        granted: number(info.granted_balance),
        toppedUp: number(info.topped_up_balance),
        currency: text(info.currency) ?? "CNY",
      },
    };
  },
};

export const openrouter: AccountReader = {
  hosts: ["openrouter.ai"],
  path: "/api/v1/credits",
  read(body) {
    const data = record(record(body).data);
    const total = number(data.total_credits);
    const used = number(data.total_usage);
    if (total === undefined || used === undefined) return undefined;
    return { balance: { remaining: total - used, used, total, currency: "USD" } };
  },
};

export const moonshot: AccountReader = {
  hosts: ["api.moonshot.cn", "api.moonshot.ai"],
  path: "/v1/users/me/balance",
  read(body) {
    const data = record(record(body).data);
    const remaining = number(data.available_balance);
    if (remaining === undefined) return undefined;
    return {
      balance: {
        remaining,
        granted: number(data.voucher_balance),
        toppedUp: number(data.cash_balance),
        currency: text(data.currency) ?? "CNY",
      },
    };
  },
};

/** The credit that is left in a list of grants. */
function credits(value: unknown): number {
  return list(value).reduce((sum, entry) => sum + Math.max(0, number(entry.balance_usd ?? entry.balance) ?? 0), 0);
}

export const orcarouter: AccountReader = {
  hosts: ["api.orcarouter.ai"],
  path: "/v1/balance",
  read(body) {
    const wallet = record(body);
    const paid = number(wallet.paid_balance);
    if (paid === undefined) return undefined;
    const remaining = Math.max(0, paid) + credits(wallet.free_credit) + credits(wallet.promo_credits);
    return { balance: { remaining, total: remaining, currency: text(wallet.unit)?.trim().toUpperCase() || "USD" } };
  },
};
