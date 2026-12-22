/**
 * @module harness-webhook/ui/transport/webhook-settings.client
 * @description Fetch client for the webhook plugin REST surface.
 * @summary Implements {@link WebhookSettingsTransport} over
 * `GET /webhooks/settings`, the plugin config and enable routes, and
 * `GET /plugins` for the saved plugin status. Every request carries the bearer
 * token when one is configured; failures surface as harness errors.
 */
import { HarnessError } from "@decaf-ts/harness/shared";
import type {
  WebhookPluginStatus,
  WebhookSettings,
  WebhookSettingsResponse,
  WebhookSettingsTransport,
} from "../../shared/contracts";

/** Package name of the webhook plugin. */
export const WEBHOOK_PLUGIN_PACKAGE = "@decaf-ts/harness-webhook";
/** Manifest id of the webhook plugin. */
export const WEBHOOK_PLUGIN_ID = "webhook";

/** Optional overrides for {@link WebhookSettingsClient}. */
export interface WebhookSettingsClientOptions {
  /** Bearer token sent as `Authorization: Bearer <token>` when present. */
  token?: string;
  /** Fetch implementation; defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
}

/**
 * @description HTTP failure returned by a webhook route
 * @class HarnessWebhookHttpError
 * @extends HarnessError
 */
export class HarnessWebhookHttpError extends HarnessError {
  constructor(message: string, status: number) {
    super(message, "HarnessWebhookHttpError", status);
  }
}

/**
 * @description Client-side failure while calling a webhook route
 * @class HarnessWebhookClientError
 * @extends HarnessError
 */
export class HarnessWebhookClientError extends HarnessError {
  constructor(message: string) {
    super(message, "HarnessWebhookClientError", 500);
  }
}

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function mapPluginStatus(value: unknown): WebhookPluginStatus | undefined {
  if (!isRecord(value)) return undefined;
  const config = value["config"];
  const current =
    isRecord(config) && isRecord(config["current"])
      ? config["current"]
      : isRecord(config)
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
 * @description Fetch implementation of {@link WebhookSettingsTransport}
 * @class WebhookSettingsClient
 * @implements WebhookSettingsTransport
 */
export class WebhookSettingsClient implements WebhookSettingsTransport {
  private readonly baseUrl: string;
  private readonly token?: string;
  private readonly fetchImpl: typeof fetch;

  /**
   * @param {string} baseUrl - Harness API base URL (trailing slashes stripped).
   * @param {WebhookSettingsClientOptions} [options] - optional token and fetch overrides.
   */
  constructor(baseUrl: string, options: WebhookSettingsClientOptions = {}) {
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
   * @description Read the effective webhook settings and rule ids
   * @return {Promise<WebhookSettingsResponse>} the settings response.
   * @throws {HarnessWebhookHttpError} on a non-2xx response.
   * @throws {HarnessWebhookClientError} on a network or response-shape failure.
   */
  async settings(): Promise<WebhookSettingsResponse> {
    const payload = await this.request("GET", "/webhooks/settings");
    if (
      !isRecord(payload) ||
      !isRecord(payload["settings"]) ||
      !Array.isArray(payload["rules"])
    ) {
      throw new HarnessWebhookClientError(
        "GET /webhooks/settings returned an unexpected response"
      );
    }
    return payload as unknown as WebhookSettingsResponse;
  }

  /**
   * @description Save the webhook plugin configuration
   * @param {WebhookSettings} config - full settings document.
   * @return {Promise<WebhookPluginStatus>} the updated plugin status.
   */
  async saveConfig(config: WebhookSettings): Promise<WebhookPluginStatus> {
    const payload = await this.request(
      "POST",
      `/plugins/${encodeURIComponent(WEBHOOK_PLUGIN_PACKAGE)}/config`,
      { config }
    );
    return mapPluginStatus(payload) ?? { enabled: config.enabled };
  }

  /**
   * @description Enable the webhook plugin
   * @return {Promise<WebhookPluginStatus>} the updated plugin status.
   */
  async enablePlugin(): Promise<WebhookPluginStatus> {
    const payload = await this.request(
      "POST",
      `/plugins/${encodeURIComponent(WEBHOOK_PLUGIN_PACKAGE)}/enable`
    );
    return mapPluginStatus(payload) ?? { enabled: true };
  }

  /**
   * @description Read the webhook plugin status including its saved configuration
   * @return {Promise<WebhookPluginStatus | undefined>} the status, or undefined when absent.
   */
  async pluginStatus(): Promise<WebhookPluginStatus | undefined> {
    const payload = await this.request("GET", "/plugins");
    if (!Array.isArray(payload)) return undefined;
    const match = payload.find(
      (entry) =>
        isRecord(entry) &&
        (entry["name"] === WEBHOOK_PLUGIN_PACKAGE ||
          entry["id"] === WEBHOOK_PLUGIN_ID)
    );
    return mapPluginStatus(match);
  }

  private async request(
    method: "GET" | "POST",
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
      throw new HarnessWebhookClientError(
        `Webhook request ${method} ${path} failed: network error: ${errorMessageOf(error)}`
      );
    }
    if (!response.ok) {
      const detail = await this.responseErrorDetail(response);
      throw new HarnessWebhookHttpError(
        `Webhook request ${method} ${path} failed with HTTP ${response.status}${detail ? `: ${detail}` : ""}`,
        response.status
      );
    }
    try {
      return await response.json();
    } catch (error) {
      throw new HarnessWebhookClientError(
        `Webhook request ${method} ${path} returned an unreadable response: ${errorMessageOf(error)}`
      );
    }
  }

  private async responseErrorDetail(response: Response): Promise<string> {
    try {
      const payload = (await response.json()) as Record<string, unknown>;
      if (
        payload &&
        typeof payload["error"] === "string" &&
        payload["error"].trim()
      ) {
        return payload["error"].trim();
      }
      if (
        payload &&
        typeof payload["message"] === "string" &&
        payload["message"].trim()
      ) {
        return payload["message"].trim();
      }
    } catch {
      // A non-JSON error body carries no extra detail.
    }
    return "";
  }
}
