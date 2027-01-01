/**
 * @description Builds the inferred dcp-1 surface descriptor, operation plans and catalogue payload for one plugin.
 * @summary Infers forms and actions from contributions and metadata, merges
 * control metadata, classifies ops against metadata overrides, adds the
 * contribution catalogue/list/navigation/invocation ops plus allowlisted
 * per-item ops and exposed controller-route ops, and guards allowlisted item
 * invocation.
 */
import {
  controlError,
  type ControlJsonSchema,
  type ControlOpDescriptor,
  type ControlSurfaceDescriptor,
} from "@decaf-ts/integrations/control";
import {
  RISK_PATTERN,
  VALID_TIERS,
  asArray,
  asRecord,
  cloneJson,
  closedObjectSchema,
  deriveBuckets,
  extractSchemaAndFields,
  fieldsFromSchema,
  isItemAllowed,
  itemClassification,
  normalizeAction,
  normalizeAllowlists,
  normalizeSchema,
  resolveSurfaceId,
  safeOpSegment,
  str,
  type ActionDescriptor,
  type CataloguePayload,
  type ContributionSnapshot,
  type DerivedPluginSurface,
  type FormDescriptor,
  type HandlerKind,
  type ItemClassification,
  type JsonRecord,
  type OpPlan,
} from "./catalogue.js";
import {
  routeArgsSchema,
  routeIsExposed,
  routeIsRead,
  routeOpName,
  routePolicyTags,
} from "../controllers/routes.js";

/**
 * @description Infers form descriptors from contributions, surfaces and metadata
 * @summary Collects explicit `form`/`forms` contributions, forms derived from
 * panels/pages/flows/settings sections and declared `metadata.forms`, merging
 * duplicates by id with schema/field extraction via `extractSchemaAndFields`.
 * Returns forms sorted by id.
 * @param {ContributionSnapshot} snapshot - the plugin contribution snapshot.
 * @param {JsonRecord} metadata - merged control metadata for the plugin.
 * @return {FormDescriptor[]} the inferred forms sorted by id.
 * @function inferForms
 * @category Control
 * @memberOf module:harness-control
 */
export function inferForms(
  snapshot: ContributionSnapshot,
  metadata: JsonRecord
): FormDescriptor[] {
  const forms = new Map<string, FormDescriptor>();
  const addForm = (
    raw: JsonRecord,
    source: { kind: string; id: string },
    inferred: boolean
  ) => {
    const id = str(raw.id) ?? `${source.kind}:${source.id}`;
    const extracted = extractSchemaAndFields(raw);
    const schema =
      extracted.schema ??
      normalizeSchema(raw.schema) ??
      closedObjectSchema({}, []);
    const fields = extracted.fields ?? fieldsFromSchema(schema);
    const title = str(raw.title) ?? str(raw.label) ?? id;
    const action =
      asRecord(raw.action) ??
      {
        kind: "ui",
        contribution: id,
        ...(source.kind !== "metadata" && source.id !== id
          ? { sourceId: source.id }
          : {}),
      };
    const descriptor: FormDescriptor = {
      id,
      title,
      label: str(raw.label) ?? title,
      ...(str(raw.description) ? { description: str(raw.description) } : {}),
      pluginId: snapshot.pluginId,
      source,
      schema,
      fields,
      action,
      inferred,
      ...(Array.isArray(raw.tags)
        ? { tags: raw.tags.filter((tag): tag is string => typeof tag === "string") }
        : {}),
    };
    const existing = forms.get(id);
    if (existing) {
      forms.set(id, {
        ...existing,
        ...descriptor,
        schema: descriptor.schema,
        fields: descriptor.fields.length ? descriptor.fields : existing.fields,
        source: existing.source,
        inferred: existing.inferred && inferred,
        action: asRecord(raw.action) ? action : existing.action,
      });
    } else {
      forms.set(id, descriptor);
    }
  };
  for (const contribution of snapshot.contributions) {
    const kind = str(contribution.kind) ?? "";
    if (kind === "control" || kind === "controlSurface") continue;
    const combined: JsonRecord = {
      ...contribution,
      ...(asRecord(contribution.data) ?? {}),
      ...(asRecord(contribution.props) ?? {}),
    };
    if (kind === "form" || kind === "forms") {
      addForm(combined, { kind, id: str(contribution.id) ?? kind }, true);
      continue;
    }
    if (
      kind === "panel" ||
      kind === "page" ||
      kind === "flow" ||
      kind === "settingsSection"
    ) {
      const marker =
        combined.schema !== undefined ||
        combined.formSchema !== undefined ||
        combined.fields !== undefined ||
        combined.inputs !== undefined ||
        combined.form !== undefined;
      if (!marker) continue;
      const extracted = extractSchemaAndFields(combined);
      if (!extracted.schema && !extracted.fields?.length && combined.form === undefined) {
        continue;
      }
      addForm(
        { ...combined, id: str(contribution.id) ?? kind },
        { kind, id: str(contribution.id) ?? kind },
        true
      );
    }
  }
  for (const surface of snapshot.surfaces) {
    const kind = str(surface.surface) ?? "";
    if (kind === "form") {
      const data = asRecord(surface.data) ?? {};
      addForm(
        { ...data, ...surface, id: str(surface.id) ?? "form" },
        { kind, id: str(surface.id) ?? "form" },
        true
      );
      continue;
    }
    if (kind === "controller") {
      const data = asRecord(surface.data) ?? {};
      const combined = { ...data, ...surface, id: str(surface.id) ?? "controller" };
      const extracted = extractSchemaAndFields(combined);
      const id = `controller:${str(surface.id) ?? "controller"}`;
      addForm(
        {
          ...combined,
          id,
          title: str(surface.label) ?? str(surface.id) ?? id,
          ...(extracted.schema
            ? { schema: extracted.schema }
            : { schema: closedObjectSchema({}, []) }),
          ...(extracted.fields ? { fields: extracted.fields } : { fields: [] }),
        },
        { kind, id: str(surface.id) ?? id },
        true
      );
    }
  }
  const declared = metadata.forms;
  if (Array.isArray(declared)) {
    for (const entry of declared) {
      const record = asRecord(entry);
      if (record) addForm(record, { kind: "metadata", id: str(record.id) ?? "form" }, false);
    }
  } else if (asRecord(declared)) {
    for (const [id, entry] of Object.entries(declared as JsonRecord)) {
      const record = asRecord(entry);
      if (record) addForm({ ...record, id }, { kind: "metadata", id }, false);
    }
  }
  return [...forms.values()].sort((left, right) => left.id.localeCompare(right.id));
}

