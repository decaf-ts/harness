import "reflect-metadata";
import { existsSync, statSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  PlatformDesktopRunner,
  buildControlHints,
  createPlatformDesktopRunner,
  resolveForOsDesktopBridge,
  type CommandExecutor,
  type CommandResult,
} from "../../src/backend/native.js";
import { UnavailableDesktopRunner } from "../../src/backend/runner.js";
import { providerDescriptors } from "../../src/shared/providers.js";
import { captureRejection } from "./support.js";

type RunHandler = (
  file: string,
  args: string[],
  options?: { timeoutMs?: number; input?: string; env?: NodeJS.ProcessEnv }
) => Promise<CommandResult> | CommandResult;

function fakeExecutor(handler: RunHandler = () => ({ stdout: "", stderr: "" })) {
  const calls: Array<{ file: string; args: string[]; options?: any }> = [];
  const run = vi.fn(async (file: string, args: string[], options?: any) => {
    calls.push({ file, args, options });
    return handler(file, args, options);
  });
  const spawnDetached = vi.fn(async () => undefined);
  const executor: CommandExecutor = { run, spawnDetached };
  return { executor, run, spawnDetached, calls };
}

async function withPath(
  binaries: string[],
  action: () => Promise<void> | void
): Promise<void> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "opensky-bin-"));
  const previous = process.env.PATH;
  try {
    for (const name of binaries) {
      await writeFile(path.join(dir, name), "#!/bin/sh\nexit 0\n", {
        mode: 0o755,
      });
    }
    process.env.PATH = dir;
    await action();
  } finally {
    process.env.PATH = previous;
    await rm(dir, { recursive: true, force: true });
  }
}

function xdotoolHandler(
  overrides: Record<string, (args: string[]) => string> = {}
): RunHandler {
  return (file, args) => {
    if (file !== "xdotool") return { stdout: "", stderr: "" };
    const key = args[0] ?? "";
    const over = overrides[key];
    return { stdout: over ? over(args) : "", stderr: "" };
  };
}

const CONTEXT = { principal: "tester" };

describe("UnavailableDesktopRunner extended fail-closed ops", () => {
  it("fails every extended operation with CAPABILITY_UNAVAILABLE", async () => {
    const runner = new UnavailableDesktopRunner();
    const calls: Array<[string, () => Promise<unknown>]> = [
      ["desktop.controls.map", () => runner.controlsMap()],
      ["desktop.media.copy_region", () => runner.media({ action: "copy_region" })],
      ["desktop.media.record", () => runner.media({ action: "record" })],
      ["desktop.voice.transcribe", () => runner.transcribe()],
      ["desktop.diagnostics.check", () => runner.diagnostics()],
      ["desktop.providers.describe", () => runner.providers()],
    ];
    for (const [op, call] of calls) {
      const failure = await captureRejection(call);
      expect(failure.controlCode, op).toBe("CAPABILITY_UNAVAILABLE");
      expect(failure.details, op).toMatchObject({
        provider: "opensky",
        op,
      });
    }
  });
});

