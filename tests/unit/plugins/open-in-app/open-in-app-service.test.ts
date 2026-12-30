/**
 * @module tests/unit/plugins/open-in-app/open-in-app-service.test
 * @description OpenInAppService discovery, icon, validation, loopback and launch proof.
 */
import "reflect-metadata";
import { Context } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import {
  OpenInAppService,
  validateLaunchBody,
} from "../../../../plugins/open-in-app/src/backend/services/OpenInAppService.js";
import { decideOpenInAppAccess } from "../../../../plugins/open-in-app/src/backend/loopback.js";
import { OPEN_IN_APP_ID_PATTERN } from "../../../../plugins/open-in-app/src/shared/contracts.js";
import {
  OpenInAppForbiddenError,
  OpenInAppLaunchError,
  OpenInAppNotFoundError,
  OpenInAppValidationError,
} from "../../../../plugins/open-in-app/src/shared/errors.js";
import { MemoryFs, desktopEntry } from "./support.js";
import { describe, test, expect } from "vitest";

const HOME = "/home/tester";
const ENV = {
  XDG_DATA_HOME: `${HOME}/.local/share`,
  XDG_CONFIG_HOME: `${HOME}/.config`,
  XDG_DATA_DIRS: "/usr/share",
};
const WORKSPACE_PATH = "/workspaces/acme";

function fixtureFs(withWorkspace = true): MemoryFs {
  const fs = new MemoryFs();
  const dir = "/usr/share/applications";
  fs.addFile(
    `${dir}/files.desktop`,
    desktopEntry({ name: "Files", categories: "FileManager;", exec: "nautilus %U" })
  );
  fs.addFile(
    `${dir}/terminal.desktop`,
    desktopEntry({
      name: "Acme Terminal",
      categories: "TerminalEmulator;",
      exec: "acme-term",
    })
  );
  fs.addFile(
    `${dir}/code.desktop`,
    desktopEntry({
      name: "Acme Editor",
      categories: "Development;IDE;",
      exec: "acme-editor %f",
      icon: "acme-editor",
    })
  );
  fs.addFile(
    `${dir}/noicon.desktop`,
    desktopEntry({
      name: "No Icon Editor",
      categories: "Development;IDE;",
      exec: "noicon %f",
      icon: "missing-icon",
    })
  );
  fs.addFile("/usr/share/pixmaps/acme-editor.png", new Uint8Array([9, 8, 7]));
  if (withWorkspace) fs.addDir(WORKSPACE_PATH);
  return fs;
}

function context(): Context<any> {
  return new Context().accumulate({ logger: Logging.get() });
}

function service(
  options: {
    fs?: MemoryFs;
    launch?: (command: string, args: readonly string[], cwd: string) => Promise<void>;
    workspaceLookup?: (id: string) => Promise<{ path: string } | undefined>;
    lookupSpy?: () => void;
  } = {}
): OpenInAppService {
  const fs = options.fs ?? fixtureFs();
  return new OpenInAppService().configure({
    platform: "linux",
    env: ENV,
    homeDir: HOME,
    fs,
    resolveExecutable: async () => null,
    workspaceLookup: async (id) => {
      options.lookupSpy?.();
      if (options.workspaceLookup) return options.workspaceLookup(id);
      return id === "ws" ? { path: WORKSPACE_PATH } : undefined;
    },
    launch: options.launch ?? (async () => undefined),
  });
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error("Expected the promise to reject");
    },
    (error: unknown) => error
  );
}

describe("OpenInAppService apps and icons", () => {
  test("C5 the apps response carries only discovered ids names kinds and icon urls", async () => {
    const openInApp = service();
    const response = await openInApp.apps(context());
    expect(response.apps.map((app) => app.kind)).toEqual([
      "file-manager",
      "terminal",
      "editor",
      "editor",
    ]);
    expect(response.apps.map((app) => app.name)).toEqual([
      "Files",
      "Acme Terminal",
      "Acme Editor",
      "No Icon Editor",
    ]);
    for (const app of response.apps) {
      expect(Object.keys(app).sort()).toEqual(["icon", "id", "kind", "name"]);
      expect(OPEN_IN_APP_ID_PATTERN.test(app.id)).toBe(true);
      expect(app.icon === null || app.icon === `/open-in-app/apps/${app.id}/icon`).toBe(true);
    }
    const byId = new Map(response.apps.map((app) => [app.id, app]));
    expect(byId.get("code.desktop")?.icon).toBe("/open-in-app/apps/code.desktop/icon");
    expect(byId.get("noicon.desktop")?.icon).toBeNull();
    const serialized = JSON.stringify(response);
    for (const field of ["command", "args", "cwd", "path"]) {
      expect(serialized).not.toContain(`"${field}"`);
    }
    expect(serialized).not.toContain("acme-editor");
    expect(serialized).not.toContain("/usr/share");
  });

  test("C5 the icon route serves the app's own icon bytes and 404s when absent", async () => {
    const openInApp = service();
    const icon = await openInApp.icon("code.desktop", context());
    expect(icon.contentType).toBe("image/png");
    expect(Array.from(icon.bytes)).toEqual([9, 8, 7]);

    const unknown = await rejection(openInApp.icon("gone.desktop", context()));
    expect(unknown).toBeInstanceOf(OpenInAppNotFoundError);
    expect((unknown as OpenInAppNotFoundError).code).toBe(404);

    const missing = await rejection(openInApp.icon("noicon.desktop", context()));
    expect(missing).toBeInstanceOf(OpenInAppNotFoundError);
    expect((missing as OpenInAppNotFoundError).code).toBe(404);
  });
});