/**
 * @description Infers action descriptors from contributions, surfaces and metadata
 * @summary Normalizes `toolbarAction`, `message-action` and `action`
 * contributions, exposes `command` contributions as `command:<id>` actions, and
 * merges declared `metadata.actions` (array or map form). Returns actions sorted
 * by id.
 * @param {ContributionSnapshot} snapshot - the plugin contribution snapshot.
 * @param {JsonRecord} metadata - merged control metadata for the plugin.
 * @return {ActionDescriptor[]} the inferred actions sorted by id.
 * @function inferActions
 * @category Control
 * @memberOf module:harness-control
 */
export function inferActions(
  snapshot: ContributionSnapshot,
  metadata: JsonRecord
): ActionDescriptor[] {
  const actions = new Map<string, ActionDescriptor>();
  const add = (action: ActionDescriptor | undefined) => {
    if (!action) return;
    const existing = actions.get(action.id);
    actions.set(action.id, existing ? { ...existing, ...action } : action);
  };
  for (const contribution of snapshot.contributions) {
    const kind = str(contribution.kind) ?? "";
    if (
      kind === "toolbarAction" ||
      kind === "message-action" ||
      kind === "action"
    ) {
      const data = asRecord(contribution.data) ?? {};
      add(
        normalizeAction(
          { ...contribution, ...data },
          snapshot.pluginId,
          { kind, id: str(contribution.id) ?? kind }
        )
      );
    }
    if (kind === "command") {
      const data = asRecord(contribution.data) ?? {};
      const id = str(contribution.id);
      if (!id) continue;
      add({
        id: `command:${id}`,
        title: str(contribution.title) ?? str(data.title) ?? id,
        label: str(contribution.label) ?? str(data.name) ?? id,
        ...(str(contribution.description)
          ? { description: str(contribution.description) }
          : {}),
        pluginId: snapshot.pluginId,
        kind: "command",
        source: { kind, id },
        command: str(data.name) ?? str(contribution.name) ?? id,
        commandId: id,
      });
    }
  }
  for (const surface of snapshot.surfaces) {
    const kind = str(surface.surface) ?? "";
    if (kind === "action") {
      const data = asRecord(surface.data) ?? {};
      add(
        normalizeAction(
          { ...surface, ...data },
          snapshot.pluginId,
          { kind, id: str(surface.id) ?? "action" }
        )
      );
    }
  }
  const declared = metadata.actions;
  if (Array.isArray(declared)) {
    for (const entry of declared) {
      const record = asRecord(entry);
      if (record) {
        add(
          normalizeAction(record, snapshot.pluginId, {
            kind: "metadata",
            id: str(record.id) ?? "action",
          })
        );
      }
    }
  } else if (asRecord(declared)) {
    for (const [id, entry] of Object.entries(declared as JsonRecord)) {
      const record = asRecord(entry);
      if (record) {
        add(
          normalizeAction({ ...record, id }, snapshot.pluginId, {
            kind: "metadata",
            id,
          })
        );
      }
    }
  }
  return [...actions.values()].sort((left, right) => left.id.localeCompare(right.id));
}

