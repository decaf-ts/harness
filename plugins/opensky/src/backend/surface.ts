import { Service } from "@decaf-ts/core";
import {
  controlError,
  toControlError,
  type ControlHandler,
  type ControlSurfaceHandlers,
} from "@decaf-ts/integrations/control";
import {
  createDesktopSurfaceDescriptor,
  type DesktopAnyOpName,
  type DesktopApprovalBroker,
  type DesktopControlsSnapshot,
  type DesktopGuardAdapter,
  type DesktopGuardRequest,
  type DesktopInputAction,
  type DesktopMediaRequest,
  type DesktopRunner,
  type DesktopRunnerContext,
  type DesktopSurfaceProviderOptions,
  type OpenSkyControlSurfaceLike,
} from "../shared/contracts.js";
import { upToNextLook, validateSteps } from "../shared/actions.js";
import { cleanName } from "../shared/controls.js";
import { redactProviderSecrets } from "../shared/providers.js";
import { compileWorkflow } from "../shared/workflows.js";
import {
  assertLocalTranscription,
  validateTranscriptionRequest,
} from "../shared/voice.js";
import {
  createDesktopGuardAdapter,
  desktopGuardRequiresApproval,
} from "./approval.js";
import { assertDesktopHostGates, resolveOpenSkyDeployment } from "./gates.js";
import { DEFAULT_DESKTOP_RUNNER } from "./runner.js";

const MAX_SCREEN_CHARS = 20000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function requiredString(
  args: Record<string, unknown>,
  key: string
): string {
  const value = args[key];
  if (typeof value !== "string" || !value.trim()) {
    throw controlError("VALIDATION", `${key} must be a non-empty string`, {
      field: key,
    });
  }
  return value.trim();
}

function optionalString(
  args: Record<string, unknown>,
  key: string
): string | undefined {
  const value = args[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || !value.trim()) {
    throw controlError("VALIDATION", `${key} must be a non-empty string`, {
      field: key,
    });
  }
  return value.trim();
}

function optionalBoolean(
  args: Record<string, unknown>,
  key: string
): boolean | undefined {
  const value = args[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "boolean") {
    throw controlError("VALIDATION", `${key} must be a boolean`, {
      field: key,
    });
  }
  return value;
}

function optionalStringArray(
  args: Record<string, unknown>,
  key: string
): string[] | undefined {
  const value = args[key];
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    throw controlError("VALIDATION", `${key} must be an array of strings`, {
      field: key,
    });
  }
  return value as string[];
}

function optionalMaxChars(args: Record<string, unknown>): number | undefined {
  const value = args.maxChars;
  if (value === undefined || value === null) return undefined;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > MAX_SCREEN_CHARS
  ) {
    throw controlError(
      "VALIDATION",
      `maxChars must be an integer between 1 and ${MAX_SCREEN_CHARS}`,
      { field: "maxChars" }
    );
  }
  return value;
}

function inputActions(args: Record<string, unknown>): DesktopInputAction[] {
  const value = args.actions;
  if (!Array.isArray(value) || value.length === 0 || value.length > 100) {
    throw controlError(
      "VALIDATION",
      "actions must be a non-empty array of at most 100 entries",
      { field: "actions" }
    );
  }
  return value.map((entry, index) => {
    if (!isRecord(entry)) {
      throw controlError("VALIDATION", `actions[${index}] must be an object`, {
        field: `actions[${index}]`,
      });
    }
    const action = entry as DesktopInputAction;
    const hasType =
      typeof action.type === "string" && action.type.trim().length > 0;
    const hasAction =
      typeof (entry as Record<string, unknown>).action === "string" &&
      String((entry as Record<string, unknown>).action).trim().length > 0;
    if (!hasType && !hasAction) {
      throw controlError(
        "VALIDATION",
        `actions[${index}].type or actions[${index}].action must be a non-empty string`,
        { field: `actions[${index}].type` }
      );
    }
    return action;
  });
}

