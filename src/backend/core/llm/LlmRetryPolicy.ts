import { HarnessError } from "../../../shared/errors";

export const MAX_TIMER_DELAY_MS = 2_147_483_647;

export const DEFAULT_RETRY_MAX_RETRIES = 5;
export const DEFAULT_RETRY_INITIAL_DELAY_MS = 500;
export const DEFAULT_RETRY_MAX_DELAY_MS = 10_000;
export const DEFAULT_RETRY_JITTER_RATIO = 0.1;

export const LLM_FAILURE_CODES = {
  EMPTY_RESPONSE: { retryChoice: true },
  INVALID_TOOL_ARGUMENTS: { retryChoice: true },
  MALFORMED_RESPONSE: { retryChoice: true },
  QUOTA: { retryChoice: true },
  RATE_LIMIT: { retryChoice: true },
  SERVER: { retryChoice: true },
  STREAM_CLOSED: { retryChoice: true },
  TIMEOUT: { retryChoice: true },
  TRANSPORT: { retryChoice: true },
} as const;

export type LlmFailureCode = keyof typeof LLM_FAILURE_CODES;

export const RETRY_CODE_CHOICES: readonly string[] = Object.freeze(
  (Object.keys(LLM_FAILURE_CODES) as LlmFailureCode[]).filter(
    (code) => "retryChoice" in LLM_FAILURE_CODES[code]
  )
);

export const DEFAULT_RETRYABLE_CODES: readonly string[] = Object.freeze([
  "EMPTY_RESPONSE",
  "INVALID_TOOL_ARGUMENTS",
  "RATE_LIMIT",
  "SERVER",
  "TIMEOUT",
  "TRANSPORT",
]);

export interface BackoffConfig {
  initialDelayMs?: number;
  maxDelayMs?: number;
  jitterRatio?: number;
}

export interface NormalRetryPolicyConfig {
  mode: "normal";
  maxRetries?: number;
  retryableCodes?: string[];
  backoff?: BackoffConfig;
}

export interface AlwaysRetryPolicyConfig {
  mode: "always";
  backoff?: BackoffConfig;
}

export type RetryPolicyConfig =
  | NormalRetryPolicyConfig
  | AlwaysRetryPolicyConfig;

export interface ResolvedRetryBackoff {
  readonly initialDelayMs: number;
  readonly maxDelayMs: number;
  readonly jitterRatio: number;
}

export interface ResolvedNormalRetryPolicy extends ResolvedRetryBackoff {
  readonly mode: "normal";
  readonly maxRetries: number;
  readonly retryableCodes: readonly string[];
}

export interface ResolvedAlwaysRetryPolicy extends ResolvedRetryBackoff {
  readonly mode: "always";
}

export type ResolvedRetryPolicy =
  | ResolvedNormalRetryPolicy
  | ResolvedAlwaysRetryPolicy;

const NORMAL_POLICY_KEYS: ReadonlySet<string> = new Set([
  "mode",
  "maxRetries",
  "retryableCodes",
  "backoff",
]);

const ALWAYS_POLICY_KEYS: ReadonlySet<string> = new Set([
  "mode",
  "maxRetries",
  "retryableCodes",
  "backoff",
]);

const BACKOFF_KEYS: ReadonlySet<string> = new Set([
  "initialDelayMs",
  "maxDelayMs",
  "jitterRatio",
]);

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function validateKeys(
  value: object,
  allowed: ReadonlySet<string>,
  path: string
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      throw new HarnessError(
        `${path}: unknown key "${key}"`,
        "LlmRetryPolicyError"
      );
    }
  }
}