/**
 * @description Merges control metadata sources in order
 * @summary Object-valued `ops`, `queries`, `events`, `forms`, `commands`,
 * `tools`, `skills` and `actions` are shallow-merged; array values for those
 * keys are concatenated; every other defined key replaces the previous value.
 * @param {...unknown} sources - metadata source records in precedence order.
 * @return {JsonRecord} the merged metadata.
 * @function mergeControlMetadata
 * @category Control
 * @memberOf module:harness-control
 */
export function mergeControlMetadata(...sources: Array<unknown>): JsonRecord {
  const merged: JsonRecord = {};
  for (const source of sources) {
    const record = asRecord(source);
    if (!record) continue;
    for (const [key, value] of Object.entries(record)) {
      if (value === undefined) continue;
      if (
        key === "ops" ||
        key === "queries" ||
        key === "events" ||
        key === "forms" ||
        key === "commands" ||
        key === "tools" ||
        key === "skills" ||
        key === "actions"
      ) {
        const existing = asRecord(merged[key]);
        const incoming = asRecord(value);
        if (existing && incoming) {
          merged[key] = { ...existing, ...incoming };
        } else if (Array.isArray(merged[key]) && Array.isArray(value)) {
          merged[key] = [...(merged[key] as unknown[]), ...value];
        } else {
          merged[key] = value;
        }
      } else {
        merged[key] = value;
      }
    }
  }
  return merged;
}

/**
 * @description Classifies one inferred op against surface and op metadata overrides
 * @summary Returns undefined when `metadata.ops[opName]` is disabled/closed.
 * Otherwise merges surface defaults (when enabled) with the op override;
 * validates risk and tier values, computes whether approval is required, clears
 * `guarded` risk to `write` when approval is explicitly not required, and
 * normalizes args/version/summary, phrases, backing, tags, command, fallback and
 * result fields.
 * @param {JsonRecord} metadata - merged control metadata for the plugin.
 * @param {string} opName - the full op name.
 * @param {{ risk: string, tier: string, requiresApproval?: boolean, summary: string, args: ControlJsonSchema, kind: "query" | "execute", version?: number }} base - the default descriptor fields.
 * @param {boolean} [surfaceDefaultsApplied=true] - whether to apply surface-level defaults before the op override.
 * @return {ControlOpDescriptor | undefined} the classified descriptor, or undefined when the op is disabled.
 * @function classifyOp
 * @category Control
 * @memberOf module:harness-control
 */
