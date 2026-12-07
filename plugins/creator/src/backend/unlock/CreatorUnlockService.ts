import "reflect-metadata";
import { Service, service } from "@decaf-ts/core";
import { BaseError, InternalError } from "@decaf-ts/db-decorators";
import { Logging } from "@decaf-ts/logging";
import {
  DECAF_SKILL_PROVIDER_NAME,
  DECAF_SKILL_RANK,
} from "../skill/index.js";
import {
  decryptDecafTree,
  type DecryptedTree,
} from "./crypto.js";
import {
  CreatorRateLimitError,
  CreatorUnlockError,
} from "./errors.js";
import {
  createWithAiSkillProvider,
  type WithAiSkillProvider,
} from "./WithAiSkillProvider.js";

const log = Logging.for("HarnessCreatorUnlock");

/**
 * @description Injectable key for the creator unlock service.
 * @type {string}
 * @const CREATOR_UNLOCK_SERVICE_KEY
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CREATOR_UNLOCK_SERVICE_KEY = "harness-creator-unlock";

/**
 * @description Primary environment variable carrying the with-ai key.
 * @type {string}
 * @const CREATOR_WITH_AI_KEY_ENV
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CREATOR_WITH_AI_KEY_ENV = "CREATOR__WITH_AI__KEY";

/**
 * @description Environment flag that force-disables the gated subset.
 * @summary Any value other than `false` leaves the subset governed by key
 * availability.
 * @type {string}
 * @const CREATOR_WITH_AI_ENABLED_ENV
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CREATOR_WITH_AI_ENABLED_ENV = "CREATOR__WITH_AI__ENABLED";

/**
 * @description Ordered fallback environment variables for the with-ai key.
 * @type {string[]}
 * @const CREATOR_WITH_AI_KEY_FALLBACK_ENVS
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CREATOR_WITH_AI_KEY_FALLBACK_ENVS = [
  "ENCRYPTION_KEY",
  "CRYPTO__ENCRYPTION_KEY",
] as const;

/**
 * @description Maximum failed unlock attempts inside the window.
 * @type {number}
 * @const CREATOR_UNLOCK_RATE_LIMIT
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CREATOR_UNLOCK_RATE_LIMIT = 5;

/**
 * @description Rolling window for the unlock failure limiter.
 * @type {number}
 * @const CREATOR_UNLOCK_RATE_WINDOW_MS
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CREATOR_UNLOCK_RATE_WINDOW_MS = 60_000;

/**
 * @description Where an unlocked provider came from.
 * @typedef {string} CreatorUnlockSource
 * @memberOf module:harness-creator
 * @category Plugins
 */
export type CreatorUnlockSource = "env" | "ui";

/**
 * @description Key-free status returned by the unlock service and controller.
 * @summary Never includes the key material. `provider` is the registered
 * provider name, `skills` is the number of decrypted skills, and `revision` is
 * the live skill-registry revision so the UI can detect a refresh.
 * @interface CreatorStatus
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorStatus {
  /** Whether the gated subset is currently registered. */
  unlocked: boolean;
  /** Registered provider name, or `null` when locked. */
  provider: string | null;
  /** Number of decrypted skills currently provided. */
  skills: number;
  /** Current skill-registry revision. */
  revision: number;
  /** Where the unlocked key came from, or `null` when locked. */
  source: CreatorUnlockSource | null;
}

/**
 * @description Runtime wiring supplied by the creator bundle.
 * @interface CreatorUnlockConfig
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorUnlockConfig {
  /** Absolute path to the shipped `content/decaf` payload. */
  contentRoot: string;
  /** Registers a decrypted provider and returns its disposer. */
  registerProvider(provider: WithAiSkillProvider): () => void;
  /** Reads the live skill-registry revision for the status DTO. */
  registryRevision?: () => number;
  /** Override for the tree decryptor, used by tests. */
  decryptTree?: (contentRoot: string, key: string) => Promise<DecryptedTree>;
  /** Override for the clock, used by rate-limit tests. */
  now?: () => number;
  /** Environment source; defaults to `process.env`. */
  environment?: NodeJS.ProcessEnv;
}

/**
 * @description Decrypts and registers the gated decaf skill subset in memory.
 * @summary The key lives only in a private field for the lifetime of an unlock
 * and is never written to a model, file, log, event, URL, or status DTO.
 * `unlock` supports both the boot-time environment path and the runtime UI
 * path; a wrong key leaves the previous state untouched and is throttled after
 * five failures inside {@link CREATOR_UNLOCK_RATE_WINDOW_MS}. `lock` disposes
 * the registered provider and wipes the key. Unlocks are serialized so two
 * concurrent requests cannot double-register the provider.
 * @class CreatorUnlockService
 * @extends Service
 * @memberOf module:harness-creator
 * @category Plugins
 */
