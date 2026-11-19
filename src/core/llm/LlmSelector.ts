import "reflect-metadata";
import {
  ClientBasedService,
  service,
  type ContextualArgs,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import {
  BaseLlmService,
  findLlmConfig,
  resolveConfiguredLlmProvider,
  resolveLlmConfig,
  type LlmChunkHandler,
  type LlmProvider,
  type LlmRequest,
  type LlmResponse,
  type LlmServiceConfig,
} from "./LlmService.js";
import { DeepSeekLlmService } from "./DeepSeekLlmService.js";
import { MockLlmService } from "./MockLlmService.js";

/**
 * @description LLM provider selector and delegation service
 * @summary Decaf service `harness-llm`. At boot it resolves the provider from
 * explicit configuration or `harness.llm.provider`, instantiates the matching
 * {@link MockLlmService} or {@link DeepSeekLlmService}, boots it, and keeps it
 * as its client. Streaming and model selection then delegate to that provider.
 * @class LlmSelector
 * @category Llm
 * @extends {ClientBasedService}
 */
@service("harness-llm")
export class LlmSelector extends ClientBasedService<
  BaseLlmService,
  LlmServiceConfig
> {
  /**
   * @description Create the selector; no provider is bound until `boot`/`initialize`
   */
  constructor() {
    super();
  }

  /**
   * @description Select, configure, and boot the configured LLM provider
   * @summary Prefers an explicit `LlmServiceConfig` found in the contextual
   * arguments, otherwise reads the environment provider. The chosen provider
   * service is booted before being returned as the client.
   * @param {...ContextualArgs} args - contextual arguments that may carry an explicit config.
   * @return {Promise<Object>} resolves to `{ config, client }` with the resolved
   * configuration and the booted provider service.
   * @method
   */
  async initialize(
    ...args: ContextualArgs<any>
  ): Promise<{ config: LlmServiceConfig; client: BaseLlmService }> {
    const { log } = (await this.logCtx(args, "initialize", true)).for(
      this.initialize
    );
    const explicit = findLlmConfig(args);
    const provider: LlmProvider =
      explicit?.provider ?? resolveConfiguredLlmProvider();
    const config = {
      ...resolveLlmConfig(provider, explicit),
      provider,
    };
    const service =
      provider === "mock" ? new MockLlmService() : new DeepSeekLlmService();
    await service.boot(config);
    log.info(`Selected ${provider} LLM provider`, {
      model: config.model,
      responses: config.responses?.length ?? 0,
    });
    return { config, client: service };
  }

  /**
   * @description Provider selected at boot
   * @return {LlmProvider} the active provider identifier.
   * @throws {InternalError} when the selector has not been booted.
   */
  get provider(): LlmProvider {
    return this.config.provider;
  }

  /**
   * @description Booted provider service backing this selector
   * @return {BaseLlmService} the active provider service.
   * @throws {InternalError} when the selector has not been booted.
   */
  get providerService(): BaseLlmService {
    return this.client;
  }

  /**
   * @description Model name reported by the active provider
   * @return {string} the configured model identifier.
   * @throws {InternalError} when the selector has not been booted.
   */
  get modelName(): string {
    return this.client.modelName;
  }

  /**
   * @description Whether both the provider client and configuration are bound
   * @return {boolean} true when the selector can stream without booting.
   */
  get ready(): boolean {
    return !!this._client && !!this._config;
  }

  /**
   * @description Boot the selector when it is not already ready
   * @summary No-op when {@link LlmSelector.ready} is true; otherwise awaits the
   * service boot, which selects and boots the provider.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>}
   * @method
   */
  async ensureReady(...args: MaybeContextualArg<any>): Promise<void> {
    if (this.ready) return;
    await this.boot(...args);
  }

  /**
   * @description Stream a completion through the selected provider
   * @summary Logs the delegation and forwards the request, chunk callback, and
   * contextual arguments unchanged to the provider service.
   * @param {LlmRequest} request - the completion request.
   * @param {LlmChunkHandler} onChunk - callback invoked for each stream chunk.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<LlmResponse>} the finalized provider response.
   * @throws {InternalError} when the selector has not been booted.
   * @throws {LlmServiceError} when the provider rejects or fails the stream.
   * @method
   */
  async stream(
    request: LlmRequest,
    onChunk: LlmChunkHandler,
    ...args: MaybeContextualArg<any>
  ): Promise<LlmResponse> {
    const { log } = (await this.logCtx(args, "stream", true)).for(
      this.stream
    );
    log.debug(`Delegating completion to the ${this.provider} provider`, {
      model: this.modelName,
    });
    return this.client.stream(request, onChunk, ...args);
  }

  /**
   * @description Shut down the selected provider and this service
   * @summary Closes the provider service when one is bound, then performs the
   * base shutdown that clears the client and configuration.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>}
   * @method
   */
  override async shutdown(...args: MaybeContextualArg<any>): Promise<void> {
    if (this._client) {
      await this.client.shutdown(...args);
    }
    await super.shutdown(...args);
  }
}