export function classifyOp(
  metadata: JsonRecord,
  opName: string,
  base: {
    risk: string;
    tier: string;
    requiresApproval?: boolean;
    summary: string;
    args: ControlJsonSchema;
    kind: "query" | "execute";
    version?: number;
    tags?: string[];
  },
  surfaceDefaultsApplied = true
): ControlOpDescriptor | undefined {
  const surfaceDefaults: JsonRecord = surfaceDefaultsApplied
    ? {
        ...(str(metadata.risk) ? { risk: str(metadata.risk) } : {}),
        ...(str(metadata.tier) ? { tier: str(metadata.tier) } : {}),
        ...(typeof metadata.requiresApproval === "boolean"
          ? { requiresApproval: metadata.requiresApproval }
          : typeof metadata.approval === "boolean"
            ? { requiresApproval: metadata.approval }
            : {}),
        ...(Array.isArray(metadata.phrases) ? { phrases: metadata.phrases } : {}),
        ...(asRecord(metadata.backing) ? { backing: metadata.backing } : {}),
      }
    : {};
  const ops = asRecord(metadata.ops) ?? {};
  const rawOverride = ops[opName];
  const override = asRecord(rawOverride);
  if (override?.enabled === false || override?.disabled === true || override?.closed === true) {
    return undefined;
  }
  const combined: JsonRecord = { ...surfaceDefaults, ...(override ?? {}) };
  const risk = str(combined.risk) ?? base.risk;
  const tier = str(combined.tier) ?? base.tier;
  const normalizedRisk = RISK_PATTERN.test(risk) ? risk : base.risk;
  const normalizedTier = VALID_TIERS.has(tier) ? tier : base.tier;
  const requiresApproval =
    typeof combined.requiresApproval === "boolean"
      ? combined.requiresApproval
      : typeof combined.approval === "boolean"
        ? combined.approval
        : base.requiresApproval;
  const effectiveRisk =
    requiresApproval === false && normalizedRisk === "guarded"
      ? "write"
      : normalizedRisk;
  const args = normalizeSchema(combined.args) ?? base.args;
  const version =
    typeof combined.version === "number" &&
    Number.isInteger(combined.version) &&
    combined.version > 0
      ? combined.version
      : base.version ?? 1;
  const summary = str(combined.summary) ?? base.summary;
  const tags = [
    ...new Set([
      ...(base.tags ?? []),
      ...(Array.isArray(combined.tags)
        ? combined.tags.filter(
            (entry: unknown): entry is string => typeof entry === "string"
          )
        : []),
    ]),
  ];
  const descriptor: ControlOpDescriptor = {
    kind: base.kind,
    risk: effectiveRisk,
    tier: normalizedTier as ControlOpDescriptor["tier"],
    version,
    summary,
    args,
    ...(requiresApproval !== undefined ? { requiresApproval } : {}),
    ...(Array.isArray(combined.phrases)
      ? {
          phrases: combined.phrases.filter(
            (entry: unknown): entry is string => typeof entry === "string"
          ),
        }
      : {}),
    ...(asRecord(combined.backing)
      ? { backing: combined.backing as ControlOpDescriptor["backing"] }
      : {}),
    ...(tags.length ? { tags } : {}),
    ...(combined.command !== undefined
      ? { command: combined.command as ControlOpDescriptor["command"] }
      : {}),
    ...(combined.fallback === true ? { fallback: true as const } : {}),
    ...(combined.result !== undefined
      ? { result: combined.result as ControlOpDescriptor["result"] }
      : {}),
  };
  return descriptor;
}

/**
 * @description Builds the inferred dcp-1 surface for one plugin snapshot
 * @summary Returns undefined when the plugin's merged metadata disables or
 * closes control. Otherwise resolves the surface id, derives catalogue buckets,
 * forms, actions and allowlists, adds catalogue/discover/list/navigation/form/
 * action/command/tool/skill ops, adds allowlisted per-item ops with metadata
 * overrides, adds one op per exposed controller route (query for reads,
 * guarded admin execute with approval for mutations) and returns the complete
 * derived surface with descriptor, catalogue payload, plans and revision.
 * @param {ContributionSnapshot} snapshot - the plugin contribution snapshot.
 * @return {DerivedPluginSurface | undefined} the derived surface, or undefined when control is disabled for the plugin.
 * @function buildDerivedSurface
 * @category Control
 * @memberOf module:harness-control
 */
