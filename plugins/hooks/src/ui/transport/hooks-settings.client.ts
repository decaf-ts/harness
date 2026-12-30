/**
 * @module harness-hooks/ui/transport/hooks-settings.client
 * @description Fetch client for the hooks plugin REST surface.
 * @summary Implements {@link HooksSettingsTransport} over `GET /hooks/sources`,
 * `POST`/`DELETE /hooks/trust`, `POST /hooks/settings`, the plugin enable route,
 * and `GET /plugins` for the plugin status. Every request carries the bearer
 * token when one is configured; failures surface as harness errors.
 */
import { HarnessError } from "@decaf-ts/harness/shared";
import { isPlainObject } from "@decaf-ts/harness-plugin-sdk/utils";
import type {
  HookPluginStatus,
  HookSourcesResponse,
  HookTrustRequest,
  HookTrustResponse,
  HookUntrustRequest,
  HooksSettings,
  HooksSettingsTransport,
} from "../../shared/contracts";
import type {
  HookEntriesResponse,
  HookEntry,
  HookInput,
  HookPatch,
  HookScopeRef,
} from "../../shared/store";

/** Package name of the hooks plugin. */
export const HOOKS_PLUGIN_PACKAGE = "@decaf-ts/harness-hooks";
/** Manifest id of the hooks plugin. */
export const HOOKS_PLUGIN_ID = "hooks";

/** Optional overrides for {@link HooksSettingsClient}. */
export interface HooksSettingsClientOptions {
  /** Bearer token sent as `Authorization: Bearer <token>` when present. */
  token?: string;
  /** Fetch implementation; defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
  /** Reads the plugin statuses through the shared core service instead of `GET /plugins`. */
  pluginStatuses?: () => Promise<readonly unknown[]>;
}

/**
 * @description HTTP failure returned by a hooks route
 * @class HarnessHooksHttpError
 * @extends HarnessError
 */
export class HarnessHooksHttpError extends HarnessError {
  /** The server's `error` text; a stable code on the managed hook routes. */
  readonly detail: string;

  constructor(message: string, status: number, detail = "") {
    super(message, "HarnessHooksHttpError", status);
    this.detail = detail;
  }
}

/**
 * @description Client-side failure while calling a hooks route
 * @class HarnessHooksClientError
 * @extends HarnessError
 */
export class HarnessHooksClientError extends HarnessError {
  constructor(message: string) {
    super(message, "HarnessHooksClientError", 500);
  }
}

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function mapPluginStatus(value: unknown): HookPluginStatus | undefined {
  if (!isPlainObject(value)) return undefined;
  const config = value["config"];
  const current =
    isPlainObject(config) && isPlainObject(config["current"])
      ? config["current"]
      : isPlainObject(config)
        ? config
        : undefined;
  return {
    ...(typeof value["name"] === "string" ? { name: value["name"] } : {}),
    ...(typeof value["id"] === "string" ? { id: value["id"] } : {}),
    enabled: value["enabled"] === true,
    ...(current ? { config: current } : {}),
  };
}

/**
 * @description Fetch implementation of {@link HooksSettingsTransport}
 * @class HooksSettingsClient
 * @implements HooksSettingsTransport
 */
export class HooksSettingsClient implements HooksSettingsTransport {
  private readonly baseUrl: string;
  private readonly token?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly sharedStatuses?: () => Promise<readonly unknown[]>;

