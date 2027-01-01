/**
 * @description Derives dcp-1 surface descriptors, forms, actions and allowlists from the live plugin contribution catalogue.
 * @summary Provides the contribution snapshot and derived descriptor types,
 * schema normalization helpers, form and action inference, per-item
 * allowlisting, safe op naming and surface id resolution used when building
 * inferred plugin control surfaces.
 */
import type {
  ControlJsonSchema,
  ControlSurfaceDescriptor,
} from "@decaf-ts/integrations/control";
import type { HostControllerRoute } from "../controllers/routes.js";

/**
 * @description Loose JSON object record used by contribution payloads
 * @typedef {Record<string, any>} JsonRecord
 * @category Control
 * @memberOf module:harness-control
 */
export type JsonRecord = Record<string, any>;

/**
 * @description Surface ids reserved for built-in surfaces
 * @summary Inferred plugin surfaces are prefixed with `plugin-` when their
 * derived id would collide with one of these reserved ids.
 * @const RESERVED_CONTROL_SURFACE_IDS
 * @category Control
 * @memberOf module:harness-control
 */
export const RESERVED_CONTROL_SURFACE_IDS = new Set([
  "system",
  "usage",
  "inbox",
  "session",
  "workspace",
  "settings",
  "storyboard",
  "workflow",
  "creator",
  "panel",
  "route",
  "desktop",
  "control",
]);

/**
 * @description Valid control tier names
 * @summary Allowed values for a surface or op `tier` when metadata overrides
 * are normalized.
 * @const VALID_TIERS
 * @category Control
 * @memberOf module:harness-control
 */
export const VALID_TIERS = new Set([
  "read",
  "app",
  "workflow",
  "creator",
  "os",
  "admin",
]);

const SURFACE_ID_PATTERN = /^[a-z][a-z0-9_-]*$/;
/**
 * @description Pattern for a valid lowercase risk identifier
 * @const RISK_PATTERN
 * @category Control
 * @memberOf module:harness-control
 */
export const RISK_PATTERN = /^[a-z][a-z0-9_-]*$/;

/**
 * @description Everything known about one plugin used to derive its control surface
 * @summary Aggregates the plugin's contributions, surfaces, LLM providers,
 * settings sections, command entries, tool schemas, controller routes, merged
 * control metadata and catalogue revision.
 * @interface ContributionSnapshot
 * @category Control
 * @memberOf module:harness-control
 */
export interface ContributionSnapshot {
  pluginId: string;
  contributions: JsonRecord[];
  surfaces: JsonRecord[];
  llmProviders: JsonRecord[];
  settingsSections: JsonRecord[];
  commandEntries: JsonRecord[];
  toolSchemas?: Record<string, ControlJsonSchema>;
  controllerRoutes?: HostControllerRoute[];
  metadata: JsonRecord;
  catalogRevision: number;
}

/**
 * @description One form field descriptor derived from a JSON schema or field list
 * @interface FormFieldDescriptor
 * @category Control
 * @memberOf module:harness-control
 */
export interface FormFieldDescriptor {
  name: string;
  label?: string;
  description?: string;
  type?: string;
  required?: boolean;
  enum?: unknown[];
  default?: unknown;
  readonly?: boolean;
}

/**
 * @description Inferred or declared form descriptor for a plugin surface
 * @interface FormDescriptor
 * @category Control
 * @memberOf module:harness-control
 */
export interface FormDescriptor {
  id: string;
  title: string;
  label: string;
  description?: string;
  pluginId: string;
  source: { kind: string; id: string };
  schema: ControlJsonSchema;
  fields: FormFieldDescriptor[];
  action: JsonRecord;
  inferred: boolean;
  tags?: string[];
}

/**
 * @description Inferred or declared action descriptor for a plugin surface
 * @interface ActionDescriptor
 * @category Control
 * @memberOf module:harness-control
 */
export interface ActionDescriptor {
  id: string;
  title: string;
  label: string;
  description?: string;
  pluginId: string;
  kind: string;
  source: { kind: string; id: string };
  command?: string;
  commandId?: string;
  ui?: boolean;
  tags?: string[];
}

/**
 * @description Normalized allowlist classification for one command, tool, skill or action
 * @interface ItemClassification
 * @category Control
 * @memberOf module:harness-control
 */
export interface ItemClassification {
  allowed: boolean;
  risk?: string;
  tier?: string;
  requiresApproval?: boolean;
  phrases?: string[];
  backing?: JsonRecord;
  args?: ControlJsonSchema;
  summary?: string;
  version?: number;
  tags?: string[];
  command?: unknown;
  fallback?: true;
  result?: string | ControlJsonSchema;
}

/**
 * @description Per-kind allowlists and pattern list for one plugin surface
 * @interface Allowlists
 * @category Control
 * @memberOf module:harness-control
 */
export interface Allowlists {
  commands: Map<string, ItemClassification>;
  tools: Map<string, ItemClassification>;
  skills: Map<string, ItemClassification>;
  actions: Map<string, ItemClassification>;
  patterns: string[];
}

