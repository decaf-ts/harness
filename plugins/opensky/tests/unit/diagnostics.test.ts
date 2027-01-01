import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import {
  computerCheck,
  desktopCommand,
  permissionPolicy,
  type DesktopPermissionProbes,
} from "../../src/shared/diagnostics.js";
import { captureRejection } from "./support.js";

function healthyProbes(
  overrides: Partial<DesktopPermissionProbes> = {}
): DesktopPermissionProbes {
  return {
    platform: "linux",
    permissions: { input: "ready", screen: "ready", mic: "ready" },
    restricted: false,
    capture: async () => true,
    display: async () => ({
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      scaleFactor: 1.5,
    }),
    focus: async () => "window-1",
    pointer: async () => ({ x: 100, y: 100 }),
    names: true,
    voice: "local",
    speech: async () => true,
    ...overrides,
  };
}

const has = (available: string[]) => (file: string) => available.includes(file);

describe("OpenSky computer check", () => {
  it("reports every healthy diagnostic row in order", async () => {
    const rows = await computerCheck(healthyProbes());
    expect(rows).toEqual([
      {
        name: "Screen capture",
        ok: true,
        detail: "The test picture was discarded.",
      },
      { name: "Display", ok: true, detail: "1920 × 1080 · 150%" },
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
      {
        name: "Button names",
        ok: true,
        detail: "Opensky can number buttons.",
      },
      { name: "Voice", ok: true, detail: "Local speech is ready." },
    ]);
    expect(rows.every((row) => row.skipped !== true)).toBe(true);
  });

  it("marks restricted screen and disabled voice rows as skipped", async () => {
    const capture = vi.fn(async () => true);
    const rows = await computerCheck(
      healthyProbes({
        restricted: true,
        capture,
        names: undefined,
        voice: "off",
        speech: undefined,
      })
    );
    expect(capture).not.toHaveBeenCalled();
    expect(rows).toEqual([
      {
        name: "Screen capture",
        ok: false,
        detail: "One window only is on. Screen test skipped.",
        skipped: true,
      },
      { name: "Display", ok: true, detail: "1920 × 1080 · 150%" },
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
  });

  it("explains screen permission and platform-specific capture failures", async () => {
    const denied = await computerCheck(
      healthyProbes({ permissions: { input: "ready", screen: "allow", mic: "ready" } })
    );
    expect(denied[0]).toEqual({
      name: "Screen capture",
      ok: false,
      detail: "Turn on screen access and reopen Opensky.",
    });

    const linuxFailed = await computerCheck(
      healthyProbes({ capture: async () => Promise.reject(new Error("no")) })
    );
    expect(linuxFailed[0]).toEqual({
      name: "Screen capture",
      ok: false,
      detail: "Opensky couldn’t see the screen.",
    });

    const windowsFailed = await computerCheck(
      healthyProbes({
        platform: "win32",
        capture: async () => Promise.reject(new Error("no")),
      })
    );
    expect(windowsFailed[0]).toEqual({
      name: "Screen capture",
      ok: false,
      detail:
        "Opensky couldn’t see the screen. Check screen capture in Windows Settings.",
    });
  });

  it("reports skipped focus, invalid display and out-of-display pointer", async () => {
    const rows = await computerCheck(
      healthyProbes({
        focus: async () => undefined,
        display: async () => undefined,
        pointer: async () => ({ x: 5000, y: 5000 }),
      })
    );
    expect(rows[1]).toEqual({
      name: "Display",
      ok: false,
      detail: "Check your display selection in More.",
    });
    expect(rows[2]).toEqual({
      name: "Keyboard focus",
      ok: false,
      detail: "This desktop can’t report keyboard focus.",
      skipped: true,
    });
    expect(rows[3]).toEqual({
      name: "Pointer",
      ok: false,
      detail: "Move the pointer onto the selected display.",
    });

    const noInput = await computerCheck(
      healthyProbes({
        permissions: { input: "allow", screen: "ready", mic: "ready" },
        focus: async () => "window-1",
      })
    );
    expect(noInput[2]).toEqual({
      name: "Keyboard focus",
      ok: false,
      detail: "Check input access and focus a window.",
    });
  });

  it("reports button-name helper and voice probe outcomes", async () => {
    const namesOff = await computerCheck(
      healthyProbes({
        names: async () => false,
        voice: undefined,
        speech: undefined,
      })
    );
    expect(namesOff[4]).toEqual({
      name: "Button names",
      ok: false,
      detail: "Install at-spi2-core, python3-dbus and python3-xlib.",
    });
    expect(namesOff[5]).toEqual({
      name: "Voice",
      ok: false,
      detail: "Check local speech setup.",
    });

    const namesThrows = await computerCheck(
      healthyProbes({ names: async () => Promise.reject(new Error("no")) })
    );
    expect(namesThrows[4].ok).toBe(false);

    const micDenied = await computerCheck(
      healthyProbes({
        permissions: { input: "ready", screen: "ready", mic: "allow" },
        names: undefined,
      })
    );
    expect(micDenied.at(-1)).toEqual({
      name: "Voice",
      ok: false,
      detail: "Check microphone access.",
    });

    const remote = await computerCheck(
      healthyProbes({ voice: "remote", names: undefined })
    );
    expect(remote.at(-1)).toEqual({
      name: "Voice",
      ok: true,
      detail: "Online voice was not tested.",
      skipped: true,
    });
  });

  it("honors an aborted signal before and after probes", async () => {
    const controller = new AbortController();
    controller.abort();
    const failure = await captureRejection(() =>
      computerCheck(healthyProbes({ signal: controller.signal }))
    );
    expect(failure).toBeDefined();
  });
});

describe("OpenSky permission policy", () => {
  it("reports macOS and Windows defaults", () => {
    expect(permissionPolicy({ platform: "darwin" })).toEqual({
      input: "allow",
      screen: "allow",
      mic: "allow",
      detail: "Allow Accessibility to click and type.",
    });
    expect(permissionPolicy({ platform: "win32" })).toEqual({
      input: "ready",
      screen: "test",
      mic: "test",
      detail: "Standard apps only. Windows protects elevated windows.",
    });
  });

  it("reports GNOME policy with and without python3", () => {
    expect(
      permissionPolicy({
        platform: "linux",
        gnome: true,
        hasCommand: has(["python3"]),
      })
    ).toEqual({
      input: "test",
      screen: "test",
      mic: "test",
      detail: "Choose a display and turn on “Allow Remote Interaction”.",
      screenDetail: "Uses the same GNOME permission as desktop control.",
    });
    expect(
      permissionPolicy({
        platform: "linux",
        gnome: true,
        hasCommand: has([]),
      })
    ).toEqual({
      input: "help",
      screen: "help",
      mic: "test",
      detail: "Install python3 and recheck.",
      screenDetail: "Uses the same GNOME permission as desktop control.",
    });
  });

  it("reports X11 readiness and missing xdotool", () => {
    expect(
      permissionPolicy({
        platform: "linux",
        env: {},
        hasCommand: has(["xdotool"]),
      })
    ).toEqual({
      input: "ready",
      screen: "test",
      mic: "test",
      detail: "X11 input via xdotool.",
      screenDetail: null,
    });
    expect(
      permissionPolicy({
        platform: "linux",
        env: {},
        hasCommand: has([]),
      })
    ).toMatchObject({
      input: "help",
      screen: "test",
      mic: "test",
      detail: "Install xdotool and recheck.",
      screenDetail: null,
    });
  });

  it("rejects Wayland without Hyprland", () => {
    expect(
      permissionPolicy({
        platform: "linux",
        env: { WAYLAND_DISPLAY: "wayland-0" },
        hasCommand: has([]),
      })
    ).toMatchObject({
      input: "help",
      screen: "test",
      mic: "test",
      detail: "Use GNOME, Hyprland or an X11 session.",
      screenDetail: null,
    });
  });

  it("checks Hyprland tools and grim capture availability", () => {
    expect(
      permissionPolicy({
        platform: "linux",
        env: { HYPRLAND_INSTANCE_SIGNATURE: "1", WAYLAND_DISPLAY: "wayland-0" },
        hasCommand: has(["hyprctl"]),
      })
    ).toMatchObject({
      input: "help",
      screen: "help",
      mic: "test",
      detail: "Install wtype, wlrctl and recheck.",
      screenDetail: "Install grim to capture your display.",
    });
    expect(
      permissionPolicy({
        platform: "linux",
        env: { HYPRLAND_INSTANCE_SIGNATURE: "1" },
        hasCommand: has(["hyprctl", "wtype", "wlrctl"]),
      })
    ).toMatchObject({
      input: "ready",
      screen: "help",
      mic: "test",
      detail: "Hyprland tools found. Use one display.",
      screenDetail: "Install grim to capture your display.",
    });
    expect(
      permissionPolicy({
        platform: "linux",
        env: { HYPRLAND_INSTANCE_SIGNATURE: "1" },
        hasCommand: has(["hyprctl", "wtype", "wlrctl", "grim"]),
      })
    ).toEqual({
      input: "ready",
      screen: "test",
      mic: "test",
      detail: "Hyprland tools found. Use one display.",
      screenDetail: null,
    });
  });
});

describe("OpenSky desktop diagnostic commands", () => {
  it("routes window, check and invalid desktop commands", () => {
    expect(desktopCommand("use this window")).toBe("window");
    expect(desktopCommand("Use this window.")).toBe("window");
    expect(desktopCommand("check my computer")).toBe("check");
    expect(desktopCommand("OpenSky check my computer!")).toBe("check");
    expect(desktopCommand("check my computer now")).toBe("invalid");
    expect(desktopCommand("use this window now")).toBe("invalid");
    expect(desktopCommand("hello")).toBeUndefined();
  });
});