function deriveTarget(
  op: DesktopAnyOpName,
  args: Record<string, unknown>
): string {
  if (op === "desktop.window.list") return "desktop";
  if (op === "desktop.screen.observe") return "screen";
  if (op === "desktop.controls.map") {
    return typeof args.windowId === "string" && args.windowId.trim()
      ? `window:${args.windowId.trim()}`
      : "screen";
  }
  if (op === "desktop.media.capture") return "screen";
  if (op === "desktop.voice.transcribe") return "voice";
  if (op === "desktop.diagnostics.check") return "desktop";
  if (op === "desktop.providers.describe") return "providers";
  if (op === "desktop.workflow.validate") return "workflow";
  if (typeof args.windowId === "string" && args.windowId.trim()) {
    return `window:${args.windowId.trim()}`;
  }
  if (typeof args.app === "string" && args.app.trim()) {
    return `app:${args.app.trim()}`;
  }
  return "desktop";
}

function runnerContextFrom(
  context: Record<string, unknown>,
  target: string,
  rev: number
): DesktopRunnerContext {
  const result: DesktopRunnerContext = { target, expectedRev: rev };
  for (const key of [
    "principal",
    "tenant",
    "workspace",
    "session",
    "channel",
    "requestId",
    "approvalId",
    "ownerId",
    "deviceId",
  ] as const) {
    if (typeof context[key] === "string") {
      result[key] = context[key] as string;
    }
  }
  return result;
}

function normalizeScreenObservation(
  raw: unknown,
  maxChars?: number
): {
  text: string;
  untrusted: true;
  truncated: boolean;
  [key: string]: unknown;
} {
  const record = isRecord(raw) ? raw : {};
  const rawText =
    typeof raw === "string"
      ? raw
      : typeof record.text === "string"
        ? record.text
        : "";
  const limit =
    typeof maxChars === "number"
      ? Math.min(Math.max(Math.trunc(maxChars), 1), MAX_SCREEN_CHARS)
      : MAX_SCREEN_CHARS;
  const truncated = rawText.length > limit || record.truncated === true;
  return {
    ...record,
    text: rawText.length > limit ? rawText.slice(0, limit) : rawText,
    untrusted: true,
    truncated,
  };
}


function coordinate(args: Record<string, unknown>, key: string): number {
  const value = args[key];
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1000) {
    throw controlError("VALIDATION", `${key} must be a number from 0 to 1000`, {
      field: key,
    });
  }
  return value;
}

function dimension(args: Record<string, unknown>, key: string): number {
  const value = args[key];
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 1000) {
    throw controlError("VALIDATION", `${key} must be a number from 1 to 1000`, {
      field: key,
    });
  }
  return value;
}

function boundedInteger(
  args: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  fallback?: number
): number {
  const value = args[key];
  if (value === undefined || value === null) {
    if (fallback !== undefined) return fallback;
    throw controlError("VALIDATION", `${key} is required`, { field: key });
  }
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw controlError(
      "VALIDATION",
      `${key} must be an integer between ${min} and ${max}`,
      { field: key }
    );
  }
  return value;
}

function finiteNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function stripControlChars(value: string): string {
  let result = "";
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (code >= 32 && code !== 127) result += ch;
  }
  return result;
}

function safeIdentifier(value: unknown): string {
  return stripControlChars(String(value ?? "")).slice(0, 128);
}

function sanitizeControlsSnapshot(
  snapshot: DesktopControlsSnapshot
): Record<string, unknown> {
  const controls = Array.isArray(snapshot?.controls)
    ? snapshot.controls.slice(0, 512).map((control) => ({
        id: safeIdentifier(control.id),
        role: safeIdentifier(control.role),
        name: cleanName(control.name),
        x: finiteNumber(control.x),
        y: finiteNumber(control.y),
        width: finiteNumber(control.width),
        height: finiteNumber(control.height),
        ...(typeof control.state === "boolean" ? { state: control.state } : {}),
      }))
    : [];
  return {
    window: typeof snapshot?.window === "string" ? cleanName(snapshot.window) : undefined,
    controls,
    truncated: snapshot?.truncated === true || controls.length >= 512,
    untrusted: true,
  };
}

