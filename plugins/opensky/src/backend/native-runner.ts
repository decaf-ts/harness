import { createRequire } from "node:module";
import {
  controlMap,
  hints,
  type ControlMapItem,
} from "../shared/controls.js";
import { providerDescriptors } from "../shared/providers.js";
import { validateTranscriptionRequest } from "../shared/voice.js";
import type {
  DesktopControlsSnapshot,
  DesktopDiagnosticRow,
  DesktopInputAction,
  DesktopMediaRequest,
  DesktopMediaResult,
  DesktopProviderDescriptor,
  DesktopRunner,
  DesktopRunnerContext,
  DesktopRunnerProbe,
  DesktopScreenObservation,
  DesktopTargetSnapshot,
  DesktopTranscription,
  DesktopTranscriptionRequest,
  DesktopWindow,
} from "../shared/contracts.js";
import {
  type ChildEnvironmentBuilder,
  type CommandExecutor,
  type PlatformDriver,
  capabilityError,
  createDefaultCommandExecutor,
  fallbackChildEnvironment,
  hasOnPath,
  sessionRequiredError,
} from "./native-core.js";
import { createLinuxDesktopDriver } from "./native-linux.js";
import { createMacDesktopDriver } from "./native-mac.js";
import { createWindowsDesktopDriver } from "./native-windows.js";

