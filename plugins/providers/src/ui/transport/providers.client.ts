/**
 * @module harness-providers/ui/transport/providers.client
 * @description HTTP client of the providers plugin.
 */
import { HarnessError, type LlmProviderDescriptor } from "@decaf-ts/harness/shared";
import type {
  ProviderConnectionTestResult,
  ProviderDefaultView,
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

/** Optional overrides for {@link ProvidersClient}. */
export interface ProvidersClientOptions {
  /** Bearer token sent with every request when present. */
  token?: string;
  /** Fetch implementation; defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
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

  create(body: ProviderWriteRequest): Promise<ProviderSettingsView> {
    return this.request("POST", "/providers", body);
  }

  update(id: string, body: ProviderUpdateRequest): Promise<ProviderSettingsView> {
    return this.request("PUT", this.path(id), body);
  }

  remove(id: string): Promise<ProviderRemovalResult> {
    return this.request("DELETE", this.path(id));
  }

  test(id: string): Promise<ProviderConnectionTestResult> {
    return this.request("POST", `${this.path(id)}/test`);
  }

  testModel(id: string, model: string): Promise<ProviderModelTestResult> {
    return this.request("POST", `${this.path(id)}/test-model`, { model });
  }

  models(body: ProviderModelsRequest): Promise<ProviderModelsResult> {
    return this.request("POST", "/providers/models", body);
  }

  async getDefault(): Promise<ProviderDefaultView | undefined> {
    const stored = await this.request<ProviderDefaultView | null | undefined>(
      "GET",
      "/providers/default"
    );
    return stored?.provider && stored.model ? stored : undefined;
  }

  setDefault(provider: string, model?: string): Promise<ProviderDefaultView> {
    return this.request("PUT", "/providers/default", { provider, model });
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

  /**
   * Sends one request. A refused one throws the server's own message, which the
   * screen shows; it never carries the key.
   */
  private async request<T>(
    method: string,
    path: string,
    body?: unknown
  ): Promise<T> {
    const { token, fetchImpl } = this.options;
    const response = await (fetchImpl ?? globalThis.fetch.bind(globalThis))(
      this.baseUrl + path,
      {
        method,
        headers: {
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }
    );
    const text = await response.text();
    let answer: any;
    try {
      answer = text ? JSON.parse(text) : undefined;
    } catch {
      answer = undefined;
    }
    if (!response.ok) {
      const reason = answer?.message ?? answer?.error;
      throw new HarnessError(
        typeof reason === "string" && reason ? reason : `HTTP ${response.status}`,
        "ProvidersRequestError",
        response.status
      );
    }
    return answer as T;
  }
}