function resolveBackoff(
  config: BackoffConfig | undefined,
  path: string
): ResolvedRetryBackoff {
  if (config !== undefined) validateKeys(config, BACKOFF_KEYS, path);
  const initialDelayMs = config?.initialDelayMs ?? DEFAULT_RETRY_INITIAL_DELAY_MS;
  const maxDelayMs = config?.maxDelayMs ?? DEFAULT_RETRY_MAX_DELAY_MS;
  const jitterRatio = config?.jitterRatio ?? DEFAULT_RETRY_JITTER_RATIO;

  if (
    !isFiniteNumber(initialDelayMs) ||
    initialDelayMs <= 0 ||
    initialDelayMs > MAX_TIMER_DELAY_MS
  ) {
    throw new HarnessError(
      `${path}.initialDelayMs must be a positive finite number no greater than ${MAX_TIMER_DELAY_MS}`,
      "LlmRetryPolicyError"
    );
  }
  if (
    !isFiniteNumber(maxDelayMs) ||
    maxDelayMs <= 0 ||
    maxDelayMs > MAX_TIMER_DELAY_MS
  ) {
    throw new HarnessError(
      `${path}.maxDelayMs must be a positive finite number no greater than ${MAX_TIMER_DELAY_MS}`,
      "LlmRetryPolicyError"
    );
  }
  if (initialDelayMs > maxDelayMs) {
    throw new HarnessError(
      `${path}.initialDelayMs must be less than or equal to maxDelayMs`,
      "LlmRetryPolicyError"
    );
  }
  if (
    !isFiniteNumber(jitterRatio) ||
    jitterRatio < 0 ||
    jitterRatio > 1
  ) {
    throw new HarnessError(
      `${path}.jitterRatio must be between 0 and 1`,
      "LlmRetryPolicyError"
    );
  }

  return Object.freeze({ initialDelayMs, maxDelayMs, jitterRatio });
}

export function resolveRetryPolicy(
  config: RetryPolicyConfig | undefined,
  path = "retryPolicy"
): ResolvedRetryPolicy {
  if (config === undefined) {
    return Object.freeze({
      mode: "normal",
      maxRetries: DEFAULT_RETRY_MAX_RETRIES,
      retryableCodes: DEFAULT_RETRYABLE_CODES,
      ...resolveBackoff(undefined, `${path}.backoff`),
    });
  }

  if (!config || typeof config !== "object") {
    throw new HarnessError(
      `${path} must be an object`,
      "LlmRetryPolicyError"
    );
  }

  switch (config.mode) {
    case "normal": {
      validateKeys(config, NORMAL_POLICY_KEYS, path);
      const maxRetries = config.maxRetries ?? DEFAULT_RETRY_MAX_RETRIES;
      const retryableCodes =
        config.retryableCodes ?? [...DEFAULT_RETRYABLE_CODES];
      if (!Number.isSafeInteger(maxRetries) || maxRetries < 0) {
        throw new HarnessError(
          `${path}.maxRetries must be a non-negative safe integer`,
          "LlmRetryPolicyError"
        );
      }
      if (!Array.isArray(retryableCodes) || retryableCodes.length === 0) {
        throw new HarnessError(
          `${path}.retryableCodes must not be empty`,
          "LlmRetryPolicyError"
        );
      }
      if (
        retryableCodes.some(
          (code) => typeof code !== "string" || code.length === 0
        )
      ) {
        throw new HarnessError(
          `${path}.retryableCodes must contain only non-empty strings`,
          "LlmRetryPolicyError"
        );
      }
      if (new Set(retryableCodes).size !== retryableCodes.length) {
        throw new HarnessError(
          `${path}.retryableCodes must not contain duplicates`,
          "LlmRetryPolicyError"
        );
      }
      return Object.freeze({
        mode: "normal",
        maxRetries,
        retryableCodes: Object.freeze([...retryableCodes]),
        ...resolveBackoff(config.backoff, `${path}.backoff`),
      });
    }
    case "always":
      validateKeys(config, ALWAYS_POLICY_KEYS, path);
      return Object.freeze({
        mode: "always",
        ...resolveBackoff(config.backoff, `${path}.backoff`),
      });
    default:
      throw new HarnessError(
        `${path}.mode must be "normal" or "always"`,
        "LlmRetryPolicyError"
      );
  }
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export function localRetryDelay(
  policy: ResolvedRetryPolicy,
  retry: number,
  random: () => number = Math.random
): number {
  if (!Number.isSafeInteger(retry) || retry < 1) {
    throw new HarnessError(
      "Retry delay requires a positive integer retry number",
      "LlmRetryPolicyError"
    );
  }
  const exponent = Math.min(retry - 1, 1024);
  const exponential = Math.min(
    policy.initialDelayMs * 2 ** exponent,
    policy.maxDelayMs
  );
  const jitter =
    1 - policy.jitterRatio + 2 * policy.jitterRatio * clampUnit(random());
  return Math.min(exponential * jitter, policy.maxDelayMs);
}

export function shouldRetry(
  policy: ResolvedRetryPolicy,
  code: string | undefined,
  retriesSoFar: number
): boolean {
  if (!Number.isSafeInteger(retriesSoFar) || retriesSoFar < 0) return false;
  if (policy.mode === "always") return true;
  if (typeof code !== "string" || code.length === 0) return false;
  if (retriesSoFar >= policy.maxRetries) return false;
  return policy.retryableCodes.includes(code);
}

export function classifyRetryFailure(error: unknown): string | undefined {
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    if (typeof record.code === "string" && record.code.length > 0) {
      return record.code;
    }
    const status =
      typeof record.code === "number"
        ? record.code
        : typeof record.status === "number"
        ? record.status
        : typeof record.statusCode === "number"
        ? record.statusCode
        : undefined;
    if (status === 408) return "TIMEOUT";
    if (status === 429) return "RATE_LIMIT";
    if (status !== undefined && status >= 500 && status <= 599) {
      return "SERVER";
    }
  }
  const text =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : String(error ?? "");
  if (/rate[\s_-]?limit|too many requests|\b429\b/i.test(text)) {
    return "RATE_LIMIT";
  }
  if (/timed?\s?out|timeout|ETIMEDOUT/i.test(text)) return "TIMEOUT";
  if (
    /ECONNRESET|ECONNREFUSED|EPIPE|ENETUNREACH|EAI_AGAIN|ENOTFOUND|socket hang up|network/i.test(
      text
    )
  ) {
    return "TRANSPORT";
  }
  if (/stream (?:closed|ended|terminated)|STREAM_CLOSED/i.test(text)) {
    return "STREAM_CLOSED";
  }
  if (/empty response|no content/i.test(text)) return "EMPTY_RESPONSE";
  return undefined;
}

