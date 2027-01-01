import type {
  ControlEventDescriptor,
  ControlJsonSchema,
  ControlOpDescriptor,
  ControlRisk,
  ControlSurfaceDescriptor,
} from "@decaf-ts/integrations/control";

/**
 * @description Manifest plugin id of the OpenSky dependent plugin.
 * @summary Stable identifier (`opensky`) advertised in the plugin manifest and
 * used as the bundle name for discovery.
 * @constant
 * @type {string}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPENSKY_PLUGIN_ID = "opensky";

/**
 * @description Provider id advertised by the OpenSky desktop surface.
 * @summary Used in surface descriptors, runner errors and availability details
 * so control surfaces can attribute desktop operations to OpenSky.
 * @constant
 * @type {string}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPENSKY_PROVIDER_ID = "opensky";

/**
 * @description Decaf service key of the OpenSky plugin.
 * @summary Identifies the plugin's registered service bucket in the harness
 * service registry.
 * @constant
 * @type {string}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPENSKY_SERVICE_KEY = "harness-opensky";

/**
 * @description Host capability required by the OpenSky plugin.
 * @summary OpenSky contributes only an OS-tier control surface, so it depends on
 * the `control` capability for its surface seam.
 * @constant
 * @type {string}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPENSKY_CAPABILITY = "control";

/**
 * @description Manifest plugin id of the control plugin that OpenSky depends on.
 * @constant
 * @type {string}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPENSKY_CONTROL_PLUGIN_ID = "control";

/**
 * @description Semver range of the control plugin accepted by OpenSky.
 * @constant
 * @type {string}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPENSKY_CONTROL_VERSION_RANGE = "^1.0.1-0";

/**
 * @description Frozen plugin dependency map declared by OpenSky.
 * @summary Declares a `control` dependency pinned to the `^1.0.1-0` range; it mirrors
 * `package.json#decaf.plugin.dependsOn`.
 * @constant
 * @type {Readonly<Record<string, string>>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPENSKY_DEPENDS_ON: Readonly<Record<string, string>> = Object.freeze({
  control: OPENSKY_CONTROL_VERSION_RANGE,
});

/**
 * @description Surface id of the OpenSky desktop control surface.
 * @constant
 * @type {string}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_SURFACE_ID = "desktop";

/**
 * @description Tier of the desktop surface (`os`), marking operating-system
 * level control.
 * @constant
 * @type {string}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_SURFACE_TIER = "os";

/**
 * @description Default version of the desktop surface descriptor and its
 * operations.
 * @constant
 * @type {number}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_SURFACE_VERSION = 1;

/**
 * @description Ordered list of every operation exposed by the desktop surface.
 * @summary Covers window queries/actuation, application launch, untrusted
 * screen observation and bounded synthetic input batches.
 * @constant
 * @type {ReadonlyArray<string>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_OP_NAMES = [
  "desktop.window.list",
  "desktop.window.focus",
  "desktop.window.switch",
  "desktop.window.open",
  "desktop.app.open",
  "desktop.screen.observe",
  "desktop.input.batch",
] as const;

/**
 * @description Union type of the desktop operation names in
 * {@link DESKTOP_OP_NAMES}.
 * @typedef {"desktop.window.list" | "desktop.window.focus" | "desktop.window.switch" | "desktop.window.open" | "desktop.app.open" | "desktop.screen.observe" | "desktop.input.batch"} DesktopOpName
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export type DesktopOpName = (typeof DESKTOP_OP_NAMES)[number];

/**
 * @description Additional desktop operation names in the extended (v2) surface.
 * @summary Operations added on top of the core v1 set: control maps, media
 * capture, local voice transcription, diagnostics, provider descriptors and
 * workflow validation.
 * @constant
 * @type {readonly string[]}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_EXTENDED_OP_NAMES = [
  "desktop.controls.map",
  "desktop.media.capture",
  "desktop.voice.transcribe",
  "desktop.diagnostics.check",
  "desktop.providers.describe",
  "desktop.workflow.validate",
] as const;

/**
 * @description Union type of the extended desktop operation names.
 * @typedef {"desktop.controls.map" | "desktop.media.capture" | "desktop.voice.transcribe" | "desktop.diagnostics.check" | "desktop.providers.describe" | "desktop.workflow.validate"} DesktopExtendedOpName
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export type DesktopExtendedOpName = (typeof DESKTOP_EXTENDED_OP_NAMES)[number];

/**
 * @description Combined list of core and extended desktop operation names.
 * @constant
 * @type {readonly string[]}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_ALL_OP_NAMES = [
  ...DESKTOP_OP_NAMES,
  ...DESKTOP_EXTENDED_OP_NAMES,
] as const;

/**
 * @description Union type of every desktop operation name, core or extended.
 * @typedef {DesktopOpName | DesktopExtendedOpName} DesktopAnyOpName
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export type DesktopAnyOpName = (typeof DESKTOP_ALL_OP_NAMES)[number];

/**
 * @description Ordered list of event names emitted by the desktop surface.
 * @constant
 * @type {ReadonlyArray<string>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_EVENT_NAMES = [
  "window.changed",
  "approval.requested",
] as const;

/**
 * @description Union type of the desktop event names in
 * {@link DESKTOP_EVENT_NAMES}.
 * @typedef {"window.changed" | "approval.requested"} DesktopEventName
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export type DesktopEventName = (typeof DESKTOP_EVENT_NAMES)[number];

/**
 * @description Additional desktop event names in the extended (v2) surface.
 * @summary Adds the `mark.emitted` overlay event.
 * @constant
 * @type {readonly string[]}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_EXTENDED_EVENT_NAMES = ["mark.emitted"] as const;

/**
 * @description Union type of the extended desktop event names.
 * @typedef {"mark.emitted"} DesktopExtendedEventName
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export type DesktopExtendedEventName =
  (typeof DESKTOP_EXTENDED_EVENT_NAMES)[number];

/**
 * @description Effect class a desktop operation has on the host machine.
 * @summary `read` only lists metadata, `observe` reads screen content,
 * `actuate` changes window/app state, `input` injects synthetic input and
 * `media` captures or records screen media.
 * @typedef {"read" | "observe" | "actuate" | "input" | "media"} DesktopGuardEffect
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export type DesktopGuardEffect =
  | "read"
  | "observe"
  | "actuate"
  | "input"
  | "media";

/**
 * @description Guard effect assigned to every desktop operation.
 * @summary Used by the approval guard to classify the side effect of each op.
 * @constant
 * @type {Readonly<Record<DesktopOpName, DesktopGuardEffect>>}
 * @property {DesktopGuardEffect} desktop.window.list - read-only window listing.
 * @property {DesktopGuardEffect} desktop.screen.observe - observes screen text.
 * @property {DesktopGuardEffect} desktop.window.focus - actuates window focus.
 * @property {DesktopGuardEffect} desktop.window.switch - actuates window switching.
 * @property {DesktopGuardEffect} desktop.window.open - actuates opening a window.
 * @property {DesktopGuardEffect} desktop.app.open - actuates launching an app.
 * @property {DesktopGuardEffect} desktop.input.batch - injects synthetic input.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_GUARD_EFFECTS: Readonly<
  Record<DesktopOpName, DesktopGuardEffect>
> = {
  "desktop.window.list": "read",
  "desktop.screen.observe": "observe",
  "desktop.window.focus": "actuate",
  "desktop.window.switch": "actuate",
  "desktop.window.open": "actuate",
  "desktop.app.open": "actuate",
  "desktop.input.batch": "input",
};

/**
 * @description Control risk level assigned to every desktop operation.
 * @summary Read-only listing is `read`; screen observation is `guarded`; every
 * actuation and input operation carries the `os` risk level.
 * @constant
 * @type {Readonly<Record<DesktopOpName, ControlRisk>>}
 * @property {ControlRisk} desktop.window.list - `read`.
 * @property {ControlRisk} desktop.screen.observe - `guarded`.
 * @property {ControlRisk} desktop.window.focus - `os`.
 * @property {ControlRisk} desktop.window.switch - `os`.
 * @property {ControlRisk} desktop.window.open - `os`.
 * @property {ControlRisk} desktop.app.open - `os`.
 * @property {ControlRisk} desktop.input.batch - `os`.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_GUARD_RISKS: Readonly<Record<DesktopOpName, ControlRisk>> = {
  "desktop.window.list": "read",
  "desktop.screen.observe": "guarded",
  "desktop.window.focus": "os",
  "desktop.window.switch": "os",
  "desktop.window.open": "os",
  "desktop.app.open": "os",
  "desktop.input.batch": "os",
};

/**
 * @description Whether each desktop operation requires human approval.
 * @summary Window listing is the only unapproved operation; every observe,
 * actuation and input operation requires approval on the host surface.
 * @constant
 * @type {Readonly<Record<DesktopOpName, boolean>>}
 * @property {boolean} desktop.window.list - `false`.
 * @property {boolean} desktop.screen.observe - `true`.
 * @property {boolean} desktop.window.focus - `true`.
 * @property {boolean} desktop.window.switch - `true`.
 * @property {boolean} desktop.window.open - `true`.
 * @property {boolean} desktop.app.open - `true`.
 * @property {boolean} desktop.input.batch - `true`.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_GUARD_REQUIRES_APPROVAL: Readonly<
  Record<DesktopOpName, boolean>
> = {
  "desktop.window.list": false,
  "desktop.screen.observe": true,
  "desktop.window.focus": true,
  "desktop.window.switch": true,
  "desktop.window.open": true,
  "desktop.app.open": true,
  "desktop.input.batch": true,
};

/**
 * @description Guard effect assigned to each extended desktop operation.
 * @constant
 * @type {Readonly<Record<DesktopExtendedOpName, DesktopGuardEffect>>}
 * @property {DesktopGuardEffect} desktop.controls.map - observes screen controls.
 * @property {DesktopGuardEffect} desktop.media.capture - captures screen media.
 * @property {DesktopGuardEffect} desktop.voice.transcribe - observes local audio.
 * @property {DesktopGuardEffect} desktop.diagnostics.check - read-only diagnostics.
 * @property {DesktopGuardEffect} desktop.providers.describe - read-only provider list.
 * @property {DesktopGuardEffect} desktop.workflow.validate - read-only validation.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_EXTENDED_GUARD_EFFECTS: Readonly<
  Record<DesktopExtendedOpName, DesktopGuardEffect>
> = {
  "desktop.controls.map": "observe",
  "desktop.media.capture": "media",
  "desktop.voice.transcribe": "observe",
  "desktop.diagnostics.check": "read",
  "desktop.providers.describe": "read",
  "desktop.workflow.validate": "read",
};

/**
 * @description Control risk level assigned to each extended desktop operation.
 * @constant
 * @type {Readonly<Record<DesktopExtendedOpName, ControlRisk>>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_EXTENDED_GUARD_RISKS: Readonly<
  Record<DesktopExtendedOpName, ControlRisk>
> = {
  "desktop.controls.map": "guarded",
  "desktop.media.capture": "os",
  "desktop.voice.transcribe": "guarded",
  "desktop.diagnostics.check": "read",
  "desktop.providers.describe": "read",
  "desktop.workflow.validate": "read",
};

/**
 * @description Whether each extended desktop operation requires approval.
 * @summary Control map and media capture require approval; transcription,
 * diagnostics, provider description and workflow validation do not.
 * @constant
 * @type {Readonly<Record<DesktopExtendedOpName, boolean>>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_EXTENDED_GUARD_REQUIRES_APPROVAL: Readonly<
  Record<DesktopExtendedOpName, boolean>
> = {
  "desktop.controls.map": true,
  "desktop.media.capture": true,
  "desktop.voice.transcribe": false,
  "desktop.diagnostics.check": false,
  "desktop.providers.describe": false,
  "desktop.workflow.validate": false,
};

/**
 * @description Guard effects for every core and extended desktop operation.
 * @constant
 * @type {Readonly<Record<DesktopAnyOpName, DesktopGuardEffect>>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_ALL_GUARD_EFFECTS: Readonly<
  Record<DesktopAnyOpName, DesktopGuardEffect>
> = {
  ...DESKTOP_GUARD_EFFECTS,
  ...DESKTOP_EXTENDED_GUARD_EFFECTS,
};

/**
 * @description Risk levels for every core and extended desktop operation.
 * @constant
 * @type {Readonly<Record<DesktopAnyOpName, ControlRisk>>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_ALL_GUARD_RISKS: Readonly<
  Record<DesktopAnyOpName, ControlRisk>
> = {
  ...DESKTOP_GUARD_RISKS,
  ...DESKTOP_EXTENDED_GUARD_RISKS,
};

/**
 * @description Approval requirements for every core and extended operation.
 * @constant
 * @type {Readonly<Record<DesktopAnyOpName, boolean>>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_ALL_GUARD_REQUIRES_APPROVAL: Readonly<
  Record<DesktopAnyOpName, boolean>
> = {
  ...DESKTOP_GUARD_REQUIRES_APPROVAL,
  ...DESKTOP_EXTENDED_GUARD_REQUIRES_APPROVAL,
};

/**
 * @description Privilege mode enforced for every desktop operation.
 * @summary OpenSky runs only as the logged-in user; elevated/admin modes are
 * rejected by config validation.
 * @constant
 * @type {"same-user"}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_PRIVILEGE_MODE = "same-user" as const;

/**
 * @description Configuration keys OpenSky refuses to enable.
 * @summary Blocks privilege escalation, approval bypass and seam/tenant
 * isolation disabling so unsafe configuration fails closed.
 * @constant
 * @type {ReadonlyArray<string>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPENSKY_FORBIDDEN_CONFIG_KEYS = [
  "elevate",
  "elevated",
  "elevation",
  "runAsAdmin",
  "requireAdmin",
  "admin",
  "disableApprovals",
  "skipApproval",
  "bypassApproval",
  "allowWithoutApproval",
  "disableSeams",
  "disableTenantIsolation",
  "allowUnscreenedFallback",
  "fallbackToInput",
  "fallbackToScreenshot",
] as const;

/**
 * @description Execution context forwarded to a desktop runner.
 * @summary Carries caller identity, scope, target/revision and optional
 * approval/owner/device binding data so a runner can enforce gates and audit
 * the operation.
 * @interface DesktopRunnerContext
 * @property {string} [principal] - caller principal.
 * @property {string} [tenant] - tenant scope.
 * @property {string} [workspace] - workspace scope.
 * @property {string} [session] - session identifier.
 * @property {string} [channel] - originating channel.
 * @property {string} [requestId] - request correlation id.
 * @property {string} [target] - guarded target identifier.
 * @property {number} [expectedRev] - expected target revision.
 * @property {string} [approvalId] - bound approval identifier.
 * @property {string} [ownerId] - bound owner identifier.
 * @property {string} [deviceId] - bound device identifier.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopRunnerContext {
  principal?: string;
  tenant?: string;
  workspace?: string;
  session?: string;
  channel?: string;
  requestId?: string;
  target?: string;
  expectedRev?: number;
  approvalId?: string;
  ownerId?: string;
  deviceId?: string;
}

/**
 * @description Availability snapshot returned by a desktop runner probe.
 * @interface DesktopRunnerProbe
 * @property {boolean} available - whether a runner can execute desktop ops.
 * @property {boolean} desktopSession - whether a live desktop session exists.
 * @property {boolean} [localDevice] - whether the runner is on the local device.
 * @property {string} [deployment] - deployment classification reported by the runner.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopRunnerProbe {
  available: boolean;
  desktopSession: boolean;
  localDevice?: boolean;
  deployment?: string;
  capabilities?: string[];
  backend?: string;
}

/**
 * @description Minimal descriptor of one desktop window.
 * @summary Allows extra provider-specific fields through the index signature.
 * @interface DesktopWindow
 * @property {string} id - provider window identifier.
 * @property {string} [title] - window title.
 * @property {string} [app] - owning application name.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopWindow {
  id: string;
  title?: string;
  app?: string;
  [key: string]: unknown;
}

/**
 * @description Screen observation returned by a desktop runner.
 * @summary Text is treated as untrusted content; additional runner-specific
 * fields are preserved.
 * @interface DesktopScreenObservation
 * @property {string} text - observed screen text.
 * @property {boolean} [truncated] - whether the text was truncated.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopScreenObservation {
  text: string;
  truncated?: boolean;
  [key: string]: unknown;
}

/**
 * @description One synthetic input action in a desktop input batch.
 * @interface DesktopInputAction
 * @property {string} type - action kind (for example click or key).
 * @property {number} [x] - horizontal coordinate.
 * @property {number} [y] - vertical coordinate.
 * @property {string} [text] - text to type.
 * @property {string} [key] - key or chord to press.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopInputAction {
  type: string;
  x?: number;
  y?: number;
  text?: string;
  key?: string;
  [key: string]: unknown;
}

/**
 * @description Snapshot of a desktop target used to detect drift after approval.
 * @interface DesktopTargetSnapshot
 * @property {string} target - target identifier.
 * @property {number} rev - target revision.
 * @property {string} [op] - optional operation associated with the snapshot.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopTargetSnapshot {
  target: string;
  rev: number;
  op?: string;
}

/**
 * @description One accessibility control reported by a desktop runner.
 * @interface DesktopControlRecord
 * @property {string} id - control identifier.
 * @property {string} role - accessibility role.
 * @property {string} [name] - raw control label.
 * @property {number} x - left edge in pixels.
 * @property {number} y - top edge in pixels.
 * @property {number} width - width in pixels.
 * @property {number} height - height in pixels.
 * @property {boolean} [state] - boolean control state when available.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopControlRecord {
  id: string;
  role: string;
  name?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  state?: boolean;
  [key: string]: unknown;
}

/**
 * @description Controls reported for a desktop window.
 * @interface DesktopControlsSnapshot
 * @property {string} [window] - window token.
 * @property {DesktopControlRecord[]} controls - controls in the window.
 * @property {boolean} [truncated] - true when the control list was truncated.
 * @property {object} [frame] - window frame rectangle.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopControlsSnapshot {
  window?: string;
  controls: DesktopControlRecord[];
  truncated?: boolean;
  frame?: { x: number; y: number; width: number; height: number };
  [key: string]: unknown;
}

/**
 * @description Media capture request for copy-region or short recording.
 * @interface DesktopMediaRequest
 * @property {"copy_region"|"record"} action - media action.
 * @property {number} [x] - region left in grid coordinates.
 * @property {number} [y] - region top in grid coordinates.
 * @property {number} [w] - region width in grid coordinates.
 * @property {number} [h] - region height in grid coordinates.
 * @property {number} [seconds] - recording duration in seconds.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopMediaRequest {
  action: "copy_region" | "record";
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  seconds?: number;
}

/**
 * @description Result of a desktop media capture request.
 * @interface DesktopMediaResult
 * @property {string} action - executed media action.
 * @property {boolean} ok - whether the capture succeeded.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopMediaResult {
  action: string;
  ok: boolean;
  [key: string]: unknown;
}

/**
 * @description Local-first transcript request.
 * @interface DesktopTranscriptionRequest
 * @property {string} audioBase64 - base64-encoded audio sample.
 * @property {string} [language] - language code or `auto`.
 * @property {"local"|"auto"} [engine] - requested engine.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopTranscriptionRequest {
  audioBase64: string;
  language?: string;
  engine?: "local" | "auto";
}

/**
 * @description Transcription result returned by the runner.
 * @interface DesktopTranscription
 * @property {string} text - transcribed text.
 * @property {string} [language] - detected or requested language.
 * @property {string} engine - engine that produced the result.
 * @property {boolean} local - true when transcription ran locally.
 * @property {number} [confidence] - optional confidence score.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopTranscription {
  text: string;
  language?: string;
  engine: string;
  local: boolean;
  confidence?: number;
}

/**
 * @description One row of the desktop diagnostics report.
 * @interface DesktopDiagnosticRow
 * @property {string} name - check name.
 * @property {boolean} ok - whether the check passed.
 * @property {string|null} detail - human-readable detail or failure text.
 * @property {boolean} [skipped] - true when the check was skipped.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopDiagnosticRow {
  name: string;
  ok: boolean;
  detail: string | null;
  skipped?: boolean;
}

/**
 * @description Safe provider descriptor exposed without secrets.
 * @interface DesktopProviderDescriptor
 * @property {string} id - provider id.
 * @property {string} name - provider display name.
 * @property {string} [defaultModel] - default model id.
 * @property {Array<object>} [models] - available models.
 * @property {boolean} [requiresKey] - whether an API key is required.
 * @property {string} [keyPage] - settings page key reference.
 * @property {boolean} [localOnly] - whether the provider runs locally.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopProviderDescriptor {
  id: string;
  name: string;
  defaultModel?: string;
  models?: Array<{ id: string; name?: string; live?: boolean }>;
  requiresKey?: boolean;
  keyPage?: string;
  localOnly?: boolean;
  [key: string]: unknown;
}

/**
 * @description Contract implemented by a local desktop runner.
 * @summary Probes availability and executes the desktop operations. Every
 * operation receives the execution context; optional extended methods cover
 * control maps, media, local transcription, diagnostics and providers, while
 * `inspectTarget` supports post-approval drift checks and `dispose` releases
 * runner resources.
 * @interface DesktopRunner
 * @property {function(DesktopRunnerContext=): Promise<DesktopRunnerProbe>} probe - reports runner availability.
 * @property {function(object, DesktopRunnerContext): Promise<DesktopWindow[]>} listWindows - lists windows, optionally filtered by app/hidden.
 * @property {function(object, DesktopRunnerContext): Promise<unknown>} focusWindow - focuses one window by id.
 * @property {function(object, DesktopRunnerContext): Promise<unknown>} switchWindow - switches to one window by id.
 * @property {function(object, DesktopRunnerContext): Promise<unknown>} openWindow - opens a window for an app.
 * @property {function(object, DesktopRunnerContext): Promise<unknown>} openApp - launches an application.
 * @property {function(object, DesktopRunnerContext): Promise<DesktopScreenObservation|string>} observeScreen - reads screen text up to an optional limit.
 * @property {function(object, DesktopRunnerContext): Promise<unknown>} inputBatch - sends a batch of input actions.
 * @property {function(object, DesktopRunnerContext): Promise<DesktopControlsSnapshot>} [controlsMap] - reads a sanitized control map.
 * @property {function(DesktopMediaRequest, DesktopRunnerContext): Promise<DesktopMediaResult>} [media] - copies a region or records a short clip.
 * @property {function(DesktopTranscriptionRequest, DesktopRunnerContext): Promise<DesktopTranscription>} [transcribe] - runs local transcription.
 * @property {function(object, DesktopRunnerContext): Promise<object>} [diagnostics] - runs desktop diagnostics.
 * @property {function(DesktopRunnerContext): Promise<DesktopProviderDescriptor[]>} [providers] - lists provider descriptors.
 * @property {function(string, DesktopRunnerContext): Promise<DesktopTargetSnapshot|undefined>} [inspectTarget] - reads the current target revision.
 * @property {function(): void} [dispose] - releases runner resources.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopRunner {
  probe(context?: DesktopRunnerContext): Promise<DesktopRunnerProbe>;
  listWindows(
    args: { app?: string; includeHidden?: boolean },
    context: DesktopRunnerContext
  ): Promise<DesktopWindow[]>;
  focusWindow(
    args: { windowId: string },
    context: DesktopRunnerContext
  ): Promise<unknown>;
  switchWindow(
    args: { windowId: string },
    context: DesktopRunnerContext
  ): Promise<unknown>;
  openWindow(
    args: { app: string; title?: string },
    context: DesktopRunnerContext
  ): Promise<unknown>;
  openApp(
    args: { app: string; args?: string[] },
    context: DesktopRunnerContext
  ): Promise<unknown>;
  observeScreen(
    args: { maxChars?: number },
    context: DesktopRunnerContext
  ): Promise<DesktopScreenObservation | string>;
  inputBatch(
    args: { actions: DesktopInputAction[] },
    context: DesktopRunnerContext
  ): Promise<unknown>;
  controlsMap?(
    args: { windowId?: string; named?: boolean },
    context: DesktopRunnerContext
  ): Promise<DesktopControlsSnapshot>;
  media?(
    args: DesktopMediaRequest,
    context: DesktopRunnerContext
  ): Promise<DesktopMediaResult>;
  transcribe?(
    args: DesktopTranscriptionRequest,
    context: DesktopRunnerContext
  ): Promise<DesktopTranscription>;
  diagnostics?(
    args: { voice?: "off" | "local" | "remote"; restricted?: boolean },
    context: DesktopRunnerContext
  ): Promise<{ rows: DesktopDiagnosticRow[]; permissions?: Record<string, unknown> }>;
  providers?(
    context: DesktopRunnerContext
  ): Promise<DesktopProviderDescriptor[]>;
  inspectTarget?(
    target: string,
    context: DesktopRunnerContext
  ): Promise<DesktopTargetSnapshot | undefined>;
  dispose?(): void;
}

/**
 * @description Stored approval snapshot read from an approval broker.
 * @summary Carries the approval status, the original request binding and the
 * decision actor so the guard can reject self-approval and validate the bound
 * operation.
 * @interface DesktopApprovalSnapshot
 * @property {string} [status] - approval status (for example pending, approved, rejected).
 * @property {object} [request] - original request, including args, principal, session id and tool.
 * @property {string} [request.args] - original operation arguments.
 * @property {string} [request.principal] - requester principal.
 * @property {string} [request.sessionId] - requester session id.
 * @property {string} [request.tool] - requested tool name.
 * @property {object} [decision] - approval decision metadata.
 * @property {string} [decision.actor] - approver identity.
 * @property {string} [decision.via] - approval channel.
 * @property {string} [actor] - fallback approver identity when decision is absent.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopApprovalSnapshot {
  status?: string;
  request?: {
    args?: unknown;
    principal?: string;
    sessionId?: string;
    tool?: string;
  };
  decision?: {
    actor?: string;
    via?: string;
    [key: string]: unknown;
  };
  actor?: string;
}

/**
 * @description Lookup seam for persisted approval snapshots.
 * @interface DesktopApprovalBroker
 * @property {function(string): (DesktopApprovalSnapshot|undefined|Promise<DesktopApprovalSnapshot|undefined>)} get - resolves a snapshot by approval id, synchronously or asynchronously.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopApprovalBroker {
  get(
    id: string
  ):
    | DesktopApprovalSnapshot
    | undefined
    | Promise<DesktopApprovalSnapshot | undefined>;
}

/**
 * @description Guard authorization request evaluated before a desktop operation.
 * @summary Binds the operation, target revision, caller and arguments, and
 * carries the optional approval id, broker and resolved runner context.
 * @interface DesktopGuardRequest
 * @property {DesktopOpName} op - desktop operation being authorized.
 * @property {Record<string, unknown>} args - operation arguments.
 * @property {string} target - guarded target identifier.
 * @property {number} rev - expected target revision.
 * @property {string} principal - requesting principal.
 * @property {string} [session] - requesting session.
 * @property {string} [tenant] - tenant scope.
 * @property {string} [workspace] - workspace scope.
 * @property {string} [approvalId] - approval id supplied by the caller.
 * @property {boolean} [approvalSatisfied] - whether the host reports approval satisfied.
 * @property {DesktopApprovalBroker} [broker] - explicit approval broker override.
 * @property {DesktopRunnerContext} [context] - resolved runner context.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopGuardRequest {
  op: DesktopAnyOpName;
  args: Record<string, unknown>;
  target: string;
  rev: number;
  principal: string;
  session?: string;
  tenant?: string;
  workspace?: string;
  approvalId?: string;
  approvalSatisfied?: boolean;
  broker?: DesktopApprovalBroker;
  context?: DesktopRunnerContext;
}

/**
 * @description Guard seam governing effect classification, approval and target
 * rechecks for desktop operations.
 * @interface DesktopGuardAdapter
 * @property {function(DesktopOpName): DesktopGuardEffect} effectFor - classifies the op effect.
 * @property {function(DesktopOpName): ControlRisk} riskFor - returns the op risk level.
 * @property {function(DesktopOpName): boolean} requiresApproval - reports whether approval is required.
 * @property {function(DesktopGuardRequest): Promise<{approvalId?: string}>} authorize - validates approval; throws on denial.
 * @property {function(object, DesktopRunnerContext): Promise<boolean>} recheckTarget - verifies the target did not change after approval.
 * @property {function(string): void} consume - marks an approval id as used (single use).
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopGuardAdapter {
  effectFor(op: DesktopAnyOpName): DesktopGuardEffect;
  riskFor(op: DesktopAnyOpName): ControlRisk;
  requiresApproval(op: DesktopAnyOpName): boolean;
  authorize(
    request: DesktopGuardRequest
  ): Promise<{ approvalId?: string }>;
  recheckTarget(
    input: { op: DesktopAnyOpName; target: string; rev: number; args: Record<string, unknown> },
    context: DesktopRunnerContext
  ): Promise<boolean>;
  consume(approvalId: string): void;
}

/**
 * @description Options used to register the OpenSky desktop surface.
 * @summary Allows overriding deployment classification, environment, runner,
 * guard adapter, approval broker, drift recheck and descriptor version, and
 * opting into the extended v2 surface.
 * @interface DesktopSurfaceProviderOptions
 * @property {string} [deployment] - explicit deployment classification.
 * @property {Record<string, string|undefined>} [environment] - environment source (defaults to process.env).
 * @property {DesktopRunner} [runner] - desktop runner (defaults to DEFAULT_DESKTOP_RUNNER).
 * @property {DesktopGuardAdapter} [guardAdapter] - guard adapter override.
 * @property {function(): (DesktopApprovalBroker|undefined)} [brokerProvider] - lazily resolves an approval broker.
 * @property {function(object, DesktopRunnerContext): Promise<boolean>} [recheckTarget] - custom post-approval drift check.
 * @property {number} [descriptorVersion] - descriptor version override.
 * @property {boolean} [extended=false] - when true, register the extended v2 descriptor and all 13 operations.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopSurfaceProviderOptions {
  deployment?: string;
  environment?: Record<string, string | undefined>;
  runner?: DesktopRunner;
  guardAdapter?: DesktopGuardAdapter;
  brokerProvider?: () => DesktopApprovalBroker | undefined;
  recheckTarget?: (
    input: { op: DesktopAnyOpName; target: string; rev: number; args: Record<string, unknown> },
    context: DesktopRunnerContext
  ) => Promise<boolean>;
  descriptorVersion?: number;
  extended?: boolean;
}

/**
 * @description Minimal control-plugin surface seam required by OpenSky.
 * @summary Only `registerSurface` is required; optional inspection helpers
 * describe a compatible control registry.
 * @interface OpenSkyControlSurfaceLike
 * @property {function(unknown, unknown=): function(): void} registerSurface - registers a surface descriptor/handlers and returns a disposer.
 * @property {function(string): boolean} [unregisterSurface] - optional surface removal helper.
 * @property {function(string): boolean} [hasSurface] - optional surface presence check.
 * @property {function(): unknown[]} [listSurfaces] - optional surface listing.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface OpenSkyControlSurfaceLike {
  registerSurface(descriptor: unknown, handlers?: unknown): () => void;
  unregisterSurface?(surfaceId: string): boolean;
  hasSurface?(surfaceId: string): boolean;
  listSurfaces?(): unknown[];
}

function objectSchema(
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

function desktopOp(
  input: Omit<ControlOpDescriptor, "version" | "tier" | "backing" | "command" | "tags"> &
    Partial<Pick<ControlOpDescriptor, "version" | "tier" | "backing" | "command" | "tags">>
): ControlOpDescriptor {
  return {
    version: DESKTOP_SURFACE_VERSION,
    tier: DESKTOP_SURFACE_TIER,
    backing: { type: "provider", provider: OPENSKY_PROVIDER_ID },
    command: false,
    tags: ["os", "desktop"],
    ...input,
  };
}

/**
 * @description Builds the OpenSky desktop control surface descriptor.
 * @summary Declares the seven core desktop operations with their kinds, risks,
 * approval requirements and JSON schemas, plus the `window.changed` and
 * `approval.requested` events. When `options.extended` is true it adds the six
 * extended operations and the `mark.emitted` event and raises the surface
 * version to 2. The surface is local-deployment-only and requires a desktop
 * session.
 * @param {object} [options={}] - descriptor options.
 * @param {boolean} [options.extended=false] - include extended v2 operations
 * and events.
 * @returns {ControlSurfaceDescriptor} a fresh desktop surface descriptor.
 * @function createDesktopSurfaceDescriptor
 * @example
 * import { createDesktopSurfaceDescriptor } from "@decaf-ts/harness-opensky";
 *
 * const descriptor = createDesktopSurfaceDescriptor();
 * console.log(descriptor.id); // "desktop"
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function createDesktopSurfaceDescriptor(
  options: { extended?: boolean } = {}
): ControlSurfaceDescriptor {
  const extended = options.extended === true;
  const ops: Record<string, ControlOpDescriptor> = {
    "desktop.window.list": desktopOp({
      kind: "query",
      risk: "read",
      summary: "List desktop windows through the OpenSky desktop provider",
      args: objectSchema({
        app: { type: "string" },
        includeHidden: { type: "boolean" },
      }),
    }),
    "desktop.window.focus": desktopOp({
      kind: "execute",
      risk: "os",
      summary: "Focus one desktop window by id",
      args: objectSchema(
        {
          windowId: { type: "string", minLength: 1 },
        },
        ["windowId"]
      ),
      requiresApproval: true,
    }),
    "desktop.window.switch": desktopOp({
      kind: "execute",
      risk: "os",
      summary: "Switch to one desktop window by id",
      args: objectSchema(
        {
          windowId: { type: "string", minLength: 1 },
        },
        ["windowId"]
      ),
      requiresApproval: true,
    }),
    "desktop.window.open": desktopOp({
      kind: "execute",
      risk: "os",
      summary: "Open a new desktop window for an application",
      args: objectSchema(
        {
          app: { type: "string", minLength: 1 },
          title: { type: "string" },
        },
        ["app"]
      ),
      requiresApproval: true,
    }),
    "desktop.app.open": desktopOp({
      kind: "execute",
      risk: "os",
      summary: "Open an application on the local desktop",
      args: objectSchema(
        {
          app: { type: "string", minLength: 1 },
          args: { type: "array", items: { type: "string" } },
        },
        ["app"]
      ),
      requiresApproval: true,
    }),
    "desktop.screen.observe": desktopOp({
      kind: "query",
      risk: "guarded",
      summary: "Observe the desktop screen as untrusted text",
      args: objectSchema({
        maxChars: { type: "integer", minimum: 1, maximum: 20000 },
      }),
      fallback: true,
      requiresApproval: true,
    }),
    "desktop.input.batch": desktopOp({
      kind: "execute",
      risk: "os",
      summary: "Send a bounded batch of synthetic input actions to the desktop",
      args: objectSchema(
        {
          actions: {
            type: "array",
            minItems: 1,
            maxItems: 100,
            items: objectSchema({
              type: { type: "string" },
              x: { type: "number" },
              y: { type: "number" },
              text: { type: "string" },
              key: { type: "string" },
            }),
          },
        },
        ["actions"]
      ),
      requiresApproval: true,
    }),
  };
  if (extended) {
    ops["desktop.controls.map"] = desktopOp({
      kind: "query",
      risk: "guarded",
      summary: "Read a sanitized accessibility/control map as untrusted data",
      args: objectSchema({
        windowId: { type: "string", minLength: 1 },
        named: { type: "boolean" },
      }),
      requiresApproval: true,
    });
    ops["desktop.media.capture"] = desktopOp({
      kind: "execute",
      risk: "os",
      summary: "Copy a screen region to the clipboard or record a short clip",
      args: objectSchema(
        {
          action: { type: "string", enum: ["copy_region", "record"] },
          x: { type: "number", minimum: 0, maximum: 1000 },
          y: { type: "number", minimum: 0, maximum: 1000 },
          w: { type: "number", minimum: 1, maximum: 1000 },
          h: { type: "number", minimum: 1, maximum: 1000 },
          seconds: { type: "integer", minimum: 1, maximum: 15 },
        },
        ["action"]
      ),
      requiresApproval: true,
    });
    ops["desktop.voice.transcribe"] = desktopOp({
      kind: "query",
      risk: "guarded",
      summary: "Transcribe a bounded audio sample with a local-first engine",
      args: objectSchema(
        {
          audioBase64: { type: "string", minLength: 1 },
          language: { type: "string" },
          engine: { type: "string", enum: ["local", "auto"] },
        },
        ["audioBase64"]
      ),
    });
    ops["desktop.diagnostics.check"] = desktopOp({
      kind: "query",
      risk: "read",
      summary: "Report desktop capability, permission and display readiness",
      args: objectSchema({
        voice: { type: "string", enum: ["off", "local", "remote"] },
        restricted: { type: "boolean" },
      }),
    });
    ops["desktop.providers.describe"] = desktopOp({
      kind: "query",
      risk: "read",
      summary: "Describe supported AI provider descriptors without secrets",
      args: objectSchema({}),
    });
    ops["desktop.workflow.validate"] = desktopOp({
      kind: "query",
      risk: "read",
      summary: "Compile and validate a saved-workflow template without running it",
      args: objectSchema(
        {
          lines: { type: "array", minItems: 1, maxItems: 8, items: { type: "string" } },
          version: { type: "integer", minimum: 1, maximum: 2 },
        },
        ["lines"]
      ),
    });
    for (const name of DESKTOP_EXTENDED_OP_NAMES) {
      if (ops[name]) ops[name].version = DESKTOP_SURFACE_VERSION + 1;
    }
  }
  const events: Record<string, ControlEventDescriptor> = {
    "window.changed": {
      version: DESKTOP_SURFACE_VERSION,
      summary: "A desktop window opened, closed, focused or changed",
      payload: objectSchema(
        {
          windowId: { type: "string", minLength: 1 },
          title: { type: "string" },
          app: { type: "string" },
        },
        ["windowId"]
      ),
      risk: "read",
      tier: DESKTOP_SURFACE_TIER,
      tags: ["os", "desktop"],
    },
    "approval.requested": {
      version: DESKTOP_SURFACE_VERSION,
      summary: "A desktop operation requested human approval",
      payload: objectSchema(
        {
          op: { type: "string", minLength: 1 },
          target: { type: "string", minLength: 1 },
          rev: { type: "integer", minimum: 0 },
          args: { type: "object" },
        },
        ["op", "target"]
      ),
      risk: "guarded",
      tier: DESKTOP_SURFACE_TIER,
      tags: ["os", "desktop"],
    },
  };
  if (extended) {
    events["mark.emitted"] = {
      version: DESKTOP_SURFACE_VERSION + 1,
      summary: "An overlay mark (label, box or line) was emitted",
      payload: objectSchema(
        {
          action: { type: "string", enum: ["label", "box", "line"] },
          x: { type: "number" },
          y: { type: "number" },
          w: { type: "number" },
          h: { type: "number" },
          text: { type: "string" },
        },
        ["action"]
      ),
      risk: "read",
      tier: DESKTOP_SURFACE_TIER,
      tags: ["os", "desktop"],
    };
  }
  return {
    id: DESKTOP_SURFACE_ID,
    title: "Desktop",
    version: extended ? DESKTOP_SURFACE_VERSION + 1 : DESKTOP_SURFACE_VERSION,
    provider: OPENSKY_PROVIDER_ID,
    tier: DESKTOP_SURFACE_TIER,
    localDeploymentOnly: true,
    requiresDesktopSession: true,
    tags: ["control", "os", "desktop"],
    ops,
    events,
  };
}

/**
 * @description Builds the extended (v2) OpenSky desktop surface descriptor.
 * @summary Convenience wrapper for
 * {@link createDesktopSurfaceDescriptor} with `extended: true`, adding the
 * extended operations and `mark.emitted` event.
 * @returns {ControlSurfaceDescriptor} a fresh extended desktop surface
 * descriptor.
 * @function createExtendedDesktopSurfaceDescriptor
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function createExtendedDesktopSurfaceDescriptor(): ControlSurfaceDescriptor {
  return createDesktopSurfaceDescriptor({ extended: true });
}

/**
 * @description Prebuilt desktop surface descriptor shared across the plugin.
 * @summary Created once from {@link createDesktopSurfaceDescriptor}; callers
 * needing an isolated mutable copy should call the factory directly.
 * @constant
 * @type {ControlSurfaceDescriptor}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DESKTOP_SURFACE_DESCRIPTOR: ControlSurfaceDescriptor =
  createDesktopSurfaceDescriptor();