  /**
   * @param {string} baseUrl - Harness API base URL (trailing slashes stripped).
   * @param {HooksSettingsClientOptions} [options] - optional token, fetch and shared status overrides.
   */
  constructor(baseUrl: string, options: HooksSettingsClientOptions = {}) {
    this.sharedStatuses = options.pluginStatuses;
    this.baseUrl = String(baseUrl ?? "").replace(/\/+$/, "");
    const token = options.token;
    this.token =
      typeof token === "string" && token.trim().length > 0
        ? token.trim()
        : undefined;
    this.fetchImpl =
      options.fetchImpl ??
      ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
        globalThis.fetch(input, init));
  }

  /**
   * @description Read the resolved hook sources and live settings
   * @param {string} [workspace] - optional workspace directory scope.
   * @return {Promise<HookSourcesResponse>} the sources response.
   * @throws {HarnessHooksHttpError} on a non-2xx response.
   * @throws {HarnessHooksClientError} on a network or response-shape failure.
   */
  async sources(workspace?: string): Promise<HookSourcesResponse> {
    const query =
      typeof workspace === "string" && workspace.trim().length > 0
        ? `?workspace=${encodeURIComponent(workspace.trim())}`
        : "";
    const payload = await this.request("GET", `/hooks/sources${query}`);
    if (!isPlainObject(payload) || !Array.isArray(payload["sources"])) {
      throw new HarnessHooksClientError(
        "GET /hooks/sources returned an unexpected response"
      );
    }
    return payload as unknown as HookSourcesResponse;
  }

  /**
   * @description Trust a project source file at its sha256
   * @param {HookTrustRequest} request - workspace, source id and sha256.
   * @return {Promise<HookTrustResponse>} the trust response.
   */
  async trust(request: HookTrustRequest): Promise<HookTrustResponse> {
    const payload = await this.request("POST", "/hooks/trust", request);
    return payload as unknown as HookTrustResponse;
  }

  /**
   * @description Remove the trust of a project source file
   * @param {HookUntrustRequest} request - workspace and source id.
   * @return {Promise<HookTrustResponse>} the trust response.
   */
  async untrust(request: HookUntrustRequest): Promise<HookTrustResponse> {
    const payload = await this.request("DELETE", "/hooks/trust", request);
    return payload as unknown as HookTrustResponse;
  }

  /**
   * @description Save the hooks settings
   * @param {HooksSettings} config - full settings document.
   * @return {Promise<object>} `{ settings }` as saved.
   */
  async saveConfig(config: HooksSettings): Promise<{ settings: HooksSettings }> {
    return (await this.request("POST", "/hooks/settings", config)) as { settings: HooksSettings };
  }

  /**
   * @description Enable the hooks plugin
   * @return {Promise<HookPluginStatus>} the updated plugin status.
   */
  async enablePlugin(): Promise<HookPluginStatus> {
    const payload = await this.request(
      "POST",
      `/plugins/${encodeURIComponent(HOOKS_PLUGIN_PACKAGE)}/enable`
    );
    return mapPluginStatus(payload) ?? { enabled: true };
  }

  /**
   * @description Read the hooks plugin status including its saved configuration
   * @return {Promise<HookPluginStatus | undefined>} the status, or undefined when absent.
   */
  async pluginStatus(): Promise<HookPluginStatus | undefined> {
    const payload = this.sharedStatuses
      ? await this.sharedStatuses()
      : await this.request("GET", "/plugins");
    if (!Array.isArray(payload)) return undefined;
    const match = payload.find(
      (entry) =>
        isPlainObject(entry) &&
        (entry["name"] === HOOKS_PLUGIN_PACKAGE || entry["id"] === HOOKS_PLUGIN_ID)
    );
    return mapPluginStatus(match);
  }

  /**
   * @description Read the managed hooks of one scope
   * @param {HookScopeRef} scope - user scope, or a project file.
   * @return {Promise<HookEntriesResponse>} rows, projects and import candidates.
   */
  async entries(scope: HookScopeRef): Promise<HookEntriesResponse> {
    const query = scope.workspaceId
      ? `?workspaceId=${encodeURIComponent(scope.workspaceId)}&file=${scope.file ?? "settings.json"}`
      : "";
    return (await this.request("GET", `/hooks/entries${query}`)) as HookEntriesResponse;
  }

  /**
   * @description Create a hook
   * @param {object} body - scope, hook fields and `confirmed`.
   * @return {Promise<HookEntry>} the stored row.
   */
  async createHook(body: HookScopeRef & HookInput & { confirmed?: boolean }): Promise<HookEntry> {
    return (await this.request("POST", "/hooks/entries", body)) as HookEntry;
  }

  /**
   * @description Edit or switch a hook
   * @param {string} id - row id.
   * @param {object} body - scope, patch and `confirmed`.
   * @return {Promise<HookEntry>} the stored row.
   */
  async updateHook(id: string, body: HookScopeRef & HookPatch & { confirmed?: boolean }): Promise<HookEntry> {
    return (await this.request("POST", `/hooks/entries/${encodeURIComponent(id)}`, body)) as HookEntry;
  }

  /**
   * @description Delete a hook
   * @param {string} id - row id.
   * @param {HookScopeRef} scope - scope of the row.
   * @return {Promise<{ id: string }>} the removed id.
   */
  async deleteHook(id: string, scope: HookScopeRef): Promise<{ id: string }> {
    return (await this.request("DELETE", `/hooks/entries/${encodeURIComponent(id)}`, scope)) as { id: string };
  }

  /**
   * @description Import one candidate, switched off
   * @param {object} body - target scope and candidate id.
   * @return {Promise<HookEntry>} the stored row.
   */
  async importHook(body: HookScopeRef & { candidateId: string }): Promise<HookEntry> {
    return (await this.request("POST", "/hooks/import", body)) as HookEntry;
  }

  private async request(
    method: "GET" | "POST" | "DELETE",
    path: string,
    body?: unknown
  ): Promise<unknown> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (this.token) headers["Authorization"] = `Bearer ${this.token}`;
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (error) {
      throw new HarnessHooksClientError(
        `Hooks request ${method} ${path} failed: network error: ${errorMessageOf(error)}`
      );
    }
    if (!response.ok) {
      const detail = await this.responseErrorDetail(response);
      throw new HarnessHooksHttpError(
        `Hooks request ${method} ${path} failed with HTTP ${response.status}${detail ? `: ${detail}` : ""}`,
        response.status,
        detail
      );
    }
    try {
      return await response.json();
    } catch (error) {
      throw new HarnessHooksClientError(
        `Hooks request ${method} ${path} returned an unreadable response: ${errorMessageOf(error)}`
      );
    }
  }

  private async responseErrorDetail(response: Response): Promise<string> {
    try {
      const payload = (await response.json()) as Record<string, unknown>;
      if (payload && typeof payload["error"] === "string" && payload["error"].trim()) {
        return payload["error"].trim();
      }
      if (payload && typeof payload["message"] === "string" && payload["message"].trim()) {
        return payload["message"].trim();
      }
    } catch {
      // A non-JSON error body carries no extra detail.
    }
    return "";
  }
}
