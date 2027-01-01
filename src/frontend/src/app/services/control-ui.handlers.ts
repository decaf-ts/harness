/**
 * @module app/services/control-ui.handlers
 * @description UI-state operation handlers for the control UI bridge.
 * @summary Builds the handlers for `session.focus`, `panel.open`, `panel.focus`, `route.goto`,
 * `ui.targets`, `ui.form.fill`, `ui.form.submit` and `ui.action.trigger` over injected router,
 * workspace, panel, target, form and action dependencies. Failures carry a control error code:
 * `VALIDATION` for malformed arguments, `NOT_FOUND` for unknown targets, and
 * `CAPABILITY_UNAVAILABLE` when no UI host is attached.
 */
import { isProtectedSettingKey, protectedSettingKeyPaths, stripProtectedSettings } from "@decaf-ts/harness/shared";

/** Error raised by a control UI handler with a dcp-1-style code and optional structured details. */
export interface ControlUiError extends Error {
  code: string;
  details?: Record<string, unknown>;
}

/**
 * @description Build a control UI error carrying a failure code and optional details.
 * @param {string} code - failure code, such as `VALIDATION` or `NOT_FOUND`.
 * @param {string} message - human-readable failure message.
 * @param {Record<string, unknown>} [details] - optional structured failure details.
 * @returns {ControlUiError} error with `code` and optional `details` assigned.
 */
export function uiError(
  code: string,
  message: string,
  details?: Record<string, unknown>
): ControlUiError {
  const error = new Error(message) as ControlUiError;
  error.code = code;
  if (details) error.details = details;
  return error;
}

/** Field types whose values are never returned to the control UI bridge. */
const SECRET_FIELD_TYPES = new Set(["password", "hidden"]);

/** Fail closed when a control payload or target id names a protected setting field or key. */
function rejectProtectedPayload(
  target: "form" | "action",
  id: string,
  payload?: Record<string, unknown>
): void {
  const paths = [
    ...(isProtectedSettingKey(id) ? [id] : []),
    ...(payload ? protectedSettingKeyPaths(payload) : []),
  ];
  if (paths.length === 0) return;
  const keys = [...new Set(paths)].slice(0, 20);
  throw uiError(
    "POLICY_DENIED",
    `protected setting fields cannot be changed through control: ${keys.join(", ")}`,
    {
      ...(target === "form" ? { form: id } : { action: id }),
      reasonCode: "PROTECTED_SETTING",
      protectedKeys: keys,
    }
  );
}

/** Copy of a target form entry without protected fields or secret values. */
function sanitizeFormTarget(entry: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...entry };
  const rawFields = copy["fields"];
  const secretNames = new Set<string>();
  if (Array.isArray(rawFields)) {
    const fields: Record<string, unknown>[] = [];
    for (const raw of rawFields) {
      if (!raw || typeof raw !== "object") continue;
      const field = raw as Record<string, unknown>;
      const name = String(field["name"] ?? "");
      if (isProtectedSettingKey(name)) continue;
      const safe = { ...field };
      if (SECRET_FIELD_TYPES.has(String(safe["type"] ?? "").toLowerCase())) {
        delete safe["value"];
        if (name) secretNames.add(name);
      }
      fields.push(safe);
    }
    copy["fields"] = fields;
  }
  const rawValues = copy["values"];
  if (rawValues && typeof rawValues === "object" && !Array.isArray(rawValues)) {
    const values = stripProtectedSettings(rawValues) as Record<string, unknown>;
    for (const name of secretNames) delete values[name];
    copy["values"] = values;
  }
  return copy;
}

/** Application dependencies the control UI operation handlers call. */
export interface ControlUiStoreDeps {
  router: {
    url: string;
    navigateByUrl(url: string): Promise<boolean | null>;
  };
  workspace?: {
    activeWorkspaceId?: () => string | null;
    sessions?: () => { sessionId: string; workspaceId?: string }[];
    openSession?: (
      sessionId: string,
      title?: string,
      workspaceId?: string | null
    ) => Promise<void>;
  };
  rightPanelEntries?: () => readonly { id: string }[];
  requestRightPanelEntry?: (
    id: string,
    data?: Readonly<Record<string, unknown>>
  ) => void;
  targets?: () => {
    panels?: readonly Record<string, unknown>[];
    routes?: readonly Record<string, unknown>[];
    forms?: readonly Record<string, unknown>[];
    actions?: readonly Record<string, unknown>[];
  };
  panels?: () => readonly Record<string, unknown>[];
  routes?: () => readonly Record<string, unknown>[];
  forms?: () => readonly Record<string, unknown>[];
  actions?: () => readonly Record<string, unknown>[];
  fillForm?: (
    form: string,
    values: Record<string, unknown>
  ) => Promise<Record<string, unknown>> | Record<string, unknown>;
  submitForm?: (
    form: string,
    values?: Record<string, unknown>
  ) => Promise<Record<string, unknown>> | Record<string, unknown>;
  triggerAction?: (
    action: string,
    args?: Record<string, unknown>
  ) => Promise<unknown> | unknown;
}

