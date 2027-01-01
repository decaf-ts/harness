import { randomHex } from "../shared/random.js";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  appName,
  isAllowedApp,
  isFolderName,
  programLaunchTarget,
  type DesktopFolderName,
} from "../shared/allowlists.js";
import { gridPoint, normalizeShortcut } from "../shared/actions.js";
import {
  computerCheck,
  permissionPolicy,
} from "../shared/diagnostics.js";
import type {
  DesktopControlsSnapshot,
  DesktopDiagnosticRow,
  DesktopInputAction,
  DesktopMediaRequest,
  DesktopMediaResult,
  DesktopRunnerProbe,
  DesktopScreenObservation,
  DesktopWindow,
} from "../shared/contracts.js";
import {
  type CommandExecutor,
  type PlatformDriver,
  boundedNumber,
  capabilityError,
  captureAndOcr,
  hasOnPath,
  prepareInputSteps,
} from "./native-core.js";

const MAC_KEY_CODES: Readonly<Record<string, number>> = {
  enter: 36,
  tab: 48,
  space: 49,
  escape: 53,
  delete: 51,
  backspace: 51,
  left: 123,
  right: 124,
  down: 125,
  up: 126,
  home: 115,
  end: 119,
  pageup: 116,
  pagedown: 121,
};

class MacDesktopDriver implements PlatformDriver {
  readonly platform = "darwin";
  readonly capabilities = new Set<string>(["screen.capture"]);
  private readonly executor: CommandExecutor;
  private readonly env: Record<string, string | undefined>;
  private readonly has: (file: string) => boolean;

  constructor(
    executor: CommandExecutor,
    env: Record<string, string | undefined>,
    has: (file: string) => boolean = hasOnPath
  ) {
    this.executor = executor;
    this.env = env;
    this.has = has;
    if (has("osascript")) {
      this.capabilities.add("windows");
      this.capabilities.add("open");
      this.capabilities.add("input");
      this.capabilities.add("controls.helper");
    }
    if (has("screencapture")) this.capabilities.add("screen.capture");
    if (has("tesseract")) this.capabilities.add("screen.ocr");
    if (has("pbcopy")) this.capabilities.add("media.clipboard");
    if (has("screencapture")) this.capabilities.add("media.record");
  }

  desktopSession(): boolean {
    return true;
  }

  async probe(): Promise<DesktopRunnerProbe> {
    const available = this.capabilities.has("windows") && this.capabilities.has("input");
    return {
      available,
      desktopSession: this.desktopSession(),
      localDevice: true,
      deployment: "local",
      capabilities: [...this.capabilities],
      backend: "macos",
    } as DesktopRunnerProbe;
  }

  private requireCapability(capability: string): void {
    if (!this.capabilities.has(capability)) {
      throw capabilityError(`Desktop capability "${capability}" is unavailable`, {
        capability,
        provider: "opensky",
      });
    }
  }

  private async osa(script: string, timeoutMs = 12000): Promise<string> {
    const result = await this.executor.run("osascript", ["-e", script], { timeoutMs });
    return result.stdout.trim();
  }