export function buildDerivedSurface(
  snapshot: ContributionSnapshot
): DerivedPluginSurface | undefined {
  const metadata = snapshot.metadata;
  if (
    metadata.disabled === true ||
    metadata.closed === true ||
    metadata.enabled === false ||
    metadata.control === false
  ) {
    return undefined;
  }
  const surfaceId = resolveSurfaceId(snapshot.pluginId, metadata);
  const buckets = deriveBuckets(snapshot);
  const forms = inferForms(snapshot, metadata);
  const actions = inferActions(snapshot, metadata);
  const allowlists = normalizeAllowlists(snapshot, surfaceId);
  const ops: Record<string, ControlOpDescriptor> = {};
  const plans: Record<string, OpPlan> = {};

  const addOp = (
    name: string,
    base: {
      risk: string;
      tier: string;
      requiresApproval?: boolean;
      summary: string;
      args: ControlJsonSchema;
      kind: "query" | "execute";
    },
    handler: HandlerKind,
    extra?: Partial<OpPlan>
  ): void => {
    const descriptor = classifyOp(metadata, name, base);
    if (!descriptor) return;
    ops[name] = descriptor;
    plans[name] = { name, handler, ...(extra ?? {}) };
  };

  const closed: ControlJsonSchema = closedObjectSchema({});
  const catalogArgs = closedObjectSchema({
    kind: { type: "string" },
  });

  addOp(
    `${surfaceId}.catalogue`,
    {
      kind: "query",
      risk: "read",
      tier: "read",
      summary: `Enumerate the contribution catalogue of plugin ${snapshot.pluginId}`,
      args: catalogArgs,
    },
    "catalogue"
  );
  addOp(
    `${surfaceId}.discover`,
    {
      kind: "query",
      risk: "read",
      tier: "read",
      summary: `Discover panels, pages, routes, forms and actions of plugin ${snapshot.pluginId}`,
      args: catalogArgs,
    },
    "catalogue"
  );

  const listBuckets: Array<[string, string, string]> = [
    ["panels", "panels", "Panels"],
    ["pages", "pages", "Pages"],
    ["flows", "flows", "Flow steps"],
    ["routes", "routes", "Routes"],
    ["controllers", "controllers", "Controllers"],
    ["commands", "commands", "Commands"],
    ["tools", "tools", "Tools"],
    ["skills", "skills", "Skills"],
    ["services", "services", "Services"],
    ["models", "models", "Models"],
    ["events", "eventHandlers", "Event handlers"],
    ["settings", "settings", "Settings sections"],
  ];
  for (const [opSegment, bucket, label] of listBuckets) {
    addOp(
      `${surfaceId}.${opSegment}.list`,
      {
        kind: "query",
        risk: "read",
        tier: "read",
        summary: `List ${label.toLowerCase()} contributed by plugin ${snapshot.pluginId}`,
        args: closed,
      },
      "list",
      { bucket }
    );
  }
  addOp(
    `${surfaceId}.forms.list`,
    {
      kind: "query",
      risk: "read",
      tier: "read",
      summary: `List inferred forms and schemas of plugin ${snapshot.pluginId}`,
      args: closed,
    },
    "list",
    { bucket: "forms" }
  );
  addOp(
    `${surfaceId}.actions.list`,
    {
      kind: "query",
      risk: "read",
      tier: "read",
      summary: `List inferred actions of plugin ${snapshot.pluginId}`,
      args: closed,
    },
    "list",
    { bucket: "actions" }
  );

  const panelArgs = closedObjectSchema({
    panel: { type: "string" },
    id: { type: "string" },
    contribution: { type: "string" },
    plugin: { type: "string" },
    data: { type: "object" },
  });
  const routeArgs = closedObjectSchema(
    {
      route: { type: "string" },
      path: { type: "string" },
      contribution: { type: "string" },
      plugin: { type: "string" },
      queryParams: { type: "object" },
    },
    []
  );
  addOp(
    `${surfaceId}.panel.open`,
    {
      kind: "execute",
      risk: "ui",
      tier: "app",
      summary: `Open a panel contributed by plugin ${snapshot.pluginId}`,
      args: panelArgs,
    },
    "panel.open"
  );
  addOp(
    `${surfaceId}.panel.focus`,
    {
      kind: "execute",
      risk: "ui",
      tier: "app",
      summary: `Focus a panel contributed by plugin ${snapshot.pluginId}`,
      args: panelArgs,
    },
    "panel.focus"
  );
  addOp(
    `${surfaceId}.route.goto`,
    {
      kind: "execute",
      risk: "ui",
      tier: "app",
      summary: `Navigate to a route contributed by plugin ${snapshot.pluginId}`,
      args: routeArgs,
    },
    "route.goto"
  );

  if (forms.length) {
    const formFillArgs = closedObjectSchema(
      {
        form: { type: "string" },
        values: { type: "object" },
        submit: { type: "boolean" },
      },
      ["form", "values"]
    );
    const formSubmitArgs = closedObjectSchema(
      {
        form: { type: "string" },
        values: { type: "object" },
      },
      ["form"]
    );
    addOp(
      `${surfaceId}.form.fill`,
      {
        kind: "execute",
        risk: "guarded",
        tier: "admin",
        requiresApproval: true,
        summary: `Fill a form contributed by plugin ${snapshot.pluginId} through the host UI`,
        args: formFillArgs,
      },
      "form.fill"
    );
    addOp(
      `${surfaceId}.form.submit`,
      {
        kind: "execute",
        risk: "guarded",
        tier: "admin",
        requiresApproval: true,
        summary: `Submit a form contributed by plugin ${snapshot.pluginId} through the host UI`,
        args: formSubmitArgs,
      },
      "form.submit"
    );
  }

  if (actions.length) {
    const actionArgs = closedObjectSchema(
      {
        action: { type: "string" },
        args: { type: "object" },
        command: { type: "string" },
        commandId: { type: "string" },
        sessionId: { type: "string" },
      },
      ["action"]
    );
    addOp(
      `${surfaceId}.action.trigger`,
      {
        kind: "execute",
        risk: "guarded",
        tier: "admin",
        requiresApproval: true,
        summary: `Trigger an allowed action contributed by plugin ${snapshot.pluginId}`,
        args: actionArgs,
      },
      "action.trigger"
    );
  }

  const commandInvokeArgs = closedObjectSchema(
    {
      command: { type: "string" },
      args: { type: "string" },
      input: { type: "string" },
      sessionId: { type: "string" },
      taskId: { type: "string" },
      timeoutMs: { type: "integer", minimum: 1, maximum: 120000 },
    },
    ["command"]
  );
  addOp(
    `${surfaceId}.command.invoke`,
    {
      kind: "execute",
      risk: "guarded",
      tier: "admin",
      requiresApproval: true,
      summary: `Invoke an allowlisted command of plugin ${snapshot.pluginId} through the command plane`,
      args: commandInvokeArgs,
    },
    "command.invoke"
  );
  const toolInvokeArgs = closedObjectSchema(
    {
      tool: { type: "string" },
      args: { type: "object" },
      sessionId: { type: "string" },
      timeoutMs: { type: "integer", minimum: 1, maximum: 120000 },
    },
    ["tool"]
  );
  addOp(
    `${surfaceId}.tool.invoke`,
    {
      kind: "execute",
      risk: "guarded",
      tier: "admin",
      requiresApproval: true,
      summary: `Invoke an allowlisted tool of plugin ${snapshot.pluginId} through the tool plane`,
      args: toolInvokeArgs,
    },
    "tool.invoke"
  );
  const skillInvokeArgs = closedObjectSchema(
    {
      skill: { type: "string" },
      sessionId: { type: "string" },
    },
    ["skill"]
  );
  addOp(
    `${surfaceId}.skill.invoke`,
    {
      kind: "execute",
      risk: "read",
      tier: "read",
      summary: `Load an allowlisted skill of plugin ${snapshot.pluginId} through the skill plane`,
      args: skillInvokeArgs,
    },
    "skill.invoke"
  );

  const addItemOps = (
    kind: "command" | "tool" | "skill" | "action",
    map: Map<string, ItemClassification>,
    handler: HandlerKind,
    defaultBase: {
      risk: string;
      tier: string;
      requiresApproval?: boolean;
      args: ControlJsonSchema;
      summaryPrefix: string;
    }
  ): void => {
    for (const [id, classification] of [...map.entries()].sort(([a], [b]) =>
      a.localeCompare(b)
    )) {
      if (classification.allowed === false) continue;
      const opName = `${surfaceId}.${kind}.${safeOpSegment(id)}`;
      if (ops[opName]) continue;
      const descriptor = classifyOp(
        {
          ...metadata,
          ops: {
            ...(asRecord(metadata.ops) ?? {}),
            [opName]: {
              ...(asRecord((asRecord(metadata.ops) ?? {})[opName]) ?? {}),
              ...classification,
            },
          },
        },
        opName,
        {
          kind: "execute",
          risk: classification.risk ?? defaultBase.risk,
          tier: classification.tier ?? defaultBase.tier,
          requiresApproval:
            classification.requiresApproval ?? defaultBase.requiresApproval,
          summary:
            classification.summary ??
            `${defaultBase.summaryPrefix} ${id} of plugin ${snapshot.pluginId}`,
          args: classification.args ?? defaultBase.args,
        }
      );
      if (!descriptor) continue;
      ops[opName] = descriptor;
      plans[opName] = { name: opName, handler, target: id };
    }
  };

  addItemOps("command", allowlists.commands, "command.invoke", {
    risk: "guarded",
    tier: "admin",
    requiresApproval: true,
    args: closedObjectSchema(
      {
        args: { type: "string" },
        input: { type: "string" },
        sessionId: { type: "string" },
        taskId: { type: "string" },
      },
      []
    ),
    summaryPrefix: "Invoke command",
  });
  addItemOps("tool", allowlists.tools, "tool.invoke", {
    risk: "guarded",
    tier: "admin",
    requiresApproval: true,
    args: closedObjectSchema({}),
    summaryPrefix: "Invoke tool",
  });
  const declaredOps = asRecord(metadata.ops) ?? {};
  for (const [id, classification] of allowlists.tools) {
    if (classification.allowed === false) continue;
    const opName = `${surfaceId}.tool.${safeOpSegment(id)}`;
    const toolSchema = snapshot.toolSchemas?.[id];
    const declaredArgs = asRecord(declaredOps[opName])?.args;
    if (ops[opName] && toolSchema && !classification.args && declaredArgs === undefined) {
      ops[opName] = {
        ...ops[opName],
        args: normalizeSchema(toolSchema) ?? ops[opName].args,
      };
    }
  }
  addItemOps("skill", allowlists.skills, "skill.invoke", {
    risk: "read",
    tier: "read",
    args: closedObjectSchema({}, []),
    summaryPrefix: "Load skill",
  });
  addItemOps("action", allowlists.actions, "action.trigger", {
    risk: "guarded",
    tier: "admin",
    requiresApproval: true,
    args: closedObjectSchema(
      {
        args: { type: "object" },
        sessionId: { type: "string" },
      },
      []
    ),
    summaryPrefix: "Trigger action",
  });

  const controllerRoutes = (snapshot.controllerRoutes ?? []).filter(routeIsExposed);
  const controllerOps: JsonRecord[] = [];
  for (const route of [...controllerRoutes].sort(
    (left, right) =>
      left.path.localeCompare(right.path) ||
      left.method.localeCompare(right.method) ||
      left.handler.localeCompare(right.handler)
  )) {
    const read = routeIsRead(route);
    let opName = `${surfaceId}.${routeOpName(route.handler)}`;
    if (ops[opName]) {
      opName = `${surfaceId}.${routeOpName(
        route.controller.replace(/Controller$/, "")
      )}.${routeOpName(route.handler)}`;
    }
    let suffix = 2;
    const baseName = opName;
    while (ops[opName]) {
      opName = `${baseName}-${suffix}`;
      suffix += 1;
    }
    const base = {
      kind: (read ? "query" : "execute") as "query" | "execute",
      risk: read ? "read" : "guarded",
      tier: read ? "read" : "admin",
      ...(read ? {} : { requiresApproval: true }),
      summary: `${route.method} ${route.path} (${route.controller}.${route.handler})`,
      args: routeArgsSchema(route),
      tags: routePolicyTags(route),
    };
    addOp(opName, base, "controller.invoke", { routeId: route.routeId });
    if (!plans[opName]) continue;
    controllerOps.push({
      op: opName,
      kind: read ? "query" : "execute",
      method: route.method,
      path: route.path,
      controller: route.controller,
      handler: route.handler,
      params: [...route.params],
      risk: ops[opName]?.risk ?? base.risk,
      tier: ops[opName]?.tier ?? base.tier,
      ...(ops[opName]?.requiresApproval !== undefined
        ? { requiresApproval: ops[opName].requiresApproval }
        : {}),
    });
  }

  const events: ControlSurfaceDescriptor["events"] = {
    "catalog.changed": {
      version: 1,
      summary: `Contribution catalogue changed for plugin ${snapshot.pluginId}`,
      risk: "read",
      tier: "read",
    },
  };
  const metadataEvents = asRecord(metadata.events) ?? {};
  for (const [name, raw] of Object.entries(metadataEvents)) {
    const record = asRecord(raw);
    if (!record) continue;
    if (record.enabled === false || record.disabled === true) {
      delete events[name];
      continue;
    }
    const version =
      typeof record.version === "number" &&
      Number.isInteger(record.version) &&
      record.version > 0
        ? record.version
        : 1;
    events[name] = {
      version,
      ...(str(record.summary) ? { summary: str(record.summary) } : {}),
      ...(str(record.payload) || asRecord(record.payload)
        ? { payload: record.payload }
        : {}),
      ...(str(record.risk) ? { risk: str(record.risk) } : {}),
      ...(str(record.tier) && VALID_TIERS.has(str(record.tier)!)
        ? { tier: str(record.tier) as ControlSurfaceDescriptor["tier"] }
        : {}),
      ...(Array.isArray(record.tags)
        ? {
            tags: record.tags.filter(
              (entry: unknown): entry is string => typeof entry === "string"
            ),
          }
        : {}),
    };
  }

  const title = str(metadata.title) ?? `${snapshot.pluginId} plugin`;
  const surfaceVersion =
    typeof metadata.version === "number" &&
    Number.isInteger(metadata.version) &&
    metadata.version > 0
      ? metadata.version
      : 1;
  const tags = [
    "control",
    "plugin",
    `plugin:${snapshot.pluginId}`,
    ...(Array.isArray(metadata.tags)
      ? metadata.tags.filter(
          (entry): entry is string => typeof entry === "string"
        )
      : []),
  ];
  const descriptor: ControlSurfaceDescriptor = {
    id: surfaceId,
    title,
    version: surfaceVersion,
    provider: "harness-contributions",
    ...(str(metadata.surfaceTier ?? metadata.tier) &&
    VALID_TIERS.has(str(metadata.surfaceTier ?? metadata.tier)!)
      ? {
          tier: str(metadata.surfaceTier ?? metadata.tier) as ControlSurfaceDescriptor["tier"],
        }
      : {}),
    tags: [...new Set(tags)],
    ...(metadata.localDeploymentOnly === true
      ? { localDeploymentOnly: true }
      : {}),
    ...(metadata.requiresDesktopSession === true
      ? { requiresDesktopSession: true }
      : {}),
    ops,
    ...(Object.keys(events).length ? { events } : {}),
  };

  const counts: Record<string, number> = {
    panels: buckets.panels.length,
    pages: buckets.pages.length,
    flows: buckets.flows.length,
    routes: buckets.routes.length,
    controllers: buckets.controllers.length,
    commands: buckets.commands.length,
    tools: buckets.tools.length,
    skills: buckets.skills.length,
    services: buckets.services.length,
    models: buckets.models.length,
    eventHandlers: buckets.eventHandlers.length,
    settings: buckets.settings.length,
    prompts: buckets.prompts.length,
    forms: forms.length,
    actions: actions.length,
    controllerOps: controllerOps.length,
    contributions: buckets.contributions.length,
  };
  const catalogue: CataloguePayload = {
    plugin: snapshot.pluginId,
    surface: surfaceId,
    catalogRevision: snapshot.catalogRevision,
    counts,
    panels: buckets.panels,
    pages: buckets.pages,
    flows: buckets.flows,
    routes: buckets.routes,
    controllers: buckets.controllers,
    commands: buckets.commands,
    tools: buckets.tools,
    skills: buckets.skills,
    services: buckets.services,
    models: buckets.models,
    eventHandlers: buckets.eventHandlers,
    events: buckets.eventHandlers,
    settings: buckets.settings,
    prompts: buckets.prompts,
    themes: buckets.themes,
    locales: buckets.locales,
    generators: buckets.generators,
    llmProviders: buckets.llmProviders,
    contributions: buckets.contributions,
    forms,
    actions,
    controllerOps,
  };

  return {
    pluginId: snapshot.pluginId,
    surfaceId,
    descriptor,
    catalogue,
    forms,
    actions,
    plans,
    allowlists,
    ...(controllerRoutes.length ? { controllerRoutes } : {}),
    metadata,
    revision: snapshot.catalogRevision,
  };
}

