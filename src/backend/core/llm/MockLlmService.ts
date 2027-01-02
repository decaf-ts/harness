import "reflect-metadata";
import { service, type MaybeContextualArg } from "@decaf-ts/core";
import { BaseLlmService } from "./LlmService";
import { MOCK_LLM_MODEL } from "./constants";
import { MockLlmClient } from "./MockLlmClient";
import { resolveLlmConfig } from "./config";
import { type LlmClient, type LlmOfflineResponse, type LlmServiceConfig } from "./interfaces";
import { type LlmProvider } from "./types";
import { LlmServiceError } from "../../../shared/errors";
import { withHarnessContext } from "../context";

/**
 * @description Deterministic offline LLM provider service
 * @summary Decaf service `harness-llm-mock`. A product provider, not a test
 * double: it replays scripted responses supplied at boot or through
 * {@link MockLlmService.enqueue}, and falls back to a deterministic reply that
 * echoes the last user message. No network or API key is involved.
 * @class MockLlmService
 * @category Llm
 * @extends {BaseLlmService}
 */
@service("harness-llm-mock")
export class MockLlmService extends BaseLlmService {
  /**
   * @description Provider identifier reported by this service
   * @type {LlmProvider}
   * @readonly
   */
  protected readonly providerId: LlmProvider = "mock";

  /**
   * @description Resolve the effective mock configuration
   * @summary Merges explicit configuration with environment values and provider
   * defaults, forces the `mock` provider, and falls back to the default mock
   * model when no model is configured.
   * @param {LlmServiceConfig} [explicit] - optional explicit configuration.
   * @return {LlmServiceConfig} the resolved configuration.
   * @method
   */
  protected resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig {
    const resolved = resolveLlmConfig("mock", explicit);
    return {
      ...resolved,
      provider: "mock",
      model: resolved.model || MOCK_LLM_MODEL,
    };
  }

  /**
   * @description Build the scripted mock client
   * @summary Seeds the client with the responses provided in `config.responses`;
   * further responses are appended through {@link MockLlmService.enqueue}.
   * @param {LlmServiceConfig} config - the resolved provider configuration.
   * @return {LlmClient} a client that replays the scripted response queue.
   * @method
   */
  protected createClient(config: LlmServiceConfig): LlmClient {
    return new MockLlmClient(config, config.responses ?? []);
  }

  /**
   * @description The active mock client
   * @return {MockLlmClient} the underlying scripted client.
   * @throws {InternalError} when the service has not been booted.
   */
  get mockClient(): MockLlmClient {
    return this.client as MockLlmClient;
  }

  /**
   * @description Number of scripted responses not yet consumed
   * @return {number} the pending response count, or 0 before the service is ready.
   */
  get pendingResponses(): number {
    return this.ready ? this.mockClient.pending : 0;
  }

  /**
   * @description Append a response to the end of the script queue
   * @summary Queued responses are consumed in order by subsequent streams.
   * The service must already be initialized, otherwise queueing is rejected
   * rather than silently dropped.
   * @param {LlmOfflineResponse} response - the response script to append.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {void}
   * @throws {LlmServiceError} when the service has not been initialized.
   * @method
   */
  enqueue(
    response: LlmOfflineResponse,
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withHarnessContext(args), this.enqueue);
    if (!this.ready) {
      throw new LlmServiceError(
        "Mock LLM service must be initialized before queueing responses"
      );
    }
    this.mockClient.enqueue(response);
    log.debug("Queued mock LLM response", {
      pending: this.pendingResponses,
    });
  }
}
