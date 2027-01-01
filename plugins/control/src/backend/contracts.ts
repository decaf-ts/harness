/**
 * @description Backend-only contracts shared by the control plugin's services, controller, tools and providers.
 */
import type {
  ControlAuditRecord,
  ControlAvailabilityContext,
  ControlChannel,
} from "@decaf-ts/integrations/control";
import type {
  StoryboardAdapter,
  StoryboardState,
} from "../shared/index.js";

/**
 * @description One control audit record
 * @summary Extends the shared control audit record with an optional `kind`
 * classifier (`decision`, `call`, `approval`, `policy`, or `event`) used by the
 * in-memory tail and the JSON-lines audit file.
 * @interface ControlAuditEntry
 * @extends ControlAuditRecord
 * @category Control
 */
export interface ControlAuditEntry extends ControlAuditRecord {
  kind?: "decision" | "call" | "approval" | "policy" | "event";
}

/**
 * @description Identity of the caller evaluated and recorded by the control service
 * @summary Carries the principal plus the optional tenant, workspace and
 * session scope attached to a control request.
 * @interface ControlPrincipal
 * @category Control
 */
export interface ControlPrincipal {
  principal: string;
  tenant?: string;
  workspace?: string;
  session?: string;
}

/**
 * @description Handler attached by a UI host for a control op that needs the UI
 * @summary Called by `session.focus` and other `ui`-backed ops with the op
 * arguments and the live execution context; the result is merged into the op
 * response.
 * @callback ControlUiHandler
 * @param {Record<string, unknown>} args - the op arguments.
 * @param {Record<string, unknown>} context - the execution context supplied by the control service.
 * @return {Promise<unknown> | unknown}
 * @category Control
 */
export interface ControlUiHandler {
  (
    args: Record<string, unknown>,
    context: Record<string, unknown>
  ): Promise<unknown> | unknown;
}

/**
 * @description Mapping from a control setting descriptor to its host service field
 * @summary Describes how a setting key is read from and written to one of the
 * host settings services (`general`, `workspace`, or `voice`).
 * @interface ControlSettingBinding
 * @category Control
 */
export interface ControlSettingBinding {
  key: string;
  serviceKey: string;
  service: () => any | undefined;
  field: string;
  surface: "general" | "workspace" | "voice";
  type?: "boolean" | "number" | "string" | "array" | "object" | "enum";
  values?: unknown[];
  controlWritable: boolean;
  protected?: boolean;
  reason?: string;
}

/**
 * @description Host environment handed to the control service on configuration
 * @summary Carries the harness home, plugin config, environment, event bus,
 * optional availability override and optional host context used to initialize
 * the policy store, audit store and event publication.
 * @interface ControlServiceHost
 * @category Control
 */
export interface ControlServiceHost {
  context?: unknown;
  bus?: { dispatch(event: string, payload: unknown): Promise<unknown> };
  harnessHome?: string;
  config?: Readonly<Record<string, unknown>>;
  environment?: Record<string, string | undefined>;
  /**
   * @description Optional availability override for surface checks
   * @summary A static {@link ControlAvailabilityContext} or a thunk returning
   * one. It takes precedence over the host environment when
   * `ControlService.availabilityContext` resolves the deployment and
   * desktop-session context.
   */
  availability?:
    | ControlAvailabilityContext
    | (() => ControlAvailabilityContext);
}

/**
 * @description Lifecycle handle for the control provider registry
 * @interface ControlProvidersHandle
 * @category Control
 */
export interface ControlProvidersHandle {
  dispose(): void;
  reconcile(): void;
}

/**
 * @description Backend-facing storyboard seam for the UI layer
 * @summary Exposes the active {@link StoryboardAdapter} so a UI host can
 * replace the in-memory adapter with its own and read storyboard state through
 * the same control surface.
 * @interface StoryboardBackend
 * @category Control
 */
export interface StoryboardBackend {
  adapter: StoryboardAdapter;
  setAdapter(adapter: StoryboardAdapter): void;
  getAdapter(): StoryboardAdapter;
  state(run: string): Promise<StoryboardState>;
}

/**
 * @description Control protocol channel name
 * @typedef ControlChannelName
 * @category Control
 */
export type ControlChannelName = ControlChannel;
