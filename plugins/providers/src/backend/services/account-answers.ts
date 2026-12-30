import type { AccountAnswer, AccountStatus } from "../../shared/accounts";
import type { AccountRequestResult } from "./connection-test";

/** How long an answer is reused, and how long a `429` that names no time is waited. */
export const ACCOUNT_ANSWER_TTL_MS = 5 * 60_000;

interface Entry {
  good?: AccountAnswer;
  last: AccountAnswer;
  /** `last` is reused until this moment. */
  until: number;
}

/**
 * @description The answers of one provider, for one address and one key
 * @summary A new address or key gets a new object: a request that started with the old one keeps
 * writing to the old object, which nobody reads.
 * @interface ProviderAnswers
 * @category Providers
 */
export interface ProviderAnswers {
  /** No request goes to the provider before this moment. */
  waitUntil: number;
  /** One entry for each question (path and form of the key). */
  readonly entries: Map<string, Entry>;
  /** The request in flight of each question. */
  readonly pending: Map<string, Promise<AccountAnswer>>;
}

function failed(good: AccountAnswer | undefined, status: AccountStatus): AccountAnswer {
  return good ? { ...good, status, stale: true } : { status, stale: false };
}

/**
 * @description Keeps what the providers answered about their accounts, in memory
 * @summary One request in flight for each question, answers reused for
 * {@link ACCOUNT_ANSWER_TTL_MS}, the last good one kept through failures, and the wait a provider
 * asked for respected even when a refresh is asked.
 * @class AccountAnswers
 * @category Providers
 */
export class AccountAnswers {
  private readonly providers = new Map<string, ProviderAnswers>();

  /**
   * @description The answers of a provider, created on first use
   * @param {string} providerId - the provider.
   * @return {ProviderAnswers} the same object until {@link AccountAnswers.forget}.
   */
  of(providerId: string): ProviderAnswers {
    let answers = this.providers.get(providerId);
    if (!answers) {
      answers = { waitUntil: 0, entries: new Map(), pending: new Map() };
      this.providers.set(providerId, answers);
    }
    return answers;
  }

  /**
   * @description Whether the provider kept its address and key since the answers were taken
   * @param {string} providerId - the provider.
   * @param {ProviderAnswers} answers - what {@link AccountAnswers.of} gave before.
   * @return {boolean} false after a {@link AccountAnswers.forget} or {@link AccountAnswers.clear}.
   */
  isCurrent(providerId: string, answers: ProviderAnswers): boolean {
    return this.providers.get(providerId) === answers;
  }

  /**
   * @description Drops everything of a provider: its address or key is about to change
   * @param {string} providerId - the provider.
   * @return {void}
   */
  forget(providerId: string): void {
    this.providers.delete(providerId);
  }

  /**
   * @description Drops everything of every provider
   * @return {void}
   */
  clear(): void {
    this.providers.clear();
  }

  /**
   * @description A kept answer, the request in flight, or a new request
   * @param {ProviderAnswers} answers - the answers of the provider.
   * @param {string} question - what tells one request to the provider from another.
   * @param {boolean} refresh - skip a kept answer, unless the provider asked to wait.
   * @param {function(): Promise<AccountRequestResult>} request - makes the request.
   * @return {Promise<AccountAnswer>} the answer.
   */
  async get(
    answers: ProviderAnswers,
    question: string,
    refresh: boolean,
    request: () => Promise<AccountRequestResult>
  ): Promise<AccountAnswer> {
    const now = Date.now();
    const entry = answers.entries.get(question);
    const waiting = now < answers.waitUntil;
    if (entry && now < entry.until && (waiting || !refresh)) return entry.last;
    if (waiting) return failed(entry?.good, "rate-limited");
    let pending = answers.pending.get(question);
    if (!pending) {
      pending = request()
        .then((result) => this.keep(answers, question, result))
        .finally(() => answers.pending.delete(question));
      answers.pending.set(question, pending);
    }
    return pending;
  }

  private keep(
    answers: ProviderAnswers,
    question: string,
    { status, body, sent, retryAfterMs }: AccountRequestResult
  ): AccountAnswer {
    const now = Date.now();
    const good: AccountAnswer | undefined =
      status === "ok"
        ? { status, body, fetchedAt: now, stale: false }
        : answers.entries.get(question)?.good;
    const last = status === "ok" ? good! : failed(good, status);
    // Nothing was sent: asking again costs the provider nothing.
    if (!sent) return last;
    let until = now + ACCOUNT_ANSWER_TTL_MS;
    if (status === "rate-limited") {
      until = now + (retryAfterMs ?? ACCOUNT_ANSWER_TTL_MS);
      answers.waitUntil = Math.max(answers.waitUntil, until);
    }
    answers.entries.set(question, { good, last, until });
    return last;
  }
}