/**
 * @description Handler kinds that can back an inferred plugin op
 * @typedef {"catalogue" | "list" | "panel.open" | "panel.focus" | "route.goto" | "form.fill" | "form.submit" | "action.trigger" | "command.invoke" | "tool.invoke" | "skill.invoke" | "controller.invoke"} HandlerKind
 * @category Control
 * @memberOf module:harness-control
 */
export type HandlerKind =
  | "catalogue"
  | "list"
  | "panel.open"
  | "panel.focus"
  | "route.goto"
  | "form.fill"
  | "form.submit"
  | "action.trigger"
  | "command.invoke"
  | "tool.invoke"
  | "skill.invoke"
  | "controller.invoke";

/**
 * @description Dispatch plan for one inferred plugin op
 * @summary Names the op, the handler kind that serves it, and optional target,
 * bucket or controller route id used by the dispatcher.
 * @interface OpPlan
 * @category Control
 * @memberOf module:harness-control
 */
export interface OpPlan {
  name: string;
  handler: HandlerKind;
  target?: string;
  bucket?: string;
  routeId?: string;
}

/**
 * @description Contribution catalogue payload returned by an inferred plugin surface
 * @interface CataloguePayload
 * @category Control
 * @memberOf module:harness-control
 */
export interface CataloguePayload {
  plugin: string;
  surface: string;
  catalogRevision: number;
  counts: Record<string, number>;
  panels: JsonRecord[];
  pages: JsonRecord[];
  flows: JsonRecord[];
  routes: JsonRecord[];
  controllers: JsonRecord[];
  commands: JsonRecord[];
  tools: JsonRecord[];
  skills: JsonRecord[];
  services: JsonRecord[];
  models: JsonRecord[];
  eventHandlers: JsonRecord[];
  events: JsonRecord[];
  settings: JsonRecord[];
  prompts: JsonRecord[];
  themes: JsonRecord[];
  locales: JsonRecord[];
  generators: JsonRecord[];
  llmProviders: JsonRecord[];
  contributions: JsonRecord[];
  forms: FormDescriptor[];
  actions: ActionDescriptor[];
  controllerOps?: JsonRecord[];
}

/**
 * @description Complete derived control surface for one plugin
 * @summary Pairs the dcp-1 descriptor with its catalogue payload, inferred
 * forms/actions, op plans, allowlists, included controller routes, merged
 * metadata and catalogue revision.
 * @interface DerivedPluginSurface
 * @category Control
 * @memberOf module:harness-control
 */
export interface DerivedPluginSurface {
  pluginId: string;
  surfaceId: string;
  descriptor: ControlSurfaceDescriptor;
  catalogue: CataloguePayload;
  forms: FormDescriptor[];
  actions: ActionDescriptor[];
  plans: Record<string, OpPlan>;
  allowlists: Allowlists;
  controllerRoutes?: HostControllerRoute[];
  metadata: JsonRecord;
  revision: number;
}

/**
 * @description Narrows a value to a plain JSON object record
 * @param {unknown} value - candidate value.
 * @return {JsonRecord | undefined} the value when it is a non-array object, else undefined.
 * @function asRecord
 * @category Control
 * @memberOf module:harness-control
 */
export function asRecord(value: unknown): JsonRecord | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : undefined;
}

/**
 * @description Returns the value when it is an array, otherwise an empty array
 * @param {unknown} value - candidate value.
 * @return {unknown[]} the array or an empty array.
 * @function asArray
 * @category Control
 * @memberOf module:harness-control
 */
export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/**
 * @description Trims a non-empty string value
 * @param {unknown} value - candidate value.
 * @return {string | undefined} the trimmed string, or undefined for non-strings and blanks.
 * @function str
 * @category Control
 * @memberOf module:harness-control
 */
