import { Environment } from "../../environments/environment";
import type { HarnessUiEnv } from "../../environments/types";

/** Minimal mutable global scope the environment is published on. */
type GlobalScope = Record<string, unknown>;

/**
 * @description Read a configured string value
 * @summary Trims the value and treats non-strings and blanks as unset.
 * @param {unknown} value - the configured value.
 * @return {string} the trimmed string, or an empty string.
 * @function configuredString
 */
function configuredString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * @description Build the API base from the generated coordinates
 * @summary Joins `protocol` and `host`; an incomplete pair yields an empty
 * string so the caller can skip the global.
 * @param {HarnessUiEnv["api"] | undefined} api - the generated api coordinates.
 * @return {string} the derived base URL, or an empty string.
 * @function deriveApiBase
 */
function deriveApiBase(api: HarnessUiEnv["api"] | undefined): string {
  const host = configuredString(api?.host);
  const protocol = configuredString(api?.protocol);
  return host && protocol ? `${protocol}://${host}` : "";
}

/**
 * @description Publish one browser global
 * @summary Writes the value only when it is set and the embedding page has not
 * already defined that global; the deployment page always wins.
 * @param {Record<string, unknown>} scope - the global scope to publish on.
 * @param {string} key - the global name.
 * @param {unknown} value - the configured value.
 * @return {void}
 * @function publishGlobal
 */
function publishGlobal(
  scope: GlobalScope,
  key: string,
  value: unknown,
): void {
  if (value === undefined || value === null) return;
  if (typeof value === "string" && value.trim() === "") return;
  if (scope[key] !== undefined && scope[key] !== null) return;
  scope[key] = value;
}

/**
 * @description Publish the generated client environment as browser globals
 * @summary Sets `HARNESS_API_BASE_URL`, `HARNESS_API_TOKEN`,
 * `HARNESS_PLUGIN_UI_BASE`, `HARNESS_PLUGIN_ASSET_BASE`,
 * `HARNESS_PLUGIN_STYLESHEET_ORIGINS`, `HARNESS_PLUGIN_UI_DYNAMIC` and
 * `DECAF__I18N__ENABLED` from the generated `Environment` values. Empty
 * configured values are skipped, an empty `api.baseUrl` is derived from
 * `protocol://host`, and a global already defined by the embedding page is
 * never overwritten. Call it once before `bootstrapApplication`.
 * @param {HarnessUiEnv} [environment] - the generated environment.
 * @param {Record<string, unknown>} [scope] - the global scope to publish on.
 * @return {void}
 * @function applyEnvironmentToGlobals
 */
export function applyEnvironmentToGlobals(
  environment: HarnessUiEnv = Environment,
  scope: GlobalScope = globalThis as unknown as GlobalScope,
): void {
  const client = environment.client ?? {};
  const apiBase =
    configuredString(environment.api?.baseUrl) ||
    deriveApiBase(environment.api);

  publishGlobal(scope, "HARNESS_API_BASE_URL", apiBase);
  publishGlobal(scope, "HARNESS_API_TOKEN", configuredString(client.apiToken));
  publishGlobal(
    scope,
    "HARNESS_PLUGIN_UI_BASE",
    configuredString(client.pluginUiBase),
  );
  publishGlobal(
    scope,
    "HARNESS_PLUGIN_ASSET_BASE",
    configuredString(client.pluginAssetBase),
  );
  publishGlobal(
    scope,
    "HARNESS_PLUGIN_STYLESHEET_ORIGINS",
    configuredString(client.pluginStylesheetOrigins),
  );
  publishGlobal(scope, "HARNESS_PLUGIN_UI_DYNAMIC", client.pluginUiDynamic);
  publishGlobal(scope, "DECAF__I18N__ENABLED", client.i18nEnabled);
}
