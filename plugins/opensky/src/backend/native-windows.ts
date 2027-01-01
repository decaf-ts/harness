import { randomHex } from "../shared/random.js";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  appName,
  isAllowedApp,
  isFolderName,
  type DesktopFolderName,
} from "../shared/allowlists.js";
import {
  computerCheck,
  permissionPolicy,
} from "../shared/diagnostics.js";
import type {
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
  escapeSendKeysText,
  hasOnPath,
  parseJsonLoose,
  prepareInputSteps,
  sendKeysChord,
} from "./native-core.js";

class WindowsDesktopDriver implements PlatformDriver {
  readonly platform = "win32";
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
    if (has("powershell")) {
      this.capabilities.add("windows");
      this.capabilities.add("open");
      this.capabilities.add("input");
      this.capabilities.add("screen.capture");
      this.capabilities.add("media.clipboard");
    }
    if (has("tesseract")) this.capabilities.add("screen.ocr");
  }

  desktopSession(): boolean {
    return true;
  }

  async probe(): Promise<DesktopRunnerProbe> {
    return {
      available: this.capabilities.has("windows") && this.capabilities.has("input"),
      desktopSession: this.desktopSession(),
      localDevice: true,
      deployment: "local",
      capabilities: [...this.capabilities],
      backend: "windows",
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

  private async ps(script: string, timeoutMs = 15000): Promise<string> {
    const result = await this.executor.run(
      "powershell",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { timeoutMs }
    );
    return result.stdout.trim();
  }

  async listWindows(args: { app?: string; includeHidden?: boolean }): Promise<DesktopWindow[]> {
    this.requireCapability("windows");
    const output = await this.ps(
      "Get-Process | Where-Object { $_.MainWindowTitle -ne '' } | Select-Object Id,ProcessName,MainWindowTitle | ConvertTo-Json -Compress"
    );
    const parsed = parseJsonLoose(output);
    const rows = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
    const windows: DesktopWindow[] = [];
    for (const row of rows as Array<{ Id: number; ProcessName: string; MainWindowTitle: string }>) {
      const app = row.ProcessName;
      if (args.app && appName(app) !== appName(args.app)) continue;
      windows.push({ id: String(row.Id), title: row.MainWindowTitle, app });
      if (windows.length >= 128) break;
    }
    return windows;
  }

  async focusWindow(args: { windowId: string }): Promise<unknown> {
    this.requireCapability("windows");
    const pid = Number(args.windowId);
    if (!Number.isInteger(pid) || pid <= 0) throw new Error("Unknown window id");
    await this.ps(`(New-Object -ComObject WScript.Shell).AppActivate(${pid}) | Out-Null`);
    return { focused: true, windowId: args.windowId };
  }

  async switchWindow(args: { windowId: string }): Promise<unknown> {
    return this.focusWindow(args);
  }

  async openWindow(args: { app: string; title?: string }): Promise<unknown> {
    return this.openApp({ app: args.app });
  }

  async openApp(args: { app: string; args?: string[] }): Promise<unknown> {
    this.requireCapability("open");
    const name = appName(args.app);
    if (!isAllowedApp(name, "win32")) {
      throw Object.assign(new Error("Unsupported app"), { controlCode: "VALIDATION", details: { app: args.app } });
    }
    if (isFolderName(name)) {
      const folderNames: Record<DesktopFolderName, string> = {
        desktop: "Desktop",
        downloads: "Downloads",
        documents: "Documents",
        pictures: "Pictures",
        videos: "Videos",
      };
      const target = path.join(os.homedir(), folderNames[name]);
      await this.executor.spawnDetached("explorer.exe", [target]);
      return { opened: name, kind: "folder", target };
    }
    const executables: Record<string, string> = {
      calendar: "outlookcal:",
      mail: "mailto:",
      calculator: "calc.exe",
      notes: "notepad.exe",
      files: "explorer.exe",
      browser: "https://www.google.com",
      settings: "ms-settings:",
      music: "spotify:",
      camera: "microsoft.windows.camera:",
      spotify: "spotify:",
      chrome: "chrome.exe",
      slack: "slack:",
      discord: "discord:",
      textedit: "notepad.exe",
      notepad: "notepad.exe",
      edge: "msedge.exe",
      word: "winword.exe",
      excel: "excel.exe",
      vscode: "code.exe",
    };
    const target = executables[name];
    if (!target) throw new Error("Unsupported app");
    if (target.includes(":")) {
      await this.executor.spawnDetached("explorer.exe", [target]);
    } else {
      await this.executor.spawnDetached("explorer.exe", [target]);
    }
    return { opened: name, kind: "app" };
  }

  private screenshotScript(
    file: string,
    region?: { x: number; y: number; w: number; h: number }
  ): string {
    const escaped = file.replace(/'/g, "''");
    if (!region) {
      return [
        "Add-Type -AssemblyName System.Windows.Forms",
        "Add-Type -AssemblyName System.Drawing",
        "$bounds=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds",
        "$bmp=New-Object System.Drawing.Bitmap $bounds.Width,$bounds.Height",
        "$g=[System.Drawing.Graphics]::FromImage($bmp)",
        "$g.CopyFromScreen($bounds.Location,[System.Drawing.Point]::Empty,$bounds.Size)",
        `$bmp.Save('${escaped}',[System.Drawing.Imaging.ImageFormat]::Png)`,
        "$g.Dispose();$bmp.Dispose()",
      ].join("; ");
    }
    return [
      "Add-Type -AssemblyName System.Windows.Forms",
      "Add-Type -AssemblyName System.Drawing",
      "$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds",
      `$x=$b.X+[int][math]::Floor($b.Width*${region.x}/1000)`,
      `$y=$b.Y+[int][math]::Floor($b.Height*${region.y}/1000)`,
      `$w=[math]::Max(1,[int][math]::Floor($b.Width*${region.w}/1000))`,
      `$h=[math]::Max(1,[int][math]::Floor($b.Height*${region.h}/1000))`,
      "$bmp=New-Object System.Drawing.Bitmap $w,$h",
      "$g=[System.Drawing.Graphics]::FromImage($bmp)",
      "$g.CopyFromScreen($x,$y,0,0,(New-Object System.Drawing.Size $w,$h))",
      `$bmp.Save('${escaped}',[System.Drawing.Imaging.ImageFormat]::Png)`,
      "$g.Dispose();$bmp.Dispose()",
    ].join("; ");
  }

  async observeScreen(args: { maxChars?: number }): Promise<DesktopScreenObservation> {
    this.requireCapability("screen.capture");
    return captureAndOcr(
      this.executor,
      async (file) => {
        await this.ps(this.screenshotScript(file));
      },
      args.maxChars
    );
  }

  async inputBatch(args: { actions: DesktopInputAction[] }): Promise<unknown> {
    this.requireCapability("input");
    const { steps: validated, note } = prepareInputSteps(args.actions, "win32");
    const results: Array<Record<string, unknown>> = [];
    const marks: Array<Record<string, unknown>> = [];
    for (const step of validated) {
      const actionName = step.action;
      if (actionName === "wait") {
        await new Promise((resolve) => setTimeout(resolve, 400));
      } else if (actionName === "type") {
        const text = escapeSendKeysText(String(step.text ?? "")).replace(/'/g, "''");
        await this.ps(`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${text}')`);
      } else if (actionName === "press") {
        const chord = sendKeysChord(String(step.text ?? "")).replace(/'/g, "''");
        await this.ps(`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${chord}')`);
      } else if (["click", "double_click", "right_click", "move", "scroll"].includes(actionName)) {
        const x = Math.round(Number(step.x ?? 0) * 19.2);
        const y = Math.round(Number(step.y ?? 0) * 10.8);
        const flags = actionName === "right_click" ? "0x0008, 0x0010" : "0x0002, 0x0004";
        const count = actionName === "double_click" ? 2 : 1;
        if (actionName === "scroll") {
          const dy = Math.round(Number(step.dy ?? 0) / 120);
          await this.ps(
            "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class M { [DllImport(\"user32.dll\")] public static extern void mouse_event(uint f,uint x,uint y,int d,UIntPtr e); }'; [M]::mouse_event(0x0800,0,0," +
              (dy >= 0 ? 120 : -120) +
              ", [UIntPtr]::Zero)"
          );
        } else {
          const script = [
            "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class M { [DllImport(\"user32.dll\")] public static extern bool SetCursorPos(int x,int y); [DllImport(\"user32.dll\")] public static extern void mouse_event(uint f,uint x,uint y,int d,UIntPtr e); }'",
            `[M]::SetCursorPos(${x},${y}) | Out-Null`,
            ...(actionName === "move"
              ? []
              : Array.from({ length: count }, () => `[M]::mouse_event(${flags.split(",")[0].trim()},0,0,0,[UIntPtr]::Zero); [M]::mouse_event(${flags.split(",")[1].trim()},0,0,0,[UIntPtr]::Zero)`)),
          ].join("; ");
          await this.ps(script);
        }
      } else if (["label", "box", "line"].includes(actionName)) {
        marks.push({
          action: actionName,
          x: step.x,
          y: step.y,
          ...(step.w != null ? { w: step.w } : {}),
          ...(step.h != null ? { h: step.h } : {}),
          ...(step.text != null ? { text: step.text } : {}),
        });
      } else if (actionName === "open") {
        await this.openApp({ app: step.text as string });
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

  async media(args: DesktopMediaRequest): Promise<DesktopMediaResult> {
    if (args.action === "copy_region") {
      this.requireCapability("media.clipboard");
      const x = boundedNumber(args.x, 0, 1000, 0);
      const y = boundedNumber(args.y, 0, 1000, 0);
      const w = boundedNumber(args.w, 1, 1000, 1000);
      const h = boundedNumber(args.h, 1, 1000, 1000);
      const file = path.join(os.tmpdir(), `opensky-copy-${randomHex(4)}.png`);
      try {
        await this.ps(this.screenshotScript(file, { x, y, w, h }));
        await this.ps(`Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; $img=[System.Drawing.Image]::FromFile('${file.replace(/'/g, "''")}'); [System.Windows.Forms.Clipboard]::SetImage($img)`);
        return { action: "copy_region", ok: true, x, y, w, h };
      } finally {
        await fs.unlink(file).catch(() => undefined);
      }
    }
    throw capabilityError("Desktop recording is unavailable on this Windows helper", {
      capability: "media.record",
      provider: "opensky",
    });
  }

  async diagnostics(args: { voice?: "off" | "local" | "remote"; restricted?: boolean }): Promise<{ rows: DesktopDiagnosticRow[]; permissions?: Record<string, unknown> }> {
    const permissions = permissionPolicy({ platform: "win32" });
    const rows = await computerCheck({
      platform: "win32",
      permissions,
      restricted: args.restricted === true,
      voice: args.voice ?? "local",
      names: false,
    });
    return { rows, permissions: { ...permissions } };
  }
}

export function createWindowsDesktopDriver(
  executor: CommandExecutor,
  env: Record<string, string | undefined>,
  has: (file: string) => boolean = hasOnPath
): PlatformDriver {
  return new WindowsDesktopDriver(executor, env, has);
}
