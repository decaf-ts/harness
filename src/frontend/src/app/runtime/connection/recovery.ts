import { HarnessError } from "@decaf-ts/harness/shared";

export interface ConnectionRecoveryConfig {
  readonly backoffBaseMs?: number;
  readonly backoffFactor?: number;
  readonly backoffMaxMs?: number;
  readonly generationReadyWarnMs?: number;
  readonly generationReadyTimeoutMs?: number;
}

const MAX_TIMER_MS = 2_147_483_647;

const DEFAULTS: Required<ConnectionRecoveryConfig> = {
  backoffBaseMs: 500,
  backoffFactor: 2,
  backoffMaxMs: 10_000,
  generationReadyWarnMs: 3_000,
  generationReadyTimeoutMs: 15_000,
};

function natural(
  value: number | undefined,
  fallback: number,
  field: string,
): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 1 || value > MAX_TIMER_MS) {
    throw new HarnessError(
      `connection recovery ${field} must be a natural number below ${MAX_TIMER_MS}`,
      "ConnectionConfigError",
      400,
    );
  }
  return value;
}

export function resolveConnectionConfig(
  config: ConnectionRecoveryConfig = {},
): Required<ConnectionRecoveryConfig> {
  const backoffFactor = config.backoffFactor ?? DEFAULTS.backoffFactor;
  if (!Number.isFinite(backoffFactor) || backoffFactor < 1) {
    throw new HarnessError(
      "connection recovery backoffFactor must be finite and at least 1",
      "ConnectionConfigError",
      400,
    );
  }
  return {
    backoffBaseMs: natural(config.backoffBaseMs, DEFAULTS.backoffBaseMs, "backoffBaseMs"),
    backoffFactor,
    backoffMaxMs: natural(config.backoffMaxMs, DEFAULTS.backoffMaxMs, "backoffMaxMs"),
    generationReadyWarnMs: natural(
      config.generationReadyWarnMs,
      DEFAULTS.generationReadyWarnMs,
      "generationReadyWarnMs",
    ),
    generationReadyTimeoutMs: natural(
      config.generationReadyTimeoutMs,
      DEFAULTS.generationReadyTimeoutMs,
      "generationReadyTimeoutMs",
    ),
  };
}
