import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { redactSecrets } from "@decaf-ts/harness-plugin-sdk";
import { HarnessError } from "../../core/errors";
import type { ContributionRegistry } from "../../plugins/contributions/ContributionRegistry";
import type { PluginLoaderService } from "../../plugins/PluginLoaderService";

/**
 * @description Upper bound, in bytes, for a plugin README/CHANGELOG read
 * @summary Keeps a hostile or accidentally huge document from exhausting the
 * server or flooding the client detail page; larger files are truncated at a
 * UTF-8 safe boundary. When the cap is hit, `readmeTruncated` is set so the UI
 * can tell the reader the document was shortened.
 * @type {number}
 * @const MAX_DOCUMENT_BYTES
 * @category Server
 */
const MAX_DOCUMENT_BYTES = 256 * 1024;

/**
 * @description One plugin contribution projected for the detail page
 * @summary Flattens the kind-specific fields the readme/contribution map needs
 * (route path, panel slot, theme name, locale namespace, lifecycle phase) into
 * a small uniform shape so the client can render a tree without knowing every
 * open kind.
 * @interface PluginContributionView
 * @category Server
 */
export interface PluginContributionView {
  readonly kind: string;
  readonly id: string;
  readonly label?: string;
  readonly path?: string;
  readonly slot?: string;
  readonly order?: number;
}

/**
 * @description Per-plugin detail payload returned by `GET /plugins/:id/detail`
 * @summary Carries the installed metadata, the plugin's own README and
 * CHANGELOG (safe text; the client renders a safe markdown subset), the
 * capabilities/permissions it declares, and the contribution map it owns.
 * Secrets are never included: only manifest metadata and documentation already
 * shipped in the package directory.
 * @interface PluginDetailView
 * @category Server
 */
export interface PluginDetailView {
  readonly name: string;
  readonly id: string;
  readonly version: string;
  readonly enabled: boolean;
  readonly trustModel: string;
  readonly bundles: string[];
  readonly capabilities: string[];
  readonly description?: string;
  readonly readme?: string;
  readonly readmeTruncated: boolean;
  readonly changelog?: string;
  readonly changelogTruncated: boolean;
  readonly contributions: PluginContributionView[];
  readonly versions: Array<{ version: string; current: boolean }>;
  readonly error?: string;
}

interface PluginPackageMeta {
  readonly id?: string;
  readonly description?: string;
  readonly capabilities: string[];
}

interface DocumentRead {
  readonly text?: string;
  readonly truncated: boolean;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : undefined;
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    const found = str(value);
    if (found) return found;
  }
  return undefined;
}

function toContributionView(contribution: unknown): PluginContributionView {
  const record = asRecord(contribution) ?? {};
  const kind = str(record["kind"]) ?? "unknown";
  const id = str(record["id"]) ?? "unknown";
  const view: PluginContributionView = {
    kind,
    id,
    ...(str(record["title"]) && kind === "page"
      ? { label: str(record["title"]) }
      : {}),
    ...(str(record["title"]) && kind === "panel"
      ? { label: str(record["title"]) }
      : {}),
    ...(str(record["name"]) && kind === "theme"
      ? { label: str(record["name"]) }
      : {}),
    ...(str(record["namespace"]) && kind === "locale"
      ? { label: str(record["namespace"]) }
      : {}),
    ...(firstString(record["path"]) ? { path: firstString(record["path"]) } : {}),
    ...(firstString(record["slot"]) ? { slot: firstString(record["slot"]) } : {}),
    ...(num(record["order"]) !== undefined ? { order: num(record["order"]) } : {}),
  };
  return view;
}

async function readDocument(path: string): Promise<DocumentRead> {
  let buffer: Buffer;
  try {
    buffer = await readFile(path);
  } catch {
    return { truncated: false };
  }
  if (buffer.byteLength <= MAX_DOCUMENT_BYTES) {
    return { text: buffer.toString("utf8"), truncated: false };
  }
  const slice = buffer.subarray(0, MAX_DOCUMENT_BYTES);
  return { text: slice.toString("utf8"), truncated: true };
}

async function readPackageMeta(directory: string): Promise<PluginPackageMeta> {
  try {
    const raw = await readFile(join(directory, "package.json"), "utf8");
    const pkg = asRecord(JSON.parse(raw)) ?? {};
    const decaf = asRecord(pkg["decaf"]);
    const plugin = asRecord(decaf?.["plugin"]);
    const id = str(plugin?.["id"]);
    const description =
      str(pkg["description"]) ?? str(plugin?.["description"]);
    const declared = plugin?.["capabilities"];
    const capabilities = Array.isArray(declared)
      ? declared.filter((value): value is string => typeof value === "string")
      : [];
    return {
      ...(id ? { id } : {}),
      ...(description ? { description } : {}),
      capabilities,
    };
  } catch {
    return { capabilities: [] };
  }
}

/**
 * @description Assemble the detail payload for one installed plugin
 * @summary Resolves the plugin by package name (the identifier the enable and
 * disable routes use), reads its manifest metadata from the installed package
 * directory, loads the README/CHANGELOG as bounded text, and lists every
 * contribution the plugin owns in the live catalog. The `description`,
 * `readme`, `changelog`, and `status.error` strings are passed through
 * `redactSecrets` before being returned, so secret-shaped text never leaves the
 * endpoint. Throws a 404 `HarnessError` when the plugin is not installed.
 * @param {PluginLoaderService} loader - the live plugin loader.
 * @param {ContributionRegistry} contributions - the live contribution catalog.
 * @param {string} name - the plugin package name.
 * @param {unknown} context - the decaf request context forwarded to the loader.
 * @return {Promise<PluginDetailView>} the detail payload with redacted text fields.
 * @function buildPluginDetail
 * @memberOf module:harness
 * @category Server
 */
export async function buildPluginDetail(
  loader: PluginLoaderService,
  contributions: ContributionRegistry,
  name: string,
  context: unknown
): Promise<PluginDetailView> {
  const statuses = await loader.status(context as never);
  const status = statuses.find((entry) => entry.name === name);
  if (!status) {
    throw new HarnessError(
      `Plugin "${name}" is not installed`,
      "PluginNotFoundError",
      404
    );
  }
  const meta = await readPackageMeta(status.directory);
  const pluginId = meta.id ?? status.name;
  const [readme, changelog] = await Promise.all([
    readDocument(join(status.directory, "README.md")),
    readDocument(join(status.directory, "CHANGELOG.md")),
  ]);
  const owned = contributions.contributions(pluginId).map(toContributionView);
  return {
    name: status.name,
    id: pluginId,
    version: status.version,
    enabled: status.enabled,
    trustModel: status.trustModel,
    bundles: [...status.bundles],
    capabilities: [...meta.capabilities],
    ...(meta.description
      ? { description: redactSecrets(meta.description) }
      : {}),
    ...(readme.text ? { readme: redactSecrets(readme.text) } : {}),
    readmeTruncated: readme.truncated,
    ...(changelog.text
      ? { changelog: redactSecrets(changelog.text) }
      : {}),
    changelogTruncated: changelog.truncated,
    contributions: owned,
    versions: [{ version: status.version, current: true }],
    ...(status.error ? { error: redactSecrets(status.error) } : {}),
  };
}