export function str(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

/**
 * @description Deep-clones a JSON-compatible value
 * @summary Round-trips through JSON; returns the original reference when
 * serialization fails.
 * @template T The cloned value type.
 * @param {T} value - the value to clone.
 * @return {T} the cloned value, or the original when serialization fails.
 * @function cloneJson
 * @category Control
 * @memberOf module:harness-control
 */
export function cloneJson<T>(value: T): T {
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

/**
 * @description Builds a closed JSON object schema
 * @param {Record<string, ControlJsonSchema>} [properties={}] - allowed object properties.
 * @param {string[]} [required] - required property names.
 * @return {ControlJsonSchema} an object schema with `additionalProperties: false`.
 * @function closedObjectSchema
 * @category Control
 * @memberOf module:harness-control
 */
export function closedObjectSchema(
  properties: Record<string, ControlJsonSchema> = {},
  required?: string[]
): ControlJsonSchema {
  return {
    type: "object",
    properties,
    ...(required && required.length ? { required } : {}),
    additionalProperties: false,
  };
}

/**
 * @description Normalizes a raw schema candidate into a closed control JSON schema
 * @summary Clones the candidate value, defaults `type` to `object`, drops an
 * invalid `properties` value, forces `additionalProperties: false` for object
 * schemas, and drops a malformed `required` list.
 * @param {unknown} raw - raw schema candidate.
 * @return {ControlJsonSchema | undefined} the normalized schema, or undefined when the candidate is not an object.
 * @function normalizeSchema
 * @category Control
 * @memberOf module:harness-control
 */
export function normalizeSchema(raw: unknown): ControlJsonSchema | undefined {
  const record = asRecord(raw);
  if (!record) return undefined;
  const schema = cloneJson(record);
  if (!schema.type) schema.type = "object";
  if (schema.type === "object") {
    if (schema.properties !== undefined && !asRecord(schema.properties)) {
      delete schema.properties;
    }
    schema.properties = asRecord(schema.properties) ?? {};
    schema.additionalProperties = false;
    if (
      schema.required !== undefined &&
      (!Array.isArray(schema.required) ||
        schema.required.some((entry) => typeof entry !== "string"))
    ) {
      delete schema.required;
    }
  }
  return schema as ControlJsonSchema;
}

function normalizeFieldType(raw: unknown): string | undefined {
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  if (Array.isArray(raw)) {
    const first = raw.find((entry) => typeof entry === "string");
    return typeof first === "string" ? first : undefined;
  }
  return undefined;
}

/**
 * @description Derives form field descriptors from an object JSON schema
 * @summary Returns fields sorted by property name, preserving title,
 * description, type, required, enum, default and readOnly hints. Non-object or
 * missing schemas yield an empty list.
 * @param {ControlJsonSchema | undefined} schema - the object schema.
 * @return {FormFieldDescriptor[]} the derived field descriptors.
 * @function fieldsFromSchema
 * @category Control
 * @memberOf module:harness-control
 */
export function fieldsFromSchema(schema: ControlJsonSchema | undefined): FormFieldDescriptor[] {
  if (!schema || schema.type !== "object") return [];
  const properties = asRecord(schema.properties) ?? {};
  const required = new Set(
    Array.isArray(schema.required)
      ? schema.required.filter((entry): entry is string => typeof entry === "string")
      : []
  );
  return Object.keys(properties)
    .sort()
    .map((name) => {
      const property = asRecord(properties[name]) ?? {};
      return {
        name,
        ...(str(property.title) ? { label: str(property.title) } : {}),
        ...(str(property.description)
          ? { description: str(property.description) }
          : {}),
        ...(normalizeFieldType(property.type)
          ? { type: normalizeFieldType(property.type) }
          : {}),
        ...(required.has(name) ? { required: true } : {}),
        ...(Array.isArray(property.enum) ? { enum: [...property.enum] } : {}),
        ...(property.default !== undefined ? { default: property.default } : {}),
        ...(property.readOnly === true ? { readonly: true } : {}),
      };
    });
}

function schemaFromFieldList(fields: unknown[]): {
  schema: ControlJsonSchema;
  fields: FormFieldDescriptor[];
} {
  const properties: Record<string, ControlJsonSchema> = {};
  const required: string[] = [];
  const descriptors: FormFieldDescriptor[] = [];
  for (const raw of fields) {
    const item =
      typeof raw === "string"
        ? { name: raw }
        : asRecord(raw);
    if (!item) continue;
    const name = str(item.name) ?? str(item.id) ?? str(item.key);
    if (!name) continue;
    const type = normalizeFieldType(item.type) ?? "string";
    const fieldSchema: ControlJsonSchema = {
      type,
      ...(str(item.label) ? { title: str(item.label) } : {}),
      ...(str(item.description)
        ? { description: str(item.description) }
        : {}),
      ...(Array.isArray(item.enum) ? { enum: [...item.enum] } : {}),
      ...(item.default !== undefined ? { default: item.default } : {}),
      ...(item.readOnly === true || item.readonly === true
        ? { readOnly: true }
        : {}),
    };
    properties[name] = fieldSchema;
    const isRequired = item.required === true || item.required === "true";
    if (isRequired) required.push(name);
    descriptors.push({
      name,
      ...(str(item.label) ? { label: str(item.label) } : {}),
      ...(str(item.description)
        ? { description: str(item.description) }
        : {}),
      type,
      ...(isRequired ? { required: true } : {}),
      ...(Array.isArray(item.enum) ? { enum: [...item.enum] } : {}),
      ...(item.default !== undefined ? { default: item.default } : {}),
      ...(item.readOnly === true || item.readonly === true
        ? { readonly: true }
        : {}),
    });
  }
  return {
    schema: closedObjectSchema(properties, required),
    fields: descriptors,
  };
}

/**
 * @description Extracts a schema and field descriptors from a raw form-like record
 * @summary Searches the record and its nested `data`, `props`, `form` and inner
 * `form` candidates for a schema (`schema`, `formSchema`, `jsonSchema`,
 * `inputSchema`) and for field lists (`fields`, `formFields`, `inputs`,
 * `items`). When only fields exist it builds a closed schema from them; when
 * only a schema exists it derives fields from it.
 * @param {JsonRecord | undefined} raw - raw form or contribution record.
 * @return {{ schema?: ControlJsonSchema, fields?: FormFieldDescriptor[] }} the extracted schema and/or fields.
 * @function extractSchemaAndFields
 * @category Control
 * @memberOf module:harness-control
 */
export function extractSchemaAndFields(raw: JsonRecord | undefined): {
  schema?: ControlJsonSchema;
  fields?: FormFieldDescriptor[];
} {
  if (!raw) return {};
  const candidates: JsonRecord[] = [raw];
  for (const nested of [raw.data, raw.props, raw.form]) {
    const record = asRecord(nested);
    if (record) candidates.push(record);
  }
  for (const candidate of [...candidates]) {
    const form = asRecord(candidate.form);
    if (form) candidates.push(form);
  }
  let schema: ControlJsonSchema | undefined;
  for (const candidate of candidates) {
    schema = normalizeSchema(
      candidate.schema ??
        candidate.formSchema ??
        candidate.jsonSchema ??
        candidate.inputSchema
    );
    if (schema) break;
  }
  let rawFields: unknown[] | undefined;
  for (const candidate of candidates) {
    for (const key of ["fields", "formFields", "inputs", "items"]) {
      const value = candidate[key];
      if (Array.isArray(value) && value.length) {
        rawFields = value;
        break;
      }
      const record = asRecord(value);
      if (record) {
        rawFields = Object.entries(record).map(([name, entry]) =>
          typeof entry === "object" && entry !== null && !Array.isArray(entry)
            ? { name, ...(entry as JsonRecord) }
            : { name, type: typeof entry === "string" ? entry : undefined }
        );
        break;
      }
    }
    if (rawFields) break;
  }
  if (!schema && rawFields) {
    const built = schemaFromFieldList(rawFields);
    return built;
  }
  if (schema) {
    const derived = fieldsFromSchema(schema);
    const fields = derived.length ? derived : rawFields
      ? schemaFromFieldList(rawFields).fields
      : [];
    return { schema, fields };
  }
  return {};
}

function deriveLocation(entry: JsonRecord): string | undefined {
  const kind = str(entry.kind) ?? str(entry.surface) ?? "";
  const data = asRecord(entry.data) ?? {};
  switch (kind) {
    case "page":
      return str(entry.path) ?? str(data.path) ?? str(entry.location);
    case "panel":
      return (
        str(entry.slot) ??
        str(data.slot) ??
        str(entry.location) ??
        str(entry.id)
      );
    case "flow":
      return str(entry.phase) ?? str(data.phase) ?? str(entry.location);
    case "theme":
      return str(entry.name) ?? str(entry.location) ?? str(entry.id);
    case "locale":
      return str(entry.namespace) ?? str(entry.location) ?? str(entry.id);
    case "generator":
      return str(entry.phase) ?? str(entry.location) ?? str(entry.id);
    default:
      return (
        str(entry.location) ??
        str(data.location) ??
        str(data.path) ??
        str(data.route) ??
        str(data.name) ??
        str(entry.path) ??
        str(entry.name) ??
        str(entry.id)
      );
  }
}

function summarizeEntry(entry: JsonRecord, source: "contribution" | "surface"): JsonRecord {
  const kind =
    str(entry.kind) ?? str(entry.surface) ?? (source === "surface" ? "surface" : "contribution");
  const id = str(entry.id) ?? "";
  const data = asRecord(entry.data) ?? {};
  const label =
    str(entry.title) ??
    str(entry.label) ??
    str(data.title) ??
    str(data.label) ??
    str(data.name) ??
    id;
  const description =
    str(entry.description) ?? str(data.description) ?? str(data.summary);
  const location = deriveLocation(entry);
  const summary: JsonRecord = {
    kind,
    id,
    title: label,
    label,
    type: str(entry.type) ?? kind,
    ...(description ? { description } : {}),
    ...(location ? { location } : {}),
    ...(typeof entry.order === "number" ? { order: entry.order } : {}),
    ...(str(entry.slot) ?? str(data.slot)
      ? { slot: str(entry.slot) ?? str(data.slot) }
      : {}),
    ...(str(entry.path) ?? str(data.path)
      ? { path: str(entry.path) ?? str(data.path) }
      : {}),
    ...(str(entry.component) ?? str(data.component)
      ? { component: str(entry.component) ?? str(data.component) }
      : {}),
    ...(str(entry.phase) ?? str(data.phase)
      ? { phase: str(entry.phase) ?? str(data.phase) }
      : {}),
    ...(str(entry.name) ?? str(data.name)
      ? { name: str(entry.name) ?? str(data.name) }
      : {}),
    ...(str(data.provider) ? { provider: str(data.provider) } : {}),
    ...(data.requiresApproval === true ? { requiresApproval: true } : {}),
  };
  return summary;
}

interface Buckets {
  panels: JsonRecord[];
  pages: JsonRecord[];
  flows: JsonRecord[];
  routes: JsonRecord[];
  controllers: JsonRecord[];
  commands: JsonRecord[];
  tools: JsonRecord[];
  skills: JsonRecord[];
  services: JsonRecord[];
  models: JsonRecord[];
  eventHandlers: JsonRecord[];
  settings: JsonRecord[];
  prompts: JsonRecord[];
  themes: JsonRecord[];
  locales: JsonRecord[];
  generators: JsonRecord[];
  llmProviders: JsonRecord[];
  contributions: JsonRecord[];
}

function emptyBuckets(): Buckets {
  return {
    panels: [],
    pages: [],
    flows: [],
    routes: [],
    controllers: [],
    commands: [],
    tools: [],
    skills: [],
    services: [],
    models: [],
    eventHandlers: [],
    settings: [],
    prompts: [],
    themes: [],
    locales: [],
    generators: [],
    llmProviders: [],
    contributions: [],
  };
}

function pushUnique(list: JsonRecord[], entry: JsonRecord): void {
  if (!entry.id) return;
  const index = list.findIndex(
    (existing) => existing.id === entry.id && existing.kind === entry.kind
  );
  if (index >= 0) list[index] = { ...list[index], ...entry };
  else list.push(entry);
}

/**
 * @description Groups a contribution snapshot into summary buckets by kind
 * @summary Collects contributions, surfaces, LLM providers, settings sections
 * and command entries into deduplicated summary lists used by the catalogue
 * payload and list ops.
 * @param {ContributionSnapshot} snapshot - the plugin contribution snapshot.
 * @return {Buckets} the grouped summary buckets.
 * @function deriveBuckets
 * @category Control
 * @memberOf module:harness-control
 */
export function deriveBuckets(snapshot: ContributionSnapshot): Buckets {
  const buckets = emptyBuckets();
  for (const contribution of snapshot.contributions) {
    const summary = summarizeEntry(contribution, "contribution");
    const kind = String(summary.kind);
    pushUnique(buckets.contributions, summary);
    switch (kind) {
      case "panel":
        pushUnique(buckets.panels, summary);
        break;
      case "page":
        pushUnique(buckets.pages, summary);
        break;
      case "flow":
        pushUnique(buckets.flows, summary);
        break;
      case "command":
        pushUnique(buckets.commands, summary);
        break;
      case "settingsSection":
        pushUnique(buckets.settings, summary);
        break;
      case "toolbarAction":
      case "message-action":
      case "form":
      case "action":
        break;
      default:
        break;
    }
  }
  for (const surface of snapshot.surfaces) {
    const summary = summarizeEntry(surface, "surface");
    const kind = String(summary.kind);
    pushUnique(buckets.contributions, summary);
    switch (kind) {
      case "panel":
        pushUnique(buckets.panels, summary);
        break;
      case "page":
        pushUnique(buckets.pages, summary);
        break;
      case "flow":
        pushUnique(buckets.flows, summary);
        break;
      case "route":
        pushUnique(buckets.routes, summary);
        break;
      case "controller":
        pushUnique(buckets.controllers, summary);
        break;
      case "command":
        pushUnique(buckets.commands, summary);
        break;
      case "tool":
        pushUnique(buckets.tools, summary);
        break;
      case "skill":
        pushUnique(buckets.skills, summary);
        break;
      case "service":
        pushUnique(buckets.services, summary);
        break;
      case "model":
        pushUnique(buckets.models, summary);
        break;
      case "event-handler":
      case "event":
        pushUnique(buckets.eventHandlers, summary);
        break;
      case "prompt":
        pushUnique(buckets.prompts, summary);
        break;
      case "theme":
        pushUnique(buckets.themes, summary);
        break;
      case "locale":
        pushUnique(buckets.locales, summary);
        break;
      case "generator":
        pushUnique(buckets.generators, summary);
        break;
      default:
        break;
    }
  }
  for (const provider of snapshot.llmProviders) {
    const summary = summarizeEntry(provider, "contribution");
    const normalized = { ...summary, kind: "llm-provider" };
    pushUnique(buckets.llmProviders, normalized);
    pushUnique(buckets.contributions, normalized);
  }
  for (const section of snapshot.settingsSections) {
    const summary = summarizeEntry(
      { ...section, kind: "settingsSection" },
      "contribution"
    );
    pushUnique(buckets.settings, summary);
  }
  for (const command of snapshot.commandEntries) {
    const id = str(command.id);
    if (!id) continue;
    if (buckets.commands.some((entry) => entry.id === id)) continue;
    pushUnique(buckets.commands, {
      kind: "command",
      id,
      title: id,
      label: id,
      type: "command",
      location: id,
    });
  }
  return buckets;
}

/**
 * @description Normalizes one action contribution into an action descriptor
 * @summary Derives id, title/label, description, optional command/commandId,
 * `ui` flag and tags; returns undefined when no id-like field exists.
 * @param {JsonRecord} raw - the raw action contribution or metadata entry.
 * @param {string} pluginId - owning plugin id.
 * @param {{ kind: string, id: string }} source - contribution source reference.
 * @return {ActionDescriptor | undefined} the normalized action, or undefined when it has no id.
 * @function normalizeAction
 * @category Control
 * @memberOf module:harness-control
 */
export function normalizeAction(raw: JsonRecord, pluginId: string, source: { kind: string; id: string }): ActionDescriptor | undefined {
  const id = str(raw.id) ?? str(raw.action) ?? str(raw.name);
  if (!id) return undefined;
  const label =
    str(raw.title) ?? str(raw.label) ?? str(raw.name) ?? id;
  const command = str(raw.command) ?? str(raw.commandId) ?? str(raw.data?.command);
  const commandId = str(raw.commandId) ?? str(raw.command) ?? command;
  return {
    id,
    title: label,
    label,
    ...(str(raw.description) ? { description: str(raw.description) } : {}),
    pluginId,
    kind: str(raw.kind) ?? "action",
    source,
    ...(command ? { command } : {}),
    ...(commandId ? { commandId } : {}),
    ...(typeof raw.ui === "boolean" ? { ui: raw.ui } : {}),
    ...(Array.isArray(raw.tags)
      ? { tags: raw.tags.filter((tag): tag is string => typeof tag === "string") }
      : {}),
  };
}

function allowlistFromRaw(
  raw: unknown,
  pluginId: string,
  source: { kind: string; id: string },
  patternPrefix: string
): {
  items: Array<{ id: string; classification: ItemClassification }>;
  patterns: string[];
} {
  const items: Array<{ id: string; classification: ItemClassification }> = [];
  const patterns: string[] = [];
  const push = (id: string, value: unknown) => {
    const record = asRecord(value);
    const allowed =
      value === false || record?.enabled === false || record?.disabled === true
        ? false
        : true;
    const classification: ItemClassification = {
      allowed,
      ...(str(record?.risk) ? { risk: str(record?.risk) } : {}),
      ...(str(record?.tier) ? { tier: str(record?.tier) } : {}),
      ...(typeof record?.requiresApproval === "boolean"
        ? { requiresApproval: record.requiresApproval }
        : typeof record?.approval === "boolean"
          ? { requiresApproval: record.approval }
          : {}),
      ...(Array.isArray(record?.phrases)
        ? {
            phrases: record.phrases.filter(
              (entry: unknown): entry is string => typeof entry === "string"
            ),
          }
        : {}),
      ...(asRecord(record?.backing) ? { backing: asRecord(record?.backing) } : {}),
      ...(asRecord(record?.args)
        ? { args: normalizeSchema(record?.args) }
        : {}),
      ...(str(record?.summary) ? { summary: str(record?.summary) } : {}),
      ...(typeof record?.version === "number" && Number.isInteger(record.version) && record.version > 0
        ? { version: record.version }
        : {}),
      ...(Array.isArray(record?.tags)
        ? {
            tags: record.tags.filter(
              (entry: unknown): entry is string => typeof entry === "string"
            ),
          }
        : {}),
      ...(record?.command !== undefined ? { command: record.command } : {}),
      ...(record?.fallback === true ? { fallback: true as const } : {}),
      ...(record?.result !== undefined ? { result: record.result } : {}),
    };
    items.push({ id, classification });
  };
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (typeof entry === "string" && entry.trim()) push(entry.trim(), {});
      else {
        const record = asRecord(entry);
        const id = str(record?.id) ?? str(record?.name);
        if (id) push(id, record);
      }
    }
  } else if (typeof raw === "string" && raw.trim()) {
    push(raw.trim(), {});
  } else if (asRecord(raw)) {
    for (const [id, value] of Object.entries(raw as JsonRecord)) {
      if (!id.trim()) continue;
      push(id, value);
    }
  }
  void patternPrefix;
  void pluginId;
  void source;
  return { items, patterns };
}

