import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { redactSecrets } from "@decaf-ts/harness-plugin-sdk";
import { HarnessError } from "../../../shared/errors";
import type {
  ContributionRegistry,
  PluginSurfaceEntry,
} from "../../plugins/contributions/ContributionRegistry";
import type { PluginLoaderService } from "../../plugins/PluginLoaderService";

const MAX_DOCUMENT_BYTES = 256 * 1024;
const MAX_CATALOGUE_ENTRIES = 1000;
const MAX_FIELD_CHARS = 500;
const MISSING_DESCRIPTION = "No description provided by the plugin.";

/**
 * One catalogue entry projected for the generated plugin README. Stable shape
 * consumed by the README tab: `surface`, `id`, `label`, `description`,
 * `location`, and `type`.
 */
export interface PluginCatalogueEntry {
  readonly surface: string;
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly location: string;
  readonly type: string;
  readonly order?: number;
}

export interface PluginContributionView {
  readonly kind: string;
  readonly id: string;
  readonly label?: string;
  readonly description?: string;
  readonly location?: string;
  readonly type?: string;
  readonly path?: string;
  readonly slot?: string;
  readonly order?: number;
}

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
  readonly packageReadme?: string;
  readonly generatedReadme?: string;
  readonly readmeTruncated: boolean;
  readonly changelog?: string;
  readonly changelogTruncated: boolean;
  readonly contributions: PluginContributionView[];
  readonly catalogue: PluginCatalogueEntry[];
  readonly catalogueTruncated: boolean;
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

