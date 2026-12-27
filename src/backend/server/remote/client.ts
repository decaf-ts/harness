import { existsSync } from "node:fs";
import { join } from "node:path";
import { CONNECTION_TYPES, HARNESS_CONNECTION_TYPE, type ConnectionType } from "../../../shared/updates";

/**
 * @description Command the owner runs to build the client page remote control serves
 * @type {string}
 * @const REMOTE_CLIENT_COMMAND
 * @category Server
 */
export const REMOTE_CLIENT_COMMAND = "npm run build:client";

/**
 * @description Environment variable that overrides the built client page folder
 * @summary Used by tests and deployments that keep the built page outside the
 * checkout; absent, the page is read from `build/client/browser`.
 * @type {string}
 * @const REMOTE_CLIENT_ROOT_ENV
 * @category Server
 */
export const REMOTE_CLIENT_ROOT_ENV = "HARNESS__REMOTE__CLIENT_ROOT";

/**
 * @description Folder holding the built client page (`index.html` and its assets)
 * @param {Record<string, string | undefined>} [source] environment source.
 * @param {string} [cwd] base folder of the checkout.
 * @return {string} the absolute or cwd-relative folder.
 * @function resolveRemoteClientRoot
 * @category Server
 */
export function resolveRemoteClientRoot(
  source: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd()
): string {
  const configured = (source[REMOTE_CLIENT_ROOT_ENV] ?? "").trim();
  return configured.length > 0 ? configured : join(cwd, "build", "client", "browser");
}

/**
 * @description Whether the built client page is present
 * @param {string} root the built client root.
 * @return {boolean} true when `index.html` exists in it.
 * @function remoteClientAvailable
 * @category Server
 */
export function remoteClientAvailable(root: string): boolean {
  return existsSync(join(root, "index.html"));
}

/**
 * @description Write the API address and an empty token into the built page
 * @summary The page served by the entry reaches the API under the same origin
 * at `/api`, so the API base is `<origin>/api` and no bearer token is sent:
 * the entry admitted the device by its cookie.
 * @param {string} html the built `index.html` text.
 * @param {{ connection?: ConnectionType }} [options] connection type forced for this page.
 * @return {string} the page with the globals written before the first script.
 * @function injectRemoteApi
 * @category Server
 */
export function injectRemoteApi(html: string, options: { connection?: ConnectionType } = {}): string {
  const forced =
    options.connection && CONNECTION_TYPES.includes(options.connection)
      ? ` globalThis.${HARNESS_CONNECTION_TYPE} = ${JSON.stringify(options.connection)};`
      : "";
  const script = `<script>globalThis.HARNESS_API_BASE_URL = location.origin + "/api"; globalThis.HARNESS_API_TOKEN = "";${forced}</script>`;
  const head = /<head[^>]*>/i.exec(html);
  if (head) {
    const at = head.index + head[0].length;
    return `${html.slice(0, at)}${script}${html.slice(at)}`;
  }
  return `${script}${html}`;
}
