/**
 * @module harness-providers/ui/transport/providers.client
 * @description HTTP client of the providers plugin.
 */
import { READ_ITEM, type HarnessReads, type LlmProviderDescriptor } from "@decaf-ts/harness/shared";
import type {
  ProviderConnectionTestResult,
  ProviderDefaultView,
  ProviderModelTestRequest,
  ProviderModelTestResult,
  ProviderModelsRequest,
  ProviderModelsResult,
  ProviderPinnedSession,
  ProviderRemovalResult,
  ProviderSettingsView,
  ProviderUpdateRequest,
  ProviderWriteRequest,
  SessionLike,
} from "../../shared/contracts";
import type { ProvidersTransport } from "./providers.transport";
import { requestJson } from "./request";

/** Optional overrides for {@link ProvidersClient}. */
export interface ProvidersClientOptions {
  /** Bearer token sent with every request when present. */
  token?: string;
  /** Fetch implementation; defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
  /** In-memory read cache of the page; without it every read asks the server. */
  reads?: HarnessReads;
}

/**
 * @description Fetch implementation of {@link ProvidersTransport}
 * @class ProvidersClient
 * @implements ProvidersTransport
 * @category Providers
 */
export class ProvidersClient implements ProvidersTransport {
  private readonly baseUrl: string;

  /**
   * @param {string} baseUrl - Harness API base URL.
   * @param {ProvidersClientOptions} [options] - token and fetch overrides.
   */
  constructor(
    baseUrl: string,
    private readonly options: ProvidersClientOptions = {}
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  list(): Promise<ProviderSettingsView[]> {
    return this.request("GET", "/providers");
  }

  available(): Promise<LlmProviderDescriptor[]> {
    return this.request("GET", "/ai/providers");
  }

  /**
   * @description Create a provider
   * @summary Drops the held default after the write, also when the server refuses; the server may
   * clear or change the stored default on any provider write.
   * @param {ProviderWriteRequest} body - provider fields.
   * @return {Promise<ProviderSettingsView>} the stored provider.
   */
  async create(body: ProviderWriteRequest): Promise<ProviderSettingsView> {
    try {
      return await this.request("POST", "/providers", body);
    } finally {
      this.options.reads?.drop(READ_ITEM.ProviderDefault);
    }
  }

  /**
   * @description Update a provider
   * @summary Drops the held default after the write, also when the server refuses; an update that
   * disables the provider or drops its default model clears it on the server.
   * @param {string} id - provider id.
   * @param {ProviderUpdateRequest} body - fields to change.
   * @return {Promise<ProviderSettingsView>} the stored provider.
   */
  async update(id: string, body: ProviderUpdateRequest): Promise<ProviderSettingsView> {
    try {
      return await this.request("PUT", this.path(id), body);
    } finally {
      this.options.reads?.drop(READ_ITEM.ProviderDefault);
    }
  }

  /**
   * @description Remove a provider
   * @summary Drops the held default after the write, also when the server refuses; removing the
   * default provider clears the stored default on the server.
   * @param {string} id - provider id.
   * @return {Promise<ProviderRemovalResult>} the removal receipt.
   */
  async remove(id: string): Promise<ProviderRemovalResult> {
    try {
      return await this.request("DELETE", this.path(id));
    } finally {
      this.options.reads?.drop(READ_ITEM.ProviderDefault);
    }
  }

  test(id: string): Promise<ProviderConnectionTestResult> {
    return this.request("POST", `${this.path(id)}/test`);
  }

  testModel(id: string, model: string): Promise<ProviderModelTestResult> {
    return this.request("POST", `${this.path(id)}/test-model`, { model });
  }

  testModelInForm(request: ProviderModelTestRequest): Promise<ProviderModelTestResult> {
    return this.request("POST", "/providers/test-model", request);
  }

  models(body: ProviderModelsRequest): Promise<ProviderModelsResult> {
    return this.request("POST", "/providers/models", body);
  }

  /**
   * @description Read the default provider and model
   * @summary Held by the read cache when one is given; `undefined` while no complete default is stored.
   * @return {Promise<ProviderDefaultView | undefined>} the default, or `undefined`.
   */
  async getDefault(): Promise<ProviderDefaultView | undefined> {
    const load = async (): Promise<ProviderDefaultView | undefined> => {
      const stored = await this.request<ProviderDefaultView | null | undefined>(
        "GET",
        "/providers/default"
      );
      return stored?.provider && stored.model ? stored : undefined;
    };
    return this.options.reads
      ? this.options.reads.read(READ_ITEM.ProviderDefault, "/providers/default", load)
      : load();
  }

  /**
   * @description Store the default provider and model
   * @summary Drops the held default, also when the server refuses; the provider list is never held.
   * @param {string} provider - provider id.
   * @param {string} [model] - model id; the server takes the provider's own when absent.
   * @return {Promise<ProviderDefaultView>} the stored default.
   */
  async setDefault(provider: string, model?: string): Promise<ProviderDefaultView> {
    try {
      return await this.request("PUT", "/providers/default", { provider, model });
    } finally {
      this.options.reads?.drop(READ_ITEM.ProviderDefault);
    }
  }

  async pinnedSessions(
    provider: ProviderSettingsView
  ): Promise<ProviderPinnedSession[]> {
    const sessions = await this.request<SessionLike[]>("GET", "/sessions");
    const models = new Set(provider.models.map((model) => model.id));
    return sessions.flatMap((session) =>
      session.model &&
      models.has(session.model) &&
      (!session.provider || session.provider === provider.id)
        ? [
            {
              sessionId: session.sessionId,
              title: session.title?.trim() || session.sessionId,
              model: session.model,
            },
          ]
        : []
    );
  }

  private path(id: string): string {
    return `/providers/${encodeURIComponent(id)}`;
  }

  private request<T>(method: string, path: string, body?: unknown): Promise<T> {
    return requestJson<T>(this.baseUrl, this.options, method, path, body);
  }
}
