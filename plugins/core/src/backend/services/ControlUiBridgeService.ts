/**
 * @module harness-core/backend/services/ControlUiBridgeService
 * @description Backend bridge between an attached browser UI and the control plugin.
 * @summary Keeps the connected browser UI clients, forwards UI operations to the most recently
 * attached client and resolves their answers, and registers the `panel`, `ui` and `route` control
 * surfaces, the `ui.targets`, `ui.form.fill`, `ui.form.submit` and `ui.action.trigger` operations and
 * the storyboard adapter with the control service when it is available.
 */
import "reflect-metadata";
import { Service, service } from "@decaf-ts/core";
import {
  controlError,
  isProtectedSettingKey,
} from "@decaf-ts/integrations/control";

/** One UI operation awaiting the answer of an attached client. */
interface PendingRequest {
  resolve(value: unknown): void;
  reject(error: unknown): void;
  timer: ReturnType<typeof setTimeout>;
}

/** One attached browser UI client and its pending requests. */
interface UiClient {
  id: string;
  send(request: Record<string, unknown>): void;
  pending: Map<string, PendingRequest>;
}

/** Request envelope sent to an attached browser UI. */
export interface ControlUiRequest {
  id: string;
  op: string;
  args: Record<string, unknown>;
  context: Record<string, unknown>;
}

/** Control UI operations relayed to an attached browser UI. */
const UI_OPS = [
  "session.focus",
  "panel.open",
  "panel.focus",
  "route.goto",
  "ui.targets",
  "ui.form.fill",
  "ui.form.submit",
  "ui.action.trigger",
] as const;

/** Generic UI operations that mutate UI or persisted state and require approval. */
const UI_WRITE_OPS = new Set([
  "ui.form.fill",
  "ui.form.submit",
  "ui.action.trigger",
]);

function findProtectedUiSettingKey(
  value: unknown,
  seen: WeakSet<object> = new WeakSet()
): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  if (seen.has(value)) return undefined;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = findProtectedUiSettingKey(entry, seen);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (isProtectedSettingKey(key)) return key;
    if (
      (key === "form" || key === "action" || key === "target") &&
      typeof entry === "string" &&
      isProtectedSettingKey(entry)
    ) {
      return entry;
    }
    const found = findProtectedUiSettingKey(entry, seen);
    if (found !== undefined) return found;
  }
  return undefined;
}

function protectedUiSettingKey(
  args: Record<string, unknown>
): string | undefined {
  for (const key of [
    "values",
    "args",
    "data",
    "queryParams",
    "targets",
    "target",
  ]) {
    const found = findProtectedUiSettingKey(args[key]);
    if (found !== undefined) return found;
  }
  for (const key of ["form", "action", "target"]) {
    const value = args[key];
    if (typeof value === "string" && isProtectedSettingKey(value)) {
      return value;
    }
  }
  return undefined;
}

/** Storyboard adapter methods forwarded to the attached browser UI. */
const STORYBOARD_METHODS = [
  "list",
  "get",
  "start",
  "patch",
  "nav",
  "complete",
  "abort",
  "end",
  "state",
] as const;

/** Argument schema of the `panel.open` and `panel.focus` operations. */
const PANEL_ARGS = {
  type: "object",
  properties: {
    panel: { type: "string" },
    target: { type: "string" },
    data: { type: "object" },
  },
  additionalProperties: false,
} as const;

/** Argument schema of the `route.goto` operation. */
const ROUTE_ARGS = {
  type: "object",
  properties: {
    route: { type: "string" },
    queryParams: { type: "object" },
  },
  required: ["route"],
  additionalProperties: false,
} as const;

/** Argument schema of the `ui.targets` operation and query. */
const TARGETS_ARGS = {
  type: "object",
  properties: {
    kinds: { type: "array", items: { type: "string" } },
  },
  additionalProperties: false,
} as const;

/** Argument schema of the `ui.form.fill` operation. */
const FORM_FILL_ARGS = {
  type: "object",
  properties: {
    form: { type: "string" },
    values: { type: "object", additionalProperties: true },
  },
  required: ["form", "values"],
  additionalProperties: false,
} as const;

