/**
 * @module harness-browser/ui/transport/browser-settings-client
 * @description The two settings calls of the panel menu: injection token and HTTP client.
 */
import { InjectionToken } from "@angular/core";
import type { IBrowserHostSettings } from "../../shared/protocol.js";
import { authorization } from "../helpers/event-stream.js";

/** Server address and token of one call. */
export interface IBrowserSettingsRequest {
  /** Base URL of the harness server (empty string for the current origin). */
  readonly baseUrl?: string;
  /** Optional bearer token. */
  readonly token?: string;
}

/** Reads and writes the browser settings of the host. */
export interface IBrowserSettingsClient {
  /** Resolves `undefined` when the settings cannot be read. */
  read(request: IBrowserSettingsRequest): Promise<IBrowserHostSettings | undefined>;
  /** Stores the `headless` setting; the server restarts its browsers in the new mode. Never rejects. */
  writeHeadless(headless: boolean, request: IBrowserSettingsRequest): Promise<void>;
}

/**
 * @description Create the client of `GET` and `PUT /browser/settings`.
 * @returns {IBrowserSettingsClient} client instance.
 * @function createHttpBrowserSettingsClient
 */
export function createHttpBrowserSettingsClient(): IBrowserSettingsClient {
  const url = (request: IBrowserSettingsRequest): string =>
    `${(request.baseUrl ?? "").replace(/\/$/u, "")}/browser/settings`;
  return {
    async read(request) {
      try {
        const response = await fetch(url(request), { headers: authorization(request.token) });
        if (!response.ok) return undefined;
        const body = (await response.json()) as { settings?: { headless?: unknown }; display?: unknown };
        const headless = body.settings?.headless;
        return typeof headless === "boolean" ? { headless, display: body.display !== false } : undefined;
      } catch {
        return undefined;
      }
    },
    async writeHeadless(headless, request) {
      try {
        await fetch(url(request), {
          method: "PUT",
          headers: { "content-type": "application/json", ...authorization(request.token) },
          body: JSON.stringify({ settings: { headless } }),
        });
      } catch {
        // The menu reads the setting again the next time it opens, so a lost write shows there.
      }
    },
  };
}

/**
 * @description Client of the settings; an application or a spec provides another one.
 * @const BROWSER_SETTINGS_CLIENT
 */
export const BROWSER_SETTINGS_CLIENT = new InjectionToken<IBrowserSettingsClient>("BROWSER_SETTINGS_CLIENT", {
  providedIn: "root",
  factory: createHttpBrowserSettingsClient,
});
