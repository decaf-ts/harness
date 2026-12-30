/**
 * @module harness-open-in-app/ui/transport/open-in-app.client
 * @description Default HTTP client of the open-in-app plugin.
 * @summary Implements {@link OpenInAppTransport} over `GET /open-in-app/apps`, the icon route of each
 * discovered application and `POST /open-in-app/launch`. Every request carries the
 * `Authorization: Bearer <token>` header when a token is configured. The checks of each
 * application, the reading of the refusal reason and the icon data URL live here; a network
 * failure rejects, and the screen shows its message.
 */
import { READ_ITEM, type HarnessReads } from "@decaf-ts/harness/shared";
import type {
  OpenInApp,
  OpenInAppKind,
  OpenInAppLaunchResponse,
  OpenInAppTransport,
} from "../../shared/contracts";

const KINDS: readonly OpenInAppKind[] = ["file-manager", "terminal", "editor"];

/** Thrown inside a cached read when the server refused it, so the read cache does not hold the refusal. */
const REFUSED = Symbol("open-in-app: refused");

function isOpenInApp(value: unknown): value is OpenInApp {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["id"] === "string" &&
    record["id"].length > 0 &&
    typeof record["name"] === "string" &&
    typeof record["kind"] === "string" &&
    KINDS.includes(record["kind"] as OpenInAppKind) &&
    (record["icon"] === null || typeof record["icon"] === "string")
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return globalThis.btoa(binary);
}

/** Optional overrides for {@link OpenInAppClient}. */
export interface OpenInAppClientOptions {
  /** Bearer token; no `Authorization` header when absent. */
  token?: string;
  /** Fetch implementation; defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
  /** In-memory read cache of the page; without it every read asks the server. */
  reads?: HarnessReads;
}

/**
 * @description HTTP client of the open-in-app plugin routes
 * @summary Reads the discovered applications, their icons as data URLs and the launch receipt.
 * @class OpenInAppClient
 * @implements {OpenInAppTransport}
 */
export class OpenInAppClient implements OpenInAppTransport {
  private readonly base: string;

  constructor(baseUrl: string, private readonly options: OpenInAppClientOptions = {}) {
    this.base = baseUrl.replace(/\/+$/, "");
  }

  /**
   * @description List the applications discovered on the machine
   * @summary Calls `GET /open-in-app/apps`. A refusal or `404` gives nothing and is not held by the
   * read cache; a network failure rejects.
   * @return {Promise<OpenInApp[] | undefined>} the valid rows, or `undefined`.
   */
  async apps(): Promise<OpenInApp[] | undefined> {
    const load = async (): Promise<OpenInApp[]> => {
      const response = await this.send(`${this.base}/open-in-app/apps`, {
        headers: this.headers(false),
      });
      if (!response.ok) throw REFUSED;
      const body = (await response.json()) as { apps?: unknown } | null;
      return Array.isArray(body?.apps) ? body.apps.filter(isOpenInApp) : [];
    };
    const read = this.options.reads
      ? this.options.reads.read(READ_ITEM.OpenInApp, "/open-in-app/apps", load)
      : load();
    try {
      return await read;
    } catch (error) {
      if (error === REFUSED) return undefined;
      throw error;
    }
  }

  /**
   * @description Read the icon of an application as a data URL
   * @summary Calls the icon route the application names. A refusal, no icon or empty bytes give
   * nothing.
   * @param {OpenInApp} app - discovered application.
   * @return {Promise<string | undefined>} the data URL, or `undefined`.
   */
  async icon(app: OpenInApp): Promise<string | undefined> {
    if (!app.icon) return undefined;
    const response = await this.send(this.absolute(app.icon), {
      headers: this.headers(false),
    });
    if (!response.ok) return undefined;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.byteLength) return undefined;
    const contentType = response.headers.get("content-type") || "image/png";
    return `data:${contentType};base64,${bytesToBase64(bytes)}`;
  }

  /**
   * @description Launch an application on a registered workspace folder
   * @summary Calls `POST /open-in-app/launch`. A refusal gives its reason, or `HTTP <status>` when
   * the body names none; a successful launch gives nothing.
   * @param {string} workspaceId - registered workspace id.
   * @param {string} appId - discovered application id.
   * @return {Promise<string | undefined>} the reason of a refusal, or `undefined`.
   */
  async launch(workspaceId: string, appId: string): Promise<string | undefined> {
    try {
      const response = await this.send(`${this.base}/open-in-app/launch`, {
        method: "POST",
        headers: this.headers(true),
        body: JSON.stringify({ workspaceId, appId }),
      });
      if (!response.ok) return this.errorReason(response);
      await (response.json() as Promise<OpenInAppLaunchResponse>).catch(
        () => undefined
      );
      return undefined;
    } finally {
      this.options.reads?.drop(READ_ITEM.OpenInApp);
    }
  }

  private send(input: string, init?: RequestInit): Promise<Response> {
    return (this.options.fetchImpl ?? globalThis.fetch)(input, init);
  }

  private absolute(path: string): string {
    if (/^https?:\/\//i.test(path)) return path;
    return `${this.base}${path.startsWith("/") ? path : `/${path}`}`;
  }

  private headers(json: boolean): Record<string, string> {
    const headers: Record<string, string> = {};
    if (json) headers["content-type"] = "application/json";
    const token = this.options.token;
    if (token) headers["authorization"] = `Bearer ${token}`;
    return headers;
  }

  private async errorReason(response: Response): Promise<string> {
    try {
      const body = (await response.json()) as {
        error?: unknown;
        message?: unknown;
      } | null;
      for (const candidate of [body?.error, body?.message]) {
        if (typeof candidate !== "string") continue;
        const reason = candidate
          .trim()
          .replace(/^\[[^\]]+\]\[\d+\]\s*/, "");
        if (reason) return reason;
      }
    } catch {
      // Non-JSON error body; fall back to the status.
    }
    return `HTTP ${response.status}`;
  }
}