function addContributionClassifications(
  snapshot: ContributionSnapshot,
  kind: string,
  map: Map<string, ItemClassification>
): void {
  for (const contribution of snapshot.contributions) {
    if (str(contribution.kind) !== kind) continue;
    const id = str(contribution.id);
    if (!id) continue;
    const control =
      asRecord(contribution.control) ?? asRecord(contribution.data?.control);
    if (!control) continue;
    const allowed =
      control.enabled === false || control.disabled === true || control.closed === true
        ? false
        : true;
    map.set(id, {
      allowed,
      ...(str(control.risk) ? { risk: str(control.risk) } : {}),
      ...(str(control.tier) ? { tier: str(control.tier) } : {}),
      ...(typeof control.requiresApproval === "boolean"
        ? { requiresApproval: control.requiresApproval }
        : typeof control.approval === "boolean"
          ? { requiresApproval: control.approval }
          : {}),
      ...(Array.isArray(control.phrases)
        ? {
            phrases: control.phrases.filter(
              (entry: unknown): entry is string => typeof entry === "string"
            ),
          }
        : {}),
      ...(asRecord(control.backing) ? { backing: asRecord(control.backing) } : {}),
      ...(asRecord(control.args) ? { args: normalizeSchema(control.args) } : {}),
      ...(str(control.summary) ? { summary: str(control.summary) } : {}),
    });
  }
  for (const surface of snapshot.surfaces) {
    const surfaceKind = str(surface.surface) ?? str(surface.kind);
    if (surfaceKind !== kind && !(kind === "skill" && surfaceKind === "skill")) {
      continue;
    }
    const id = str(surface.id);
    if (!id) continue;
    const data = asRecord(surface.data) ?? {};
    const control = asRecord(data.control) ?? asRecord(surface.control);
    if (!control) continue;
    const entry = map.get(id) ?? { allowed: true };
    map.set(id, {
      ...entry,
      ...(str(control.risk) ? { risk: str(control.risk) } : {}),
      ...(str(control.tier) ? { tier: str(control.tier) } : {}),
      ...(typeof control.requiresApproval === "boolean"
        ? { requiresApproval: control.requiresApproval }
        : {}),
      ...(control.enabled === false || control.disabled === true
        ? { allowed: false }
        : {}),
    });
  }
}