/** Argument schema of the `ui.form.submit` operation. */
const FORM_SUBMIT_ARGS = {
  type: "object",
  properties: {
    form: { type: "string" },
    values: { type: "object", additionalProperties: true },
  },
  required: ["form"],
  additionalProperties: false,
} as const;

/** Argument schema of the `ui.action.trigger` operation. */
const ACTION_TRIGGER_ARGS = {
  type: "object",
  properties: {
    action: { type: "string" },
    args: { type: "object", additionalProperties: true },
  },
  required: ["action"],
  additionalProperties: false,
} as const;

/**
 * @description Relays control UI operations to the attached browser UI
 * @summary A browser UI attaches through the control UI stream with a client id; each operation
 * sent with {@link ControlUiBridgeService.invoke} goes to the most recently attached client and is
 * answered through {@link ControlUiBridgeService.resolveResult}. Pending operations fail with
 * `CAPABILITY_UNAVAILABLE` when no UI is attached or the client detaches, and with `TIMEOUT` after
 * `HARNESS__CONTROL__UI_TIMEOUT_MS` (10000 ms by default). When the `harness-control` service is
 * available it registers the panel, UI and route surfaces, their operations and the storyboard adapter.
 * @class ControlUiBridgeService
 * @extends Service
 * @category Plugins
 */
@service("harness-control-ui-bridge")
export class ControlUiBridgeService extends Service {
  private readonly clients = new Map<string, UiClient>();
  private controlDisposer?: () => void;
  private sequence = 0;
  private readonly timeoutMs =
    Number(process.env.HARNESS__CONTROL__UI_TIMEOUT_MS) > 0
      ? Number(process.env.HARNESS__CONTROL__UI_TIMEOUT_MS)
      : 10000;

  /** Whether at least one browser UI client is attached. */
  connected(): boolean {
    return this.clients.size > 0;
  }

  /** Copy of the ids of the attached browser UI clients. */
  attachedClientIds(): string[] {
    return [...this.clients.keys()];
  }

  /**
   * @description Attach a browser UI client and register the control surfaces once.
   * @summary Reattaching an existing id replaces that client. Detaching rejects every pending
   * request of the client with `CAPABILITY_UNAVAILABLE` and `{ reason: "UI_DETACHED" }`.
   * @param {string} clientId - non-empty identifier of the browser UI client.
   * @param {function(ControlUiRequest): void} send - sends one request envelope to the client.
   * @returns {function(): void} detaches the client and rejects its pending requests.
   */
  attach(
    clientId: string,
    send: (request: ControlUiRequest) => void
  ): () => void {
    if (!clientId || typeof clientId !== "string") {
      throw controlError("VALIDATION", "control UI clientId is required");
    }
    this.ensureRegistered();
    const client: UiClient = {
      id: clientId,
      send: (request) => send(request as unknown as ControlUiRequest),
      pending: new Map(),
    };
    this.clients.set(clientId, client);
    return () => {
      if (this.clients.get(clientId) !== client) return;
      this.clients.delete(clientId);
      for (const pending of client.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(
          controlError(
            "CAPABILITY_UNAVAILABLE",
            "the attached UI detached before answering",
            { reason: "UI_DETACHED" }
          )
        );
      }
      client.pending.clear();
    };
  }

  /**
   * @description Settle one pending operation with the answer sent by an attached client.
   * @param {object} input - client id, request id, ok flag, optional result and optional error with code, message and details.
   * @returns {boolean} `true` when a pending request was found and settled, `false` otherwise.
   */
  resolveResult(input: {
    clientId: string;
    id: string;
    ok: boolean;
    result?: unknown;
    error?: { code?: string; message?: string; details?: Record<string, unknown> };
  }): boolean {
    const client = this.clients.get(input.clientId);
    if (!client) return false;
    const pending = client.pending.get(input.id);
    if (!pending) return false;
    client.pending.delete(input.id);
    clearTimeout(pending.timer);
    if (input.ok) {
      pending.resolve(input.result);
    } else {
      const code = (input.error?.code ?? "INTERNAL") as Parameters<typeof controlError>[0];
      pending.reject(
        controlError(
          code,
          input.error?.message ?? "the UI operation failed",
          input.error?.details
        )
      );
    }
    return true;
  }