/**
 * @description Optional bridge to an external `@decaf-ts/for-os` desktop provider.
 * @summary Mirrors the desktop runner operations; when present on a
 * {@link PlatformDesktopRunner} each method it defines overrides the built-in
 * platform driver. Every method is optional so partial bridges fail closed to
 * the native driver or capability errors.
 * @interface NativeDesktopBridge
 * @property {function(DesktopRunnerContext=): Promise<DesktopRunnerProbe>} [probe] - reports availability.
 * @property {function(object, DesktopRunnerContext): Promise<DesktopWindow[]>} [listWindows] - lists windows.
 * @property {function(object, DesktopRunnerContext): Promise<unknown>} [focusWindow] - focuses a window.
 * @property {function(object, DesktopRunnerContext): Promise<unknown>} [switchWindow] - switches windows.
 * @property {function(object, DesktopRunnerContext): Promise<unknown>} [openWindow] - opens a window.
 * @property {function(object, DesktopRunnerContext): Promise<unknown>} [openApp] - launches an app.
 * @property {function(object, DesktopRunnerContext): Promise<DesktopScreenObservation|string>} [observeScreen] - observes the screen.
 * @property {function(object, DesktopRunnerContext): Promise<unknown>} [inputBatch] - injects input.
 * @property {function(object, DesktopRunnerContext): Promise<DesktopControlsSnapshot>} [controlsMap] - maps controls.
 * @property {function(DesktopMediaRequest, DesktopRunnerContext): Promise<DesktopMediaResult>} [media] - captures media.
 * @property {function(DesktopTranscriptionRequest, DesktopRunnerContext): Promise<DesktopTranscription>} [transcribe] - transcribes audio locally.
 * @property {function(object, DesktopRunnerContext): Promise<object>} [diagnostics] - runs diagnostics.
 * @property {function(DesktopRunnerContext): Promise<DesktopProviderDescriptor[]>} [providers] - lists providers.
 * @property {function(string, DesktopRunnerContext): Promise<DesktopTargetSnapshot|undefined>} [inspectTarget] - inspects target revision.
 * @property {function(): void} [dispose] - releases resources.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface NativeDesktopBridge {
  probe?(context?: DesktopRunnerContext): Promise<DesktopRunnerProbe>;
  listWindows?(args: { app?: string; includeHidden?: boolean }, context: DesktopRunnerContext): Promise<DesktopWindow[]>;
  focusWindow?(args: { windowId: string }, context: DesktopRunnerContext): Promise<unknown>;
  switchWindow?(args: { windowId: string }, context: DesktopRunnerContext): Promise<unknown>;
  openWindow?(args: { app: string; title?: string }, context: DesktopRunnerContext): Promise<unknown>;
  openApp?(args: { app: string; args?: string[] }, context: DesktopRunnerContext): Promise<unknown>;
  observeScreen?(args: { maxChars?: number }, context: DesktopRunnerContext): Promise<DesktopScreenObservation | string>;
  inputBatch?(args: { actions: DesktopInputAction[] }, context: DesktopRunnerContext): Promise<unknown>;
  controlsMap?(args: { windowId?: string; named?: boolean }, context: DesktopRunnerContext): Promise<DesktopControlsSnapshot>;
  media?(args: DesktopMediaRequest, context: DesktopRunnerContext): Promise<DesktopMediaResult>;
  transcribe?(args: DesktopTranscriptionRequest, context: DesktopRunnerContext): Promise<DesktopTranscription>;
  diagnostics?(args: { voice?: "off" | "local" | "remote"; restricted?: boolean }, context: DesktopRunnerContext): Promise<{ rows: DesktopDiagnosticRow[]; permissions?: Record<string, unknown> }>;
  providers?(context: DesktopRunnerContext): Promise<DesktopProviderDescriptor[]>;
  inspectTarget?(target: string, context: DesktopRunnerContext): Promise<DesktopTargetSnapshot | undefined>;
  dispose?(): void;
}

/**
 * @description Resolves an optional `@decaf-ts/for-os/desktop` bridge.
 * @summary Attempts to require the optional for-os desktop entry and accepts a
 * `createDesktopBridge` factory, default factory/object or the module itself.
 * Returns `undefined` when the package is absent or fails to load.
 * @returns {NativeDesktopBridge|undefined} resolved bridge, or `undefined`.
 * @function resolveForOsDesktopBridge
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function resolveForOsDesktopBridge(): NativeDesktopBridge | undefined {
  try {
    const require = createRequire(import.meta.url);
    const candidate = require("@decaf-ts/for-os/desktop") as
      | (NativeDesktopBridge & { createDesktopBridge?: () => NativeDesktopBridge; default?: NativeDesktopBridge | (() => NativeDesktopBridge) })
      | undefined;
    if (!candidate) return undefined;
    if (typeof candidate.createDesktopBridge === "function") {
      return candidate.createDesktopBridge();
    }
    if (typeof candidate.default === "function") return candidate.default();
    if (candidate.default && typeof candidate.default === "object") {
      return candidate.default as NativeDesktopBridge;
    }
    return candidate;
  } catch {
    return undefined;
  }
}

/**
 * @description Construction options for {@link PlatformDesktopRunner}.
 * @interface PlatformDesktopRunnerOptions
 * @property {string} [platform] - platform identifier; defaults to
 * `process.platform`.
 * @property {Record<string, string|undefined>} [environment] - environment map.
 * @property {CommandExecutor} [executor] - command execution seam.
 * @property {NativeDesktopBridge} [bridge] - optional for-os desktop bridge.
 * @property {function(DesktopTranscriptionRequest, DesktopRunnerContext): Promise<DesktopTranscription>} [transcribe] - local transcription implementation.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface PlatformDesktopRunnerOptions {
  platform?: string;
  environment?: Record<string, string | undefined>;
  childEnvironment?: ChildEnvironmentBuilder;
  executor?: CommandExecutor;
  bridge?: NativeDesktopBridge;
  transcribe?: (
    args: DesktopTranscriptionRequest,
    context: DesktopRunnerContext
  ) => Promise<DesktopTranscription>;
}

/**
 * @description Capability-probed platform desktop runner.
 * @summary Dispatches to an optional for-os bridge or built-in Linux
 * (X11/Hyprland/Wayland), macOS (osascript) and Windows (PowerShell) drivers
 * using `execFile` with timeouts and no shell interpolation. Unsupported
 * capabilities fail closed with `CAPABILITY_UNAVAILABLE`, and operations
 * require a live desktop session.
 * @class PlatformDesktopRunner
 * @implements {DesktopRunner}
 * @example
 * import { PlatformDesktopRunner } from "@decaf-ts/harness-opensky";
 *
 * const runner = new PlatformDesktopRunner();
 * const probe = await runner.probe();
 * console.log(probe.available);
 * @category OpenSky
 */