/**
 * @description Builds the per-kind allowlists for a plugin surface
 * @summary Merges metadata allowlists (`commands`, `tools`, `skills`,
 * `actions`, `allow` patterns), per-contribution `control` classifications and
 * explicit `metadata.ops` overrides into one set of item classifications.
 * @param {ContributionSnapshot} snapshot - the plugin contribution snapshot.
 * @param {string} surfaceId - the resolved surface id (used to match per-op overrides).
 * @return {Allowlists} the normalized allowlists and allow patterns.
 * @function normalizeAllowlists
 * @category Control
 * @memberOf module:harness-control
 */
export function normalizeAllowlists(
  snapshot: ContributionSnapshot,
  surfaceId: string
): Allowlists {
  const metadata = snapshot.metadata;
  const lists: Allowlists = {
    commands: new Map(),
    tools: new Map(),
    skills: new Map(),
    actions: new Map(),
    patterns: [],
  };
  const ingest = (
    target: Map<string, ItemClassification>,
    raw: unknown,
    prefix: string
  ) => {
    const parsed = allowlistFromRaw(raw, snapshot.pluginId, {
      kind: prefix,
      id: surfaceId,
    }, prefix);
    for (const item of parsed.items) {
      const existing = target.get(item.id);
      target.set(item.id, { ...(existing ?? {}), ...item.classification, allowed: item.classification.allowed });
    }
  };
  ingest(lists.commands, metadata.commands, "command");
  ingest(lists.tools, metadata.tools, "tool");
  ingest(lists.skills, metadata.skills, "skill");
  ingest(lists.actions, metadata.actions, "action");
  if (Array.isArray(metadata.allow)) {
    for (const pattern of metadata.allow) {
      if (typeof pattern === "string" && pattern.trim()) {
        lists.patterns.push(pattern.trim());
      }
    }
  }
  addContributionClassifications(snapshot, "command", lists.commands);
  addContributionClassifications(snapshot, "tool", lists.tools);
  addContributionClassifications(snapshot, "skill", lists.skills);
  addContributionClassifications(snapshot, "toolbarAction", lists.actions);
  // Explicit per-item op overrides in metadata.ops also allow that item.
  const ops = asRecord(metadata.ops) ?? {};
  for (const [opName, raw] of Object.entries(ops)) {
    const value = asRecord(raw);
    if (!value) continue;
    const prefix = `${surfaceId}.`;
    if (!opName.startsWith(prefix)) continue;
    const rest = opName.slice(prefix.length);
    for (const kind of ["command", "tool", "skill", "action"] as const) {
      if (!rest.startsWith(`${kind}.`)) continue;
      const itemId = rest.slice(kind.length + 1);
      if (!itemId || itemId === "invoke" || itemId === "trigger") continue;
      const target =
        kind === "command"
          ? lists.commands
          : kind === "tool"
            ? lists.tools
            : kind === "skill"
              ? lists.skills
              : lists.actions;
      const item = [...target.entries()].find(
        ([id]) => safeOpSegment(id) === itemId
      );
      if (item) {
        target.set(item[0], { ...(item[1] ?? {}), ...itemClassificationFromOverride(value) });
      }
    }
  }
  return lists;
}