async function invokeRunner(
  runner: DesktopRunner,
  op: DesktopAnyOpName,
  args: Record<string, unknown>,
  context: DesktopRunnerContext
): Promise<unknown> {
  switch (op) {
    case "desktop.window.list": {
      const app = optionalString(args, "app");
      const includeHidden = optionalBoolean(args, "includeHidden");
      return runner.listWindows(
        {
          ...(app !== undefined ? { app } : {}),
          ...(includeHidden !== undefined ? { includeHidden } : {}),
        },
        context
      );
    }
    case "desktop.window.focus": {
      const windowId = requiredString(args, "windowId");
      return runner.focusWindow({ windowId }, context);
    }
    case "desktop.window.switch": {
      const windowId = requiredString(args, "windowId");
      return runner.switchWindow({ windowId }, context);
    }
    case "desktop.window.open": {
      const app = requiredString(args, "app");
      const title = optionalString(args, "title");
      return runner.openWindow(
        { app, ...(title !== undefined ? { title } : {}) },
        context
      );
    }
    case "desktop.app.open": {
      const app = requiredString(args, "app");
      const appArgs = optionalStringArray(args, "args");
      return runner.openApp(
        { app, ...(appArgs !== undefined ? { args: appArgs } : {}) },
        context
      );
    }
    case "desktop.screen.observe": {
      const maxChars = optionalMaxChars(args);
      const observation = await runner.observeScreen(
        { ...(maxChars !== undefined ? { maxChars } : {}) },
        context
      );
      return normalizeScreenObservation(observation, maxChars);
    }
    case "desktop.input.batch": {
      let actions = inputActions(args);
      const openSkyShaped = actions.some(
        (entry) =>
          Object.prototype.hasOwnProperty.call(entry, "action") ||
          Object.prototype.hasOwnProperty.call(entry, "effect")
      );
      let note: string | undefined;
      if (openSkyShaped) {
        const validated = validateSteps(actions);
        const limited = upToNextLook(validated);
        actions = limited.steps as unknown as DesktopInputAction[];
        note = limited.note;
      }
      const result = await runner.inputBatch({ actions }, context);
      return note && isRecord(result)
        ? { ...result, truncated: true, note }
        : result;
    }
    case "desktop.controls.map": {
      const windowId = optionalString(args, "windowId");
      const named = optionalBoolean(args, "named");
      if (typeof runner.controlsMap !== "function") {
        throw controlError(
          "CAPABILITY_UNAVAILABLE",
          "OpenSky desktop runner cannot read controls",
          { provider: "opensky", op }
        );
      }
      const snapshot = await runner.controlsMap(
        {
          ...(windowId !== undefined ? { windowId } : {}),
          ...(named !== undefined ? { named } : {}),
        },
        context
      );
      return sanitizeControlsSnapshot(snapshot);
    }
    case "desktop.media.capture": {
      const action = requiredString(args, "action");
      if (action !== "copy_region" && action !== "record") {
        throw controlError(
          "VALIDATION",
          "action must be copy_region or record",
          { field: "action" }
        );
      }
      const request: DesktopMediaRequest = {
        action,
        ...(args.x !== undefined ? { x: coordinate(args, "x") } : {}),
        ...(args.y !== undefined ? { y: coordinate(args, "y") } : {}),
        ...(args.w !== undefined ? { w: dimension(args, "w") } : {}),
        ...(args.h !== undefined ? { h: dimension(args, "h") } : {}),
        ...(args.seconds !== undefined
          ? { seconds: boundedInteger(args, "seconds", 1, 15) }
          : {}),
      };
      if (action === "record" && request.seconds === undefined) {
        throw controlError("VALIDATION", "seconds is required for record", {
          field: "seconds",
        });
      }
      if (typeof runner.media !== "function") {
        throw controlError(
          "CAPABILITY_UNAVAILABLE",
          "OpenSky desktop runner cannot capture media",
          { provider: "opensky", op }
        );
      }
      return runner.media(request, context);
    }
    case "desktop.voice.transcribe": {
      const validated = validateTranscriptionRequest(args);
      if (typeof runner.transcribe !== "function") {
        throw controlError(
          "CAPABILITY_UNAVAILABLE",
          "Local transcription is unavailable",
          { provider: "opensky", op }
        );
      }
      const result = await runner.transcribe(validated, context);
      return assertLocalTranscription(result);
    }
    case "desktop.diagnostics.check": {
      const voice = optionalString(args, "voice");
      if (
        voice !== undefined &&
        voice !== "off" &&
        voice !== "local" &&
        voice !== "remote"
      ) {
        throw controlError("VALIDATION", "voice must be off, local or remote", {
          field: "voice",
        });
      }
      const restricted = optionalBoolean(args, "restricted");
      if (typeof runner.diagnostics !== "function") {
        throw controlError(
          "CAPABILITY_UNAVAILABLE",
          "OpenSky desktop diagnostics are unavailable",
          { provider: "opensky", op }
        );
      }
      return runner.diagnostics(
        {
          ...(voice !== undefined ? { voice: voice as "off" | "local" | "remote" } : {}),
          ...(restricted !== undefined ? { restricted } : {}),
        },
        context
      );
    }
    case "desktop.providers.describe": {
      if (typeof runner.providers !== "function") {
        throw controlError(
          "CAPABILITY_UNAVAILABLE",
          "OpenSky provider descriptors are unavailable",
          { provider: "opensky", op }
        );
      }
      const providers = await runner.providers(context);
      return { providers };
    }
    case "desktop.workflow.validate": {
      const lines = optionalStringArray(args, "lines");
      if (!lines || lines.length < 1 || lines.length > 8) {
        throw controlError(
          "VALIDATION",
          "lines must be an array of 1 to 8 workflow commands",
          { field: "lines" }
        );
      }
      const version = boundedInteger(args, "version", 1, 2, 2);
      const compiled = compileWorkflow(lines, version === 2);
      return {
        valid: true,
        version,
        fields: compiled.fields,
        usesStates: compiled.usesStates,
        steps: compiled.steps,
      };
    }
  }
}