export class PlatformDesktopRunner implements DesktopRunner {
  readonly platform: string;
  private readonly env: Record<string, string | undefined>;
  private readonly childEnvironment: ChildEnvironmentBuilder;
  private readonly driver?: PlatformDriver;
  private readonly bridge?: NativeDesktopBridge;
  private readonly transcribeFn?: PlatformDesktopRunnerOptions["transcribe"];
  private readonly numberRefs = new Map<string, Map<string, ControlMapItem>>();

  constructor(options: PlatformDesktopRunnerOptions = {}) {
    this.platform = options.platform ?? process.platform;
    this.env = options.environment ?? process.env;
    this.childEnvironment = options.childEnvironment ?? fallbackChildEnvironment;
    this.bridge = options.bridge ?? resolveForOsDesktopBridge();
    this.transcribeFn = options.transcribe;
    const executor =
      options.executor ?? createDefaultCommandExecutor(this.childEnvironment);
    const env = this.env;
    const has = (file: string): boolean => hasOnPath(file);
    if (this.platform === "linux") {
      this.driver = createLinuxDesktopDriver(executor, env, has);
    } else if (this.platform === "darwin") {
      this.driver = createMacDesktopDriver(executor, env, has);
    } else if (this.platform === "win32") {
      this.driver = createWindowsDesktopDriver(executor, env, has);
    }
  }

  /**
   * @description Probes platform and desktop-session availability.
   * @param {DesktopRunnerContext} [context] - execution context.
   * @returns {Promise<DesktopRunnerProbe>} availability, session, deployment
   * and capabilities.
   */
  async probe(context?: DesktopRunnerContext): Promise<DesktopRunnerProbe> {
    if (this.bridge?.probe) return this.bridge.probe(context);
    if (!this.driver) {
      return {
        available: false,
        desktopSession: false,
        localDevice: false,
        deployment: "unavailable",
      };
    }
    return this.driver.probe(this.env);
  }

  private requireSession(): void {
    if (!this.driver) {
      throw capabilityError("OpenSky desktop runner is unavailable on this platform", {
        platform: this.platform,
        provider: "opensky",
      });
    }
    if (!this.driver.desktopSession(this.env)) {
      throw sessionRequiredError({ platform: this.platform, provider: "opensky" });
    }
  }

  /**
   * @description Lists desktop windows via the bridge or platform driver.
   * @param {{app?: string, includeHidden?: boolean}} args - filter arguments.
   * @param {DesktopRunnerContext} context - execution context.
   * @returns {Promise<DesktopWindow[]>} matching windows.
   */
  async listWindows(
    args: { app?: string; includeHidden?: boolean },
    context: DesktopRunnerContext
  ): Promise<DesktopWindow[]> {
    this.requireSession();
    if (this.bridge?.listWindows) return this.bridge.listWindows(args, context);
    return this.driver!.listWindows(args, context);
  }

  /**
   * @description Focuses one desktop window.
   * @param {{windowId: string}} args - target window.
   * @param {DesktopRunnerContext} context - execution context.
   * @returns {Promise<unknown>} driver result.
   */
  async focusWindow(args: { windowId: string }, context: DesktopRunnerContext): Promise<unknown> {
    this.requireSession();
    if (this.bridge?.focusWindow) return this.bridge.focusWindow(args, context);
    return this.driver!.focusWindow(args, context);
  }

  /**
   * @description Switches to one desktop window.
   * @param {{windowId: string}} args - target window.
   * @param {DesktopRunnerContext} context - execution context.
   * @returns {Promise<unknown>} driver result.
   */
  async switchWindow(args: { windowId: string }, context: DesktopRunnerContext): Promise<unknown> {
    this.requireSession();
    if (this.bridge?.switchWindow) return this.bridge.switchWindow(args, context);
    return this.driver!.switchWindow(args, context);
  }

  /**
   * @description Opens a new window for an application.
   * @param {{app: string, title?: string}} args - application and optional title.
   * @param {DesktopRunnerContext} context - execution context.
   * @returns {Promise<unknown>} driver result.
   */
  async openWindow(args: { app: string; title?: string }, context: DesktopRunnerContext): Promise<unknown> {
    this.requireSession();
    if (this.bridge?.openWindow) return this.bridge.openWindow(args, context);
    return this.driver!.openWindow(args, context);
  }

