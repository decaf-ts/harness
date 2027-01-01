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
  DesktopControlRecord,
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
  allowlistedLaunchArgs,
  boundedNumber,
  capabilityError,
  captureAndOcr,
  hasOnPath,
  linuxSession,
  parseJsonLoose,
  prepareInputSteps,
} from "./native-core.js";
const LINUX_PROGRAM_COMMANDS: Readonly<Record<string, string>> = {
  calendar: "gnome-calendar",
  mail: "thunderbird",
  calculator: "gnome-calculator",
  notes: "gedit",
  files: "xdg-open",
  browser: "xdg-open",
  settings: "gnome-control-center",
  music: "spotify",
  camera: "cheese",
  spotify: "spotify",
  chrome: "google-chrome",
  slack: "slack",
  discord: "discord",
  textedit: "gedit",
  notepad: "gedit",
};

class LinuxDesktopDriver implements PlatformDriver {
  readonly platform = "linux";
  readonly capabilities = new Set<string>();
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
    if (has("xdotool")) {
      this.capabilities.add("windows");
      this.capabilities.add("input");
    }
    if (has("xdg-open")) this.capabilities.add("open");
    if (has("import") || has("scrot") || has("gnome-screenshot")) {
      this.capabilities.add("screen.capture");
    }
    if (has("tesseract")) this.capabilities.add("screen.ocr");
    if (has("xclip")) this.capabilities.add("media.clipboard");
    if (has("ffmpeg")) this.capabilities.add("media.record");
    if (has("python3")) this.capabilities.add("controls.helper");
  }

  desktopSession(): boolean {
    return linuxSession(this.env);
  }

  async probe(env: Record<string, string | undefined>): Promise<DesktopRunnerProbe> {
    const session = this.desktopSession();
    const x11 = Boolean(env.DISPLAY);
    const available =
      this.capabilities.has("windows") && this.capabilities.has("input");
    return {
      available,
      desktopSession: session,
      localDevice: true,
      deployment: "local",
      capabilities: [...this.capabilities],
      backend: x11 ? "linux-x11" : "linux-wayland",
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

  private async xdo(args: string[], timeoutMs = 10000): Promise<string> {
    const result = await this.executor.run("xdotool", args, { timeoutMs });
    return result.stdout.trim();
  }

  async displayBounds(): Promise<{ x: number; y: number; width: number; height: number }> {
    const output = await this.xdo(["getdisplaygeometry"]);
    const [width, height] = output.split(/\s+/).map(Number);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      throw capabilityError("Could not read the display geometry", {
        capability: "display",
        provider: "opensky",
      });
    }
    return { x: 0, y: 0, width, height };
  }

  async listWindows(
    args: { app?: string; includeHidden?: boolean }
  ): Promise<DesktopWindow[]> {
    this.requireCapability("windows");
    const windows: DesktopWindow[] = [];
    let ids: string[];
    try {
      ids = (await this.xdo(["search", "--onlyvisible", "--name", ""], 8000))
        .split(/\s+/)
        .filter(Boolean);
    } catch {
      ids = [];
    }
    for (const id of ids.slice(0, 128)) {
      let title: string;
      try {
        title = await this.xdo(["getwindowname", id], 3000);
      } catch {
        continue;
      }
      let app: string | undefined;
      try {
        const pid = (await this.xdo(["getwindowpid", id], 3000)).trim();
        if (/^\d+$/.test(pid)) {
          try {
            app = (await fs.readFile(`/proc/${pid}/comm`, "utf8")).trim();
          } catch {
            app = undefined;
          }
        }
      } catch {
        app = undefined;
      }
      if (args.app && (!app || appName(app) !== appName(args.app))) continue;
      if (!title && !args.includeHidden) continue;
      windows.push({ id, title, ...(app ? { app } : {}) });
    }
    return windows;
  }

  async focusWindow(
    args: { windowId: string }
  ): Promise<unknown> {
    this.requireCapability("windows");
    await this.xdo(["windowactivate", "--sync", args.windowId], 8000);
    return { focused: true, windowId: args.windowId };
  }

  async switchWindow(
    args: { windowId: string }
  ): Promise<unknown> {
    this.requireCapability("windows");
    await this.xdo(["windowactivate", args.windowId]);
    await this.xdo(["windowraise", args.windowId]);
    return { switched: true, windowId: args.windowId };
  }

  async openWindow(
    args: { app: string; title?: string }
  ): Promise<unknown> {
    return this.openApp({ app: args.app });
  }

  async openApp(
    args: { app: string; args?: string[] }
  ): Promise<unknown> {
    this.requireCapability("open");
    const name = appName(args.app);
    if (!isAllowedApp(name, "linux")) {
      throw Object.assign(new Error("Unsupported app"), {
        controlCode: "VALIDATION",
        details: { app: args.app },
      });
    }
    if (isFolderName(name)) {
      const home = os.homedir();
      const folderNames: Record<DesktopFolderName, string> = {
        desktop: "Desktop",
        downloads: "Downloads",
        documents: "Documents",
        pictures: "Pictures",
        videos: "Videos",
      };
      const target = path.join(home, folderNames[name]);
      await this.executor.spawnDetached("xdg-open", [target]);
      return { opened: name, kind: "folder", target };
    }
    const command = LINUX_PROGRAM_COMMANDS[name];
    if (!command) {
      throw Object.assign(new Error("Unsupported app"), {
        controlCode: "VALIDATION",
        details: { app: args.app },
      });
    }
    const target = programLaunchTarget(name, "linux");
    if (name === "browser" && target && /^https?:/.test(target)) {
      await this.executor.spawnDetached("xdg-open", [target]);
    } else if (command === "xdg-open") {
      await this.executor.spawnDetached("xdg-open", [os.homedir()]);
    } else {
      if (!this.has(command)) {
        throw capabilityError(`Application "${command}" is not installed`, {
          capability: "app.open",
          app: name,
          provider: "opensky",
        });
      }
      const extra = allowlistedLaunchArgs(name, args.args);
      await this.executor.spawnDetached(command, extra);
    }
    return { opened: name, kind: "app" };
  }

  private async capture(file: string): Promise<void> {
    if (this.has("import")) {
      await this.executor.run("import", ["-window", "root", file], { timeoutMs: 15000 });
      return;
    }
    if (this.has("scrot")) {
      await this.executor.run("scrot", ["-o", file], { timeoutMs: 15000 });
      return;
    }
    if (this.has("gnome-screenshot")) {
      await this.executor.run("gnome-screenshot", ["-f", file], { timeoutMs: 15000 });
      return;
    }
    throw capabilityError("No screen capture tool is available", {
      capability: "screen.capture",
      provider: "opensky",
    });
  }

  async observeScreen(
    args: { maxChars?: number }
  ): Promise<DesktopScreenObservation> {
    this.requireCapability("screen.capture");
    return captureAndOcr(
      this.executor,
      async (file) => this.capture(file),
      args.maxChars
    );
  }

  private async click(x: number, y: number, button: "1" | "3", count = 1): Promise<void> {
    await this.xdo(["mousemove", "--sync", String(x), String(y)]);
    await this.xdo(["click", "--repeat", String(count), "--delay", "60", button]);
  }

  async inputBatch(
    args: { actions: DesktopInputAction[] }
  ): Promise<unknown> {
    this.requireCapability("input");
    const bounds = await this.displayBounds();
    const { steps: validated, note } = prepareInputSteps(args.actions, "linux");
    const marks: Array<Record<string, unknown>> = [];
    const results: Array<Record<string, unknown>> = [];
    for (const step of validated) {
      if (step.action === "label" || step.action === "box" || step.action === "line") {
        marks.push({
          action: step.action,
          x: step.x,
          y: step.y,
          ...(step.w != null ? { w: step.w } : {}),
          ...(step.h != null ? { h: step.h } : {}),
          ...(step.text != null ? { text: step.text } : {}),
        });
        results.push({ action: step.action, ok: true });
        continue;
      }
      if (step.action === "wait") {
        await new Promise((resolve) => setTimeout(resolve, 400));
        results.push({ action: "wait", ok: true });
        continue;
      }
      if (step.action === "open") {
        await this.openApp({ app: step.text as string });
        results.push({ action: "open", ok: true });
        continue;
      }
      const point =
        step.x != null && step.y != null
          ? gridPoint(bounds, { x: step.x, y: step.y })
          : undefined;
      if (step.action === "move" && point) {
        await this.xdo(["mousemove", "--sync", String(point.x), String(point.y)]);
      } else if (step.action === "click" && point) {
        await this.click(point.x, point.y, "1", 1);
      } else if (step.action === "double_click" && point) {
        await this.click(point.x, point.y, "1", 2);
      } else if (step.action === "right_click" && point) {
        await this.click(point.x, point.y, "3", 1);
      } else if (step.action === "scroll") {
        if (point) {
          await this.xdo(["mousemove", "--sync", String(point.x), String(point.y)]);
        }
        const clicks = Math.min(30, Math.max(1, Math.ceil(Math.abs(step.dy ?? 0) / 100)));
        const button = (step.dy ?? 0) >= 0 ? "5" : "4";
        await this.xdo(["click", "--repeat", String(clicks), "--delay", "30", button]);
      } else if (step.action === "press") {
        const chord = normalizeShortcut(step.text ?? "").replace(/\bprimary\b/g, "ctrl");
        await this.xdo(["key", "--clearmodifiers", chord]);
      } else if (step.action === "type") {
        await this.xdo(["type", "--clearmodifiers", "--delay", "12", "--", step.text ?? ""], 30000);
      } else {
        throw new Error(`Unsupported input action ${step.action}`);
      }
      results.push({ action: step.action, ok: true });
    }
    return {
      sent: true,
      results,
      executed: validated.length,
      truncated: validated.length !== args.actions.length,
      ...(note ? { note } : {}),
      ...(marks.length ? { marks } : {}),
    };
  }

  private controlsScript(): string {
    return [
      "import json,sys",
      "try:",
      " import pyatspi",
      "except Exception as e:",
      " print(json.dumps({'unsupported': str(e)})); sys.exit(2)",
      "title=(sys.argv[1] if len(sys.argv)>1 else '').strip()",
      "desktop=pyatspi.Registry.getDesktop(0)",
      "roles={'push button':'button','link':'link','page tab':'tab','radio button':'radio','check box':'checkbox','menu item':'menuitem','toggle button':'switch','list item':'listitem','button':'button','text':'label'}",
      "out=[]",
      "def walk(node, depth=0):",
      " if depth>8 or len(out)>=512: return",
      " try:",
      "  role=node.getRoleName(); name=node.name or ''; comp=node.queryComponent(); ext=comp.getExtents(pyatspi.DESKTOP_COORDS)",
      "  states=node.getState()",
      "  state=None",
      "  if role in ('page tab','radio button','menu item'): state=states.contains(pyatspi.STATE_SELECTED) or states.contains(pyatspi.STATE_EXPANDED)",
      "  if role in ('check box','toggle button','switch'): state=states.contains(pyatspi.STATE_CHECKED)",
      "  mapped=roles.get(role)",
      "  if mapped and name and ext.width>0 and ext.height>0: out.append({'id':str(node.getIndexInParent())+'-'+str(len(out)),'role':mapped,'name':name,'x':ext.x,'y':ext.y,'width':ext.width,'height':ext.height,'state':state})",
      "  for i in range(min(node.childCount,64)): walk(node.getChildAtIndex(i), depth+1)",
      " except Exception: pass",
      "for a in range(min(desktop.childCount,64)):",
      " app=desktop.getChildAtIndex(a)",
      " for w in range(min(app.childCount,32)):",
      "  win=app.getChildAtIndex(w)",
      "  if title and title.lower() not in (win.name or '').lower(): continue",
      "  walk(win)",
      "  if out: break",
      " if out: break",
      "print(json.dumps({'controls':out[:512],'truncated':len(out)>=512}))",
    ].join("\n");
  }

  async controlsMap(
    args: { windowId?: string; named?: boolean }
  ): Promise<DesktopControlsSnapshot> {
    this.requireCapability("controls.helper");
    let title = args.windowId;
    if (title) {
      try {
        title = await this.xdo(["getwindowname", title], 3000);
      } catch {
        title = args.windowId;
      }
    }
    const result = await this.executor.run(
      "python3",
      ["-c", this.controlsScript(), title ?? ""],
      { timeoutMs: 12000 }
    );
    const parsed = parseJsonLoose(result.stdout) as
      | { controls?: DesktopControlRecord[]; truncated?: boolean; unsupported?: string }
      | undefined;
    if (!parsed || parsed.unsupported !== undefined) {
      throw capabilityError("Accessibility control map is unavailable", {
        capability: "controls.map",
        provider: "opensky",
      });
    }
    const bounds = await this.displayBounds();
    const window = title || "active";
    return {
      window,
      controls: parsed.controls ?? [],
      truncated: parsed.truncated === true,
      frame: bounds,
    };
  }

  async media(
    args: DesktopMediaRequest
  ): Promise<DesktopMediaResult> {
    const bounds = await this.displayBounds();
    const x = boundedNumber(args.x, 0, 1000, 0);
    const y = boundedNumber(args.y, 0, 1000, 0);
    const w = boundedNumber(args.w, 1, 1000, 1000);
    const h = boundedNumber(args.h, 1, 1000, 1000);
    const px = Math.floor((x * bounds.width) / 1000);
    const py = Math.floor((y * bounds.height) / 1000);
    const pw = Math.max(1, Math.floor((w * bounds.width) / 1000));
    const ph = Math.max(1, Math.floor((h * bounds.height) / 1000));
    if (args.action === "copy_region") {
      this.requireCapability("media.clipboard");
      if (!this.has("import")) {
        throw capabilityError("Screen region copy needs ImageMagick import", {
          capability: "media.clipboard",
          provider: "opensky",
        });
      }
      const file = path.join(os.tmpdir(), `opensky-copy-${randomHex(4)}.png`);
      try {
        await this.executor.run(
          "import",
          ["-window", "root", "-crop", `${pw}x${ph}+${px}+${py}`, file],
          { timeoutMs: 15000 }
        );
        await this.executor.run("xclip", ["-selection", "clipboard", "-t", "image/png", "-i", file]);
        return { action: "copy_region", ok: true, x, y, w, h };
      } finally {
        await fs.unlink(file).catch(() => undefined);
      }
    }
    this.requireCapability("media.record");
    const seconds = boundedNumber(args.seconds, 1, 15, 3);
    const dir = path.join(os.homedir(), "Videos");
    const file = path.join(dir, `opensky-${Date.now()}.mp4`);
    await fs.mkdir(dir, { recursive: true }).catch(() => undefined);
    await this.executor.run(
      "ffmpeg",
      [
        "-y",
        "-f",
        "x11grab",
        "-framerate",
        "15",
        "-video_size",
        `${pw}x${ph}`,
        "-i",
        `${this.env.DISPLAY ?? ":0"}+${px},${py}`,
        "-t",
        String(seconds),
        "-an",
        file,
      ],
      { timeoutMs: (seconds + 5) * 1000 }
    );
    return { action: "record", ok: true, file, seconds };
  }

  async diagnostics(
    args: { voice?: "off" | "local" | "remote"; restricted?: boolean }
  ): Promise<{ rows: DesktopDiagnosticRow[]; permissions?: Record<string, unknown> }> {
    const permissions = permissionPolicy({
      platform: "linux",
      env: this.env,
      hasCommand: this.has,
    });
    const rows = await computerCheck({
      platform: "linux",
      permissions,
      restricted: args.restricted === true,
      display: async () => {
        if (!this.capabilities.has("windows")) return undefined;
        const bounds = await this.displayBounds();
        return { bounds, scaleFactor: 1 };
      },
      focus: async () => {
        if (!this.capabilities.has("windows")) return undefined;
        return (await this.xdo(["getactivewindow"], 3000)) || undefined;
      },
      pointer: async () => {
        if (!this.capabilities.has("windows")) return undefined;
        const output = await this.xdo(["getmouselocation", "--shell"], 3000);
        const x = Number(/X=(-?\d+)/.exec(output)?.[1]);
        const y = Number(/Y=(-?\d+)/.exec(output)?.[1]);
        return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
      },
      voice: args.voice ?? "local",
      names: this.capabilities.has("controls.helper"),
    });
    return { rows, permissions: { ...permissions } };
  }
}


export function createLinuxDesktopDriver(
  executor: CommandExecutor,
  env: Record<string, string | undefined>,
  has: (file: string) => boolean = hasOnPath
): PlatformDriver {
  return new LinuxDesktopDriver(executor, env, has);
}