describe("OpenInAppService launch contract", () => {
  test("C9 the launch body accepts only workspaceId and a discovered appId", async () => {
    const launches: Array<{ command: string; args: readonly string[]; cwd: string }> = [];
    const openInApp = service({
      launch: async (command, args, cwd) => {
        launches.push({ command, args, cwd });
      },
    });
    const invalidBodies: unknown[] = [
      null,
      "string",
      [],
      {},
      { workspaceId: "ws" },
      { appId: "code.desktop" },
      { workspaceId: "", appId: "code.desktop" },
      { workspaceId: "ws", appId: "" },
      { workspaceId: 42, appId: "code.desktop" },
      { workspaceId: "ws", appId: 42 },
      { workspaceId: "ws", appId: "code.desktop", path: "/etc" },
      { workspaceId: "ws", appId: "code.desktop", command: "rm" },
      { workspaceId: "ws", appId: "code.desktop", cwd: "/tmp" },
    ];
    for (const body of invalidBodies) {
      const error = await rejection(openInApp.launch(body, "127.0.0.1", context()));
      expect(error).toBeInstanceOf(OpenInAppValidationError);
      expect((error as OpenInAppValidationError).code).toBe(400);
    }
    expect(validateLaunchBody({ workspaceId: "ws", appId: "code.desktop" })).toEqual({
      workspaceId: "ws",
      appId: "code.desktop",
    });

    const unknownWorkspace = await rejection(
      openInApp.launch({ workspaceId: "missing", appId: "code.desktop" }, "127.0.0.1", context())
    );
    expect(unknownWorkspace).toBeInstanceOf(OpenInAppNotFoundError);
    expect((unknownWorkspace as OpenInAppNotFoundError).code).toBe(404);

    const undiscovered = await rejection(
      openInApp.launch({ workspaceId: "ws", appId: "gone.desktop" }, "127.0.0.1", context())
    );
    expect(undiscovered).toBeInstanceOf(OpenInAppValidationError);
    expect((undiscovered as OpenInAppValidationError).code).toBe(400);
    expect(String((undiscovered as Error).message)).toContain("gone.desktop");
    expect(launches).toEqual([]);
  });

  test("C11 launch refuses every non-loopback peer with 403 before any lookup", async () => {
    for (const address of [
      "127.0.0.1",
      "127.0.0.2",
      "::1",
      "0:0:0:0:0:0:0:1",
      "::ffff:127.0.0.1",
    ]) {
      expect(decideOpenInAppAccess(address).allowed).toBe(true);
    }
    for (const address of [undefined, null, "", "10.0.0.5", "192.168.1.4", "203.0.113.9"]) {
      expect(decideOpenInAppAccess(address).allowed).toBe(false);
    }

    let lookups = 0;
    let launches = 0;
    const openInApp = service({
      lookupSpy: () => {
        lookups += 1;
      },
      launch: async () => {
        launches += 1;
      },
    });
    for (const address of ["10.0.0.5", "192.168.1.4", "203.0.113.9", undefined]) {
      const error = await rejection(
        openInApp.launch({ workspaceId: "ws", appId: "code.desktop" }, address, context())
      );
      expect(error).toBeInstanceOf(OpenInAppForbiddenError);
      expect((error as OpenInAppForbiddenError).code).toBe(403);
    }
    expect(lookups).toBe(0);
    expect(launches).toBe(0);
  });

  test("C8 launches the discovered app once with its command and workspace folder", async () => {
    const launches: Array<{ command: string; args: readonly string[]; cwd: string }> = [];
    const openInApp = service({
      launch: async (command, args, cwd) => {
        launches.push({ command, args, cwd });
      },
    });
    const result = await openInApp.launch(
      { workspaceId: "ws", appId: "code.desktop" },
      "127.0.0.1",
      context()
    );
    expect(result).toEqual({
      opened: true,
      appId: "code.desktop",
      appName: "Acme Editor",
    });
    expect(launches).toEqual([
      { command: "acme-editor", args: [WORKSPACE_PATH], cwd: WORKSPACE_PATH },
    ]);
  });

  test("C12 a failed launch reports the application name and the reason as 502", async () => {
    const failing = service({
      launch: async () => {
        throw new Error("spawn acme-editor ENOENT");
      },
    });
    const failure = await rejection(
      failing.launch({ workspaceId: "ws", appId: "code.desktop" }, "127.0.0.1", context())
    );
    expect(failure).toBeInstanceOf(OpenInAppLaunchError);
    expect((failure as OpenInAppLaunchError).code).toBe(502);
    expect(String((failure as Error).message)).toContain("Acme Editor");
    expect(String((failure as Error).message)).toContain("spawn acme-editor ENOENT");
    expect(failure).not.toHaveProperty("opened");

    const missingFolder = service({ fs: fixtureFs(false) });
    const gone = await rejection(
      missingFolder.launch({ workspaceId: "ws", appId: "code.desktop" }, "127.0.0.1", context())
    );
    expect(gone).toBeInstanceOf(OpenInAppLaunchError);
    expect((gone as OpenInAppLaunchError).code).toBe(502);
    expect(String((gone as Error).message)).toContain("Acme Editor");
    expect(String((gone as Error).message)).toContain("no longer available");
  });
});