function itemClassificationFromOverride(value: JsonRecord): ItemClassification {
  return {
    allowed:
      value.enabled === false || value.disabled === true || value.closed === true
        ? false
        : true,
    ...(str(value.risk) ? { risk: str(value.risk) } : {}),
    ...(str(value.tier) ? { tier: str(value.tier) } : {}),
    ...(typeof value.requiresApproval === "boolean"
      ? { requiresApproval: value.requiresApproval }
      : typeof value.approval === "boolean"
        ? { requiresApproval: value.approval }
        : {}),
    ...(Array.isArray(value.phrases)
      ? {
          phrases: value.phrases.filter(
            (entry: unknown): entry is string => typeof entry === "string"
          ),
        }
      : {}),
    ...(asRecord(value.backing) ? { backing: asRecord(value.backing) } : {}),
    ...(asRecord(value.args) ? { args: normalizeSchema(value.args) } : {}),
    ...(str(value.summary) ? { summary: str(value.summary) } : {}),
    ...(value.command !== undefined ? { command: value.command } : {}),
    ...(value.fallback === true ? { fallback: true as const } : {}),
  };
}

/**
 * @description Tests whether allow patterns permit one item
 * @summary Supports `*`, `<kind>:*`, `<kind>:<id>`, `<kind>s:*`,
 * `<kind>s:<id>` and a bare `<id>` pattern.
 * @param {readonly string[]} patterns - the allow patterns.
 * @param {string} kind - item kind (`command`, `tool`, `skill`, `action`).
 * @param {string} id - item id.
 * @return {boolean} true when a pattern allows the item.
 * @function patternAllows
 * @category Control
 * @memberOf module:harness-control
 */