function defaultBrokerProvider(): () => DesktopApprovalBroker | undefined {
  return () => {
    try {
      return Service.get<any>("harness-approval-broker") as
        | DesktopApprovalBroker
        | undefined;
    } catch {
      return undefined;
    }
  };
}

/**
 * @description Registers the OpenSky desktop surface on a control seam.
 * @summary Validates the control seam, resolves deployment and gates, then wires
 * one handler for each core operation, plus the six extended operations when
 * `options.extended` is true (13 operations total). OpenSky-shaped
 * `desktop.input.batch` payloads validate the action grammar with the
 * up-to-next-look note, control names are sanitized, and extended handlers cover
 * controls, media, local-only transcription, diagnostics, providers and
 * workflow validation. Approval-gated operations authorize through the guard,
 * recheck the target after approval and consume the approval before invoking the
 * runner; runner failures are normalized to control errors. Returns an
 * idempotent disposer that unregisters the surface and disposes the runner.
 * @param {OpenSkyControlSurfaceLike} control - control plugin surface seam.
 * @param {DesktopSurfaceProviderOptions} [options] - runner, guard, deployment,
 * extended-mode and descriptor overrides.
 * @returns {function(): void} idempotent disposer that unregisters the surface and disposes the runner.
 * @throws {ControlError} `CAPABILITY_UNAVAILABLE` when the control seam is
 * unavailable, gate errors, or `APPROVAL_DENIED` when approval drift or binding
 * checks fail.
 * @function registerOpenSkySurface
 * @mermaid
 * sequenceDiagram
 *   autonumber
 *   participant Host as Control Host
 *   participant Reg as registerOpenSkySurface
 *   participant Runner as DesktopRunner
 *   participant Guard as DesktopGuardAdapter
 *   Host->>Reg: invoke desktop operation
 *   Reg->>Runner: probe(context)
 *   Runner-->>Reg: DesktopRunnerProbe
 *   Reg->>Guard: authorize(request)
 *   Guard-->>Reg: approvalId
 *   Reg->>Guard: recheckTarget(input, context)
 *   Guard-->>Reg: boolean
 *   Reg->>Runner: execute operation
 *   Runner-->>Reg: result
 *   Reg-->>Host: result
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function registerOpenSkySurface(
  control: OpenSkyControlSurfaceLike,
  options: DesktopSurfaceProviderOptions = {}
): () => void {
  if (!control || typeof control.registerSurface !== "function") {
    throw controlError(
      "CAPABILITY_UNAVAILABLE",
      "control surface seam is unavailable",
      { plugin: "opensky", required: "control" }
    );
  }
  const runner = options.runner ?? DEFAULT_DESKTOP_RUNNER;
  const environment = options.environment ?? process.env;
  const deployment = () =>
    resolveOpenSkyDeployment({
      ...(options.deployment !== undefined ? { deployment: options.deployment } : {}),
      environment,
    });
  const recheckTarget =
    options.recheckTarget ??
    (typeof runner.inspectTarget === "function"
      ? async (
          input: {
            op: DesktopAnyOpName;
            target: string;
            rev: number;
            args: Record<string, unknown>;
          },
          context: DesktopRunnerContext
        ) => {
          const current = await runner.inspectTarget!(input.target, context);
          return (
            Boolean(current) &&
            current!.target === input.target &&
            current!.rev === input.rev
          );
        }
      : undefined);
  const guard: DesktopGuardAdapter =
    options.guardAdapter ??
    createDesktopGuardAdapter({
      brokerProvider: options.brokerProvider ?? defaultBrokerProvider(),
      ...(recheckTarget !== undefined ? { recheckTarget } : {}),
    });

  const descriptor = createDesktopSurfaceDescriptor({
    extended: options.extended === true,
  });
  if (typeof options.descriptorVersion === "number") {
    descriptor.version = options.descriptorVersion;
  }
  const descriptorOps = Object.keys(
    descriptor.ops ?? {}
  ) as DesktopAnyOpName[];

  const handlers: Record<string, ControlHandler> = {};
  for (const op of descriptorOps) {
    handlers[op] = async (args, context) => {
      const input = isRecord(args) ? args : {};
      const execContext = isRecord(context) ? context : {};
      const probe = await runner.probe(
        runnerContextFrom(execContext, deriveTarget(op, input), 0)
      );
      assertDesktopHostGates({
        deployment: deployment(),
        available: probe.available === true,
        desktopSession: probe.desktopSession === true,
        ...(probe.localDevice !== undefined
          ? { localDevice: probe.localDevice === true }
          : {}),
      });
      const principal =
        typeof execContext.principal === "string" ? execContext.principal : "";
      const target = deriveTarget(op, input);
      const rev =
        typeof execContext.expectedRev === "number" ? execContext.expectedRev : 0;
      const runnerContext = runnerContextFrom(execContext, target, rev);
      const approvalId =
        typeof execContext.approvalId === "string"
          ? execContext.approvalId
          : undefined;
      if (desktopGuardRequiresApproval(op)) {
        const request: DesktopGuardRequest = {
          op,
          args: input,
          target,
          rev,
          principal,
          ...(typeof execContext.session === "string"
            ? { session: execContext.session }
            : {}),
          ...(typeof execContext.tenant === "string"
            ? { tenant: execContext.tenant }
            : {}),
          ...(typeof execContext.workspace === "string"
            ? { workspace: execContext.workspace }
            : {}),
          ...(approvalId !== undefined ? { approvalId } : {}),
          approvalSatisfied: execContext.approvalSatisfied === true,
          context: runnerContext,
        };
        const authorized = await guard.authorize(request);
        const rechecked = await guard.recheckTarget(
          { op, target, rev, args: input },
          runnerContext
        );
        if (!rechecked) {
          throw controlError(
            "APPROVAL_DENIED",
            "desktop target changed after approval",
            { op, target, rev, ...(approvalId ? { approvalId } : {}) }
          );
        }
        const approved = authorized.approvalId ?? approvalId;
        if (!approved) {
          throw controlError(
            "APPROVAL_DENIED",
            "desktop approval is not bound to this request",
            { op, target, rev }
          );
        }
        guard.consume(approved);
      }
      try {
        return await invokeRunner(runner, op, input, runnerContext);
      } catch (error) {
        if (error instanceof Error) {
          const redacted = redactProviderSecrets(error.message);
          if (redacted !== error.message) error.message = redacted;
        }
        throw toControlError(error, "INTERNAL", `desktop op ${op} failed`);
      }
    };
  }

  const events: Record<string, (payload: unknown) => unknown> = {
    "window.changed": (payload) => payload,
    "approval.requested": (payload) => payload,
  };
  if (Object.prototype.hasOwnProperty.call(descriptor.events, "mark.emitted")) {
    events["mark.emitted"] = (payload) => payload;
  }
  const surfaceHandlers: ControlSurfaceHandlers = {
    ops: handlers,
    events,
  };

  const disposeSurface = control.registerSurface(descriptor, surfaceHandlers);
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    try {
      disposeSurface();
    } finally {
      runner.dispose?.();
    }
  };
}