describe("PlatformDesktopRunner platform and capability probes", () => {
  it("fails closed on an unsupported platform", async () => {
    const fake = fakeExecutor();
    const runner = new PlatformDesktopRunner({
      platform: "aix",
      environment: {},
      executor: fake.executor,
    });
    await expect(runner.probe()).resolves.toEqual({
      available: false,
      desktopSession: false,
      localDevice: false,
      deployment: "unavailable",
    });
    const listFailure = await captureRejection(() =>
      runner.listWindows({}, CONTEXT)
    );
    expect(listFailure.controlCode).toBe("CAPABILITY_UNAVAILABLE");
    expect(listFailure.message).toMatch(/unavailable on this platform/);
    const mediaFailure = await captureRejection(() =>
      runner.media({ action: "copy_region" }, CONTEXT)
    );
    expect(mediaFailure.controlCode).toBe("CAPABILITY_UNAVAILABLE");
    const transcribeFailure = await captureRejection(() =>
      runner.transcribe({ audioBase64: "aGVsbG8=" }, CONTEXT)
    );
    expect(transcribeFailure.controlCode).toBe("CAPABILITY_UNAVAILABLE");
    expect(transcribeFailure.message).toMatch(/Local transcription engine is unavailable/);
    await expect(runner.providers(CONTEXT)).resolves.toEqual(providerDescriptors());
  });

  it("reports available but sessionless on a headless host with xdotool", async () => {
    await withPath(["xdotool"], async () => {
      const fake = fakeExecutor();
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: {},
        executor: fake.executor,
      });
      await expect(runner.probe()).resolves.toMatchObject({
        available: true,
        desktopSession: false,
        localDevice: true,
        deployment: "local",
        capabilities: ["windows", "input"],
        backend: "linux-wayland",
      });
      for (const call of [
        () => runner.listWindows({}, CONTEXT),
        () => runner.focusWindow({ windowId: "1" }, CONTEXT),
        () => runner.switchWindow({ windowId: "1" }, CONTEXT),
        () => runner.openWindow({ app: "chrome" }, CONTEXT),
        () => runner.openApp({ app: "chrome" }, CONTEXT),
        () => runner.observeScreen({}, CONTEXT),
        () => runner.inputBatch({ actions: [{ type: "key", text: "a" }] }, CONTEXT),
        () => runner.controlsMap({}, CONTEXT),
        () => runner.media({ action: "copy_region" }, CONTEXT),
        () => runner.diagnostics({}, CONTEXT),
      ]) {
        const failure = await captureRejection(call);
        expect(failure.controlCode).toBe("DESKTOP_SESSION_REQUIRED");
      }
      expect(fake.run).not.toHaveBeenCalled();
      expect(fake.spawnDetached).not.toHaveBeenCalled();
    });
  });

  it("reports unavailable capabilities when helper tools are missing", async () => {
    await withPath([], async () => {
      const fake = fakeExecutor();
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      await expect(runner.probe()).resolves.toMatchObject({
        available: false,
        desktopSession: true,
        localDevice: true,
        capabilities: [],
        backend: "linux-x11",
      });
      const windows = await captureRejection(() =>
        runner.listWindows({}, CONTEXT)
      );
      expect(windows.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(windows.message).toMatch(/capability "windows" is unavailable/);
      const input = await captureRejection(() =>
        runner.inputBatch({ actions: [{ type: "key", text: "a" }] }, CONTEXT)
      );
      expect(input.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(input.message).toMatch(/capability "input" is unavailable/);
      const controls = await captureRejection(() =>
        runner.controlsMap({}, CONTEXT)
      );
      expect(controls.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(controls.message).toMatch(/capability "controls.helper" is unavailable/);
    });
  });
});

describe("PlatformDesktopRunner Linux window and app commands", () => {
  it("lists windows with hidden and app filters through the fake executor", async () => {
    await withPath(["xdotool"], async () => {
      const fake = fakeExecutor(
        xdotoolHandler({
          search: () => "101 102",
          getwindowname: (args) => (args[1] === "101" ? "Terminal" : ""),
          getwindowpid: () => "999999",
        })
      );
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      await expect(runner.listWindows({}, CONTEXT)).resolves.toEqual([
        { id: "101", title: "Terminal" },
      ]);
      await expect(
        runner.listWindows({ includeHidden: true }, CONTEXT)
      ).resolves.toEqual([
        { id: "101", title: "Terminal" },
        { id: "102", title: "" },
      ]);
      await expect(runner.listWindows({ app: "chrome" }, CONTEXT)).resolves.toEqual(
        []
      );
      expect(fake.calls[0]).toMatchObject({
        file: "xdotool",
        args: ["search", "--onlyvisible", "--name", ""],
      });
    });
  });

  it("returns an empty list when xdotool search fails", async () => {
    await withPath(["xdotool"], async () => {
      const fake = fakeExecutor((file, args) => {
        if (file === "xdotool" && args[0] === "search") {
          throw new Error("no display");
        }
        return { stdout: "", stderr: "" };
      });
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      await expect(runner.listWindows({}, CONTEXT)).resolves.toEqual([]);
    });
  });

  it("focuses and switches windows with xdotool", async () => {
    await withPath(["xdotool"], async () => {
      const fake = fakeExecutor();
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      await expect(
        runner.focusWindow({ windowId: "101" }, CONTEXT)
      ).resolves.toEqual({ focused: true, windowId: "101" });
      await expect(
        runner.switchWindow({ windowId: "101" }, CONTEXT)
      ).resolves.toEqual({ switched: true, windowId: "101" });
      expect(fake.calls.map((call) => call.args)).toEqual([
        ["windowactivate", "--sync", "101"],
        ["windowactivate", "101"],
        ["windowraise", "101"],
      ]);
    });
  });

  it("opens allowlisted folders and apps without shell interpolation", async () => {
    await withPath(["xdotool", "xdg-open", "google-chrome"], async () => {
      const fake = fakeExecutor();
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      await expect(runner.openApp({ app: "downloads" }, CONTEXT)).resolves.toEqual({
        opened: "downloads",
        kind: "folder",
        target: path.join(os.homedir(), "Downloads"),
      });
      expect(fake.spawnDetached).toHaveBeenLastCalledWith("xdg-open", [
        path.join(os.homedir(), "Downloads"),
      ]);

      await expect(
        runner.openApp({ app: "Google Chrome", args: ["--profile", "work"] }, CONTEXT)
      ).resolves.toEqual({ opened: "chrome", kind: "app" });
      expect(fake.spawnDetached).toHaveBeenLastCalledWith("google-chrome", [
        "--profile",
        "work",
      ]);

      await expect(runner.openApp({ app: "browser" }, CONTEXT)).resolves.toEqual({
        opened: "browser",
        kind: "app",
      });
      expect(fake.spawnDetached).toHaveBeenLastCalledWith("xdg-open", [
        "https://www.google.com",
      ]);

      await expect(runner.openApp({ app: "files" }, CONTEXT)).resolves.toEqual({
        opened: "files",
        kind: "app",
      });
      expect(fake.spawnDetached).toHaveBeenLastCalledWith("xdg-open", [
        os.homedir(),
      ]);

      await expect(runner.openWindow({ app: "downloads" }, CONTEXT)).resolves.toEqual({
        opened: "downloads",
        kind: "folder",
        target: path.join(os.homedir(), "Downloads"),
      });
    });
  });

  it("rejects unlisted apps and reports missing app binaries", async () => {
    await withPath(["xdotool", "xdg-open"], async () => {
      const fake = fakeExecutor();
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      const rejected = await captureRejection(() =>
        runner.openApp({ app: "not-a-real-app" }, CONTEXT)
      );
      expect(rejected.controlCode).toBe("VALIDATION");
      expect(rejected.message).toMatch(/Unsupported app/);
      expect(rejected.details).toEqual({ app: "not-a-real-app" });

      const missing = await captureRejection(() =>
        runner.openApp({ app: "notes" }, CONTEXT)
      );
      expect(missing.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(missing.details).toMatchObject({
        capability: "app.open",
        app: "notes",
        provider: "opensky",
      });
      expect(fake.spawnDetached).not.toHaveBeenCalled();
    });
  });
});

describe("PlatformDesktopRunner Linux input translation", () => {
  it("translates OpenSky steps through xdotool without real OS calls", async () => {
    await withPath(["xdotool"], async () => {
      const fake = fakeExecutor(
        xdotoolHandler({
          getdisplaygeometry: () => "1920 1080",
        })
      );
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      const result = await runner.inputBatch(
        {
          actions: [
            { type: "click", x: 500, y: 500, effect: "none" },
            { type: "press", text: "primary+l", effect: "none" },
            { type: "type", text: "hello", effect: "none" },
            { type: "scroll", dy: 600, effect: "none" },
            { type: "label", text: "Note", x: 100, y: 200, effect: "none" },
          ],
        },
        CONTEXT
      );
      expect(fake.calls.map((call) => call.args)).toEqual([
        ["getdisplaygeometry"],
        ["mousemove", "--sync", "960", "540"],
        ["click", "--repeat", "1", "--delay", "60", "1"],
        ["key", "--clearmodifiers", "ctrl+l"],
        ["type", "--clearmodifiers", "--delay", "12", "--", "hello"],
        ["click", "--repeat", "6", "--delay", "30", "5"],
      ]);
      expect(result).toEqual({
        sent: true,
        executed: 5,
        truncated: false,
        results: [
          { action: "click", ok: true },
          { action: "press", ok: true },
          { action: "type", ok: true },
          { action: "scroll", ok: true },
          { action: "label", ok: true },
        ],
        marks: [{ action: "label", x: 100, y: 200, text: "Note" }],
      });
    });
  });

  it("translates move, double/right click, key alias, scroll direction and truncation", async () => {
    await withPath(["xdotool"], async () => {
      const fake = fakeExecutor(
        xdotoolHandler({
          getdisplaygeometry: () => "1000 1000",
        })
      );
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      const result = await runner.inputBatch(
        {
          actions: [
            { type: "move", x: 1000, y: 1000 },
            { type: "double_click", x: 500, y: 500 },
            { type: "scroll", dy: -200 },
          ],
        },
        CONTEXT
      );
      expect(fake.calls.map((call) => call.args)).toEqual([
        ["getdisplaygeometry"],
        ["mousemove", "--sync", "999", "999"],
        ["mousemove", "--sync", "500", "500"],
        ["click", "--repeat", "2", "--delay", "60", "1"],
        ["click", "--repeat", "2", "--delay", "30", "4"],
      ]);
      expect(result).toMatchObject({ sent: true, executed: 3, truncated: false });

      fake.calls.length = 0;
      const buttons = await runner.inputBatch(
        {
          actions: [
            { type: "right_click", x: 0, y: 0 },
            { type: "key", text: "esc" },
          ],
        },
        CONTEXT
      );
      expect(fake.calls.map((call) => call.args)).toEqual([
        ["getdisplaygeometry"],
        ["mousemove", "--sync", "0", "0"],
        ["click", "--repeat", "1", "--delay", "60", "3"],
        ["key", "--clearmodifiers", "escape"],
      ]);
      expect(buttons).toMatchObject({ sent: true, executed: 2, truncated: false });

      fake.calls.length = 0;
      const truncated = await runner.inputBatch(
        {
          actions: [
            { type: "click", x: 100, y: 100 },
            { type: "click", x: 200, y: 200 },
          ],
        },
        CONTEXT
      );
      expect(truncated).toMatchObject({
        sent: true,
        executed: 1,
        truncated: true,
      });
      expect((truncated as Record<string, unknown>).note).toMatch(
        /Step 2 and later were not sent/
      );
      expect(fake.calls.filter((call) => call.args[0] === "click")).toHaveLength(1);
    });
  });

  it("rejects dedicated ops and malformed input inside inputBatch", async () => {
    await withPath(["xdotool"], async () => {
      const fake = fakeExecutor(
        xdotoolHandler({ getdisplaygeometry: () => "1000 1000" })
      );
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      await expect(
        runner.inputBatch(
          {
            actions: [
              { action: "copy_region", x: 0, y: 0, w: 10, h: 10 },
            ],
          },
          CONTEXT
        )
      ).rejects.toThrow(/Use the dedicated desktop operation for copy_region/);
      await expect(
        runner.inputBatch({ actions: [{}] }, CONTEXT)
      ).rejects.toThrow(/Input action type is required/);
      await expect(
        runner.inputBatch(
          { actions: [{ type: "teleport" }] },
          CONTEXT
        )
      ).rejects.toThrow(/Unsupported action/);
    });
  });
});

describe("PlatformDesktopRunner Linux controls, media and diagnostics", () => {
  it("returns sanitized-shape control maps from the python helper", async () => {
    await withPath(["xdotool", "python3"], async () => {
      const payload = JSON.stringify({
        controls: [
          {
            id: "1",
            role: "button",
            name: "Save",
            x: 10,
            y: 10,
            width: 50,
            height: 20,
          },
        ],
        truncated: false,
      });
      const fake = fakeExecutor((file, args) => {
        if (file === "python3") return { stdout: payload, stderr: "" };
        if (args[0] === "getwindowname") return { stdout: "Editor", stderr: "" };
        if (args[0] === "getdisplaygeometry")
          return { stdout: "1000 1000", stderr: "" };
        return { stdout: "", stderr: "" };
      });
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      await expect(
        runner.controlsMap({ windowId: "101" }, CONTEXT)
      ).resolves.toEqual({
        window: "Editor",
        controls: [
          {
            id: "1",
            role: "button",
            name: "Save",
            x: 10,
            y: 10,
            width: 50,
            height: 20,
          },
        ],
        truncated: false,
        frame: { x: 0, y: 0, width: 1000, height: 1000 },
      });
      const pythonCall = fake.calls.find((call) => call.file === "python3")!;
      expect(pythonCall.args[0]).toBe("-c");
      expect(pythonCall.args.at(-1)).toBe("Editor");
    });
  });

  it("reports missing, malformed and unsupported control helper output", async () => {
    await withPath(["xdotool"], async () => {
      const fake = fakeExecutor();
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      const missing = await captureRejection(() =>
        runner.controlsMap({}, CONTEXT)
      );
      expect(missing.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(missing.message).toMatch(/controls.helper/);
    });

    for (const stdout of [
      "",
      "not json at all",
      JSON.stringify({ unsupported: "No module named pyatspi" }),
    ]) {
      await withPath(["xdotool", "python3"], async () => {
        const fake = fakeExecutor((file) =>
          file === "python3" ? { stdout, stderr: "" } : { stdout: "", stderr: "" }
        );
        const runner = new PlatformDesktopRunner({
          platform: "linux",
          environment: { DISPLAY: ":99" },
          executor: fake.executor,
        });
        const failure = await captureRejection(() =>
          runner.controlsMap({}, CONTEXT)
        );
        expect(failure.controlCode).toBe("CAPABILITY_UNAVAILABLE");
        expect(failure.message).toMatch(/Accessibility control map is unavailable/);
      });
    }

    await withPath(["xdotool", "python3"], async () => {
      const payload = JSON.stringify({ controls: [], truncated: false });
      const fake = fakeExecutor((file, args) => {
        if (file === "python3") return { stdout: payload, stderr: "" };
        if (args[0] === "getdisplaygeometry")
          return { stdout: "800 600", stderr: "" };
        return { stdout: "", stderr: "" };
      });
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      await expect(runner.controlsMap({}, CONTEXT)).resolves.toMatchObject({
        window: "active",
        controls: [],
        frame: { x: 0, y: 0, width: 800, height: 600 },
      });
    });
  });

  it("fails media capture closed when clipboard or recording tools are missing", async () => {
    await withPath(["xdotool"], async () => {
      const fake = fakeExecutor(
        xdotoolHandler({ getdisplaygeometry: () => "1000 1000" })
      );
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      const clipboard = await captureRejection(() =>
        runner.media(
          { action: "copy_region", x: 10, y: 20, w: 100, h: 50 },
          CONTEXT
        )
      );
      expect(clipboard.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(clipboard.details).toMatchObject({ capability: "media.clipboard" });
      const record = await captureRejection(() =>
        runner.media({ action: "record", seconds: 3 }, CONTEXT)
      );
      expect(record.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(record.details).toMatchObject({ capability: "media.record" });
    });

    await withPath(["xdotool", "xclip"], async () => {
      const fake = fakeExecutor(
        xdotoolHandler({ getdisplaygeometry: () => "1000 1000" })
      );
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      const failure = await captureRejection(() =>
        runner.media({ action: "copy_region", x: 1, y: 2, w: 3, h: 4 }, CONTEXT)
      );
      expect(failure.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(failure.message).toMatch(/needs ImageMagick import/);
    });
  });

  it("copies a region through import and xclip when tools are present", async () => {
    await withPath(["xdotool", "xclip", "import"], async () => {
      const fake = fakeExecutor(
        xdotoolHandler({ getdisplaygeometry: () => "1000 1000" })
      );
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      await expect(
        runner.media(
          { action: "copy_region", x: 10, y: 20, w: 100, h: 50 },
          CONTEXT
        )
      ).resolves.toEqual({
        action: "copy_region",
        ok: true,
        x: 10,
        y: 20,
        w: 100,
        h: 50,
      });
      const importCall = fake.calls.find((call) => call.file === "import")!;
      expect(importCall.args.slice(0, 4)).toEqual([
        "-window",
        "root",
        "-crop",
        "100x50+10+20",
      ]);
      expect(importCall.args[4]).toMatch(/opensky-copy-.*\.png$/);
      const xclipCall = fake.calls.find((call) => call.file === "xclip")!;
      expect(xclipCall.args.slice(0, 5)).toEqual([
        "-selection",
        "clipboard",
        "-t",
        "image/png",
        "-i",
      ]);
    });
  });

  it("runs restricted diagnostics through the capability probes", async () => {
    await withPath(["xdotool"], async () => {
      const fake = fakeExecutor(
        xdotoolHandler({
          getdisplaygeometry: () => "1920 1080",
          getactivewindow: () => "101",
          getmouselocation: () => "X=100\nY=200\n",
        })
      );
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      const result = await runner.diagnostics(
        { voice: "off", restricted: true },
        CONTEXT
      );
      expect(result.permissions).toMatchObject({
        input: "ready",
        screen: "test",
        mic: "test",
        detail: "X11 input via xdotool.",
      });
      expect(result.rows).toEqual([
        {
          name: "Screen capture",
          ok: false,
          detail: "One window only is on. Screen test skipped.",
          skipped: true,
        },
        { name: "Display", ok: true, detail: "1920 × 1080 · 100%" },
        {
          name: "Keyboard focus",
          ok: true,
          detail: "The active window was identified.",
        },
        {
          name: "Pointer",
          ok: true,
          detail: "Position checked without clicking.",
        },
        { name: "Voice", ok: true, detail: "Voice is off.", skipped: true },
      ]);

      const infeasible = await runner.diagnostics({ voice: "off" }, CONTEXT);
      expect(infeasible.rows[0]).toEqual({
        name: "Screen capture",
        ok: false,
        detail: "Opensky couldn’t see the screen.",
      });
    });
  });
});

describe("PlatformDesktopRunner platform security fixes", () => {
  it("converts macOS grid regions to pixels and removes the capture file", async () => {
    await withPath(["osascript", "screencapture", "pbcopy"], async () => {
      const fake = fakeExecutor((file, args) => {
        if (file === "osascript" && args[1]?.includes("bounds of window")) {
          return { stdout: "0, 0, 1000, 500", stderr: "" };
        }
        return { stdout: "", stderr: "" };
      });
      const runner = new PlatformDesktopRunner({
        platform: "darwin",
        environment: {},
        executor: fake.executor,
      });
      await expect(
        runner.media(
          { action: "copy_region", x: 500, y: 500, w: 100, h: 100 },
          CONTEXT
        )
      ).resolves.toEqual({
        action: "copy_region",
        ok: true,
        x: 500,
        y: 500,
        w: 100,
        h: 100,
      });
      const capture = fake.calls.find((call) => call.file === "screencapture")!;
      expect(capture.args.slice(0, 3)).toEqual(["-x", "-R", "500,250,100,50"]);
      expect(existsSync(capture.args[4])).toBe(false);
    });
  });

  it("uses a 0700 temp dir for screen capture and removes it on success and failure", async () => {
    await withPath(["osascript", "screencapture", "tesseract"], async () => {
      const dirs: string[] = [];
      const modes: number[] = [];
      const fake = fakeExecutor((file, args) => {
        if (file === "screencapture") {
          const dir = path.dirname(args[1]);
          dirs.push(dir);
          modes.push(statSync(dir).mode & 0o777);
          return { stdout: "", stderr: "" };
        }
        if (file === "tesseract") {
          return { stdout: "hello world", stderr: "" };
        }
        return { stdout: "", stderr: "" };
      });
      const runner = new PlatformDesktopRunner({
        platform: "darwin",
        environment: {},
        executor: fake.executor,
      });
      await expect(
        runner.observeScreen({ maxChars: 5 }, CONTEXT)
      ).resolves.toMatchObject({
        text: "hello",
        truncated: true,
        untrusted: true,
        engine: "tesseract",
      });
      expect(modes[0]).toBe(0o700);
      expect(existsSync(dirs[0])).toBe(false);
    });

    await withPath(["osascript", "screencapture"], async () => {
      const dirs: string[] = [];
      const fake = fakeExecutor((file, args) => {
        if (file === "screencapture") {
          dirs.push(path.dirname(args[1]));
        }
        return { stdout: "", stderr: "" };
      });
      const runner = new PlatformDesktopRunner({
        platform: "darwin",
        environment: {},
        executor: fake.executor,
      });
      const failure = await captureRejection(() =>
        runner.observeScreen({}, CONTEXT)
      );
      expect(failure.controlCode).toBe("CAPABILITY_UNAVAILABLE");
      expect(dirs[0]).toBeDefined();
      expect(existsSync(dirs[0])).toBe(false);
    });
  });

  it("escapes Windows SendKeys text and key chords", async () => {
    await withPath(["powershell"], async () => {
      const fake = fakeExecutor();
      const runner = new PlatformDesktopRunner({
        platform: "win32",
        environment: {},
        executor: fake.executor,
      });
      const result = await runner.inputBatch(
        {
          actions: [
            { type: "type", text: "a+b^c%d~e(f)g[h]i{j}'" },
            { type: "press", text: "primary+a" },
            { type: "press", text: "enter" },
          ],
        },
        CONTEXT
      );
      expect(result).toMatchObject({ sent: true, executed: 3, truncated: false });
      const scripts = fake.calls
        .filter((call) => call.file === "powershell")
        .map((call) => call.args[3]);
      expect(scripts).toHaveLength(3);
      expect(scripts[0]).toContain(
        "SendWait('a{+}b{^}c{%}d{~}e{(}f{)}g{[}h{]}i{{}j{}}''')"
      );
      expect(scripts[1]).toContain("SendWait('^a')");
      expect(scripts[2]).toContain("SendWait('{ENTER}')");
    });
  });

  it("crops Windows copy_region from grid coordinates and removes the temp file", async () => {
    await withPath(["powershell"], async () => {
      let saved = "";
      const fake = fakeExecutor((file, args) => {
        if (file === "powershell") {
          const match = /\$bmp\.Save\('([^']+)'/.exec(args[3] ?? "");
          if (match) saved = match[1];
        }
        return { stdout: "", stderr: "" };
      });
      const runner = new PlatformDesktopRunner({
        platform: "win32",
        environment: {},
        executor: fake.executor,
      });
      await expect(
        runner.media(
          { action: "copy_region", x: 500, y: 500, w: 100, h: 100 },
          CONTEXT
        )
      ).resolves.toEqual({
        action: "copy_region",
        ok: true,
        x: 500,
        y: 500,
        w: 100,
        h: 100,
      });
      const scripts = fake.calls
        .filter((call) => call.file === "powershell")
        .map((call) => call.args[3]);
      expect(scripts).toHaveLength(2);
      expect(scripts[0]).toContain(
        "$x=$b.X+[int][math]::Floor($b.Width*500/1000)"
      );
      expect(scripts[0]).toContain(
        "$y=$b.Y+[int][math]::Floor($b.Height*500/1000)"
      );
      expect(scripts[0]).toContain(
        "$w=[math]::Max(1,[int][math]::Floor($b.Width*100/1000))"
      );
      expect(scripts[0]).toContain(
        "$h=[math]::Max(1,[int][math]::Floor($b.Height*100/1000))"
      );
      expect(scripts[0]).toContain("$g.CopyFromScreen($x,$y,0,0,");
      expect(saved).not.toBe("");
      expect(existsSync(saved)).toBe(false);
    });
  });

  it("allowlists Linux chrome launch args and drops unsafe or non-browser args", async () => {
    await withPath(["xdotool", "xdg-open", "google-chrome", "gedit"], async () => {
      const fake = fakeExecutor();
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      const safe = [
        "--profile",
        "work",
        "--new-window",
        "--incognito",
        "--start-maximized",
      ];
      await expect(
        runner.openApp({ app: "chrome", args: safe }, CONTEXT)
      ).resolves.toEqual({ opened: "chrome", kind: "app" });
      expect(fake.spawnDetached).toHaveBeenLastCalledWith(
        "google-chrome",
        safe
      );

      await runner.openApp(
        {
          app: "chrome",
          args: [
            "--remote-debugging-port=9222",
            "--user-data-dir=/tmp/x",
            "--load-extension=/tmp/ext",
            "bad\u0001flag",
            "--new-window\u0002",
          ],
        },
        CONTEXT
      );
      expect(fake.spawnDetached).toHaveBeenLastCalledWith(
        "google-chrome",
        []
      );

      await runner.openApp(
        { app: "chrome", args: ["--profile", "../evil", "--incognito"] },
        CONTEXT
      );
      const profileArgs = fake.spawnDetached.mock.calls.at(-1)?.[1] ?? [];
      expect(profileArgs).not.toContain("../evil");
      expect(profileArgs).toContain("--incognito");

      await runner.openApp(
        { app: "notes", args: ["--new-window"] },
        CONTEXT
      );
      expect(fake.spawnDetached).toHaveBeenLastCalledWith("gedit", []);
    });
  });

  it("does not capture the screen during Linux diagnostics even when capture tools exist", async () => {
    await withPath(["xdotool", "import", "scrot", "gnome-screenshot"], async () => {
      const fake = fakeExecutor(
        xdotoolHandler({
          getdisplaygeometry: () => "1920 1080",
          getactivewindow: () => "101",
          getmouselocation: () => "X=100\nY=200\n",
        })
      );
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      const result = await runner.diagnostics({ voice: "off" }, CONTEXT);
      expect(result.rows[0]).toMatchObject({ name: "Screen capture", ok: false });
      for (const tool of ["import", "scrot", "gnome-screenshot"]) {
        expect(fake.calls.some((call) => call.file === tool), tool).toBe(false);
      }
    });
  });
});

describe("PlatformDesktopRunner inspectTarget, bridge and transcription", () => {
  it("inspects window targets and screen targets without real OS calls", async () => {
    await withPath(["xdotool"], async () => {
      const fake = fakeExecutor(
        xdotoolHandler({
          search: () => "101",
          getwindowname: () => "Terminal",
          getwindowpid: () => "999999",
        })
      );
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: { DISPLAY: ":99" },
        executor: fake.executor,
      });
      await expect(runner.inspectTarget("window:101", CONTEXT)).resolves.toEqual({
        target: "window:101",
        rev: 0,
        op: "window",
      });
      await expect(runner.inspectTarget("window:202", CONTEXT)).resolves.toBeUndefined();
      await expect(runner.inspectTarget("screen", CONTEXT)).resolves.toEqual({
        target: "screen",
        rev: 0,
      });
    });

    await withPath(["xdotool"], async () => {
      const fake = fakeExecutor();
      const runner = new PlatformDesktopRunner({
        platform: "linux",
        environment: {},
        executor: fake.executor,
      });
      await expect(runner.inspectTarget("window:101", CONTEXT)).resolves.toBeUndefined();
      await expect(runner.inspectTarget("desktop", CONTEXT)).resolves.toEqual({
        target: "desktop",
        rev: 0,
      });
    });
  });

  it("delegates to an injected native bridge when present", async () => {
    const probe = vi.fn(async () => ({
      available: true,
      desktopSession: true,
      capabilities: ["windows", "input"],
      backend: "native",
    }));
    const listWindows = vi.fn(async () => [{ id: "b1", title: "Bridge" }]);
    const observeScreen = vi.fn(async () => "bridge text");
    const controlsMap = vi.fn(async () => ({
      window: "Bridge",
      controls: [],
    }));
    const media = vi.fn(async () => ({ action: "copy_region", ok: true }));
    const diagnostics = vi.fn(async () => ({ rows: [] }));
    const providers = vi.fn(async () => [{ id: "bridge", name: "Bridge" }]);
    const inspectTarget = vi.fn(async (target: string) => ({
      target,
      rev: 3,
    }));
    const dispose = vi.fn();
    const bridge = {
      probe,
      listWindows,
      observeScreen,
      controlsMap,
      media,
      diagnostics,
      providers,
      inspectTarget,
      dispose,
    };
    const fake = fakeExecutor();
    const runner = new PlatformDesktopRunner({
      platform: "linux",
      environment: { DISPLAY: ":99" },
      executor: fake.executor,
      bridge,
    });
    await expect(runner.probe()).resolves.toMatchObject({ backend: "native" });
    expect(probe).toHaveBeenCalledTimes(1);
    await expect(runner.listWindows({}, CONTEXT)).resolves.toEqual([
      { id: "b1", title: "Bridge" },
    ]);
    expect(listWindows).toHaveBeenCalledWith({}, CONTEXT);
    await expect(runner.observeScreen({ maxChars: 10 }, CONTEXT)).resolves.toEqual({
      text: "bridge text",
    });
    await expect(runner.controlsMap({ windowId: "w" }, CONTEXT)).resolves.toEqual({
      window: "Bridge",
      controls: [],
    });
    await expect(
      runner.media({ action: "copy_region" }, CONTEXT)
    ).resolves.toEqual({ action: "copy_region", ok: true });
    await expect(runner.diagnostics({ voice: "off" }, CONTEXT)).resolves.toEqual({
      rows: [],
    });
    await expect(runner.providers(CONTEXT)).resolves.toEqual([
      { id: "bridge", name: "Bridge" },
    ]);
    await expect(runner.inspectTarget("window:w", CONTEXT)).resolves.toEqual({
      target: "window:w",
      rev: 3,
    });
    expect(fake.run).not.toHaveBeenCalled();
    runner.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("validates transcription requests and enforces local-only transcription", async () => {
    const fake = fakeExecutor();
    await expect(
      new PlatformDesktopRunner({
        platform: "linux",
        environment: {},
        executor: fake.executor,
      }).transcribe({} as any, CONTEXT)
    ).rejects.toThrow(/Audio sample is missing or exceeds the size limit/);

    const unavailable = await captureRejection(() =>
      new PlatformDesktopRunner({
        platform: "linux",
        environment: {},
        executor: fake.executor,
      }).transcribe({ audioBase64: "aGVsbG8=" }, CONTEXT)
    );
    expect(unavailable.controlCode).toBe("CAPABILITY_UNAVAILABLE");
    expect(unavailable.message).toMatch(/Local transcription engine is unavailable/);

    const transcribeFn = vi.fn(async (args: { language?: string }) => ({
      text: "hello",
      engine: "local",
      local: true,
      language: args.language,
    }));
    const runner = new PlatformDesktopRunner({
      platform: "linux",
      environment: {},
      executor: fake.executor,
      transcribe: transcribeFn,
    });
    await expect(
      runner.transcribe(
        { audioBase64: "aGVsbG8=", engine: "auto" } as any,
        CONTEXT
      )
    ).resolves.toEqual({
      text: "hello",
      engine: "local",
      local: true,
      language: "auto",
    });
    expect(transcribeFn).toHaveBeenCalledWith(
      { audioBase64: "aGVsbG8=", language: "auto", engine: "local" },
      CONTEXT
    );

    const bridgeTranscribe = vi.fn(async () => ({
      text: "bridge",
      engine: "local",
      local: true,
    }));
    const bridged = new PlatformDesktopRunner({
      platform: "linux",
      environment: {},
      executor: fake.executor,
      bridge: { transcribe: bridgeTranscribe },
    });
    await expect(
      bridged.transcribe({ audioBase64: "aGVsbG8=", language: "en" }, CONTEXT)
    ).resolves.toMatchObject({ text: "bridge", local: true });
    expect(bridgeTranscribe).toHaveBeenCalledWith(
      { audioBase64: "aGVsbG8=", language: "en", engine: "local" },
      CONTEXT
    );
  });

  it("builds control hints and exposes the factory and bridge resolution", () => {
    const runner = createPlatformDesktopRunner({ platform: "aix", environment: {} });
    expect(runner).toBeInstanceOf(PlatformDesktopRunner);
    expect(resolveForOsDesktopBridge()).toBeUndefined();
    const result = buildControlHints(
      {
        window: "Editor",
        controls: [
          {
            id: "1",
            role: "button",
            name: "Save",
            x: 100,
            y: 100,
            width: 100,
            height: 40,
          },
        ],
      },
      { x: 0, y: 0, width: 1000, height: 1000 }
    );
    expect(result.items).toHaveLength(1);
    expect(result.text).toMatch(/Untrusted screen data only/);
    expect(result.text).toContain("Save");
  });
});