export function cancellableSleep(
  delayMs: number,
  signal?: AbortSignal
): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (completed: boolean): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve(completed);
    };
    const onAbort = (): void => finish(false);
    const timer = setTimeout(() => finish(true), delayMs);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface RetryOperationContext {
  attempt: number;
  retry: number;
}

export type RetryOperation<T> = (
  context: RetryOperationContext
) => Promise<T>;

export interface RetryAttemptInfo {
  attempt: number;
  retry: number;
  code?: string;
  error: unknown;
  delayMs: number;
}

export interface RetryExecuteOptions {
  signal?: AbortSignal;
  classify?: (error: unknown) => string | undefined;
  onRetry?: (info: RetryAttemptInfo) => void | Promise<void>;
  random?: () => number;
  sleep?: (delayMs: number, signal?: AbortSignal) => Promise<boolean>;
}

export async function retryWithPolicy<T>(
  policy: ResolvedRetryPolicy,
  operation: RetryOperation<T>,
  options: RetryExecuteOptions = {}
): Promise<T> {
  const classify = options.classify ?? classifyRetryFailure;
  const random = options.random ?? Math.random;
  const sleep = options.sleep ?? cancellableSleep;
  let retries = 0;

  for (;;) {
    if (options.signal?.aborted) {
      throw new HarnessError(
        "Retry operation was aborted before it started",
        "LlmRetryAbortedError"
      );
    }
    try {
      return await operation({ attempt: retries, retry: retries });
    } catch (error) {
      const code = classify(error);
      if (!shouldRetry(policy, code, retries)) throw error;
      const retry = retries + 1;
      const delayMs = localRetryDelay(policy, retry, random);
      await options.onRetry?.({
        attempt: retries,
        retry,
        ...(code !== undefined ? { code } : {}),
        error,
        delayMs,
      });
      if (options.signal?.aborted) throw error;
      const completed = await sleep(delayMs, options.signal);
      if (!completed || options.signal?.aborted) throw error;
      retries = retry;
    }
  }
}