  /**
   * @description Launches an allowlisted application.
   * @param {{app: string, args?: string[]}} args - application and launch arguments.
   * @param {DesktopRunnerContext} context - execution context.
   * @returns {Promise<unknown>} driver result.
   */
  async openApp(args: { app: string; args?: string[] }, context: DesktopRunnerContext): Promise<unknown> {
    this.requireSession();
    if (this.bridge?.openApp) return this.bridge.openApp(args, context);
    return this.driver!.openApp(args, context);
  }

  /**
   * @description Observes the screen and returns bounded untrusted text.
   * @param {{maxChars?: number}} args - optional character limit.
   * @param {DesktopRunnerContext} context - execution context.
   * @returns {Promise<DesktopScreenObservation>} screen observation.
   */
  async observeScreen(args: { maxChars?: number }, context: DesktopRunnerContext): Promise<DesktopScreenObservation> {
    this.requireSession();
    if (this.bridge?.observeScreen) {
      const raw = await this.bridge.observeScreen(args, context);
      return typeof raw === "string" ? { text: raw } : raw;
    }
    return this.driver!.observeScreen(args, context);
  }

  /**
   * @description Sends a batch of synthetic input actions.
   * @param {{actions: DesktopInputAction[]}} args - validated input actions.
   * @param {DesktopRunnerContext} context - execution context.
   * @returns {Promise<unknown>} driver result.
   * @throws {Error} with `CAPABILITY_UNAVAILABLE` when input is unsupported.
   */
  async inputBatch(args: { actions: DesktopInputAction[] }, context: DesktopRunnerContext): Promise<unknown> {
    this.requireSession();
    if (this.bridge?.inputBatch) return this.bridge.inputBatch(args, context);
    if (!this.driver!.capabilities.has("input")) {
      throw capabilityError('Desktop capability "input" is unavailable', {
        capability: "input",
        provider: "opensky",
      });
    }
    return this.driver!.inputBatch(args, context);
  }

  /**
   * @description Reads a sanitized accessibility control map.
   * @param {{windowId?: string, named?: boolean}} args - window and lookup mode.
   * @param {DesktopRunnerContext} context - execution context.
   * @returns {Promise<DesktopControlsSnapshot>} controls snapshot.
   * @throws {Error} with `CAPABILITY_UNAVAILABLE` when controls are unsupported.
   */
  async controlsMap(args: { windowId?: string; named?: boolean }, context: DesktopRunnerContext): Promise<DesktopControlsSnapshot> {
    this.requireSession();
    if (this.bridge?.controlsMap) return this.bridge.controlsMap(args, context);
    if (!this.driver!.controlsMap) {
      throw capabilityError('Desktop capability "controls.map" is unavailable', {
        capability: "controls.map",
        provider: "opensky",
      });
    }
    return this.driver!.controlsMap(args, context);
  }

  /**
   * @description Copies a screen region or records a short clip.
   * @param {DesktopMediaRequest} args - media action and region/duration.
   * @param {DesktopRunnerContext} context - execution context.
   * @returns {Promise<DesktopMediaResult>} media result.
   * @throws {Error} with `CAPABILITY_UNAVAILABLE` when media capture is
   * unsupported.
   */
  async media(args: DesktopMediaRequest, context: DesktopRunnerContext): Promise<DesktopMediaResult> {
    this.requireSession();
    if (this.bridge?.media) return this.bridge.media(args, context);
    if (!this.driver!.media) {
      throw capabilityError("Desktop media capture is unavailable", {
        capability: args.action,
        provider: "opensky",
      });
    }
    return this.driver!.media(args, context);
  }