export function patternAllows(
  patterns: readonly string[],
  kind: string,
  id: string
): boolean {
  for (const raw of patterns) {
    const pattern = raw.trim();
    if (!pattern) continue;
    if (pattern === "*" || pattern === `${kind}:*` || pattern === `${kind}:${id}`) {
      return true;
    }
    if (pattern === `${kind}s:*` || pattern === `${kind}s:${id}`) return true;
    if (pattern === id) return true;
  }
  return false;
}

/**
 * @description Reports whether an item is allowed by the surface allowlists
 * @summary Explicit deny wins; otherwise an allowed entry or a matching allow
 * pattern allows the item; unlisted items are denied.
 * @param {Allowlists} allowlists - the surface allowlists.
 * @param {"command" | "tool" | "skill" | "action"} kind - item kind.
 * @param {string} id - item id.
 * @return {boolean} true when the item may be invoked through control.
 * @function isItemAllowed
 * @category Control
 * @memberOf module:harness-control
 */
export function isItemAllowed(
  allowlists: Allowlists,
  kind: "command" | "tool" | "skill" | "action",
  id: string
): boolean {
  const map =
    kind === "command"
      ? allowlists.commands
      : kind === "tool"
        ? allowlists.tools
        : kind === "skill"
          ? allowlists.skills
          : allowlists.actions;
  const entry = map.get(id);
  if (entry && entry.allowed === false) return false;
  if (entry?.allowed === true) return true;
  return patternAllows(allowlists.patterns, kind, id);
}

