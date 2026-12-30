import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type {
  ModlensAnalysis,
  ModlensAnalyzeRequest,
  ModlensAttempt,
  ModlensProviderParsedOutput,
  ModlensProviderSettings,
  ModlensVisionProvider,
} from "../../shared/contracts";
import { ModlensEnvironment, extraBodyOf } from "../../shared/config";
import { DEFAULT_TIMEOUT_MS, MAX_IMAGE_BYTES } from "../../shared/defaults";
import {
  ApiKeyFailureError,
  isApiKeyFailure,
  splitApiKeys,
} from "../providers/api-keys";
import {
  resolveProvider,
  listProviders,
} from "../providers/index";
import {
  asModlensError,
  ModlensConfigurationError,
  ModlensDisabledError,
  ModlensProviderError,
  ModlensValidationError,
} from "../../shared/errors";
import { loadImage } from "../image-input";
import type { ModlensSettingsData } from "../../shared/models/ModlensSettings";
import { redactSecrets } from "../../shared/redact";
import { assertVisionResult } from "../../shared/schema";
import { commandAvailable } from "../util/spawn";
import { withModlensContext } from "../context";

interface ResolvedProviderConfig {
  settings: ModlensProviderSettings;
  providerBin?: string;
  enabled: boolean;
}

interface KeyRun {
  apiKey?: string;
  keyIndex?: number;
}

/**
 * @description Readiness of one configured provider
 * @summary Reported by {@link ModlensVisionService.describe} so a caller can
 * explain why a provider would or would not participate in the chain.
 * @interface ModlensProviderDescription
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensProviderDescription {
  name: string;
  enabled: boolean;
  available: boolean;
  reason: string;
}

const CANONICAL_NAMES = [
  "gemini-api",
  "openai",
  "anthropic",
  "antigravity-cli",
  "claude-cli",
] as const;

/**
 * @description Vision bridge service that turns an image into typed evidence
 * @summary Registered as `harness-modlens`. It loads the image through the
 * guarded input pipeline, resolves a provider chain from configuration, and
 * fails over across providers (and across comma-separated API keys) until one
 * returns an answer that validates against {@link VisionResult}. Every attempt
 * is recorded with a redacted error, successful failovers become warnings, and
 * secrets never reach the returned analysis. When an explicit `provider` is
 * requested only that provider is tried.
 * @class ModlensVisionService
 * @extends Service
 * @category Plugins
 * @memberOf module:harness-modlens
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { ModlensVisionService } from "@decaf-ts/harness-modlens";
 *
 * const vision = Service.get<ModlensVisionService>("harness-modlens");
 * const analysis = await vision.analyze({
 *   input: "/tmp/screenshot.png",
 *   prompt: "focus on the table",
 * });
 * console.log(analysis.result.summary);
 * ```
 */
@service("harness-modlens")
export class ModlensVisionService extends Service {
  private saved?: ModlensSettingsData;

  constructor() {
    super();
  }

  /**
   * @description Uses the saved settings over the environment
   * @param {ModlensSettingsData | undefined} saved - the stored row; `undefined` reads the environment again.
   * @return {void}
   */
  configure(saved: ModlensSettingsData | undefined): void {
    this.saved = saved;
  }

