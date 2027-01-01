import "reflect-metadata";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { withRemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import {
  isLocalPersonRequest,
  type DirectoryPickerOutcome,
  type DirectoryPickerPlan,
} from "../../../src/backend/server/host/DirectoryPickService";
import { bootHarness, request, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HOST_ENV_KEYS = [
  "HARNESS__HOST__MODE",
  "HARNESS__HOST__TOKEN",
  "HARNESS__AUTH__TOKEN",
  "HARNESS__HOST__DESKTOP_SECRET",
  "HARNESS__HOST__DESKTOP__SECRET",
  "HARNESS__HOST__STATIC_ROOT",
  "HARNESS__HOST__STATIC_INDEX",
  "HARNESS__HOST__OPEN__DRY_RUN",
  "HARNESS__HOST__OPEN_DRY_RUN",
] as const;

type HostServer = Awaited<ReturnType<typeof bootHarness>>;

interface OpenInAppSeam {
  configure(options: Record<string, unknown>): unknown;
}

interface DirectoryPickSeam {
  configure(options: Record<string, unknown>): unknown;
  reset(): unknown;
}

async function jsonRequest<T = any>(
  url: string,
  method = "GET",
  body?: unknown,
  headers: Record<string, string> = {}
): Promise<{ status: number; body: T; text: string }> {
  return request<T>(url, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("harness host parity: static shell, auth, directory picker, open-in-app and inventory", () => {
  const previous = new Map<string, string | undefined>();
  let server: HostServer;
  let baseUrl = "";
  let shellRoot = "";
  let workspace = "";
  let workspaceFile = "";
  let directoryPick: DirectoryPickSeam;
  let pickRun: (
    plan: DirectoryPickerPlan,
    signal: AbortSignal
  ) => Promise<DirectoryPickerOutcome> = async () => ({
    code: 1,
    stdout: "",
  });

  beforeAll(async () => {
    for (const key of HOST_ENV_KEYS) {
      previous.set(key, process.env[key]);
      delete process.env[key];
    }

    shellRoot = await mkdtemp(join(tmpdir(), "harness-host-shell-"));
    await writeFile(
      join(shellRoot, "index.html"),
      "<!doctype html><title>host shell</title>",
      "utf8"
    );
    await mkdir(join(shellRoot, "assets"), { recursive: true });
    await writeFile(
      join(shellRoot, "assets", "app.js"),
      "console.log('host shell');",
      "utf8"
    );

    workspace = await mkdtemp(join(tmpdir(), "harness-host-workspace-"));
    workspaceFile = join(workspace, "notes.txt");
    await writeFile(workspaceFile, "notes", "utf8");
    await mkdir(join(workspace, "sub"), { recursive: true });

    process.env.HARNESS__HOST__STATIC_ROOT = shellRoot;
    process.env.HARNESS__HOST__MODE = "web";

    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-2659-host-parity" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);

    const openInApp = Service.get(
      "harness-host-open-in-app"
    ) as unknown as OpenInAppSeam;
    openInApp.configure({
      platform: "linux",
      dryRun: true,
      isFile: async (path: string) => path === "xdg-open",
      isDirectory: async () => false,
      resolveExecutable: async (name: string) =>
        name === "code" ? "/usr/bin/code" : null,
    });

    directoryPick = Service.get(
      "harness-host-directory-pick"
    ) as unknown as DirectoryPickSeam;
    configureDefaultPicker();
  });

  function configureDefaultPicker(): void {
    directoryPick.reset();
    directoryPick.configure({
      platform: "linux",
      env: { DISPLAY: ":99", PATH: "/usr/bin:/bin", HOME: workspace },
      resolveExecutable: async (name: string) =>
        name === "zenity" ? "/usr/bin/zenity" : null,
      isDirectory: async (path: string) =>
        path === workspace || path === join(workspace, "sub"),
      isFile: async (path: string) => path === workspaceFile,
      run: (
        plan: DirectoryPickerPlan,
        signal: AbortSignal
      ): Promise<DirectoryPickerOutcome> => pickRun(plan, signal),
    });
  }

  afterAll(async () => {
    await server?.close();
    await rm(shellRoot, { recursive: true, force: true });
    await rm(workspace, { recursive: true, force: true });
    for (const key of HOST_ENV_KEYS) {
      const value = previous.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("serves the static shell index, nested assets, SPA fallback and 404s under /host/shell", async () => {
    const root = await request(`${baseUrl}/host/shell`);
    expect(root.status).toBe(200);
    expect(root.text).toContain("<title>host shell</title>");

    const script = await request(`${baseUrl}/host/shell/assets/app.js`);
    expect(script.status).toBe(200);
    expect(script.text).toContain("console.log");

    const fallback = await request(`${baseUrl}/host/shell/dashboard/settings`);
    expect(fallback.status).toBe(200);
    expect(fallback.text).toContain("<title>host shell</title>");

    const missing = await request(`${baseUrl}/host/shell/assets/missing.js`);
    expect(missing.status).toBe(404);
  });

  it("lists absolute directories and rejects relative, missing or non-directory picker targets", async () => {
    const listing = await request<Record<string, any>>(
      `${baseUrl}/host/directory/list?path=${encodeURIComponent(workspace)}`
    );
    expect(listing.status).toBe(200);
    expect(listing.body.path).toBe(workspace);
    expect(listing.body.entries.map((entry: any) => entry.name)).toEqual([
      "notes.txt",
      "sub",
    ]);
    expect(
      listing.body.entries.find((entry: any) => entry.name === "sub")?.type
    ).toBe("directory");

    const relative = await request(
      `${baseUrl}/host/directory/list?path=${encodeURIComponent("relative/path")}`
    );
    expect(relative.status).toBe(400);

    const traversal = await request(
      `${baseUrl}/host/directory/list?path=${encodeURIComponent("../../etc")}`
    );
    expect(traversal.status).toBe(400);

    const missing = await request(
      `${baseUrl}/host/directory/list?path=${encodeURIComponent(join(workspace, "missing"))}`
    );
    expect(missing.status).toBe(403);

    const file = await request(
      `${baseUrl}/host/directory/list?path=${encodeURIComponent(workspaceFile)}`
    );
    expect(file.status).toBe(400);
  });

  it("creates a directory child and validates its name and parent", async () => {
    const created = await jsonRequest<string>(
      `${baseUrl}/host/directory/create`,
      "POST",
      { path: workspace, name: "created" }
    );
    expect(created.status).toBe(201);
    expect(created.body).toBe(join(workspace, "created"));

    const duplicate = await jsonRequest(`${baseUrl}/host/directory/create`, "POST", {
      path: workspace,
      name: "created",
    });
    expect(duplicate.status).toBe(409);

    const invalidName = await jsonRequest(
      `${baseUrl}/host/directory/create`,
      "POST",
      { path: workspace, name: "../escape" }
    );
    expect(invalidName.status).toBe(400);

    const missingName = await jsonRequest(
      `${baseUrl}/host/directory/create`,
      "POST",
      { path: workspace }
    );
    expect(missingName.status).toBe(400);
  });

  it("offers the folder chooser only to the local person and returns the chosen folder", async () => {
    expect(
      isLocalPersonRequest({
        headers: withRemoteVisitor(
          {},
          { id: "device-1", label: "phone", terminal: false, access: "full" }
        ),
        socket: { remoteAddress: "127.0.0.1" },
      })
    ).toBe(false);
    expect(
      isLocalPersonRequest({
        headers: {},
        socket: { remoteAddress: "10.0.0.8" },
      })
    ).toBe(false);
    expect(
      isLocalPersonRequest({
        headers: {},
        socket: { remoteAddress: "127.0.0.1" },
      })
    ).toBe(true);

    const available = await request(`${baseUrl}/host/directory/pick`);
    expect(available.status).toBe(200);
    expect(available.body).toEqual({ available: true });

    const chosen = join(workspace, "sub");
    let seen: DirectoryPickerPlan | undefined;
    pickRun = async (plan) => {
      seen = plan;
      return { code: 0, stdout: `${chosen}\n` };
    };
    const picked = await jsonRequest(`${baseUrl}/host/directory/pick`, "POST", {
      path: workspace,
    });
    expect(picked.status).toBe(200);
    expect(picked.body).toEqual({ path: chosen });
    expect(seen?.command).toBe("/usr/bin/zenity");
    expect(seen?.args).toEqual([
      "--file-selection",
      "--directory",
      `--filename=${workspace}/`,
    ]);
    expect(seen?.startPath).toBe(workspace);

    pickRun = async () => ({ code: 1, stdout: "" });
    const cancelled = await jsonRequest(
      `${baseUrl}/host/directory/pick`,
      "POST",
      {}
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.body).toEqual({ path: null });

    const relative = await jsonRequest(
      `${baseUrl}/host/directory/pick`,
      "POST",
      { path: "relative/folder" }
    );
    expect(relative.status).toBe(400);
    const missing = await jsonRequest(
      `${baseUrl}/host/directory/pick`,
      "POST",
      { path: join(workspace, "missing") }
    );
    expect(missing.status).toBe(400);
  });

  it("offers the file chooser with an optional kind and validates kind, start and answer", async () => {
    const invalidGet = await request(`${baseUrl}/host/directory/pick?kind=drive`);
    expect(invalidGet.status).toBe(400);
    const invalidPost = await jsonRequest(`${baseUrl}/host/directory/pick`, "POST", { kind: "drive" });
    expect(invalidPost.status).toBe(400);

    const available = await request(`${baseUrl}/host/directory/pick?kind=file`);
    expect(available.status).toBe(200);
    expect(available.body).toEqual({ available: true });

    let seen: DirectoryPickerPlan | undefined;
    pickRun = async (plan) => {
      seen = plan;
      return { code: 0, stdout: `${workspaceFile}\n` };
    };
    const picked = await jsonRequest(`${baseUrl}/host/directory/pick`, "POST", {
      path: workspaceFile,
      kind: "file",
    });
    expect(picked.status).toBe(200);
    expect(picked.body).toEqual({ path: workspaceFile });
    expect(seen?.command).toBe("/usr/bin/zenity");
    expect(seen?.args).toEqual(["--file-selection", `--filename=${workspace}/`]);
    expect(seen?.startPath).toBe(workspace);

    pickRun = async () => ({ code: 0, stdout: `${workspace}\n` });
    const wrongKind = await jsonRequest(`${baseUrl}/host/directory/pick`, "POST", { kind: "file" });
    expect(wrongKind.status).toBe(200);
    expect(wrongKind.body).toEqual({ path: null });

    const missing = await jsonRequest(`${baseUrl}/host/directory/pick`, "POST", {
      path: join(workspace, "missing.txt"),
      kind: "file",
    });
    expect(missing.status).toBe(400);
    configureDefaultPicker();
  });

  it("reports the folder chooser unavailable without a graphical session", async () => {
    directoryPick.configure({ env: { PATH: "/usr/bin" } });
    try {
      const available = await request(`${baseUrl}/host/directory/pick`);
      expect(available.status).toBe(200);
      expect(available.body).toEqual({ available: false });
      const refused = await jsonRequest(
        `${baseUrl}/host/directory/pick`,
        "POST",
        {}
      );
      expect(refused.status).toBe(503);
    } finally {
      directoryPick.configure({
        env: { DISPLAY: ":99", PATH: "/usr/bin:/bin", HOME: workspace },
      });
    }
  });

  it("opens one chooser at a time and aborts it when the request is dropped", async () => {
    let aborted = false;
    let started!: () => void;
    const open = new Promise<void>((resolve) => {
      started = resolve;
    });
    pickRun = (_plan, signal) =>
      new Promise<DirectoryPickerOutcome>((resolve) => {
        started();
        signal.addEventListener(
          "abort",
          () => {
            aborted = true;
            resolve({ code: 1, stdout: "" });
          },
          { once: true }
        );
      });
    const controller = new AbortController();
    const first = fetch(`${baseUrl}/host/directory/pick`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
      signal: controller.signal,
    }).catch((error: unknown) => error);
    await open;
    const second = await jsonRequest(
      `${baseUrl}/host/directory/pick`,
      "POST",
      {}
    );
    expect(second.status).toBe(409);
    controller.abort();
    await first;
    for (let turn = 0; turn < 100 && !aborted; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(aborted).toBe(true);

    pickRun = async () => ({ code: 0, stdout: workspace });
    const again = await jsonRequest(
      `${baseUrl}/host/directory/pick`,
      "POST",
      {}
    );
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ path: workspace });
  });

  it("passes the language environment to the chooser child process", async () => {
    const script = join(workspace, "fake-zenity.sh");
    const envFile = join(workspace, "picker-env.txt");
    await writeFile(
      script,
      `#!/bin/sh\nprintf '%s\\n' "$LANG" "$LC_ALL" "$LANGUAGE" "$LC_CTYPE" "$LC_MESSAGES" > '${envFile}'\nprintf '%s\\n' '${workspace}'\n`,
      "utf8"
    );
    await chmod(script, 0o755);
    directoryPick.reset();
    directoryPick.configure({
      platform: "linux",
      env: {
        DISPLAY: ":99",
        PATH: "/usr/bin:/bin",
        HOME: workspace,
        LANG: "xx_LANG.UTF-8",
        LC_ALL: "xx_ALL.UTF-8",
        LANGUAGE: "xx_LANGUAGE",
        LC_CTYPE: "xx_CTYPE.UTF-8",
        LC_MESSAGES: "xx_MESSAGES.UTF-8",
      },
      resolveExecutable: async (name: string) =>
        name === "zenity" ? script : null,
      isDirectory: async (path: string) => path === workspace,
    });
    try {
      const picked = await jsonRequest(`${baseUrl}/host/directory/pick`, "POST", {});
      expect(picked.status).toBe(200);
      expect(picked.body).toEqual({ path: workspace });
      const written = await readFile(envFile, "utf8");
      expect(written).toContain("xx_LANG.UTF-8");
      expect(written).toContain("xx_ALL.UTF-8");
      expect(written).toContain("xx_LANGUAGE");
      expect(written).toContain("xx_CTYPE.UTF-8");
      expect(written).toContain("xx_MESSAGES.UTF-8");
    } finally {
      configureDefaultPicker();
    }
  });

  it("answers 409 to a second chooser request while the first prepares", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let resolving!: () => void;
    const resolvingStarted = new Promise<void>((resolve) => {
      resolving = resolve;
    });
    directoryPick.configure({
      resolveExecutable: async (name: string) => {
        if (name === "zenity") {
          resolving();
          await gate;
          return "/usr/bin/zenity";
        }
        return null;
      },
    });
    try {
      pickRun = async () => ({ code: 1, stdout: "" });
      const first = jsonRequest(`${baseUrl}/host/directory/pick`, "POST", {});
      await resolvingStarted;
      const second = await jsonRequest(`${baseUrl}/host/directory/pick`, "POST", {});
      expect(second.status).toBe(409);
      release();
      const firstAnswer = await first;
      expect(firstAnswer.status).toBe(200);
    } finally {
      release();
      configureDefaultPicker();
    }
  });

  it("frees the chooser place when the preparation fails", async () => {
    directoryPick.configure({
      resolveExecutable: async () => null,
    });
    try {
      const unavailable = await jsonRequest(
        `${baseUrl}/host/directory/pick`,
        "POST",
        {}
      );
      expect(unavailable.status).toBe(503);
      pickRun = async () => ({ code: 0, stdout: `${workspace}\n` });
      configureDefaultPicker();
      const next = await jsonRequest(`${baseUrl}/host/directory/pick`, "POST", {});
      expect(next.status).toBe(200);
      expect(next.body).toEqual({ path: workspace });
    } finally {
      configureDefaultPicker();
    }
  });

  it("resolves the injected open-in-app catalog and opens a path in dry-run mode", async () => {
    const apps = await request<Array<Record<string, any>>>(`${baseUrl}/host/apps`);
    expect(apps.status).toBe(200);
    expect(apps.body).toEqual([
      { id: "vscode", name: "Visual Studio Code" },
      { id: "file-manager", name: "File Manager" },
    ]);

    const opened = await jsonRequest<Record<string, any>>(
      `${baseUrl}/host/open`,
      "POST",
      { path: workspaceFile }
    );
    expect(opened.status).toBe(201);
    expect(opened.body).toMatchObject({
      opened: true,
      app: "file-manager",
      path: workspaceFile,
      action: "open",
      dryRun: true,
    });

    const revealed = await jsonRequest<Record<string, any>>(
      `${baseUrl}/host/open`,
      "POST",
      { app: "vscode", path: workspaceFile, action: "reveal" }
    );
    expect(revealed.status).toBe(201);
    expect(revealed.body).toMatchObject({ app: "vscode", dryRun: true });

    const relative = await jsonRequest(`${baseUrl}/host/open`, "POST", {
      path: "notes.txt",
    });
    expect(relative.status).toBe(400);

    const missing = await jsonRequest(`${baseUrl}/host/open`, "POST", {
      path: join(workspace, "missing.txt"),
    });
    expect(missing.status).toBe(404);

    const unknownApp = await jsonRequest(`${baseUrl}/host/open`, "POST", {
      app: "bogus",
      path: workspaceFile,
    });
    expect(unknownApp.status).toBe(400);
  });

  it("serves the plugin inventory snapshot matching the live loader statuses", async () => {
    const route = await request<Record<string, any>>(`${baseUrl}/host/plugins`);
    expect(route.status).toBe(200);
    expect(route.body.trustModel).toBe("process");

    const statuses = await server.loader.status();
    expect(route.body.plugins.map((plugin: any) => plugin.name)).toEqual(
      statuses.map((status) => status.name)
    );
    expect(route.body.total).toBe(statuses.length);
    expect(route.body.enabled).toBe(
      statuses.filter((status) => status.enabled).length
    );
    expect(route.body.disabled).toBe(
      statuses.filter((status) => !status.enabled).length
    );

    const alias = await request<Record<string, any>>(
      `${baseUrl}/host/plugins/inventory`
    );
    expect(alias.status).toBe(200);
    expect(alias.body).toEqual(route.body);
  });

  it("enforces bearer-token auth on the host surface", async () => {
    process.env.HARNESS__HOST__TOKEN = "host-token";

    const missing = await request(`${baseUrl}/host/plugins`);
    expect(missing.status).toBe(401);

    const invalid = await request(`${baseUrl}/host/plugins`, {
      headers: { authorization: "Bearer wrong-token" },
    });
    expect(invalid.status).toBe(401);

    const valid = await request(`${baseUrl}/host/plugins`, {
      headers: { authorization: "Bearer host-token" },
    });
    expect(valid.status).toBe(200);

    delete process.env.HARNESS__HOST__TOKEN;
  });

  it("enforces the desktop secret header and rejects a wrong secret", async () => {
    process.env.HARNESS__HOST__DESKTOP_SECRET = "desktop-secret";

    const missing = await request(`${baseUrl}/host/plugins`);
    expect(missing.status).toBe(401);

    const wrong = await request(`${baseUrl}/host/plugins`, {
      headers: { "x-harness-desktop-secret": "not-the-secret" },
    });
    expect(wrong.status).toBe(401);

    const valid = await request(`${baseUrl}/host/plugins`, {
      headers: { "x-harness-desktop-secret": "desktop-secret" },
    });
    expect(valid.status).toBe(200);

    delete process.env.HARNESS__HOST__DESKTOP_SECRET;
  });
});