/** Strip an optional `s:<workspace>:` prefix from a session reference. */
function handleId(raw: unknown): string {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return "";
  if (value.startsWith("s:")) {
    const parts = value.split(":");
    if (parts.length >= 3) return parts.slice(2).join(":");
  }
  return value;
}

/** Read the required panel id from `panel` or `target`. */
function panelTarget(args: Record<string, unknown>): string {
  const raw = args['panel'] ?? args['target'];
  const id = typeof raw === "string" ? raw.trim() : "";
  if (!id) throw uiError("VALIDATION", "panel id is required");
  return id;
}

/** Whether the value is a plain object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Return the first non-empty string id among the given argument keys, or throw a validation error. */
function requiredId(args: Record<string, unknown>, keys: string[], message: string): string {
  for (const key of keys) {
    const raw = args[key];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (value) return value;
  }
  throw uiError("VALIDATION", message);
}

/** Validate an optional object argument and return it, or `undefined` when absent. */
function optionalObject(value: unknown, field: string): Record<string, unknown> | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) throw uiError("VALIDATION", `${field} must be an object`);
  return value;
}

/** Reject an operation when the handler dependencies expose no attached UI capability. */
function requireUiAttached(deps: ControlUiStoreDeps, op: string): void {
  if (deps.targets || deps.fillForm || deps.submitForm || deps.triggerAction || deps.panels || deps.routes || deps.forms || deps.actions) {
    return;
  }
  throw uiError("CAPABILITY_UNAVAILABLE", `${op} requires an attached UI`, {
    op,
    reason: "UI_NOT_ATTACHED",
  });
}

/** Accepted `kinds` aliases of the `ui.targets` operation. */
const TARGET_KINDS: Readonly<Record<string, "panels" | "routes" | "forms" | "actions">> = {
  panel: "panels",
  panels: "panels",
  route: "routes",
  routes: "routes",
  page: "routes",
  pages: "routes",
  form: "forms",
  forms: "forms",
  action: "actions",
  actions: "actions",
};

/** Normalize the optional `kinds` argument into the target groups to enumerate. */
function requestedKinds(raw: unknown): Set<"panels" | "routes" | "forms" | "actions"> | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.some((entry) => typeof entry !== "string")) {
    throw uiError("VALIDATION", "kinds must be an array of strings");
  }
  const kinds = new Set<"panels" | "routes" | "forms" | "actions">();
  for (const entry of raw as string[]) {
    const kind = TARGET_KINDS[entry.trim().toLowerCase()];
    if (!kind) throw uiError("VALIDATION", `unknown target kind ${entry}`);
    kinds.add(kind);
  }
  return kinds;
}

/** Open or focus a right-panel entry through the attached panel host. */
function openPanel(deps: ControlUiStoreDeps, args: Record<string, unknown>): Record<string, unknown> {
  const id = panelTarget(args);
  if (deps.rightPanelEntries && !deps.rightPanelEntries().some((entry) => entry.id === id)) {
    throw uiError("NOT_FOUND", "panel was not found", { panel: id });
  }
  if (!deps.requestRightPanelEntry) {
    throw uiError("CAPABILITY_UNAVAILABLE", "panel host is not attached", {
      reason: "UI_NOT_ATTACHED",
    });
  }
  const data =
    args['data'] && typeof args['data'] === "object" && !Array.isArray(args['data'])
      ? (args['data'] as Record<string, unknown>)
      : undefined;
  deps.requestRightPanelEntry(id, data);
  return { panel: id, ...(data ? { data } : {}) };
}

/**
 * @description Create the control UI operation handlers bound to the supplied application dependencies.
 * @param {ControlUiStoreDeps} deps - router, workspace, panel, target and form/action hooks.
 * @returns {Record<string, function>} handlers keyed by control operation id, each taking arguments and context and returning a promise.
 */