/**
 * @description Reads the classification of one allowlisted item
 * @summary Returns the stored classification for the item, or a denied
 * classification (`{ allowed: false }`) when it is not listed.
 * @param {Allowlists} allowlists - the surface allowlists.
 * @param {"command" | "tool" | "skill" | "action"} kind - item kind.
 * @param {string} id - item id.
 * @return {ItemClassification} the item classification.
 * @function itemClassification
 * @category Control
 * @memberOf module:harness-control
 */
export function itemClassification(
  allowlists: Allowlists,
  kind: "command" | "tool" | "skill" | "action",
  id: string
): ItemClassification {
  const map =
    kind === "command"
      ? allowlists.commands
      : kind === "tool"
        ? allowlists.tools
        : kind === "skill"
          ? allowlists.skills
          : allowlists.actions;
  return map.get(id) ?? { allowed: false };
}

/**
 * @description Converts an arbitrary name into a safe control op segment
 * @summary Lowercases, replaces non-alphanumeric runs with hyphens, trims
 * leading/trailing hyphens, prefixes `i-` when not starting with a letter,
 * and caps the result at 48 characters. Returns `item` when nothing remains.
 * @param {string} raw - the raw name.
 * @return {string} the safe op segment.
 * @function safeOpSegment
 * @category Control
 * @memberOf module:harness-control
 */
export function safeOpSegment(raw: string): string {
  let value = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!value) value = "item";
  if (!/^[a-z]/.test(value)) value = `i-${value}`;
  return value.slice(0, 48).replace(/-+$/g, "") || "item";
}

/**
 * @description Resolves the control surface id for a plugin
 * @summary Uses `metadata.surface` when it matches the surface id pattern;
 * otherwise derives a lowercase hyphenated id from the plugin id, prefixes
 * `plugin-` when it is reserved or does not start with a letter, and keeps it
 * unique against {@link RESERVED_CONTROL_SURFACE_IDS}.
 * @param {string} pluginId - owning plugin id.
 * @param {JsonRecord} metadata - merged control metadata for the plugin.
 * @return {string} the resolved surface id.
 * @function resolveSurfaceId
 * @category Control
 * @memberOf module:harness-control
 */
export function resolveSurfaceId(
  pluginId: string,
  metadata: JsonRecord
): string {
  const explicit = str(metadata.surface);
  if (explicit && SURFACE_ID_PATTERN.test(explicit)) return explicit;
  const normalized = pluginId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const safe = normalized && /^[a-z]/.test(normalized)
    ? normalized
    : `plugin-${normalized || "plugin"}`;
  return RESERVED_CONTROL_SURFACE_IDS.has(safe) ? `plugin-${safe}` : safe;
}