function humanize(value: string): string {
  const spaced = value
    .replace(/[._:/-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim();
  if (!spaced) return value;
  return spaced
    .split(/\s+/)
    .map((word) =>
      word.length ? word[0].toUpperCase() + word.slice(1) : word
    )
    .join(" ");
}

const SURFACE_TITLES: Record<string, string> = {
  panel: "Panels",
  page: "Pages",
  flow: "Lifecycle steps",
  theme: "Themes",
  locale: "Locales",
  generator: "Generators",
  command: "Commands",
  "settings-tab": "Settings tabs",
  settingsTab: "Settings tabs",
  settingsSection: "Settings sections",
  widget: "Widgets",
  tool: "Tools",
  skill: "Skills",
  "skill-provider": "Skill providers",
  prompt: "Prompts",
  agent: "Agents",
  agentRunner: "Agent runners",
  service: "Services",
  controller: "HTTP controllers",
  route: "HTTP routes",
  model: "Data models",
  "event-handler": "Events",
  "llm-provider": "LLM providers",
};

function surfaceTitle(surface: string): string {
  return SURFACE_TITLES[surface] ?? humanize(surface);
}

function contributionLocation(
  kind: string,
  record: Record<string, unknown>,
  data: Record<string, unknown>
): string | undefined {
  const direct = firstString(
    record["location"],
    data["location"],
    data["path"],
    data["route"],
    data["href"],
    data["command"],
    data["tool"],
    data["skill"],
    data["apiPath"]
  );
  if (direct) return direct;
  if (kind === "page") return firstString(record["path"]);
  if (kind === "panel") {
    const slot = firstString(record["slot"]);
    return slot ? `slot:${slot}` : undefined;
  }
  if (kind === "theme") {
    const name = firstString(record["name"]);
    return name ? `theme:${name}` : undefined;
  }
  if (kind === "locale") {
    const namespace = firstString(record["namespace"]);
    return namespace ? `locale:${namespace}` : undefined;
  }
  if (kind === "flow" || kind === "generator") {
    const phase = firstString(record["phase"]);
    return phase ? `phase:${phase}` : undefined;
  }
  return undefined;
}

function boundField(value: string): { value: string; truncated: boolean } {
  const redacted = redactSecrets(value);
  if (redacted.length <= MAX_FIELD_CHARS) {
    return { value: redacted, truncated: false };
  }
  return {
    value: `${redacted.slice(0, MAX_FIELD_CHARS - 1)}\u2026`,
    truncated: true,
  };
}

function contributionToCatalogue(
  contribution: unknown
): PluginCatalogueEntry {
  const record = asRecord(contribution) ?? {};
  const data = asRecord(record["data"]) ?? {};
  const surface = firstString(record["kind"]) ?? "unknown";
  const id = firstString(record["id"]) ?? "unknown";
  const label = firstString(
    record["title"],
    record["label"],
    data["title"],
    data["label"],
    record["name"],
    record["namespace"],
    id
  ) as string;
  const description =
    firstString(
      record["description"],
      data["description"],
      data["summary"]
    ) ?? MISSING_DESCRIPTION;
  const location =
    contributionLocation(surface, record, data) ?? id;
  return {
    surface,
    id,
    label,
    description,
    location,
    type: firstString(data["type"], record["type"]) ?? surface,
    ...(num(record["order"]) !== undefined
      ? { order: num(record["order"]) as number }
      : {}),
  };
}

function surfaceToCatalogue(entry: PluginSurfaceEntry): PluginCatalogueEntry {
  return {
    surface: entry.surface,
    id: entry.id,
    label: firstString(entry.label, entry.id) as string,
    description: firstString(entry.description) ?? MISSING_DESCRIPTION,
    location: firstString(entry.location, entry.id) as string,
    type: firstString(entry.type) ?? entry.surface,
    ...(entry.order !== undefined ? { order: entry.order } : {}),
  };
}

function llmProviderToCatalogue(provider: unknown): PluginCatalogueEntry {
  const record = asRecord(provider) ?? {};
  const id = firstString(record["id"]) ?? "llm-provider";
  const models = Array.isArray(record["models"])
    ? (record["models"] as unknown[]).filter(
        (model): model is string => typeof model === "string"
      )
    : [];
  return {
    surface: "llm-provider",
    id,
    label: firstString(record["label"], id) as string,
    description:
      firstString(record["description"]) ??
      (models.length > 0
        ? `LLM provider exposing ${models.join(", ")}.`
        : MISSING_DESCRIPTION),
    location: `provider:${id}`,
    type: "llm-provider",
  };
}

function toContributionView(
  contribution: unknown
): PluginContributionView {
  const entry = contributionToCatalogue(contribution);
  const record = asRecord(contribution) ?? {};
  const path = firstString(record["path"]);
  const slot = firstString(record["slot"]);
  return {
    kind: entry.surface,
    id: entry.id,
    label: redactSecrets(entry.label),
    description: redactSecrets(entry.description),
    location: redactSecrets(entry.location),
    type: entry.type,
    ...(path ? { path: redactSecrets(path) } : {}),
    ...(slot ? { slot: redactSecrets(slot) } : {}),
    ...(entry.order !== undefined ? { order: entry.order } : {}),
  };
}

function boundCatalogue(entries: PluginCatalogueEntry[]): {
  entries: PluginCatalogueEntry[];
  truncated: boolean;
} {
  let truncated = entries.length > MAX_CATALOGUE_ENTRIES;
  const byKey = new Map<string, PluginCatalogueEntry>();
  for (const entry of entries) {
    const key = `${entry.surface}:${entry.id}`;
    const label = boundField(entry.label);
    const description = boundField(entry.description);
    const location = boundField(entry.location);
    truncated = truncated || label.truncated || description.truncated || location.truncated;
    byKey.set(key, {
      ...entry,
      label: label.value || entry.id,
      description: description.value || MISSING_DESCRIPTION,
      location: location.value || entry.id,
    });
  }
  return {
    entries: [...byKey.values()].slice(0, MAX_CATALOGUE_ENTRIES),
    truncated,
  };
}

function groupBySurface(
  entries: PluginCatalogueEntry[]
): Array<[string, PluginCatalogueEntry[]]> {
  const groups = new Map<string, PluginCatalogueEntry[]>();
  for (const entry of entries) {
    const bucket = groups.get(entry.surface) ?? [];
    bucket.push(entry);
    groups.set(entry.surface, bucket);
  }
  const ordered = [...groups.entries()].sort(([left], [right]) => {
    const leftKnown = left in SURFACE_TITLES ? 0 : 1;
    const rightKnown = right in SURFACE_TITLES ? 0 : 1;
    if (leftKnown !== rightKnown) return leftKnown - rightKnown;
    return left.localeCompare(right);
  });
  for (const [, bucket] of ordered) {
    bucket.sort((left, right) => {
      const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
      if (leftOrder !== rightOrder) return leftOrder - rightOrder;
      return left.label.localeCompare(right.label);
    });
  }
  return ordered;
}

function renderCatalogue(entries: PluginCatalogueEntry[]): string {
  if (!entries.length) return "";
  const lines: string[] = [
    "## What this plugin adds",
    "",
    "This section is generated automatically from the plugin's live registrations. It lists every surface the plugin adds once enabled, with a description and how to reach it. Do not maintain a duplicate list in the package README.",
    "",
  ];
  for (const [surface, bucket] of groupBySurface(entries)) {
    lines.push(`### ${surfaceTitle(surface)} (${bucket.length})`, "");
    for (const entry of bucket) {
      const location = entry.location
        ? ` _Reach it at \`${entry.location}\`._`
        : "";
      lines.push(
        `- **${entry.label}** (\`${entry.id}\`) \u2014 ${entry.description}${location}`
      );
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}

function boundDocument(text: string): DocumentRead {
  if (Buffer.byteLength(text, "utf8") <= MAX_DOCUMENT_BYTES) {
    return { text, truncated: false };
  }
  const buffer = Buffer.from(text, "utf8").subarray(0, MAX_DOCUMENT_BYTES);
  return { text: buffer.toString("utf8"), truncated: true };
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

function collectCatalogue(
  contributions: ContributionRegistry,
  pluginId: string
): PluginCatalogueEntry[] {
  const entries: PluginCatalogueEntry[] = contributions
    .contributions(pluginId)
    .map(contributionToCatalogue);
  if (typeof contributions.surfaces === "function") {
    entries.push(...contributions.surfaces(pluginId).map(surfaceToCatalogue));
  }
  if (typeof contributions.llmProviders === "function") {
    entries.push(...contributions.llmProviders(pluginId).map(llmProviderToCatalogue));
  }
  return entries;
}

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
  const packageReadme = readme.text ? redactSecrets(readme.text) : "";
  const owned = contributions.contributions(pluginId).map(toContributionView);
  const catalogueSource = status.enabled
    ? collectCatalogue(contributions, pluginId)
    : [];
  const bounded = boundCatalogue(catalogueSource);
  const generatedSection = status.enabled
    ? renderCatalogue(bounded.entries)
    : "";
  const composed = generatedSection
    ? `${packageReadme}\n\n${generatedSection}`.trim()
    : packageReadme;
  const composedDocument = boundDocument(composed);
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
    ...(composedDocument.text ? { readme: composedDocument.text } : {}),
    ...(packageReadme ? { packageReadme } : {}),
    generatedReadme: composedDocument.text ?? "",
    readmeTruncated: readme.truncated || composedDocument.truncated,
    ...(changelog.text
      ? { changelog: redactSecrets(changelog.text) }
      : {}),
    changelogTruncated: changelog.truncated,
    contributions: owned,
    catalogue: bounded.entries,
    catalogueTruncated: bounded.truncated,
    versions: [{ version: status.version, current: true }],
    ...(status.error ? { error: redactSecrets(status.error) } : {}),
  };
}
