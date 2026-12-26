/**
 * @module tests/unit/plugins/open-in-app/launch-spec.test
 * @description Launch-spec and detached launcher proofs (C6).
 */
import { Context } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { unlinkSync, symlinkSync } from "node:fs";
import { mkdir, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { DiscoveredApp } from "../../../../plugins/open-in-app/src/backend/discovery.js";
import { buildLaunchSpec } from "../../../../plugins/open-in-app/src/backend/launch-spec.js";
import { launchDetached } from "../../../../plugins/open-in-app/src/backend/launcher.js";
import { OpenInAppService } from "../../../../plugins/open-in-app/src/backend/services/OpenInAppService.js";
import { OpenInAppLaunchError } from "../../../../plugins/open-in-app/src/shared/errors.js";
import { openCommandFor } from "../../../../plugins/files/src/backend/open.js";
import { removeDir, tempDir } from "../../core/tools/support";
import { MemoryFs, desktopEntry } from "./support.js";
import { describe, test, expect } from "vitest";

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
    ).toThrow(OpenInAppLaunchError);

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

  test("C24 reveal and launch-path argv per platform without a shell", async () => {
    const target = "/tmp/ws/src/a.ts";
    expect(openCommandFor("darwin", "reveal", target)).toEqual({
      command: "open",
      args: ["-R", target],
    });
    expect(openCommandFor("win32", "reveal", target)).toEqual({
      command: "explorer",
      args: [`/select,${target}`],
    });
    expect(openCommandFor("linux", "reveal", target)).toEqual({
      command: "xdg-open",
      args: ["/tmp/ws/src"],
    });

    const folder = "/tmp/ws";
    const file = "/tmp/ws/src/a.ts";
    expect(
      buildLaunchSpec(linuxApp('acme %F --new-window "%u"'), folder, {
        targetPath: file,
      })
    ).toEqual({
      command: "acme",
      args: [file, "--new-window", file],
    });
    expect(
      buildLaunchSpec(linuxApp("acme --open"), folder, { targetPath: file })
    ).toEqual({
      command: "acme",
      args: ["--open", file],
    });

    const root = await tempDir("harness-open-in-app-launch-path-");
    try {
      await mkdir(join(root, "src"), { recursive: true });
      await writeFile(join(root, "src", "a.ts"), "export {}");
      const canonicalRoot = await realpath(root);
      const canonicalFile = await realpath(join(root, "src", "a.ts"));
      const fs = new MemoryFs();
      fs.addFile(
        "/usr/share/applications/code.desktop",
        desktopEntry({
          name: "Acme Editor",
          categories: "Development;IDE;",
          exec: "acme-editor %f",
        })
      );
      const launches: Array<{
        command: string;
        args: readonly string[];
        cwd: string;
      }> = [];
      const openInApp = new OpenInAppService().configure({
        platform: "linux",
        env: {
          XDG_DATA_HOME: "/home/tester/.local/share",
          XDG_CONFIG_HOME: "/home/tester/.config",
          XDG_DATA_DIRS: "/usr/share",
        },
        homeDir: "/home/tester",
        fs,
        resolveExecutable: async () => null,
        workspaceLookup: async (id) =>
          id === "ws" ? { path: root } : undefined,
        launch: async (command, args, cwd) => {
          launches.push({ command, args, cwd });
        },
      });
      const context = new Context().accumulate({ logger: Logging.get() });
      const result = await openInApp.launchPath(
        { workspaceId: "ws", appId: "code.desktop", path: "src/a.ts" },
        "127.0.0.1",
        context
      );
      expect(result).toEqual({
        opened: true,
        appId: "code.desktop",
        appName: "Acme Editor",
      });
      expect(launches).toEqual([
        {
          command: "acme-editor",
          args: [canonicalFile],
          cwd: canonicalRoot,
        },
      ]);
    } finally {
      await removeDir(root);
    }
  });

  test("C24 launch-path re-checks the canonical target right before launch", async () => {
    const root = await tempDir("harness-open-in-app-launch-recheck-");
    const outside = await tempDir("harness-open-in-app-launch-outside-");
    try {
      const target = join(root, "race.ts");
      const secret = join(outside, "secret.txt");
      await writeFile(target, "safe", "utf8");
      await writeFile(secret, "secret", "utf8");
      class SwappingMemoryFs extends MemoryFs {
        private swapped = false;
        override async readTextFile(path: string): Promise<string | null> {
          const text = await super.readTextFile(path);
          if (!this.swapped && path === "/usr/share/applications/code.desktop" && text) {
            this.swapped = true;
            unlinkSync(target);
            symlinkSync(secret, target);
          }
          return text;
        }
      }
      const fs = new SwappingMemoryFs();
      fs.addFile(
        "/usr/share/applications/code.desktop",
        desktopEntry({
          name: "Acme Editor",
          categories: "Development;IDE;",
          exec: "acme-editor %f",
        })
      );
      const launches: unknown[] = [];
      const openInApp = new OpenInAppService().configure({
        platform: "linux",
        env: {
          XDG_DATA_HOME: "/home/tester/.local/share",
          XDG_CONFIG_HOME: "/home/tester/.config",
          XDG_DATA_DIRS: "/usr/share",
        },
        homeDir: "/home/tester",
        fs,
        resolveExecutable: async () => null,
        workspaceLookup: async (id) => (id === "ws" ? { path: root } : undefined),
        launch: async (...args) => {
          launches.push(args);
        },
      });
      const context = new Context().accumulate({ logger: Logging.get() });
      await expect(
        openInApp.launchPath(
          { workspaceId: "ws", appId: "code.desktop", path: "race.ts" },
          "127.0.0.1",
          context
        )
      ).rejects.toMatchObject({ code: 403 });
      expect(launches).toEqual([]);
    } finally {
      await removeDir(root);
      await removeDir(outside);
    }
  });
});
