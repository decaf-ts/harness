import { execFile, spawn } from "node:child_process";
import { accessSync, constants, promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  normalizeShortcut,
  upToNextLook,
  validateSteps,
  type OpenSkyStep,
} from "../shared/actions.js";
import { takeProviderEnvironment } from "../shared/providers.js";
import type {
  DesktopControlsSnapshot,
  DesktopDiagnosticRow,
  DesktopInputAction,
  DesktopMediaRequest,
  DesktopMediaResult,
  DesktopRunnerContext,
  DesktopRunnerProbe,
  DesktopScreenObservation,
  DesktopWindow,
} from "../shared/contracts.js";
const execFileAsync = promisify(execFile);

/**
 * @description Captured stdout and stderr from a driver command.
 * @interface CommandResult
 * @property {string} stdout - captured standard output.
 * @property {string} stderr - captured standard error.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface CommandResult {
  stdout: string;
  stderr: string;
}

/**
 * @description Subprocess seam used by the platform desktop drivers.
 * @summary Runs commands with `execFile` (no shell) and spawns detached
 * allowlisted applications. Injectable so tests and embedders can replace
 * process execution.
 * @interface CommandExecutor
 * @property {function(string, string[], object=): Promise<CommandResult>} run - runs a command with timeout, optional stdin and environment.
 * @property {function(string, string[], object=): Promise<void>} spawnDetached - spawns a detached process without inheriting stdio.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface CommandExecutor {
  run(
    file: string,
    args: string[],
    options?: { timeoutMs?: number; input?: string; env?: NodeJS.ProcessEnv }
  ): Promise<CommandResult>;
  spawnDetached(
    file: string,
    args: string[],
    options?: { env?: NodeJS.ProcessEnv }
  ): Promise<void>;
}

export const CHILD_ENV_ALLOWLIST = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "LC_MESSAGES",
  "TMPDIR",
  "TMP",
  "TEMP",
  "DISPLAY",
  "WAYLAND_DISPLAY",
  "XAUTHORITY",
  "XDG_RUNTIME_DIR",
  "XDG_CURRENT_DESKTOP",
  "XDG_SESSION_TYPE",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "DBUS_SESSION_BUS_ADDRESS",
  "GDK_BACKEND",
  "QT_QPA_PLATFORM",
  "TESSDATA_PREFIX",
  "SystemRoot",
  "SYSTEMROOT",
  "windir",
  "WINDIR",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "PROGRAMFILES",
  "PROGRAMFILES(X86)",
  "PATHEXT",
  "COMSPEC",
  "ComSpec",
  "SESSIONNAME",
] as const;

export function sanitizedChildEnvironment(
  source: Record<string, string | undefined> = process.env
): NodeJS.ProcessEnv {
  const env: Record<string, string | undefined> = {};
  for (const key of CHILD_ENV_ALLOWLIST) {
    if (source[key] !== undefined) env[key] = source[key];
  }
  takeProviderEnvironment(env);
  return env as NodeJS.ProcessEnv;
}

export type ChildEnvironmentBuilder = (
  overrides?: NodeJS.ProcessEnv
) => NodeJS.ProcessEnv;

export function fallbackChildEnvironment(
  overrides?: NodeJS.ProcessEnv
): NodeJS.ProcessEnv {
  return overrides ?? sanitizedChildEnvironment();
}

class DefaultCommandExecutor implements CommandExecutor {
  constructor(
    private readonly childEnvironment: ChildEnvironmentBuilder = fallbackChildEnvironment
  ) {}

  async run(
    file: string,
    args: string[],
    options: { timeoutMs?: number; input?: string; env?: NodeJS.ProcessEnv } = {}
  ): Promise<CommandResult> {
    const result = await execFileAsync(file, args, {
      timeout: options.timeoutMs ?? 15000,
      maxBuffer: 16 * 1024 * 1024,
      env: this.childEnvironment(options.env),
      ...(options.input !== undefined ? { input: options.input } : {}),
    });
    return {
      stdout: String(result.stdout ?? ""),
      stderr: String(result.stderr ?? ""),
    };
  }

  spawnDetached(
    file: string,
    args: string[],
    options: { env?: NodeJS.ProcessEnv } = {}
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(file, args, {
        detached: true,
        stdio: "ignore",
        env: this.childEnvironment(options.env),
      });
      child.once("error", () => reject(new Error(`Could not open ${path.basename(file)}.`)));
      child.once("spawn", () => {
        child.unref();
        resolve();
      });
    });
  }
}

export function createDefaultCommandExecutor(
  childEnvironment: ChildEnvironmentBuilder
): CommandExecutor {
  return new DefaultCommandExecutor(childEnvironment);
}

export const defaultExecutor: CommandExecutor = createDefaultCommandExecutor(
  fallbackChildEnvironment
);

export function hasOnPath(file: string): boolean {
  if (file.includes("/") || file.includes("\\")) {
    try {
      accessSync(file, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  }
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    if (!dir) continue;
    try {
      accessSync(path.join(dir, file), constants.X_OK);
      return true;
    } catch {
      // continue
    }
  }
  return false;
}

export function capabilityError(message: string, details: Record<string, unknown>): Error {
  const error = new Error(message) as Error & { controlCode?: string; details?: unknown };
  error.controlCode = "CAPABILITY_UNAVAILABLE";
  error.details = details;
  return error;
}

export function sessionRequiredError(details: Record<string, unknown>): Error {
  const error = new Error(
    "A live desktop session is required for OpenSky desktop operations"
  ) as Error & { controlCode?: string; details?: unknown };
  error.controlCode = "DESKTOP_SESSION_REQUIRED";
  error.details = details;
  return error;
}

export function boundedNumber(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.trunc(value)))
    : fallback;
}

export function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    const line = trimmed.split(/\r?\n/).find((entry) => entry.trim().startsWith("[") || entry.trim().startsWith("{"));
    if (!line) return undefined;
    try {
      return JSON.parse(line);
    } catch {
      return undefined;
    }
  }
}

export interface PlatformDriver {
  platform: string;
  capabilities: Set<string>;
  desktopSession(env: Record<string, string | undefined>): boolean;
  probe(
    env: Record<string, string | undefined>
  ): Promise<DesktopRunnerProbe>;
  listWindows(
    args: { app?: string; includeHidden?: boolean },
    context: DesktopRunnerContext
  ): Promise<DesktopWindow[]>;
  focusWindow(args: { windowId: string }, context: DesktopRunnerContext): Promise<unknown>;
  switchWindow(args: { windowId: string }, context: DesktopRunnerContext): Promise<unknown>;
  openWindow(args: { app: string; title?: string }, context: DesktopRunnerContext): Promise<unknown>;
  openApp(args: { app: string; args?: string[] }, context: DesktopRunnerContext): Promise<unknown>;
  observeScreen(
    args: { maxChars?: number },
    context: DesktopRunnerContext
  ): Promise<DesktopScreenObservation>;
  inputBatch(args: { actions: DesktopInputAction[] }, context: DesktopRunnerContext): Promise<unknown>;
  controlsMap?(args: { windowId?: string; named?: boolean }, context: DesktopRunnerContext): Promise<DesktopControlsSnapshot>;
  media?(args: DesktopMediaRequest, context: DesktopRunnerContext): Promise<DesktopMediaResult>;
  diagnostics?(
    args: { voice?: "off" | "local" | "remote"; restricted?: boolean },
    context: DesktopRunnerContext
  ): Promise<{ rows: DesktopDiagnosticRow[]; permissions?: Record<string, unknown> }>;
}

export async function captureAndOcr(
  executor: CommandExecutor,
  capture: (file: string) => Promise<void>,
  maxChars?: number
): Promise<DesktopScreenObservation> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "opensky-"));
  const file = path.join(dir, "capture.png");
  try {
    await capture(file);
    const hasOcr = hasOnPath("tesseract");
    if (!hasOcr) {
      throw capabilityError("Screen text capture requires a local OCR engine", {
        capability: "screen.observe",
        provider: "opensky",
      });
    }
    const result = await executor.run("tesseract", [file, "stdout", "--psm", "6"], {
      timeoutMs: 20000,
    });
    const limit = boundedNumber(maxChars, 1, 20000, 20000);
    const text = result.stdout.trim();
    return {
      text: text.length > limit ? text.slice(0, limit) : text,
      truncated: text.length > limit,
      untrusted: true,
      engine: "tesseract",
    };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export interface PreparedInputSteps {
  steps: OpenSkyStep[];
  note?: string;
}

export function prepareInputSteps(
  actions: DesktopInputAction[],
  platform: string
): PreparedInputSteps {
  const steps: OpenSkyStep[] = [];
  for (const action of actions) {
    const raw = action as unknown as Record<string, unknown>;
    const actionName = String(raw.action ?? raw.type ?? "");
    if (!actionName) throw new Error("Input action type is required");
    if (["label", "box", "line", "wait"].includes(actionName)) {
      steps.push({ ...(raw as object), action: actionName } as OpenSkyStep);
      continue;
    }
    if (["copy_region", "record", "click_control"].includes(actionName)) {
      throw new Error(`Use the dedicated desktop operation for ${actionName}`);
    }
    const normalized: Record<string, unknown> = {
      ...raw,
      action: actionName === "key" ? "press" : actionName,
    };
    if (normalized.dy === undefined && typeof raw.delta === "number") {
      normalized.dy = raw.delta;
    }
    steps.push(normalized as unknown as OpenSkyStep);
  }
  const { steps: validated, note } = upToNextLook(
    validateSteps(steps, { platform })
  );
  return { steps: validated, ...(note ? { note } : {}) };
}

const SAFE_LAUNCH_FLAGS = new Set([
  "--profile",
  "--new-window",
  "--incognito",
  "--start-maximized",
]);

export function escapeSendKeysText(text: string): string {
  return text.replace(/[+^%~()[\]{}]/g, (ch) => `{${ch}}`);
}

const SENDKEYS_NAMES: Readonly<Record<string, string>> = {
  enter: "{ENTER}",
  return: "{ENTER}",
  tab: "{TAB}",
  space: " ",
  escape: "{ESC}",
  esc: "{ESC}",
  delete: "{DEL}",
  backspace: "{BACKSPACE}",
  left: "{LEFT}",
  right: "{RIGHT}",
  up: "{UP}",
  down: "{DOWN}",
  home: "{HOME}",
  end: "{END}",
  pageup: "{PGUP}",
  pagedown: "{PGDN}",
};

export function sendKeysChord(chord: string): string {
  const parts = normalizeShortcut(chord).split("+");
  const key = parts.pop() ?? "";
  let prefix = "";
  for (const modifier of parts) {
    if (modifier === "primary" || modifier === "ctrl" || modifier === "meta") prefix += "^";
    else if (modifier === "alt") prefix += "%";
    else if (modifier === "shift") prefix += "+";
  }
  const token =
    SENDKEYS_NAMES[key] ??
    (key.length === 1 ? escapeSendKeysText(key) : `{${key.toUpperCase()}}`);
  return `${prefix}${token}`;
}

export function allowlistedLaunchArgs(app: string, args: unknown): string[] {
  if (!Array.isArray(args)) return [];
  if (app !== "chrome" && app !== "edge") return [];
  const result: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const entry = args[index];
    if (typeof entry !== "string" || entry.length > 2048) continue;
    if (
      [...entry].some((ch) => {
        const code = ch.charCodeAt(0);
        return code < 32 || code === 127;
      })
    ) {
      continue;
    }
    if (!SAFE_LAUNCH_FLAGS.has(entry)) continue;
    result.push(entry);
    if (entry === "--profile") {
      const value = args[index + 1];
      if (typeof value === "string" && /^[A-Za-z0-9._-]{1,64}$/.test(value)) {
        result.push(value);
        index += 1;
      }
    }
  }
  return result;
}

export function linuxSession(env: Record<string, string | undefined>): boolean {
  return Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
}