  /**
   * @description Transcribes audio locally through the bridge or injected engine.
   * @summary Validates the request against the local-only policy before
   * delegating; fails closed when no local engine is available.
   * @param {DesktopTranscriptionRequest} args - audio request.
   * @param {DesktopRunnerContext} context - execution context.
   * @returns {Promise<DesktopTranscription>} transcription result.
   * @throws {Error} when validation fails or no local engine is available.
   */
  async transcribe(args: DesktopTranscriptionRequest, context: DesktopRunnerContext): Promise<DesktopTranscription> {
    const validated = validateTranscriptionRequest(args);
    if (this.bridge?.transcribe) {
      return this.bridge.transcribe(
        { ...validated } as DesktopTranscriptionRequest,
        context
      );
    }
    if (this.transcribeFn) {
      return this.transcribeFn({ ...validated } as DesktopTranscriptionRequest, context);
    }
    throw capabilityError("Local transcription engine is unavailable", {
      capability: "voice.transcribe",
      provider: "opensky",
    });
  }

  /**
   * @description Runs desktop diagnostics through the bridge or driver.
   * @param {{voice?: "off"|"local"|"remote", restricted?: boolean}} args - diagnostic options.
   * @param {DesktopRunnerContext} context - execution context.
   * @returns {Promise<{rows: DesktopDiagnosticRow[], permissions?: Record<string, unknown>}>}
   * diagnostic rows and optional permission details.
   */
  async diagnostics(args: { voice?: "off" | "local" | "remote"; restricted?: boolean }, context: DesktopRunnerContext): Promise<{ rows: DesktopDiagnosticRow[]; permissions?: Record<string, unknown> }> {
    if (this.bridge?.diagnostics) return this.bridge.diagnostics(args, context);
    this.requireSession();
    if (!this.driver!.diagnostics) {
      return { rows: [] };
    }
    return this.driver!.diagnostics(args, context);
  }

  /**
   * @description Lists secret-free provider descriptors.
   * @param {DesktopRunnerContext} context - execution context.
   * @returns {Promise<DesktopProviderDescriptor[]>} provider descriptors.
   */
  async providers(context: DesktopRunnerContext): Promise<DesktopProviderDescriptor[]> {
    if (this.bridge?.providers) return this.bridge.providers(context);
    return providerDescriptors();
  }

  /**
   * @description Inspects a target's current revision for approval drift checks.
   * @summary Delegates to the bridge when present; otherwise resolves
   * `window:<id>` targets against the live window list and defaults to
   * revision `0`.
   * @param {string} target - target identifier.
   * @param {DesktopRunnerContext} context - execution context.
   * @returns {Promise<DesktopTargetSnapshot|undefined>} current target snapshot.
   */
  async inspectTarget(target: string, context: DesktopRunnerContext): Promise<DesktopTargetSnapshot | undefined> {
    if (this.bridge?.inspectTarget) return this.bridge.inspectTarget(target, context);
    if (target.startsWith("window:")) {
      const windowId = target.slice("window:".length);
      try {
        this.requireSession();
        const windows = await this.listWindows({ includeHidden: true }, context);
        const found = windows.find((entry) => entry.id === windowId);
        if (!found) return undefined;
        return { target, rev: 0, op: "window" };
      } catch {
        return undefined;
      }
    }
    return { target, rev: 0 };
  }

  /**
   * @description Releases runner resources and cached control references.
   * @returns {void}
   */
  dispose(): void {
    this.numberRefs.clear();
    this.bridge?.dispose?.();
  }
}

/**
 * @description Creates a capability-probed platform desktop runner.
 * @param {PlatformDesktopRunnerOptions} [options={}] - runner options.
 * @returns {PlatformDesktopRunner} configured runner instance.
 * @function createPlatformDesktopRunner
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function createPlatformDesktopRunner(
  options: PlatformDesktopRunnerOptions = {}
): PlatformDesktopRunner {
  return new PlatformDesktopRunner(options);
}

/**
 * @description Maps a controls snapshot and builds its hint block.
 * @param {DesktopControlsSnapshot} snapshot - controls snapshot.
 * @param {{x: number, y: number, width: number, height: number}} bounds - screen bounds.
 * @returns {{items: ControlMapItem[], text: string}} mapped items and hint
 * text.
 * @function buildControlHints
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function buildControlHints(
  snapshot: DesktopControlsSnapshot,
  bounds: { x: number; y: number; width: number; height: number }
): { items: ControlMapItem[]; text: string } {
  const items = controlMap(snapshot, bounds, true);
  const refs = new Map<string, ControlMapItem>();
  return { items, text: hints(items, refs) };
}