  async listWindows(args: { app?: string; includeHidden?: boolean }): Promise<DesktopWindow[]> {
    this.requireCapability("windows");
    const output = await this.osa(
      'tell application "System Events" to get {name, unix id} of every process whose background only is false'
    );
    const parts = output.split(/,\s*/);
    const windows: DesktopWindow[] = [];
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const name = parts[i];
      const pid = parts[i + 1];
      if (args.app && appName(name ?? "") !== appName(args.app)) continue;
      windows.push({ id: `pid:${pid}`, app: name, title: name });
      if (windows.length >= 128) break;
    }
    return windows;
  }

  async focusWindow(args: { windowId: string }): Promise<unknown> {
    this.requireCapability("windows");
    const app = await this.appForWindow(args.windowId);
    await this.osa(`tell application "System Events" to set frontmost of (first process whose unix id is ${Number(app)}) to true`);
    return { focused: true, windowId: args.windowId };
  }

  async switchWindow(args: { windowId: string }): Promise<unknown> {
    return this.focusWindow(args);
  }

  private async appForWindow(windowId: string): Promise<string> {
    const match = /^pid:(\d+)$/.exec(windowId);
    if (!match) throw new Error("Unknown window id");
    return match[1];
  }

  async openWindow(args: { app: string; title?: string }): Promise<unknown> {
    return this.openApp({ app: args.app });
  }

  async openApp(args: { app: string; args?: string[] }): Promise<unknown> {
    this.requireCapability("open");
    const name = appName(args.app);
    if (!isAllowedApp(name, "darwin")) {
      throw Object.assign(new Error("Unsupported app"), { controlCode: "VALIDATION", details: { app: args.app } });
    }
    if (isFolderName(name)) {
      const folderNames: Record<DesktopFolderName, string> = {
        desktop: "Desktop",
        downloads: "Downloads",
        documents: "Documents",
        pictures: "Pictures",
        videos: "Movies",
      };
      const target = path.join(os.homedir(), folderNames[name]);
      await this.executor.run("/usr/bin/open", [target]);
      return { opened: name, kind: "folder", target };
    }
    const target = programLaunchTarget(name, "darwin");
    if (!target) throw new Error("Unsupported app");
    await this.executor.run("/usr/bin/open", ["-a", target]);
    return { opened: name, kind: "app" };
  }

  async observeScreen(args: { maxChars?: number }): Promise<DesktopScreenObservation> {
    this.requireCapability("screen.capture");
    return captureAndOcr(
      this.executor,
      async (file) => {
        await this.executor.run("screencapture", ["-x", file], { timeoutMs: 15000 });
      },
      args.maxChars
    );
  }

  private async modifierClause(chord: string): Promise<{ keys: string[]; key: string }> {
    const parts = normalizeShortcut(chord).split("+");
    const modifiers = parts.slice(0, -1);
    const last = parts[parts.length - 1];
    const clause: string[] = [];
    for (const modifier of modifiers) {
      if (modifier === "primary" || modifier === "meta") clause.push("command down");
      else if (modifier === "ctrl") clause.push("control down");
      else if (modifier === "alt") clause.push("option down");
      else if (modifier === "shift") clause.push("shift down");
    }
    return { keys: clause, key: last };
  }

  private async displayBounds(): Promise<{
    x: number;
    y: number;
    width: number;
    height: number;
  }> {
    try {
      const display = await this.executor.run("osascript", [
        "-e",
        'tell application "Finder" to get bounds of window of desktop',
      ]);
      const [dx, dy, dw, dh] = display.stdout.trim().split(/,\s*/).map(Number);
      if (
        [dx, dy, dw, dh].every((value) => Number.isFinite(value)) &&
        dw > 0 &&
        dh > 0
      ) {
        return { x: dx, y: dy, width: dw, height: dh };
      }
    } catch {
      // fall through to defaults
    }
    return { x: 0, y: 0, width: 1440, height: 900 };
  }

  async inputBatch(args: { actions: DesktopInputAction[] }): Promise<unknown> {
    this.requireCapability("input");
    const bounds = await this.displayBounds();
    const { steps: validated, note } = prepareInputSteps(args.actions, "darwin");
    const results: Array<Record<string, unknown>> = [];
    const marks: Array<Record<string, unknown>> = [];
    for (const step of validated) {
      const actionName = step.action;
      if (["label", "box", "line"].includes(actionName)) {
        marks.push({
          action: actionName,
          x: step.x,
          y: step.y,
          ...(step.w != null ? { w: step.w } : {}),
          ...(step.h != null ? { h: step.h } : {}),
          ...(step.text != null ? { text: step.text } : {}),
        });
        results.push({ action: actionName, ok: true });
        continue;
      }
      if (actionName === "wait") {
        await new Promise((resolve) => setTimeout(resolve, 400));
        results.push({ action: actionName, ok: true });
        continue;
      }
      if (actionName === "open") {
        await this.openApp({ app: step.text as string });
        results.push({ action: actionName, ok: true });
        continue;
      }
      const x = typeof step.x === "number" ? step.x : 0;
      const y = typeof step.y === "number" ? step.y : 0;
      const point = gridPoint(bounds, { x, y });
      if (actionName === "type") {
        const text = JSON.stringify(String(step.text ?? ""));
        await this.osa(`tell application "System Events" to keystroke ${text}`);
      } else if (actionName === "press") {
        const { keys, key } = await this.modifierClause(String(step.text ?? ""));
        const withModifiers = keys.length ? ` using {${keys.join(", ")}}` : "";
        if (MAC_KEY_CODES[key] !== undefined) {
          await this.osa(`tell application "System Events" to key code ${MAC_KEY_CODES[key]}${withModifiers}`);
        } else {
          await this.osa(`tell application "System Events" to keystroke ${JSON.stringify(key)}${withModifiers}`);
        }
      } else if (["click", "double_click", "right_click", "move"].includes(actionName)) {
        const click = actionName.includes("click")
          ? `click at {${point.x}, ${point.y}}${actionName === "right_click" ? " using {control down}" : ""}`
          : `set mouse location to {${point.x}, ${point.y}}`;
        await this.osa(`tell application "System Events" to ${click}`);
      } else if (actionName === "scroll") {
        const dy = Number(step.dy ?? 0);
        await this.osa(`tell application "System Events" to key code ${dy >= 0 ? 125 : 126}`);
      } else {
        throw new Error(`Unsupported input action ${actionName}`);
      }
      results.push({ action: actionName, ok: true });
    }
    return {
      sent: true,
      results,
      executed: results.length,
      truncated: validated.length !== args.actions.length,
      ...(note ? { note } : {}),
      ...(marks.length ? { marks } : {}),
    };
  }

  async controlsMap(): Promise<DesktopControlsSnapshot> {
    this.requireCapability("controls.helper");
    const script = [
      'tell application "System Events"',
      "set out to {}",
      "repeat with p in (every process whose background only is false and frontmost is true)",
      'repeat with w in windows of p',
      "set end of out to (name of w as text)",
      "end repeat",
      "end repeat",
      "return out",
      "end tell",
    ].join("\n");
    await this.osa(script);
    throw capabilityError("Full accessibility control map is unavailable on this macOS helper", {
      capability: "controls.map",
      provider: "opensky",
    });
  }

  async media(args: DesktopMediaRequest): Promise<DesktopMediaResult> {
    if (args.action === "copy_region") {
      this.requireCapability("media.clipboard");
      const bounds = await this.displayBounds();
      const x = boundedNumber(args.x, 0, 1000, 0);
      const y = boundedNumber(args.y, 0, 1000, 0);
      const w = boundedNumber(args.w, 1, 1000, 1000);
      const h = boundedNumber(args.h, 1, 1000, 1000);
      const px = Math.floor(bounds.x + (x * bounds.width) / 1000);
      const py = Math.floor(bounds.y + (y * bounds.height) / 1000);
      const pw = Math.max(1, Math.floor((w * bounds.width) / 1000));
      const ph = Math.max(1, Math.floor((h * bounds.height) / 1000));
      const file = path.join(os.tmpdir(), `opensky-copy-${randomHex(4)}.png`);
      try {
        await this.executor.run("screencapture", ["-x", "-R", `${px},${py},${pw},${ph}`, file]);
        await this.executor.run("osascript", ["-e", `set the clipboard to (read (POSIX file "${file}") as «class PNGf»)`]);
        return { action: "copy_region", ok: true, x, y, w, h };
      } finally {
        await fs.unlink(file).catch(() => undefined);
      }
    }
    this.requireCapability("media.record");
    const seconds = boundedNumber(args.seconds, 1, 15, 3);
    const dir = path.join(os.homedir(), "Movies");
    const file = path.join(dir, `opensky-${Date.now()}.mov`);
    await fs.mkdir(dir, { recursive: true }).catch(() => undefined);
    await this.executor.run("screencapture", ["-v", "-V", String(seconds), "-x", file], {
      timeoutMs: (seconds + 4) * 1000,
    });
    return { action: "record", ok: true, file, seconds };
  }

  async diagnostics(args: { voice?: "off" | "local" | "remote"; restricted?: boolean }): Promise<{ rows: DesktopDiagnosticRow[]; permissions?: Record<string, unknown> }> {
    const permissions = permissionPolicy({ platform: "darwin" });
    const rows = await computerCheck({
      platform: "darwin",
      permissions,
      restricted: args.restricted === true,
      voice: args.voice ?? "local",
      names: false,
    });
    return { rows, permissions: { ...permissions } };
  }
}


export function createMacDesktopDriver(
  executor: CommandExecutor,
  env: Record<string, string | undefined>,
  has: (file: string) => boolean = hasOnPath
): PlatformDriver {
  return new MacDesktopDriver(executor, env, has);
}