export function createControlUiHandlers(
  deps: ControlUiStoreDeps
): Record<string, (args: Record<string, unknown>, context: Record<string, unknown>) => Promise<unknown>> {
  const sessionFocus = async (
    args: Record<string, unknown>
  ): Promise<Record<string, unknown>> => {
    const sessionId = handleId(args['session'] ?? args['sessionRef'] ?? args['target']);
    if (!sessionId) throw uiError("VALIDATION", "session.focus requires a session id");
    const sessions = deps.workspace?.sessions?.() ?? [];
    const known = sessions.find((session) => session.sessionId === sessionId);
    const workspaceId =
      known?.workspaceId ??
      deps.workspace?.activeWorkspaceId?.() ??
      null;
    if (deps.workspace?.openSession) {
      await deps.workspace.openSession(sessionId, undefined, workspaceId);
    } else if (workspaceId) {
      await deps.router.navigateByUrl(
        `/workspace/${encodeURIComponent(workspaceId)}?session=${encodeURIComponent(sessionId)}`
      );
    } else {
      throw uiError("NOT_FOUND", "workspace for the session was not found", {
        session: sessionId,
      });
    }
    if (typeof args['panel'] === "string" && args['panel'].trim()) {
      openPanel(deps, { panel: args['panel'] });
    }
    return {
      session: sessionId,
      ...(workspaceId ? { workspaceId } : {}),
      route: deps.router.url,
    };
  };

  return {
    "ui.targets": async (args) => {
      requireUiAttached(deps, "ui.targets");
      const kinds = requestedKinds(args['kinds']);
      const snapshot = deps.targets?.();
      const panels = snapshot?.panels ?? deps.panels?.() ?? (deps.rightPanelEntries
        ? deps.rightPanelEntries().map((entry) => ({ id: entry.id }))
        : undefined);
      const routes = snapshot?.routes ?? deps.routes?.();
      const forms = snapshot?.forms ?? deps.forms?.();
      const actions = snapshot?.actions ?? deps.actions?.();
      const pick = (kind: "panels" | "routes" | "forms" | "actions", list?: readonly Record<string, unknown>[]) =>
        kinds && !kinds.has(kind)
          ? []
          : (list ?? []).map((entry) =>
              kind === "forms" ? sanitizeFormTarget(entry) : { ...entry }
            );
      return {
        attached: true,
        panels: pick("panels", panels),
        routes: pick("routes", routes),
        forms: pick("forms", forms),
        actions: pick("actions", actions),
      };
    },
    "ui.form.fill": async (args) => {
      const form = requiredId(args, ["form", "target"], "ui.form.fill requires a form id");
      const values = optionalObject(args['values'], "values");
      if (!values) throw uiError("VALIDATION", "ui.form.fill requires values");
      rejectProtectedPayload("form", form, values);
      if (!deps.fillForm) {
        throw uiError("CAPABILITY_UNAVAILABLE", "ui.form.fill requires an attached UI", {
          op: "ui.form.fill",
          reason: "UI_NOT_ATTACHED",
        });
      }
      const result = await deps.fillForm(form, values);
      return { ...(isRecord(result) ? result : {}), form };
    },
    "ui.form.submit": async (args) => {
      const form = requiredId(args, ["form", "target"], "ui.form.submit requires a form id");
      const values = optionalObject(args['values'], "values");
      rejectProtectedPayload("form", form, values);
      if (!deps.submitForm) {
        throw uiError("CAPABILITY_UNAVAILABLE", "ui.form.submit requires an attached UI", {
          op: "ui.form.submit",
          reason: "UI_NOT_ATTACHED",
        });
      }
      const result = await deps.submitForm(form, values);
      return { ...(isRecord(result) ? result : {}), form };
    },
    "ui.action.trigger": async (args) => {
      const action = requiredId(args, ["action", "target"], "ui.action.trigger requires an action id");
      const actionArgs = optionalObject(args['args'], "args");
      rejectProtectedPayload("action", action, actionArgs);
      if (!deps.triggerAction) {
        throw uiError("CAPABILITY_UNAVAILABLE", "ui.action.trigger requires an attached UI", {
          op: "ui.action.trigger",
          reason: "UI_NOT_ATTACHED",
        });
      }
      const result = await deps.triggerAction(action, actionArgs);
      const record = isRecord(result) ? result : {};
      return {
        ...(isRecord(result) ? result : result !== undefined ? { result } : {}),
        action,
        triggered: record['triggered'] === false ? false : true,
      };
    },
    "session.focus": async (args) => sessionFocus(args),
    "panel.open": async (args) => ({
      ...openPanel(deps, args),
      opened: true,
    }),
    "panel.focus": async (args) => ({
      ...openPanel(deps, args),
      focused: true,
    }),
    "route.goto": async (args) => {
      const raw = typeof args['route'] === "string" ? args['route'].trim() : "";
      if (!raw) throw uiError("VALIDATION", "route.goto requires a route");
      const query =
        args['queryParams'] &&
        typeof args['queryParams'] === "object" &&
        !Array.isArray(args['queryParams'])
          ? new URLSearchParams(
              Object.entries(args['queryParams'] as Record<string, unknown>).map(
                ([key, value]) => [key, String(value)]
              )
            ).toString()
          : "";
      const [path] = raw.split("?");
      const normalized = path.startsWith("/") ? path : `/${path}`;
      const target = query
        ? `${normalized}${normalized.includes("?") ? "&" : "?"}${query}`
        : raw.startsWith("/")
          ? raw
          : `/${raw}`;
      const navigated = await deps.router.navigateByUrl(target);
      if (navigated === false) {
        throw uiError("NOT_FOUND", "route was not found", { route: target });
      }
      return { route: deps.router.url, requested: target };
    },
  };
}