@service(CREATOR_UNLOCK_SERVICE_KEY)
export class CreatorUnlockService extends Service {
  private config?: CreatorUnlockConfig;
  private provider?: WithAiSkillProvider;
  private disposeProvider?: () => void;
  private currentKey?: string;
  private source: CreatorUnlockSource | null = null;
  private failures: number[] = [];
  private pending: Promise<void> = Promise.resolve();

  /**
   * @description Creates the unlock service.
   * @summary The service is inert until {@link configure} supplies the payload
   * root and the skill-registration callback.
   */
  constructor() {
    super();
  }

  /**
   * @description Applies the bundle-supplied runtime wiring.
   * @param {CreatorUnlockConfig} config - payload root and registration surface.
   * @return {void}
   */
  configure(config: CreatorUnlockConfig): void {
    if (!config || typeof config.contentRoot !== "string" || !config.contentRoot) {
      throw new InternalError(
        "The creator unlock service requires a content root"
      );
    }
    if (typeof config.registerProvider !== "function") {
      throw new InternalError(
        "The creator unlock service requires a provider registration surface"
      );
    }
    this.config = { ...config };
  }

  /**
   * @description Whether the service has runtime wiring.
   * @return {boolean} `true` after {@link configure}.
   */
  isConfigured(): boolean {
    return !!this.config;
  }

