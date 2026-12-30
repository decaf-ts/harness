import "reflect-metadata";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Context } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import {
  DIRECTORY_TOKEN,
  FILE_MANAGER_ID,
  OPEN_IN_APP_CATALOG,
  PATH_TOKEN,
  findOpenInAppApp,
} from "../../../../src/backend/server/host/open-in-app/catalog";
import {
  buildLaunchArgs,
  resolveOpenInAppCatalog,
} from "../../../../src/backend/server/host/open-in-app/resolver";
import { OpenInAppService } from "../../../../src/backend/server/host/open-in-app/OpenInAppService";
import { HostError } from "../../../../src/backend/server/host/errors";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error("Expected the promise to reject, but it resolved");
    },
    (error: unknown) => error
  );
}

describe("open-in-app catalog resolution", () => {
  it("resolves a bin locator through the injected executable resolver", async () => {
    const catalogs = await resolveOpenInAppCatalog({
      platform: "linux",
      resolveExecutable: async (name) =>
        name === "code" ? "/usr/bin/code" : null,
      isFile: async () => false,
      isDirectory: async () => false,
    });
    expect([...catalogs.keys()]).toEqual(["vscode"]);
    expect(catalogs.get("vscode")).toMatchObject({
      id: "vscode",
      name: "Visual Studio Code",
      command: "/usr/bin/code",
      args: [PATH_TOKEN],
    });
  });

  it("resolves a darwin bundle locator only when the bundle directory exists", async () => {
    const bundle = "/Applications/Visual Studio Code.app";
    const catalogs = await resolveOpenInAppCatalog({
      platform: "darwin",
      resolveExecutable: async () => null,
      isFile: async () => false,
      isDirectory: async (path) => path === bundle,
    });
    expect([...catalogs.keys()]).toEqual(["vscode"]);
    expect(catalogs.get("vscode")).toMatchObject({
      command: "open",
      args: ["-a", bundle, PATH_TOKEN],
    });
  });

  it("resolves a command locator and keeps its reveal arguments", async () => {
    const catalogs = await resolveOpenInAppCatalog({
      platform: "linux",
      resolveExecutable: async () => null,
      isFile: async (path) => path === "xdg-open",
      isDirectory: async () => false,
    });
    expect([...catalogs.keys()]).toEqual([FILE_MANAGER_ID]);
    expect(catalogs.get(FILE_MANAGER_ID)).toMatchObject({
      command: "xdg-open",
      args: [PATH_TOKEN],
      revealArgs: [DIRECTORY_TOKEN],
    });
  });

  it("drops entries whose platform locator cannot be resolved", async () => {
    const catalogs = await resolveOpenInAppCatalog({
      platform: "linux",
      resolveExecutable: async () => null,
      isFile: async () => false,
      isDirectory: async () => false,
    });
    expect(catalogs.size).toBe(0);
  });

  it("substitutes {path} and {dir} without touching other arguments", () => {
    expect(
      buildLaunchArgs(["-R", PATH_TOKEN, DIRECTORY_TOKEN, "--fixed"], "/tmp/ws/a.txt")
    ).toEqual(["-R", "/tmp/ws/a.txt", "/tmp/ws", "--fixed"]);
    const parent = "/tmp/ws/a.txt";
    expect(buildLaunchArgs([DIRECTORY_TOKEN], parent)).toEqual([dirname(parent)]);
  });

  it("exposes the file-manager catalog entry as the default app", () => {
    expect(findOpenInAppApp(FILE_MANAGER_ID)?.name).toBe("File Manager");
    expect(findOpenInAppApp("missing")).toBeUndefined();
    expect(OPEN_IN_APP_CATALOG.map((app) => app.id)).toEqual([
      "vscode",
      "cursor",
      FILE_MANAGER_ID,
    ]);
  });
});

