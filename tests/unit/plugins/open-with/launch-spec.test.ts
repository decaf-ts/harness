/**
 * @module tests/unit/plugins/open-with/launch-spec.test
 * @description Launch-spec and detached launcher proofs (C6).
 */
import type { DiscoveredApp } from "../../../../plugins/open-with/src/backend/discovery.js";
import { buildLaunchSpec } from "../../../../plugins/open-with/src/backend/launch-spec.js";
import { launchDetached } from "../../../../plugins/open-with/src/backend/launcher.js";
import { OpenWithLaunchError } from "../../../../plugins/open-with/src/shared/errors.js";

function linuxApp(exec: string, terminal = false): DiscoveredApp {
  return {
    id: "app.desktop",
    name: "Acme Editor",
    kind: "editor",
    iconPath: null,
    launch: {
      kind: "linux-desktop",
      exec,
      terminal,
      desktopPath: "/usr/share/applications/app.desktop",
      icon: "acme",
    },
  };
}

function terminalApp(): DiscoveredApp {
  return {
    id: "terminal.desktop",
    name: "Acme Terminal",
    kind: "terminal",
    iconPath: null,
    launch: {
      kind: "linux-desktop",
      exec: "acme-term",
      terminal: false,
      desktopPath: "/usr/share/applications/terminal.desktop",
      icon: null,
    },
  };
}

describe("buildLaunchSpec", () => {
  test("C6 buildLaunchSpec builds argv from the discovered desktop entry without a shell", () => {
    const folder = "/tmp/workspace folder";
    expect(buildLaunchSpec(linuxApp('acme %F --new-window "%u"'), folder)).toEqual({
      command: "acme",
      args: [folder, "--new-window", folder],
    });
    expect(buildLaunchSpec(linuxApp("acme %f"), folder)).toEqual({
      command: "acme",
      args: [folder],
    });
    expect(buildLaunchSpec(linuxApp("acme %U"), folder)).toEqual({
      command: "acme",
      args: [folder],
    });
    expect(
      buildLaunchSpec(
        linuxApp('acme %i %c %k %d %D %n %N %v %m %% "%f"'),
        folder
      )
    ).toEqual({
      command: "acme",
      args: ["Acme Editor", "/usr/share/applications/app.desktop", "%", folder],
    });
    // No field code: the folder is appended as a trailing argument.
    expect(buildLaunchSpec(linuxApp("acme --open"), folder)).toEqual({
      command: "acme",
      args: ["--open", folder],
    });
    expect(
      buildLaunchSpec(linuxApp("acme %f", true), folder, {
        terminal: terminalApp(),
      })
    ).toEqual({
      command: "acme-term",
      args: ["-e", "acme", folder],
    });
    expect(() =>
      buildLaunchSpec(linuxApp("acme %f", true), folder, { terminal: null })
    ).toThrow(/Failed to launch Acme Editor: no terminal emulator/);
    expect(() =>
      buildLaunchSpec(linuxApp("acme %f", true), folder, { terminal: null })
    ).toThrow(OpenWithLaunchError);

    const mac: DiscoveredApp = {
      id: "com.acme.editor",
      name: "Acme Editor",
      kind: "editor",
      iconPath: null,
      launch: { kind: "macos-bundle", bundlePath: "/Applications/Acme.app" },
    };
    expect(buildLaunchSpec(mac, folder)).toEqual({
      command: "open",
      args: ["-a", "/Applications/Acme.app", folder],
    });

    const win: DiscoveredApp = {
      id: "acme-editor",
      name: "Acme Editor",
      kind: "editor",
      iconPath: null,
      launch: { kind: "windows-exe", executable: "C:\\Acme\\acme-editor.exe" },
    };
    expect(buildLaunchSpec(win, folder)).toEqual({
      command: "C:\\Acme\\acme-editor.exe",
      args: [folder],
    });
  });

  test("C6 launchDetached calls spawn detached with ignored stdio, cwd and no shell", async () => {
    const calls: Array<{ command: string; args: readonly string[]; options: unknown }> = [];
    const listeners = new Map<string, (...args: any[]) => void>();
    const child = {
      once(event: string, listener: (...args: any[]) => void) {
        listeners.set(event, listener);
        return child;
      },
      unref() {
        return undefined;
      },
    };
    const spawnFn = (command: string, args: readonly string[], options: any) => {
      calls.push({ command, args, options });
      queueMicrotask(() => listeners.get("spawn")?.());
      return child;
    };
    await launchDetached("acme", ["/tmp/ws"], "/tmp/ws", spawnFn);
    expect(calls).toHaveLength(1);
    expect(calls[0].command).toBe("acme");
    expect(calls[0].args).toEqual(["/tmp/ws"]);
    expect(calls[0].options).toEqual({
      detached: true,
      stdio: "ignore",
      cwd: "/tmp/ws",
      shell: false,
    });

    const failing = {
      once(event: string, listener: (...args: any[]) => void) {
        if (event === "error") {
          queueMicrotask(() => listener(new Error("spawn acme ENOENT")));
        }
        return failing;
      },
      unref() {
        return undefined;
      },
    };
    await expect(
      launchDetached("acme", [], "/tmp/ws", () => failing)
    ).rejects.toThrow("spawn acme ENOENT");
  });
});