  /**
   * @description Resolves the with-ai key from the environment.
   * @summary Checks {@link CREATOR_WITH_AI_KEY_ENV} first, then
   * {@link CREATOR_WITH_AI_KEY_FALLBACK_ENVS}. The value is returned to the
   * caller and never logged.
   * @param {NodeJS.ProcessEnv} [environment] - environment source.
   * @return {string | undefined} the first non-empty key, trimmed.
   */
  resolveEnvironmentKey(
    environment: NodeJS.ProcessEnv = this.config?.environment ?? process.env
  ): string | undefined {
    for (const name of [
      CREATOR_WITH_AI_KEY_ENV,
      ...CREATOR_WITH_AI_KEY_FALLBACK_ENVS,
    ]) {
      const value = environment[name];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    return undefined;
  }

  /**
   * @description Whether the environment allows decrypting the gated subset.
   * @param {NodeJS.ProcessEnv} [environment] - environment source.
   * @return {boolean} `false` only for `CREATOR__WITH_AI__ENABLED=false`.
   */
  isEnvironmentEnabled(
    environment: NodeJS.ProcessEnv = this.config?.environment ?? process.env
  ): boolean {
    const value = environment[CREATOR_WITH_AI_ENABLED_ENV];
    return (
      typeof value !== "string" || value.trim().toLowerCase() !== "false"
    );
  }

  /**
   * @description Attempts a boot-time unlock from the process environment.
   * @summary Logs exactly one informational line when the subset is disabled or
   * no key is present, and a sanitized warning when a present key is wrong.
   * Never throws for a wrong key or a rate-limited boot, so the harness always
   * finishes booting with the five first-party skills.
   * @param {NodeJS.ProcessEnv} [environment] - environment source.
   * @return {Promise<CreatorStatus>} the resulting status.
   */
  async tryUnlockFromEnvironment(
    environment: NodeJS.ProcessEnv = this.config?.environment ?? process.env
  ): Promise<CreatorStatus> {
    if (!this.isEnvironmentEnabled(environment)) {
      log.info("with-ai catalogue locked by configuration");
      return this.status();
    }
    const key = this.resolveEnvironmentKey(environment);
    if (!key) {
      log.info("with-ai catalogue locked");
      return this.status();
    }
    try {
      return await this.unlock(key, "env");
    } catch (error: unknown) {
      if (
        error instanceof CreatorUnlockError ||
        error instanceof CreatorRateLimitError
      ) {
        log.warn(
          "The with-ai catalogue could not be unlocked from the environment; staying locked",
          {
            reason:
              error instanceof CreatorUnlockError
                ? "WRONG_KEY"
                : "RATE_LIMITED",
          }
        );
        return this.status();
      }
      throw error;
    }
  }

  /**
   * @description Unlocks the gated subset with the supplied key.
   * @summary Decrypts the payload into memory before touching any state, so a
   * wrong key preserves the previous provider. On success the previous
   * registration is disposed, the new rank-60 provider is registered (which
   * increments the registry revision and publishes `skills/change`), and the
   * key is retained only in memory. Repeated unlocks with the same key are
   * idempotent. Attempts are serialized and rate-limited.
   * @param {unknown} key - the with-ai passphrase.
   * @param {CreatorUnlockSource} [source] - `env` at boot, `ui` at runtime.
   * @return {Promise<CreatorStatus>} the resulting key-free status.
   * @throws {CreatorUnlockError} when the key is empty, wrong, or the payload is corrupt.
   * @throws {CreatorRateLimitError} when too many failures occurred in the window.
   * @throws {InternalError} when the service is not configured.
   */
  async unlock(
    key: unknown,
    source: CreatorUnlockSource = "ui"
  ): Promise<CreatorStatus> {
    const trimmed = typeof key === "string" ? key.trim() : "";
    if (!trimmed) {
      this.assertNotRateLimited();
      this.recordFailure();
      log.warn("Rejected an empty with-ai unlock attempt", { source });
      throw new CreatorUnlockError();
    }
    const run = this.pending.then(() => this.performUnlock(trimmed, source));
    this.pending = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  /**
   * @description Disposes the unlocked provider and wipes the in-memory key.
   * @summary Idempotent. Runs on explicit lock, plugin disable, and logout
   * mapped to disable/restart.
   * @return {CreatorStatus} the locked status.
   */
  lock(): CreatorStatus {
    const unlocked = !!this.provider;
    this.disposeProvider?.();
    this.disposeProvider = undefined;
    this.provider?.dispose();
    this.provider = undefined;
    this.currentKey = undefined;
    this.source = null;
    this.failures = [];
    if (unlocked) log.info("Locked with-ai catalogue");
    return this.status();
  }

  /**
   * @description Returns the key-free unlock status.
   * @return {CreatorStatus} the current status.
   */
  status(): CreatorStatus {
    const provider =
      this.provider && !this.provider.isDisposed ? this.provider : undefined;
    return {
      unlocked: !!provider,
      provider: provider?.name ?? null,
      skills: provider?.size ?? 0,
      revision: this.config?.registryRevision?.() ?? 0,
      source: provider ? this.source : null,
    };
  }

  private async performUnlock(
    key: string,
    source: CreatorUnlockSource
  ): Promise<CreatorStatus> {
    if (!this.config) {
      throw new InternalError(
        "The creator unlock service is not configured"
      );
    }
    this.assertNotRateLimited();
    if (this.provider && !this.provider.isDisposed && this.currentKey === key) {
      this.source = source;
      return this.status();
    }

    let tree: DecryptedTree;
    try {
      const decrypt = this.config.decryptTree ?? decryptDecafTree;
      tree = await decrypt(this.config.contentRoot, key);
    } catch {
      this.recordFailure();
      log.warn("Rejected a with-ai unlock attempt", {
        source,
        reason: "WRONG_KEY",
      });
      throw new CreatorUnlockError();
    }

    const provider = createWithAiSkillProvider({
      name: DECAF_SKILL_PROVIDER_NAME,
      rank: DECAF_SKILL_RANK,
      files: tree,
    });
    if (provider.size === 0) {
      provider.dispose();
      this.recordFailure();
      log.warn("Rejected a with-ai unlock attempt", {
        source,
        reason: "WRONG_KEY",
      });
      throw new CreatorUnlockError();
    }

    const previousProvider = this.provider;
    const previousDispose = this.disposeProvider;
    let dispose: () => void;
    try {
      previousDispose?.();
      dispose = this.config.registerProvider(provider);
    } catch (error: unknown) {
      provider.dispose();
      if (previousProvider) {
        try {
          this.disposeProvider = this.config.registerProvider(previousProvider);
        } catch {
          this.disposeProvider = undefined;
          this.provider = undefined;
        }
      }
      if (error instanceof BaseError) throw error;
      throw new InternalError(
        "The with-ai catalogue could not be registered"
      );
    }

    previousProvider?.dispose();
    this.provider = provider;
    this.disposeProvider = dispose;
    this.currentKey = key;
    this.source = source;
    this.failures = [];
    log.info("Unlocked with-ai catalogue", {
      source,
      skills: provider.size,
    });
    return this.status();
  }

  private now(): number {
    return this.config?.now?.() ?? Date.now();
  }

  private assertNotRateLimited(): void {
    const now = this.now();
    this.pruneFailures(now);
    if (this.failures.length < CREATOR_UNLOCK_RATE_LIMIT) return;
    const oldest = this.failures[0];
    throw new CreatorRateLimitError(
      Math.max(0, CREATOR_UNLOCK_RATE_WINDOW_MS - (now - oldest))
    );
  }

  private recordFailure(): void {
    const now = this.now();
    this.pruneFailures(now);
    this.failures.push(now);
  }

  private pruneFailures(now: number): void {
    const cutoff = now - CREATOR_UNLOCK_RATE_WINDOW_MS;
    while (this.failures.length && this.failures[0] <= cutoff) {
      this.failures.shift();
    }
  }
}
