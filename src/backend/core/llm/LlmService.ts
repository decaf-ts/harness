import "reflect-metadata";
import {
  ClientBasedService,
  service,
  type ContextualArgs,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { LlmServiceError } from "../../../shared/errors";
import {
  containsCredentialReference,
  LlmCredentialError,
  type LlmCredentialResolver,
  type LlmCredentialScope,
} from "../credentials";
import { EventBus } from "../events/EventBus";
import { redactUrl } from "./redaction";
import {
  DEFAULT_CHAT_PATH,
  DEFAULT_FIM_PATH,
  LLM_STREAM_CHANNEL,
} from "./constants";
import { findLlmConfig, resolveReferenceForProvider } from "./config";
import type {
  LlmClient,
  LlmRequest,
  LlmResponse,
  LlmServiceConfig,
} from "./interfaces";
import { buildOpenAiRequestBody } from "./messages";
import {
  createStreamState,
  finalizeOpenAiStream,
  parseOpenAiFrame,
  responseFromStream,
} from "./stream";
import type { LlmChunkHandler, LlmProvider } from "./types";

/**
 * @description Test whether a credential-resolution error means the binding or
 * secret does not exist yet.
 * @summary Such a reference is deferred to per-request resolution instead of
 * failing the boot. Any other resolution failure is a real configuration error
 * and still fails closed at boot.
 * @param {unknown} error - error raised by the credential resolver.
 * @returns {boolean} `true` for `BINDING_NOT_FOUND` or
 * `CREDENTIAL_NOT_FOUND`, `false` otherwise.
 */
function isUnboundCredential(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as {
    scopeCode?: unknown;
    credentialCode?: unknown;
  };
  return (
    candidate.scopeCode === "BINDING_NOT_FOUND" ||
    candidate.credentialCode === "CREDENTIAL_NOT_FOUND"
  );
}

/**
 * @description Base class for every LLM provider service
 * @summary A decaf `ClientBasedService` that owns one {@link LlmClient} plus
 * its {@link LlmServiceConfig}. Subclasses supply the provider id and the
 * client/config factories; this class builds the wire body, drives the stream,
 * parses frames, and publishes each chunk on {@link LLM_STREAM_CHANNEL}.
 * Clients are created by {@link BaseLlmService.initialize} and assigned to the
 * service by the inherited `boot`; calling {@link BaseLlmService.stream} before
 * boot fails when the inherited client accessor is used.
 * @class BaseLlmService
 * @category Llm
 * @example
 * ```typescript
 * function onChunk(chunk: LlmStreamChunk): void {
 *   if (chunk.type === "text-delta") process.stdout.write(chunk.text);
 * }
 * const response = await service.stream(request, onChunk);
 * ```
 */
export abstract class BaseLlmService extends ClientBasedService<
  LlmClient,
  LlmServiceConfig
> {
  /**
   * @description Event bus used to republish stream chunks
   * @summary Injected by the decaf service container as `harness-event-bus`.
   * Every chunk delivered to the caller's handler is also dispatched on
   * {@link LLM_STREAM_CHANNEL}.
   * @type {EventBus}
   * @protected
   */
  @service("harness-event-bus")
  protected bus!: EventBus;

  private credentialReference?: string;
  private credentialResolver?: LlmCredentialResolver;
  private credentialConfig?: LlmServiceConfig;

  /**
   * @description Create the service
   * @summary Configuration and the provider client are assigned later by the
   * inherited `boot`, which calls {@link BaseLlmService.initialize}.
   */
  constructor() {
    super();
  }

  /**
   * @description Provider identifier implemented by this service
   * @summary Subclasses declare the constant {@link LlmProvider} they serve.
   * @type {LlmProvider}
   * @protected
   */
  protected abstract readonly providerId: LlmProvider;

  /**
   * @description Create the transport client for a resolved configuration
   * @summary Called once per initialization; the returned client is retained
   * by the service and closed on shutdown.
   * @param {LlmServiceConfig} config - the resolved configuration.
   * @returns {LlmClient} the provider client.
   * @protected
   */
  protected abstract createClient(config: LlmServiceConfig): LlmClient;

  /**
   * @description Resolve this provider's configuration
   * @summary Subclasses merge {@link resolveLlmConfig} with provider-specific
   * defaults; the explicit configuration is optional.
   * @param {LlmServiceConfig} [explicit] - the caller-supplied configuration.
   * @returns {LlmServiceConfig} the effective configuration.
   * @protected
   */
  protected abstract resolveConfig(
    explicit?: LlmServiceConfig
  ): LlmServiceConfig;

  /**
   * @description Resolve configuration and create the provider client
   * @summary Extracts an explicit {@link LlmServiceConfig} from the trailing
   * decaf arguments when one is present, resolves the effective configuration,
   * logs a summary (model, base URL, and whether an API key exists — never the
   * key itself), and returns the new client. A `${credential:...}` reference
   * whose binding or secret does not exist yet is deferred to per-request
   * resolution (the boot-time key is left empty) instead of failing the boot;
   * every other resolution failure still fails closed here. The inherited
   * `boot` consumes this result and assigns `config`/`client`; this method does
   * not mutate the service.
   * @param {...ContextualArgs} args - optional decaf context/configuration
   * arguments.
   * @returns {Promise<Object>} resolves to `{ config, client }` where `config`
   * is the {@link LlmServiceConfig} and `client` is the {@link LlmClient}.
   */
  async initialize(
    ...args: ContextualArgs<any>
  ): Promise<{ config: LlmServiceConfig; client: LlmClient }> {
    const { log } = (await this.logCtx(args, "initialize", true)).for(
      this.initialize
    );
    const config = this.resolveConfig(findLlmConfig(args));
    const resolvedConfig = await this.resolveCredentialConfig(config);
    this.credentialConfig = resolvedConfig;
    this.credentialReference = containsCredentialReference(config.apiKey)
      ? config.apiKey
      : undefined;
    this.credentialResolver = config.credentialResolver;
    if (this.credentialReference && !resolvedConfig.apiKey) {
      log.warn(
        `LLM provider "${resolvedConfig.provider}" credential reference is unresolved at boot; requests resolve per scope and fail closed when unresolved`
      );
    }
    log.info(`Initializing ${resolvedConfig.provider} LLM service`, {
      model: resolvedConfig.model,
      baseUrl: redactUrl(resolvedConfig.baseUrl),
      hasApiKey: !!resolvedConfig.apiKey,
      hasCredentialReference: !!this.credentialReference,
    });
    return {
      config: resolvedConfig,
      client: this.createClient(resolvedConfig),
    };
  }

  /**
   * @description Resolve a boot-time `${credential:...}` reference.
   * @summary When the provider's configured key contains a credential
   * reference, the reference is resolved through the configured resolver
   * before the client is created. A binding or secret that does not exist yet
   * (`BINDING_NOT_FOUND`/`CREDENTIAL_NOT_FOUND`) is deferred to per-request
   * resolution by returning an empty `apiKey`, so a fresh store or a
   * multi-tenant binding created after boot does not abort the boot. Any other
   * failure raises {@link LlmCredentialError}, so a genuinely bad
   * configuration still fails closed at boot.
   * @param {LlmServiceConfig} config - the resolved provider configuration.
   * @returns {Promise<LlmServiceConfig>} the configuration with the reference
   * replaced by the resolved key, or an empty key when resolution is deferred.
   * @throws {LlmCredentialError} `CREDENTIAL_RESOLVER_MISSING` when a reference
   * is set but no resolver is available, `CREDENTIAL_RESOLUTION_FAILED` for a
   * non-deferrable resolution failure, or `CREDENTIAL_REFERENCE_UNRESOLVED`
   * when the resolver yields an empty value.
   * @protected
   */
  protected async resolveCredentialConfig(
    config: LlmServiceConfig
  ): Promise<LlmServiceConfig> {
    const source = config.apiKey;
    if (!containsCredentialReference(source)) return config;
    const resolver = config.credentialResolver;
    if (!resolver || typeof resolver.resolve !== "function") {
      throw new LlmCredentialError(
        "CREDENTIAL_RESOLVER_MISSING",
        `LLM provider "${config.provider}" is configured with a credential reference but no credential resolver is available`,
        { reference: source }
      );
    }
    let resolved: string;
    try {
      resolved = await resolveReferenceForProvider(
        resolver,
        source,
        config.credentialProvider
      );
    } catch (error: unknown) {
      if (isUnboundCredential(error)) {
        // Defer to per-request resolution. A multi-tenant binding may be created
        // after boot (and an organization-level default may be absent on a fresh
        // store), so "no binding/secret yet" must not prevent the server from
        // starting. Each request still resolves and fails closed when unresolved.
        return { ...config, apiKey: "" };
      }
      throw new LlmCredentialError(
        "CREDENTIAL_RESOLUTION_FAILED",
        `Failed to resolve the "${config.provider}" LLM credential reference`,
        { reference: source, cause: error }
      );
    }
    if (typeof resolved !== "string" || resolved.trim().length === 0) {
      throw new LlmCredentialError(
        "CREDENTIAL_REFERENCE_UNRESOLVED",
        `The "${config.provider}" LLM credential reference did not resolve to a value`,
        { reference: source }
      );
    }
    return {
      ...config,
      apiKey: this.validateResolvedCredential(resolved),
    };
  }

  /**
   * @description Resolve the provider key for one request's credential scope.
   * @summary A request-scoped key is produced only when the provider was
   * configured with a `${credential:...}` reference and the request carries a
   * project/workspace/organization scope. The reference is then resolved
   * through the resolver's scoped path (project → workspace → organization).
   * When a scope is supplied but the resolver has no scoped path, the request
   * fails closed with `CREDENTIAL_RESOLVER_MISSING` instead of borrowing a
   * different key. Any resolution failure propagates as a
   * {@link LlmCredentialError}, so a request whose referenced secret cannot be
   * resolved fails closed instead of using a different key. The resolved value
   * is confined to the resolver/provider call, returned to the caller only, and
   * is never logged.
   * @param {LlmCredentialScope} [scope] - the request's credential scope.
   * @returns {Promise<(string|undefined)>} the per-request key, or `undefined`
   * when the boot-time key should be used.
   * @throws {LlmCredentialError} `CREDENTIAL_RESOLVER_MISSING` when a reference
   * is set but no resolver is available or a scoped request meets a resolver
   * with no scoped path, `CREDENTIAL_RESOLUTION_FAILED` when the scoped lookup
   * fails, or `CREDENTIAL_REFERENCE_UNRESOLVED` when the reference resolves to
   * an empty value.
   * @protected
   */
  protected async resolveRequestApiKey(
    scope?: LlmCredentialScope
  ): Promise<string | undefined> {
    if (!this.credentialReference) return undefined;
    const resolver = this.credentialResolver;
    if (!resolver) {
      throw new LlmCredentialError(
        "CREDENTIAL_RESOLVER_MISSING",
        `LLM provider "${this.config.provider}" is configured with a credential reference but no credential resolver is available`,
        { reference: this.credentialReference }
      );
    }
    let resolved: string;
    try {
      const providerId = this.config.credentialProvider;
      if (scope) {
        if (
          providerId &&
          typeof resolver.resolveScopedForProvider === "function"
        ) {
          resolved = await resolver.resolveScopedForProvider(
            this.credentialReference,
            scope,
            providerId
          );
        } else if (typeof resolver.resolveScoped === "function") {
          resolved = await resolver.resolveScoped(
            this.credentialReference,
            scope
          );
        } else {
          throw new LlmCredentialError(
            "CREDENTIAL_RESOLVER_MISSING",
            `LLM provider "${this.config.provider}" cannot resolve a request-scoped credential: the resolver has no scoped path`,
            { reference: this.credentialReference }
          );
        }
      } else {
        resolved = await resolveReferenceForProvider(
          resolver,
          this.credentialReference,
          providerId
        );
      }
    } catch (error: unknown) {
      if (error instanceof LlmCredentialError) throw error;
      throw new LlmCredentialError(
        "CREDENTIAL_RESOLUTION_FAILED",
        `Failed to resolve the "${this.config.provider}" LLM credential reference for the request scope`,
        { reference: this.credentialReference, cause: error }
      );
    }
    if (typeof resolved !== "string" || resolved.trim().length === 0) {
      throw new LlmCredentialError(
        "CREDENTIAL_REFERENCE_UNRESOLVED",
        `The "${this.config.provider}" LLM credential reference did not resolve to a value for the request scope`,
        { reference: this.credentialReference }
      );
    }
    return this.validateResolvedCredential(resolved);
  }

  protected validateResolvedCredential(value: string): string {
    return value;
  }

  async refreshCredential(): Promise<boolean> {
    const resolver = this.credentialResolver;
    const source = this.credentialReference;
    if (!resolver || !source) return false;
    const providerId = this.config.credentialProvider;
    const resolved =
      providerId && typeof resolver.refreshForProvider === "function"
        ? await resolver.refreshForProvider(source, providerId)
        : resolver.refresh
          ? await resolver.refresh(source)
          : providerId && typeof resolver.resolveForProvider === "function"
            ? await resolver.resolveForProvider(source, providerId)
            : await resolver.resolve(source);
    if (typeof resolved !== "string" || resolved.trim().length === 0) {
      throw new LlmCredentialError(
        "CREDENTIAL_REFERENCE_UNRESOLVED",
        `The "${this.config.provider}" LLM credential reference did not resolve to a value`,
        { reference: source }
      );
    }
    const value = this.validateResolvedCredential(resolved);
    if (this.credentialConfig) {
      this.credentialConfig.apiKey = value;
    }
    return true;
  }

  /**
   * @description Provider served by this service
   * @returns {LlmProvider} the resolved provider identifier.
   * @throws {Error} when read before `boot` assigned the configuration.
   */
  get provider(): LlmProvider {
    return this.config.provider;
  }

  /**
   * @description Default model id from the resolved configuration
   * @returns {string} the configured model name.
   * @throws {Error} when read before `boot` assigned the configuration.
   */
  get modelName(): string {
    return this.config.model;
  }

  /**
   * @description Whether the service has a client and configuration
   * @returns {boolean} true when both the client and configuration are
   * assigned; it does not probe the provider.
   */
  get ready(): boolean {
    return !!this._client && !!this._config;
  }

  /**
   * @description Run one completion and stream its chunks to the caller
   * @summary Builds the wire body, selects the FIM or chat path, and iterates
   * the client's raw frames. Each parsed {@link LlmStreamChunk} is passed to
   * `onChunk` and then dispatched on {@link LLM_STREAM_CHANNEL}; the stream
   * stops early on a literal `[DONE]` frame, after which terminal chunks are
   * emitted. Usage and finish information are accumulated into the returned
   * response. When the request carries a `credentialScope` and the provider was
   * configured with a credential reference, the key is resolved for that scope
   * for this call only; no secret is logged. A fast-tier request that the provider
   * serves on another tier completes on the served tier (reported in
   * `usage.serviceTier`) and logs a warning. An already-aborted signal fails
   * before any request is made.
   * @param {LlmRequest} request - the completion request.
   * @param {LlmChunkHandler} onChunk - awaited once per chunk, in order.
   * @param {...MaybeContextualArg} args - optional decaf context arguments
   * forwarded to the event dispatch.
   * @returns {Promise<LlmResponse>} the accumulated completion result.
   * @throws {LlmServiceError} when the request is aborted (before start or
   * during streaming), when a provider or parse error occurs, or when any
   * other failure is wrapped as an LLM stream error.
   */
  async stream(
    request: LlmRequest,
    onChunk: LlmChunkHandler,
    ...args: MaybeContextualArg<any>
  ): Promise<LlmResponse> {
    const { log } = (await this.logCtx(args, "stream", true)).for(
      this.stream
    );
    if (request.signal?.aborted) {
      throw new LlmServiceError("LLM request was aborted before it started");
    }
    const body = this.buildRequestBody(request);
    const path = request.fim
      ? this.config.fimPath ?? DEFAULT_FIM_PATH
      : this.config.chatPath ?? DEFAULT_CHAT_PATH;
    const state = createStreamState(request.model ?? this.config.model);
    log.info(`Streaming ${this.config.provider} completion`, {
      model: request.model ?? this.config.model,
      path,
      messages: request.messages?.length ?? 0,
      tools: request.tools?.length ?? 0,
    });

    try {
      const requestApiKey = await this.resolveRequestApiKey(
        request.credentialScope
      );
      // after the key was read: a key written for a new address is seen with that address
      if (this.config.addressCurrent?.() === false) {
        throw new LlmServiceError(
          `The address of "${this.config.provider}" changed as the request was starting; send it again`
        );
      }
      for await (const frame of this.client.stream(body, {
        path,
        signal: request.signal,
        ...(requestApiKey ? { apiKey: requestApiKey } : {}),
      })) {
        for (const chunk of parseOpenAiFrame(frame, state)) {
          await onChunk(chunk);
          await this.bus.dispatch(LLM_STREAM_CHANNEL, chunk, ...args);
        }
        if (frame === "[DONE]") break;
      }
      if (!this.client.emitsReplay) state.replay = undefined;
      for (const chunk of finalizeOpenAiStream(state)) {
        await onChunk(chunk);
        await this.bus.dispatch(LLM_STREAM_CHANNEL, chunk, ...args);
      }
    } catch (error) {
      if (request.signal?.aborted) {
        const aborted = new LlmServiceError("LLM request was aborted");
        log.warn(`Aborted ${this.config.provider} completion`, {
          model: request.model ?? this.config.model,
        });
        throw aborted;
      }
      if (error instanceof LlmServiceError) {
        log.error(`LLM stream failed`, error);
        throw error;
      }
      const detail = error instanceof Error ? error.message : String(error);
      const wrapped = new LlmServiceError(
        `${this.config.provider} stream failed: ${detail}`
      );
      log.error(`LLM stream failed`, wrapped);
      throw wrapped;
    }

    const response = responseFromStream(state);
    if (
      request.fastMode === true &&
      response.usage.serviceTier &&
      !["fast", "priority"].includes(response.usage.serviceTier.toLowerCase())
    ) {
      log.warn(
        `Fast mode was requested from "${this.config.provider}", but the provider served tier "${response.usage.serviceTier}"`
      );
    }
    log.info(`Completed ${this.config.provider} completion`, {
      finishReason: response.finishReason,
      outputTokens: response.usage.outputTokens,
    });
    return response;
  }

  /**
   * @description Parameters the provider/model takes, by the names of {@link LlmRequest}
   * @summary The base service takes none; an adapter answers the ones its
   * protocol maps to wire fields for the model. The request builder omits
   * every parameter the answer leaves out.
   * @param {string} _model - model id being called.
   * @returns {string[]} the supported request parameter names.
   */
  supportedParameters(_model: string): string[] {
    return [];
  }

  /**
   * @description Build the provider wire body for a request
   * @summary Delegates to {@link buildOpenAiRequestBody} with the service's
   * resolved configuration. Subclasses may override to alter provider-specific
   * serialization.
   * @param {LlmRequest} request - the caller request.
   * @returns {Record<string, unknown>} the JSON-serializable body.
   * @protected
   */
  protected buildRequestBody(request: LlmRequest): Record<string, unknown> {
    return buildOpenAiRequestBody(this.config, request);
  }

  /**
   * @description Close the provider client and shut the service down
   * @summary Calls the client's optional `close()` when a client exists, then
   * delegates to the inherited shutdown so decaf releases context and
   * resources. Safe to call when the service was never booted.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<void>} resolves when the client and service are shut
   * down.
   */
  override async shutdown(...args: MaybeContextualArg<any>): Promise<void> {
    if (this._client) {
      await this.client.close?.();
    }
    await super.shutdown(...args);
  }
}

/**
 * @description Whether a value is a {@link BaseLlmService}
 * @summary Instanceof guard across every provider service; useful for
 * narrowing capability values resolved from the harness registry.
 * @param {unknown} value - the value to inspect.
 * @returns {boolean} true when the value is a BaseLlmService instance.
 * @function isLlmService
 * @category Llm
 */
export function isLlmService(value: unknown): value is BaseLlmService {
  return value instanceof BaseLlmService;
}