describe("OpenInAppService validation and dry-run", () => {
  let root = "";
  let file = "";
  let ctx: Context<any>;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "harness-open-in-app-"));
    file = join(root, "notes.txt");
    await writeFile(file, "notes", "utf8");
    ctx = new Context().accumulate({ logger: Logging.get() });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  function service(dryRun: boolean, launch?: (c: string, a: readonly string[]) => Promise<void>) {
    return new OpenInAppService().configure({
      platform: "linux",
      dryRun,
      isFile: async (path) => path === "xdg-open",
      isDirectory: async () => false,
      resolveExecutable: async () => null,
      ...(launch === undefined ? {} : { launch }),
    });
  }

  it("rejects missing, relative, nonexistent, unknown-app and invalid-action requests", async () => {
    const opener = service(true);

    const missingPath = await rejection(
      opener.open({ path: "" }, ctx)
    );
    expect((missingPath as HostError).reason).toBe("HOST_BAD_REQUEST");

    const relative = await rejection(opener.open({ path: "relative/notes.txt" }, ctx));
    expect((relative as HostError).reason).toBe("HOST_BAD_REQUEST");
    expect((relative as HostError).code).toBe(400);

    const nonexistent = await rejection(
      opener.open({ path: join(root, "missing.txt") }, ctx)
    );
    expect((nonexistent as HostError).reason).toBe("HOST_NOT_FOUND");
    expect((nonexistent as HostError).code).toBe(404);

    const unknownApp = await rejection(
      opener.open({ app: "bogus", path: file }, ctx)
    );
    expect((unknownApp as HostError).reason).toBe("HOST_BAD_REQUEST");

    const invalidAction = await rejection(
      opener.open({ path: file, action: "delete" as any }, ctx)
    );
    expect((invalidAction as HostError).reason).toBe("HOST_BAD_REQUEST");
  });

  it("returns a dry-run receipt without spawning the injected launcher", async () => {
    const calls: Array<{ command: string; args: readonly string[] }> = [];
    const opener = service(true, async (command, args) => {
      calls.push({ command, args });
      throw new Error("the launcher must not run during a dry run");
    });

    const result = await opener.open({ path: file }, ctx);
    expect(result).toEqual({
      opened: true,
      app: FILE_MANAGER_ID,
      path: file,
      action: "open",
      dryRun: true,
    });
    expect(calls).toEqual([]);
  });

  it("launches the resolved command with substituted args and honours reveal", async () => {
    const calls: Array<{ command: string; args: readonly string[] }> = [];
    const opener = service(false, async (command, args) => {
      calls.push({ command, args });
    });

    const opened = await opener.open({ path: file }, ctx);
    expect(opened.dryRun).toBe(false);
    expect(calls).toEqual([{ command: "xdg-open", args: [file] }]);

    const revealed = await opener.open({ path: file, action: "reveal" }, ctx);
    expect(revealed.action).toBe("reveal");
    expect(calls[1]).toEqual({ command: "xdg-open", args: [root] });
  });

  it("launches a selected app from the resolved catalog", async () => {
    const calls: Array<{ command: string; args: readonly string[] }> = [];
    const opener = new OpenInAppService().configure({
      platform: "linux",
      dryRun: false,
      isFile: async () => false,
      isDirectory: async () => false,
      resolveExecutable: async (name) =>
        name === "code" ? "/usr/bin/code" : null,
      launch: async (command, args) => {
        calls.push({ command, args });
      },
    });

    const result = await opener.open({ app: "vscode", path: file }, ctx);
    expect(result.app).toBe("vscode");
    expect(calls).toEqual([{ command: "/usr/bin/code", args: [file] }]);
    expect(await opener.apps(ctx)).toEqual([
      { id: "vscode", name: "Visual Studio Code" },
    ]);
  });

  it("wraps a launcher failure as HOST_OPEN_FAILED", async () => {
    const opener = service(false, async () => {
      throw new Error("spawn refused");
    });
    const failure = await rejection(opener.open({ path: file }, ctx));
    expect((failure as HostError).reason).toBe("HOST_OPEN_FAILED");
    expect((failure as HostError).code).toBe(502);
  });
});