  /**
   * @description Invoke one UI operation on the most recently attached browser UI.
   * @param {string} op - operation id, such as `ui.targets` or `storyboard.start`.
   * @param {Record<string, unknown>} [args] - operation arguments.
   * @param {Record<string, unknown>} [context] - contextual metadata forwarded to the client.
   * @returns {Promise<unknown>} the answer of the attached UI.
   */
  invoke(
    op: string,
    args: Record<string, unknown> = {},
    context: Record<string, unknown> = {}
  ): Promise<unknown> {
    if (UI_WRITE_OPS.has(op)) {
      const protectedKey = protectedUiSettingKey(args);
      if (protectedKey !== undefined) {
        return Promise.reject(
          controlError(
            "POLICY_DENIED",
            "protected settings cannot be changed through the UI bridge",
            {
              op,
              key: protectedKey,
              reasonCode: "PROTECTED_SETTING",
            }
          )
        );
      }
    }
    if (!this.clients.size) {
      return Promise.reject(
        controlError(
          "CAPABILITY_UNAVAILABLE",
          `${op} requires an attached UI`,
          { op, reason: "UI_NOT_ATTACHED" }
        )
      );
    }
    const client = [...this.clients.values()][this.clients.size - 1];
    const id = `ui_${++this.sequence}`;
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        client.pending.delete(id);
        reject(
          controlError("TIMEOUT", `${op} timed out waiting for the attached UI`, {
            op,
            timeoutMs: this.timeoutMs,
          })
        );
      }, this.timeoutMs);
      client.pending.set(id, { resolve, reject, timer });
      try {
        client.send({ id, op, args, context });
      } catch (error) {
        client.pending.delete(id);
        clearTimeout(timer);
        reject(
          controlError("CAPABILITY_UNAVAILABLE", `${op} could not reach the attached UI`, {
            op,
            cause: error instanceof Error ? error.message : String(error),
          })
        );
      }
    });
  }

  /**
   * @description Build a storyboard adapter that forwards each supported method to the attached UI.
   * @returns {Record<string, function>} adapter keyed by storyboard method name, each forwarding to the matching storyboard operation.
   */
  createStoryboardAdapter(): Record<string, (...args: any[]) => Promise<any>> {
    const adapter: Record<string, (...args: any[]) => Promise<any>> = {};
    for (const method of STORYBOARD_METHODS) {
      adapter[method] = (input: unknown, context?: unknown) =>
        this.invoke(`storyboard.${method}`, { input, context }, {});
    }
    return adapter;
  }

  /** Register the control UI handlers and surfaces with the control service once, when it exists. */
  ensureRegistered(): void {
    if (this.controlDisposer) return;
    const control = tryGetControlService();
    if (control) this.controlDisposer = this.registerWithControl(control);
  }

  /** Dispose the current control service registration, if any. */
  detachControl(): void {
    const dispose = this.controlDisposer;
    this.controlDisposer = undefined;
    dispose?.();
  }

  /**
   * @description Register the UI handlers, the panel, UI and route surfaces and the storyboard adapter with the control service.
   * @param {any} control - control service exposing `registerUiHandler`, `registerSurface` and `setStoryboardAdapter`.
   * @returns {function(): void} disposer that unregisters everything registered here.
   */
  registerWithControl(control: any): () => void {
    const disposers: Array<() => void> = [];
    if (typeof control?.registerUiHandler === "function") {
      for (const op of UI_OPS) {
        disposers.push(
          control.registerUiHandler(
            op,
            (args: Record<string, unknown>, context: Record<string, unknown>) =>
              this.invoke(op, args ?? {}, context ?? {})
          )
        );
      }
    }
    if (typeof control?.registerSurface === "function") {
      const uiHandler =
        (op: string) =>
        async (
          args: Record<string, unknown>,
          context: Record<string, unknown>
        ) => {
        const result = await this.invoke(op, args, context);
        return result && typeof result === "object" ? result : { ok: true };
      };
      disposers.push(
        control.registerSurface(
          {
            id: "panel",
            title: "Panels",
            version: 1,
            tags: ["control"],
            ops: {
              "panel.open": {
                kind: "execute",
                risk: "ui",
                tier: "app",
                version: 1,
                summary: "Open a panel in the attached UI",
                args: PANEL_ARGS,
                backing: { type: "ui", provider: "harness-ui" },
              },
              "panel.focus": {
                kind: "execute",
                risk: "ui",
                tier: "app",
                version: 1,
                summary: "Focus a panel in the attached UI",
                args: PANEL_ARGS,
                backing: { type: "ui", provider: "harness-ui" },
              },
            },
            queries: {},
            events: {},
          },
          {
            ops: {
              "panel.open": uiHandler("panel.open"),
              "panel.focus": uiHandler("panel.focus"),
            },
            queries: {},
            events: {},
          }
        )
      );
      disposers.push(
        control.registerSurface(
          {
            id: "ui",
            title: "UI targets, forms and actions",
            version: 1,
            tags: ["control"],
            tier: "admin",
            ops: {
              "ui.targets": {
                kind: "query",
                risk: "read",
                tier: "read",
                version: 1,
                summary:
                  "Enumerate attached UI targets: panels, routes, forms and actions",
                args: TARGETS_ARGS,
                backing: { type: "ui", provider: "harness-ui" },
              },
              "ui.form.fill": {
                kind: "execute",
                risk: "guarded",
                tier: "admin",
                requiresApproval: true,
                version: 1,
                summary: "Fill fields of a registered or rendered UI form",
                args: FORM_FILL_ARGS,
                backing: { type: "ui", provider: "harness-ui" },
              },
              "ui.form.submit": {
                kind: "execute",
                risk: "guarded",
                tier: "admin",
                requiresApproval: true,
                version: 1,
                summary:
                  "Submit a UI form through its real component/service path",
                args: FORM_SUBMIT_ARGS,
                backing: { type: "ui", provider: "harness-ui" },
              },
              "ui.action.trigger": {
                kind: "execute",
                risk: "guarded",
                tier: "admin",
                requiresApproval: true,
                version: 1,
                summary: "Trigger a registered UI action or button",
                args: ACTION_TRIGGER_ARGS,
                backing: { type: "ui", provider: "harness-ui" },
              },
            },
            queries: {
              "ui.targets": {
                version: 1,
                summary:
                  "Enumerate attached UI targets: panels, routes, forms and actions",
                risk: "read",
                tier: "read",
                args: TARGETS_ARGS,
                backing: { type: "ui", provider: "harness-ui" },
              },
            },
            events: {},
          },
          {
            ops: {
              "ui.targets": uiHandler("ui.targets"),
              "ui.form.fill": uiHandler("ui.form.fill"),
              "ui.form.submit": uiHandler("ui.form.submit"),
              "ui.action.trigger": uiHandler("ui.action.trigger"),
            },
            queries: { "ui.targets": uiHandler("ui.targets") },
            events: {},
          }
        )
      );
      disposers.push(
        control.registerSurface(
          {
            id: "route",
            title: "Routes",
            version: 1,
            tags: ["control"],
            ops: {
              "route.goto": {
                kind: "execute",
                risk: "ui",
                tier: "app",
                version: 1,
                summary: "Navigate the attached UI to a route",
                args: ROUTE_ARGS,
                backing: { type: "ui", provider: "harness-ui" },
              },
            },
            queries: {},
            events: {},
          },
          {
            ops: { "route.goto": uiHandler("route.goto") },
            queries: {},
            events: {},
          }
        )
      );
    }
    if (typeof control?.setStoryboardAdapter === "function") {
      disposers.push(control.setStoryboardAdapter(this.createStoryboardAdapter()));
    }
    return () => {
      for (const dispose of disposers.reverse()) {
        try {
          dispose();
        } catch {
          // keep unwinding
        }
      }
    };
  }
}

/**
 * @description Look up the `harness-control` service when the control plugin is loaded.
 * @returns {any | undefined} the control service, or `undefined` when it is not registered.
 */
export function tryGetControlService(): any | undefined {
  try {
    return Service.get("harness-control");
  } catch {
    return undefined;
  }
}