  /**
   * @description Analyze one image and return validated vision evidence
   * @summary Resolves the provider chain (or the single requested provider),
   * loads the image with the SSRF and content gates, then tries each provider
   * in order. Within a provider, comma-separated API keys are tried in order
   * when a key-level failure occurs. A provider that returns a schema-valid
   * result wins; earlier failures are reported as `meta.warnings`. If every
   * provider fails, a single-provider chain rethrows the redacted provider
   * error and a multi-provider chain throws an aggregated
   * {@link ModlensProviderError}.
   * @param {ModlensAnalyzeRequest} request - image input and optional overrides.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {Promise<ModlensAnalysis>} validated evidence plus run metadata.
   * @throws {ModlensValidationError} when the input is empty or an unsupported attachment id.
   * @throws {ModlensDisabledError} when the plugin is disabled.
   * @throws {ModlensConfigurationError} when no provider is available.
   * @throws {ModlensProviderError} when every attempted provider fails.
   * @mermaid
   * sequenceDiagram
   *   autonumber
   *   participant C as Caller
   *   participant V as ModlensVisionService
   *   participant L as loadImage
   *   participant P as Provider
   *   C->>V: analyze(request)
   *   activate V
   *   V->>V: check enabled + validate input
   *   V->>L: loadImage(input)
   *   activate L
   *   L-->>V: ModlensImage
   *   deactivate L
   *   V->>V: resolve ordered provider chain
   *   loop each provider in chain
   *     loop each configured API key
   *       V->>P: execute(options)
   *       activate P
   *       alt provider succeeds
   *         P-->>V: parsed output
   *         deactivate P
   *         V->>V: assertVisionResult + record attempt
   *         V-->>C: ModlensAnalysis
   *       else key-level failure
   *         P-->>V: ApiKeyFailureError
   *         deactivate P
   *         V->>V: record redacted attempt, next key
   *       else other failure
   *         P-->>V: error
   *         deactivate P
   *         V->>V: record redacted attempt, next provider
   *       end
   *     end
   *   end
   *   V-->>C: aggregated ModlensProviderError
   *   deactivate V
   */
  analyze(
    request: ModlensAnalyzeRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<ModlensAnalysis> {
    return this.analyzeImage(request, ...args);
  }

  /**
   * @description Describe every configured provider and whether it can run
   * @summary Returns one entry per configured provider in chain order, with
   * its enabled flag, availability and the reason. When the plugin is
   * disabled an empty list is returned rather than failing.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {Promise<ModlensProviderDescription[]>} provider readiness details.
   */
  async describe(
    ...args: MaybeContextualArg<any>
  ): Promise<ModlensProviderDescription[]> {
    const { log } = this.logCtx(withModlensContext(args), this.describe);
    const config = ModlensEnvironment.modlens;
    if (!config.enabled) {
      log.info("The modlens plugin is disabled by configuration");
      return [];
    }
    return this.orderedProviders().map((name) => {
      const resolved = this.providerConfig(name);
      const availability = this.availability(name, resolved);
      return {
        name,
        enabled: resolved.enabled,
        available: availability.available,
        reason: availability.reason,
      };
    });
  }

  /**
   * @description Implementation of {@link analyze}
   * @summary Loads the image, walks the provider/key chain and records every
   * attempt. Extracted from the public method so logging can resolve the
   * contextual args first.
   * @param {ModlensAnalyzeRequest} request - image input and optional overrides.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {Promise<ModlensAnalysis>} validated evidence plus run metadata.
   */
  private async analyzeImage(
    request: ModlensAnalyzeRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<ModlensAnalysis> {
    const { log } = (await this.logCtx(args, "analyze", true)).for(
      this.analyzeImage
    );
    const config = ModlensEnvironment.modlens;
    if (!config.enabled) {
      throw new ModlensDisabledError(
        "The modlens plugin is disabled (MODLENS__ENABLED=false)."
      );
    }
    if (
      !request ||
      typeof request.input !== "string" ||
      request.input.trim() === ""
    ) {
      throw new ModlensValidationError(
        "modlens needs a non-empty image path or URL."
      );
    }
    if (/^sha256:/i.test(request.input.trim())) {
      throw new ModlensValidationError(
        "Attachment ids are not supported by this harness. Pass the image file path or URL instead."
      );
    }

    const timeoutMs = this.timeoutOf(request);
    const image = await loadImage(request.input, {
      allowRemoteImages: this.saved?.allowRemoteImages ?? config.allowRemoteImages,
      timeoutMs,
      maxBytes: (this.saved?.maxImageBytes ?? config.defaults.maxImageBytes) || MAX_IMAGE_BYTES,
    });

    const chain = this.chain(request, log);
    const attempts: ModlensAttempt[] = [];
    const warnings: string[] = [];
    let lastError: unknown;

    for (const provider of chain) {
      const resolved = this.providerConfig(provider.name);
      const settings = resolved.settings;
      const model =
        (attempts.length === 0
          ? request.model || (this.saved?.model ?? config.defaults.model)
          : undefined) ||
        settings.model ||
        provider.defaultModel;
      const apiKeys = splitApiKeys(settings.apiKey);
      const keyRuns: KeyRun[] =
        apiKeys.length > 0
          ? apiKeys.map((apiKey, keyIndex) => ({ apiKey, keyIndex }))
          : [{ apiKey: undefined, keyIndex: undefined }];

      let successful: ModlensProviderParsedOutput | undefined;
      let successfulKeyIndex: number | undefined;
      let successfulStartedAt = 0;

      for (const keyRun of keyRuns) {
        const startedAt = Date.now();
        try {
          const parsed = await this.runProvider(
            provider,
            model,
            request,
            image,
            timeoutMs,
            { ...settings, apiKey: keyRun.apiKey },
            resolved.providerBin,
            apiKeys,
            log
          );
          successful = parsed;
          successfulKeyIndex = keyRun.keyIndex;
          successfulStartedAt = startedAt;
          break;
        } catch (error) {
          const message = redactSecrets(
            error instanceof Error ? error.message : String(error),
            this.secretsOf(settings, apiKeys)
          ).slice(0, 300);
          lastError = error;
          attempts.push({
            provider: provider.name,
            ...(apiKeys.length > 1 ? { keyIndex: keyRun.keyIndex } : {}),
            ok: false,
            durationSeconds: (Date.now() - startedAt) / 1000,
            error: message,
          });
          if (isApiKeyFailure(error) && keyRuns.length > 1) {
            continue;
          }
          break;
        }
      }

      if (!successful) {
        continue;
      }

      attempts.push({
        provider: provider.name,
        ...(apiKeys.length > 1 ? { keyIndex: successfulKeyIndex } : {}),
        ok: true,
        durationSeconds: (Date.now() - successfulStartedAt) / 1000,
      });

      const failed = attempts.filter((attempt) => !attempt.ok);
      if (failed.length > 0) {
        warnings.push(
          `Failed over to ${provider.name} after: ${failed
            .map(
              (attempt) =>
                `${attempt.provider}${
                  attempt.keyIndex === undefined
                    ? ""
                    : ` (API key ${attempt.keyIndex + 1})`
                }: ${attempt.error}`
            )
            .join("; ")}.`
        );
      }

      log.info(`Read image evidence through ${provider.name}`, {
        provider: provider.name,
        model,
        attempts: attempts.length,
      });

      return {
        image: image.source,
        provider: provider.name,
        result: assertVisionResult(successful.result, provider.name),
        meta: {
          generatedAt: new Date().toISOString(),
          model: model === "" ? null : model,
          conversationId: successful.meta.conversationId,
          durationSeconds: successful.meta.durationSeconds,
          usage: successful.meta.usage,
          attempts,
          warnings,
        },
      };
    }

    const aggregate = attempts
      .filter((attempt) => !attempt.ok)
      .map((attempt) => `${attempt.provider}: ${attempt.error}`)
      .join(" | ");

    if (chain.length === 1) {
      throw this.redactedError(lastError, chain[0].name);
    }
    throw new ModlensProviderError(
      `Every configured vision provider failed for this image. ${aggregate}`
    );
  }

  /**
   * @description Execute one provider and validate its answer
   * @summary Rejects providers without an execution path, forwards the
   * resolved settings and secrets, and normalizes the parsed result against
   * the vision schema before returning it.
   * @param {ModlensVisionProvider} provider - provider to run.
   * @param {string} model - resolved model identifier.
   * @param {ModlensAnalyzeRequest} request - original analysis request.
   * @param {ModlensImage} image - loaded image.
   * @param {number} timeoutMs - timeout in milliseconds.
   * @param {ModlensProviderSettings} settings - resolved provider settings.
   * @param {string | undefined} providerBin - CLI executable override.
   * @param {string[]} apiKeySecrets - secrets to redact.
   * @param {Object} log - logger.
   * @returns {Promise<ModlensProviderParsedOutput>} parsed and validated output.
   */
  private async runProvider(
    provider: ModlensVisionProvider,
    model: string,
    request: ModlensAnalyzeRequest,
    image: Awaited<ReturnType<typeof loadImage>>,
    timeoutMs: number,
    settings: ModlensProviderSettings,
    providerBin: string | undefined,
    apiKeySecrets: readonly string[],
    log: { info: (...args: any[]) => void }
  ): Promise<ModlensProviderParsedOutput> {
    void log;
    if (!provider.execute) {
      throw new ModlensConfigurationError(
        `Provider ${provider.name} has no execution path.`
      );
    }
    const parsed = await provider.execute({
      image,
      model,
      extraPrompt: request.prompt,
      providerBin,
      timeoutMs,
      settings,
      apiKeySecrets: this.secretsOf(settings, apiKeySecrets as string[]),
      signal: request.signal,
    });
    const result = assertVisionResult(parsed.result, provider.name);
    return { ...parsed, result };
  }

  /**
   * @description Resolve the effective analysis timeout
   * @summary Prefers the request value, then the configured default, and falls
   * back to {@link DEFAULT_TIMEOUT_MS} for non-positive or non-finite values.
   * @param {ModlensAnalyzeRequest} request - analysis request.
   * @returns {number} timeout in milliseconds.
   */
  private timeoutOf(request: ModlensAnalyzeRequest): number {
    const configured = this.saved?.timeoutMs ?? ModlensEnvironment.modlens.defaults.timeoutMs;
    const candidate = request.timeoutMs ?? configured ?? DEFAULT_TIMEOUT_MS;
    return Number.isFinite(candidate) && candidate > 0
      ? candidate
      : DEFAULT_TIMEOUT_MS;
  }

  /**
   * @description Resolve the configured provider order
   * @summary Accepts an array or comma-separated string, maps aliases to
   * canonical names, drops unknown entries, de-duplicates, then appends any
   * canonical provider that was not named so the chain stays complete.
   * @returns {string[]} canonical provider names in chain order.
   */
  private orderedProviders(): string[] {
    const raw: unknown = this.saved?.providerOrder ?? ModlensEnvironment.modlens.providers.order;
    const configured: string[] = Array.isArray(raw)
      ? raw.map((entry) => String(entry))
      : typeof raw === "string"
        ? raw.split(",")
        : [];
    const canonical = configured
      .map((name) => this.canonical(name))
      .filter((name): name is string => name !== undefined);
    return [...new Set(canonical)].concat(
      CANONICAL_NAMES.filter((name) => !canonical.includes(name))
    );
  }

  /**
   * @description Normalize a provider name through the alias registry
   * @param {string} name - configured provider name or alias.
   * @returns {string | undefined} the canonical name, or `undefined` when unknown.
   */
  private canonical(name: string): string | undefined {
    const normalized = name.trim().toLowerCase();
    try {
      return resolveProvider(normalized).name;
    } catch {
      return undefined;
    }
  }

  /**
   * @description Build the provider chain for one request
   * @summary An explicit `request.provider` yields a single provider. Otherwise
   * the configured preferred provider is moved to the front, disabled and
   * unavailable providers are skipped with a warning, and an empty result
   * throws a configuration error listing the supported providers.
   * @param {ModlensAnalyzeRequest} request - analysis request.
   * @param {Object} log - logger.
   * @returns {ModlensVisionProvider[]} providers to try, in order.
   */
  private chain(
    request: ModlensAnalyzeRequest,
    log: { warn: (...args: any[]) => void }
  ): ModlensVisionProvider[] {
    if (request.provider) {
      return [resolveProvider(request.provider)];
    }

    const preferred = this.canonical(
      (this.saved?.provider ?? ModlensEnvironment.modlens.defaults.provider) || ""
    );
    const ordered = this.orderedProviders();
    const names = preferred
      ? [preferred, ...ordered.filter((name) => name !== preferred)]
      : ordered;

    const available: ModlensVisionProvider[] = [];
    for (const name of names) {
      const provider = resolveProvider(name);
      const resolved = this.providerConfig(name);
      const availability = this.availability(name, resolved, request.model);
      if (!resolved.enabled) {
        log.warn(`Provider ${name} is disabled by configuration`);
        continue;
      }
      if (!availability.available) {
        log.warn(`Provider ${name} is not available: ${availability.reason}`);
        continue;
      }
      available.push(provider);
    }

    if (available.length === 0) {
      throw new ModlensConfigurationError(
        `No vision provider is set up. Configure an inline provider key (MODLENS__PROVIDERS__GEMINI_API__API_KEY, MODLENS__PROVIDERS__ANTHROPIC__API_KEY or MODLENS__PROVIDERS__OPENAI__*), or install and sign in to the Antigravity CLI (agy) or Claude CLI (claude). Available providers: ${listProviders().join(", ")}.`
      );
    }

    return available;
  }

  /**
   * @description Resolve configuration for one canonical provider
   * @summary Maps the environment group into provider settings and the CLI
   * executable override.
   * @param {string} name - canonical provider name.
   * @returns {ResolvedProviderConfig} settings, executable and enabled flag.
   * @throws {ModlensConfigurationError} when the name is not a canonical provider.
   */
  private providerConfig(name: string): ResolvedProviderConfig {
    const providers = ModlensEnvironment.modlens.providers;
    switch (name) {
      case "gemini-api":
        return {
          enabled: this.saved?.geminiApiEnabled ?? providers.geminiApi.enabled,
          settings: {
            apiKey: providers.geminiApi.apiKey,
            baseUrl: providers.geminiApi.baseUrl,
            model: providers.geminiApi.model,
            structuredOutput: providers.geminiApi.structuredOutput,
            extraBody: extraBodyOf(providers.geminiApi.extraBody),
          },
        };
      case "openai":
        return {
          enabled: this.saved?.openaiEnabled ?? providers.openai.enabled,
          settings: {
            apiKey: providers.openai.apiKey,
            baseUrl: providers.openai.baseUrl,
            model: providers.openai.model,
            structuredOutput: providers.openai.structuredOutput,
            extraBody: extraBodyOf(providers.openai.extraBody),
          },
        };
      case "anthropic":
        return {
          enabled: this.saved?.anthropicEnabled ?? providers.anthropic.enabled,
          settings: {
            apiKey: providers.anthropic.apiKey,
            baseUrl: providers.anthropic.baseUrl,
            model: providers.anthropic.model,
            structuredOutput: providers.anthropic.structuredOutput,
            extraBody: extraBodyOf(providers.anthropic.extraBody),
          },
        };
      case "antigravity-cli":
        return {
          enabled: this.saved?.antigravityEnabled ?? providers.antigravity.enabled,
          providerBin: providers.antigravity.command,
          settings: { model: providers.antigravity.model },
        };
      case "claude-cli":
        return {
          enabled: this.saved?.claudeCliEnabled ?? providers.claudeCli.enabled,
          providerBin: providers.claudeCli.command,
          settings: { model: providers.claudeCli.model },
        };
      default:
        throw new ModlensConfigurationError(
          `Unknown vision provider: ${name}`
        );
    }
  }

  /**
   * @description Decide whether a provider can run right now
   * @summary Inline API providers need a usable key (OpenAI-compatible also
   * needs a base URL and model); agent CLIs need their executable on `PATH` or
   * at an absolute path.
   * @param {string} name - canonical provider name.
   * @param {ResolvedProviderConfig} resolved - resolved provider configuration.
   * @param {string} [requestModel] - model override that satisfies OpenAI's model requirement.
   * @returns {Object} readiness and explanation.
   */
  private availability(
    name: string,
    resolved: ResolvedProviderConfig,
    requestModel?: string
  ): { available: boolean; reason: string } {
    if (!resolved.enabled) {
      return { available: false, reason: "disabled by configuration" };
    }
    switch (name) {
      case "gemini-api":
      case "anthropic": {
        const keys = splitApiKeys(resolved.settings.apiKey);
        return keys.length > 0
          ? { available: true, reason: "api key configured" }
          : { available: false, reason: "no api key configured" };
      }
      case "openai": {
        const keys = splitApiKeys(resolved.settings.apiKey);
        const missing = [
          keys.length === 0 ? "apiKey" : undefined,
          !resolved.settings.baseUrl ? "baseUrl" : undefined,
          !(
            resolved.settings.model ||
            requestModel ||
            (this.saved?.model ?? ModlensEnvironment.modlens.defaults.model)
          )
            ? "model"
            : undefined,
        ].filter(Boolean);
        return missing.length === 0
          ? { available: true, reason: "endpoint configured" }
          : {
              available: false,
              reason: `missing ${missing.join(", ")}`,
            };
      }
      case "antigravity-cli":
      case "claude-cli": {
        const command = resolved.providerBin ?? "";
        return commandAvailable(command)
          ? { available: true, reason: `found ${command}` }
          : {
              available: false,
              reason: `${command} is not installed or not on PATH`,
            };
      }
      default:
        return { available: false, reason: "unknown provider" };
    }
  }

  /**
   * @description Collect secret values to redact from provider output
   * @summary Combines every configured API key, additional known secrets and
   * the base URL, de-duplicated.
   * @param {ModlensProviderSettings} settings - provider settings.
   * @param {string[]} [extra=[]] - additional secret values.
   * @returns {string[]} unique secrets to redact.
   */
  private secretsOf(
    settings: ModlensProviderSettings,
    extra: readonly string[] = []
  ): string[] {
    return [
      ...new Set([
        ...splitApiKeys(settings.apiKey),
        ...extra.filter((value): value is string => Boolean(value)),
        ...(settings.baseUrl ? [settings.baseUrl] : []),
      ]),
    ];
  }

  /**
   * @description Rebuild a provider failure with secrets redacted
   * @summary Preserves {@link ApiKeyFailureError} metadata, maps other errors to
   * a redacted {@link ModlensProviderError}, and wraps non-errors with
   * {@link asModlensError}.
   * @param {unknown} error - the captured failure.
   * @param {string} providerName - provider name for the fallback message.
   * @returns {Error} a redacted error safe to surface.
   */
  private redactedError(error: unknown, providerName: string): Error {
    if (isApiKeyFailure(error)) {
      return new ApiKeyFailureError(
        redactSecrets(error.message),
        {
          quotaCooldown: error.quotaCooldown,
          resetAfterMs: error.resetAfterMs,
        }
      );
    }
    if (error instanceof Error) {
      return new ModlensProviderError(
        redactSecrets(error.message),
        "ModlensProviderError"
      );
    }
    return asModlensError(
      error,
      `${providerName} provider failed`
    ) as Error;
  }
}