/**
 * @description Asserts that a plugin item is allowlisted for control invocation
 * @summary Validates the item id and checks the derived allowlists; throws
 * `VALIDATION` for a missing id and `CAPABILITY_NOT_ALLOWED` when the item is
 * not allowlisted for the plugin. Returns the item's classification.
 * @param {DerivedPluginSurface} derived - the derived plugin surface.
 * @param {"command" | "tool" | "skill" | "action"} kind - item kind.
 * @param {string} id - item id.
 * @return {ItemClassification} the item classification when allowed.
 * @throws {ControlError} `VALIDATION` or `CAPABILITY_NOT_ALLOWED`.
 * @function assertAllowedItem
 * @category Control
 * @memberOf module:harness-control
 */
export function assertAllowedItem(
  derived: DerivedPluginSurface,
  kind: "command" | "tool" | "skill" | "action",
  id: string
): ItemClassification {
  if (!id || typeof id !== "string") {
    throw controlError("VALIDATION", `${kind} id is required`);
  }
  if (!isItemAllowed(derived.allowlists, kind, id)) {
    throw controlError(
      "CAPABILITY_NOT_ALLOWED",
      `${kind} "${id}" is not allowlisted for plugin ${derived.pluginId}`,
      { plugin: derived.pluginId, kind, id }
    );
  }
  return itemClassification(derived.allowlists, kind, id);
}

/**
 * @description Re-exported catalogue helpers used by sibling contribution modules
 * @typedef {function} asRecord
 * @category Control
 * @memberOf module:harness-control
 */
export { asRecord, asArray, str, cloneJson, normalizeSchema };