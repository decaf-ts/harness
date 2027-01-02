import "reflect-metadata";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { REMOTE_VISITOR, type RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { Service } from "@decaf-ts/core";
import { APPROVAL_ACCESS_SERVICE_KEY } from "@decaf-ts/harness-plugin-sdk/shared";
import { HarnessHomeController } from "../../../src/backend/server/controllers/harness-home.controller";
import { remoteRouteAllowed } from "../../../src/backend/server/remote/policy";
import { readHarnessHomeConfig, writeHarnessHomeConfig } from "../../../src/backend/core/home/record";
import { configureHarnessHomeLocation, harnessHomeConfigFile } from "../../../src/backend/core/home/locations";
import { setResolvedHarnessHome } from "../../../src/backend/core/config";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";
import { removeDir, tempDir, waitFor } from "../../unit/core/tools/support";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

const TOKEN = "folders-integration-token";
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
delete process.env.HARNESS__HOME;

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

describe("harness server integration: the global folder", () => {
  const roots: string[] = [];
  const servers: Array<Awaited<ReturnType<typeof bootHarness>>> = [];
  const originalHome = process.env.HOME;
  const originalXdg = process.env.XDG_CONFIG_HOME;

  async function layout(): Promise<{ root: string; homeDir: string; configDir: string; defaultHome: string }> {
    const root = await tempDir("harness-folders-");
    roots.push(root);
    const homeDir = join(root, "user");
    const configDir = join(root, "config");
    await mkdir(homeDir, { recursive: true });
    await mkdir(configDir, { recursive: true });
    process.env.HOME = homeDir;
    process.env.XDG_CONFIG_HOME = configDir;
    setResolvedHarnessHome(undefined);
    return { root, homeDir, configDir, defaultHome: join(homeDir, ".decaf-harness") };
  }

  async function boot(alias: string, root: string): Promise<string> {
    const server = await bootHarness({
      persistence: { adapter: "fs", alias, root: join(root, "data", alias) } as never,
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      enabledPlugins: [],
    });
    servers.push(server);
    return serverUrl(server);
  }

  async function close(server: Awaited<ReturnType<typeof bootHarness>>): Promise<void> {
    const index = servers.indexOf(server);
    if (index >= 0) servers.splice(index, 1);
    await server.close().catch(() => undefined);
    resetHarnessProcessState();
  }

  function auth(init: RequestInit = {}): RequestInit {
    return {
      ...init,
      headers: {
        ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
        authorization: `Bearer ${TOKEN}`,
        ...(init.headers ?? {}),
      },
    };
  }

  afterEach(async () => {
    while (servers.length) await servers.pop()!.close().catch(() => undefined);
    resetHarnessProcessState();
    configureHarnessHomeLocation(undefined);
    setResolvedHarnessHome(undefined);
    while (roots.length) await removeDir(roots.pop()!);
    if (originalHome === undefined) delete process.env.HOME;
    else process.env.HOME = originalHome;
    if (originalXdg === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = originalXdg;
  });

  afterAll(() => {
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
  });

  it("reads the home state and refuses a missing credential with 401", async () => {
    const { root, defaultHome } = await layout();
    const base = await boot("folders-read", root);
    const anonymous = await request(`${base}/harness-home`);
    expect(anonymous.status).toBe(401);
    const answer = await request<Record<string, unknown>>(`${base}/harness-home`, auth());
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({
      home: defaultHome,
      source: "default",
      readOnly: false,
      pending: null,
      restartRequired: false,
      error: null,
      errorPath: null,
      setsAsideEarlier: false,
      defaultHome,
    });
  });

  it("refuses a limited device with 403 and allows a full one", async () => {
    const { root } = await layout();
    const limited: RemoteVisitor = { id: "device-1", label: "Phone", terminal: false, access: "limited" };
    const full: RemoteVisitor = { id: "device-2", label: "Laptop", terminal: false, access: "full" };
    expect(remoteRouteAllowed("PUT", "/harness-home", limited)).toBe(false);
    expect(remoteRouteAllowed("GET", "/harness-home", limited)).toBe(false);
    expect(remoteRouteAllowed("PUT", "/workspace-settings", limited)).toBe(false);
    expect(remoteRouteAllowed("PUT", "/harness-home", full)).toBe(true);
    expect(remoteRouteAllowed("PUT", "/workspace-settings", full)).toBe(true);

    await boot("folders-remote", root);
    await Service.get<{ bind(host: string): void } & Service>(
      APPROVAL_ACCESS_SERVICE_KEY
    ).bind("127.0.0.1");
    const controller = new HarnessHomeController();
    const target = join(root, "full-device-home");
    let refused: unknown;
    try {
      await controller.choose(
        { path: target },
        { [REMOTE_VISITOR]: limited } as unknown as Record<string, string>
      );
    } catch (error) {
      refused = error;
    }
    expect((refused as { code?: number; name?: string } | undefined)?.code).toBe(403);
    expect(String((refused as { message?: string } | undefined)?.message)).toContain("may not change the folders");
    const allowed = await controller.choose(
      { path: target },
      {
        [REMOTE_VISITOR]: full,
        authorization: `Bearer ${TOKEN}`,
      } as unknown as Record<string, string>
    );
    expect(allowed.pending).toBe(target);
    expect(allowed.restartRequired).toBe(true);
  });

  it("refuses an invalid folder with 400 and stores nothing", async () => {
    const { root, homeDir } = await layout();
    const base = await boot("folders-invalid", root);
    const nonEmpty = join(root, "not-empty");
    await mkdir(nonEmpty, { recursive: true });
    await writeFile(join(nonEmpty, "file.txt"), "x", "utf8");
    const cases: Array<[string, string]> = [
      ["", "HARNESS_HOME_EMPTY"],
      ["relative/home", "HARNESS_HOME_RELATIVE"],
      [nonEmpty, "HARNESS_HOME_NOT_EMPTY"],
      ["/etc/decaf-harness", "HARNESS_HOME_FORBIDDEN"],
    ];
    for (const [path, reason] of cases) {
      const answer = await request<Record<string, unknown>>(
        `${base}/harness-home`,
        auth({ method: "PUT", body: JSON.stringify({ path }) })
      );
      expect(answer.status, `${path}: ${answer.text}`).toBe(400);
      expect(answer.body.reason).toBe(reason);
    }
    const configFile = join(root, "config", "decaf-harness", "home.json");
    expect(existsSync(configFile)).toBe(false);
    const state = await request<Record<string, unknown>>(`${base}/harness-home`, auth());
    expect(state.body.home).toBe(join(homeDir, ".decaf-harness"));
    expect(state.body.restartRequired).toBe(false);
  });

  it("answers 200 and waits for a restart when a valid folder is chosen", async () => {
    const { root, homeDir, configDir } = await layout();
    const defaultHome = join(homeDir, ".decaf-harness");
    const base = await boot("folders-choose", root);
    await mkdir(defaultHome, { recursive: true });
    await writeFile(join(defaultHome, "commands-note.txt"), "keep me\n", "utf8");
    const target = join(root, "next-home");
    const chosen = await request<Record<string, unknown>>(
      `${base}/harness-home`,
      auth({ method: "PUT", body: JSON.stringify({ path: target }) })
    );
    expect(chosen.status, chosen.text).toBe(200);
    expect(chosen.body).toMatchObject({
      home: defaultHome,
      pending: target,
      restartRequired: true,
      readOnly: false,
      error: null,
    });
    expect(existsSync(target)).toBe(false);
    const configFile = harnessHomeConfigFile({ env: process.env, homeDir, platform: process.platform });
    expect(configFile.startsWith(configDir)).toBe(true);
    expect((await readHarnessHomeConfig({ env: process.env, homeDir }))?.home).toBe(target);
    await close(servers[0]);

    const secondBase = await boot("folders-choose-2", root);
    const after = await request<Record<string, unknown>>(`${secondBase}/harness-home`, auth());
    expect(after.status).toBe(200);
    expect(after.body).toMatchObject({
      home: target,
      source: "choice",
      pending: null,
      restartRequired: false,
      error: null,
    });
    expect(await readFile(join(target, "commands-note.txt"), "utf8")).toBe("keep me\n");
    expect(await readFile(join(defaultHome, "commands-note.txt"), "utf8")).toBe("keep me\n");
  });

  it("keeps the desktop app folder and record apart from a source run on the same HOME", async () => {
    const { root, homeDir, configDir } = await layout();
    const sourceDefault = join(homeDir, ".decaf-harness");
    const appDefault = join(root, "data", "decaf-harness", "home");
    const appRecord = join(configDir, "decaf-harness", "desktop-home.json");
    const sourceRecord = join(configDir, "decaf-harness", "home.json");
    await mkdir(appDefault, { recursive: true });
    await writeFile(join(appDefault, "keep.txt"), "desktop\n", "utf8");

    const sourceBase = await boot("folders-source", root);
    const sourceState = await request<Record<string, unknown>>(`${sourceBase}/harness-home`, auth());
    expect(sourceState.status).toBe(200);
    expect(sourceState.body).toMatchObject({
      home: sourceDefault,
      defaultHome: sourceDefault,
      source: "default",
      readOnly: false,
      pending: null,
    });
    await close(servers[0]);

    const appServer = await bootHarness({
      persistence: { adapter: "fs", alias: "folders-app", root: join(root, "data", "folders-app") } as never,
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      enabledPlugins: [],
      harnessHome: { defaultHome: appDefault, configFile: appRecord },
    });
    servers.push(appServer);
    const appBase = serverUrl(appServer);
    const appState = await request<Record<string, unknown>>(`${appBase}/harness-home`, auth());
    expect(appState.status, appState.text).toBe(200);
    expect(appState.body).toMatchObject({
      home: appDefault,
      defaultHome: appDefault,
      source: "default",
      readOnly: false,
    });
    const target = join(root, "chosen-app-home");
    const chosen = await request<Record<string, unknown>>(
      `${appBase}/harness-home`,
      auth({ method: "PUT", body: JSON.stringify({ path: target }) })
    );
    expect(chosen.status, chosen.text).toBe(200);
    expect(chosen.body).toMatchObject({ pending: target, restartRequired: true });
    expect(existsSync(appRecord)).toBe(true);
    expect(existsSync(sourceRecord)).toBe(false);
    await close(appServer);

    const appAgainServer = await bootHarness({
      persistence: { adapter: "fs", alias: "folders-app-2", root: join(root, "data", "folders-app-2") } as never,
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      enabledPlugins: [],
      harnessHome: { defaultHome: appDefault, configFile: appRecord },
    });
    servers.push(appAgainServer);
    const appAgain = await request<Record<string, unknown>>(`${serverUrl(appAgainServer)}/harness-home`, auth());
    expect(appAgain.body).toMatchObject({
      home: target,
      pending: null,
      restartRequired: false,
      source: "choice",
    });
    expect(await readFile(join(target, "keep.txt"), "utf8")).toBe("desktop\n");
    await close(appAgainServer);

    const sourceAgainBase = await boot("folders-source-2", root);
    const sourceAgain = await request<Record<string, unknown>>(`${sourceAgainBase}/harness-home`, auth());
    expect(sourceAgain.body).toMatchObject({
      home: sourceDefault,
      defaultHome: sourceDefault,
      pending: null,
      restartRequired: false,
    });
  });

  it("the server killed in the middle of the copy keeps the old folder", async () => {
    const { root, homeDir, configDir, defaultHome } = await layout();
    await mkdir(defaultHome, { recursive: true });
    // Enough data for the copy and its verification to take a while.
    const payload = "A".repeat(1024 * 1024);
    for (let folder = 0; folder < 8; folder += 1) {
      const directory = join(defaultHome, "plugins", `pkg-${folder}`);
      await mkdir(directory, { recursive: true });
      for (let file = 0; file < 8; file += 1) {
        await writeFile(join(directory, `file-${file}.txt`), `${folder}-${file}-${payload}`, "utf8");
      }
    }
    const target = join(root, "moved-in-kill");
    const options = {
      env: { ...process.env, HOME: homeDir, XDG_CONFIG_HOME: configDir },
      homeDir,
      platform: process.platform,
    } as const;
    await writeHarnessHomeConfig(
      { version: 1, home: target, active: defaultHome },
      { ...options }
    );

    const script = join(root, "boot-child.mts");
    await writeFile(
      script,
      `import { resolveHarnessHomeAtStart } from ${JSON.stringify(join(process.cwd(), "src/backend/core/home/start.ts"))};\n` +
        `await resolveHarnessHomeAtStart({ warn: () => undefined });\n`,
      "utf8"
    );
    const child = spawn(process.execPath, ["--import", "tsx", script], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        HOME: homeDir,
        XDG_CONFIG_HOME: configDir,
        HARNESS__LLM__PROVIDER: "mock",
        HARNESS__GUARD: "auto",
      },
      stdio: "ignore",
    });
    const stagingPrefix = `.moved-in-kill.harness-copy-`;
    await waitFor(
      async () => {
        try {
          return await readdir(root);
        } catch {
          return [];
        }
      },
      (names) => names.some((name) => name.startsWith(stagingPrefix)) || existsSync(target),
      60000,
      10
    );
    // Kill while the copy is still in its staging folder.
    child.kill("SIGKILL");
    await new Promise<void>((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) return resolve();
      child.once("exit", () => resolve());
    });

    expect(existsSync(target)).toBe(false);
    expect(await readFile(join(defaultHome, "plugins", "pkg-0", "file-0.txt"), "utf8")).toContain("0-0-");
    const config = await readHarnessHomeConfig({ env: { ...process.env, HOME: homeDir, XDG_CONFIG_HOME: configDir }, homeDir });
    expect(config?.active).toBe(defaultHome);
    expect(config?.home).toBe(target);
    expect(config?.staging, "the staging path is recorded for the next start").toContain(stagingPrefix);
    const staleStaging = (await readdir(root)).filter((name) => name.startsWith(stagingPrefix));
    expect(staleStaging.length).toBeGreaterThan(0);

    // The next start finishes the copy and uses the new folder.
    const base = await boot("folders-kill-next", root);
    const state = await request<Record<string, unknown>>(`${base}/harness-home`, auth());
    expect(state.status).toBe(200);
    expect(state.body).toMatchObject({ home: target, source: "choice", restartRequired: false, error: null });
    expect(await readFile(join(target, "plugins", "pkg-7", "file-7.txt"), "utf8")).toContain("7-7-");
    expect(await readFile(join(defaultHome, "plugins", "pkg-7", "file-7.txt"), "utf8")).toContain("7-7-");
    const left = (await readdir(root)).filter((name) => name.startsWith(stagingPrefix));
    expect(left, "the next start removes the recorded staging folder").toEqual([]);
    const finished = await readHarnessHomeConfig({ env: { ...process.env, HOME: homeDir, XDG_CONFIG_HOME: configDir }, homeDir });
    expect(finished?.staging).toBeUndefined();
  });

  it("H6 stops the start on a cut record without creating the default folder", async () => {
    const { root, homeDir, configDir, defaultHome } = await layout();
    const configFile = join(configDir, "decaf-harness", "home.json");
    await mkdir(join(configDir, "decaf-harness"), { recursive: true });
    const cut = '{"version":2,"home":';
    await writeFile(configFile, cut, "utf8");
    let failed: unknown;
    try {
      await bootHarness({
        persistence: { adapter: "ram", alias: "folders-cut" } as never,
        port: 0,
        host: "127.0.0.1",
        patchPath: false,
        enabledPlugins: [],
      });
    } catch (error) {
      failed = error;
    }
    const error = failed as { reason?: string; message?: string } | undefined;
    expect(error?.reason).toBe("HARNESS_HOME_RECORD_INVALID");
    expect(error?.message).toContain(configFile);
    expect(error?.message).toContain("HARNESS__HOME");
    expect(await readFile(configFile, "utf8")).toBe(cut);
    expect(existsSync(defaultHome)).toBe(false);
    expect(homeDir).toBeTruthy();
    expect(root).toBeTruthy();
  });

  it("H2/H3 refuses the config folder, its parent and the folder in use as workspaces", async () => {
    const { root, homeDir, configDir, defaultHome } = await layout();
    const base = await boot("folders-protect", root);
    await mkdir(defaultHome, { recursive: true });
    await writeFile(join(defaultHome, "provider-secrets.key"), "fake-key", "utf8");
    const create = (path: string) =>
      request<Record<string, unknown>>(
        `${base}/workspaces`,
        auth({ method: "POST", body: JSON.stringify({ path }) })
      );
    const forbidden = await create(defaultHome);
    expect(forbidden.status, forbidden.text).toBe(403);
    const configFolder = join(configDir, "decaf-harness");
    await mkdir(configFolder, { recursive: true });
    expect((await create(configFolder)).status).toBe(403);
    expect((await create(configDir)).status).toBe(403);

    const target = join(root, "moved-protected");
    const chosen = await request<Record<string, unknown>>(
      `${base}/harness-home`,
      auth({ method: "PUT", body: JSON.stringify({ path: target }) })
    );
    expect(chosen.status, chosen.text).toBe(200);
    await close(servers[0]);
    const second = await boot("folders-protect-2", root);
    const state = await request<Record<string, unknown>>(`${second}/harness-home`, auth());
    expect(state.body.home).toBe(target);
    const createSecond = (path: string) =>
      request<Record<string, unknown>>(
        `${second}/workspaces`,
        auth({ method: "POST", body: JSON.stringify({ path }) })
      );
    expect((await createSecond(target)).status).toBe(403);
    expect((await createSecond(root)).status).toBe(403);
    expect((await createSecond(defaultHome)).status).toBe(403);
    expect(homeDir).toBeTruthy();
  });

  it("M2 refuses a folder inside the persistence root", async () => {
    const { root } = await layout();
    const alias = "folders-persistence";
    const persistenceRoot = join(root, "data", alias);
    const base = await boot(alias, root);
    await mkdir(persistenceRoot, { recursive: true });
    const answer = await request<Record<string, unknown>>(
      `${base}/harness-home`,
      auth({
        method: "PUT",
        body: JSON.stringify({ path: join(persistenceRoot, "home") }),
      })
    );
    expect(answer.status, answer.text).toBe(400);
    expect(answer.body.reason).toBe("HARNESS_HOME_INSIDE_WORKSPACE");
  });

  it("M6 asks the approval credential before changing the folder", async () => {
    const { root } = await layout();
    const original = process.env.HARNESS__APPROVAL__TOKEN;
    const originalAuth = process.env.HARNESS__AUTH__TOKEN;
    process.env.HARNESS__APPROVAL__TOKEN = "folder-approval-token";
    delete process.env.HARNESS__AUTH__TOKEN;
    try {
      const base = await boot("folders-approval", root);
      const target = join(root, "approved-home");
      const refused = await request<Record<string, unknown>>(
        `${base}/harness-home`,
        auth({ method: "PUT", body: JSON.stringify({ path: target }) })
      );
      expect(refused.status, refused.text).toBe(401);
      expect(existsSync(target)).toBe(false);
      const allowed = await request<Record<string, unknown>>(
        `${base}/harness-home`,
        auth({
          method: "PUT",
          body: JSON.stringify({ path: target }),
          headers: { "x-harness-approval-token": "folder-approval-token" },
        })
      );
      expect(allowed.status, allowed.text).toBe(200);
      expect(allowed.body.pending).toBe(target);
    } finally {
      if (original === undefined) delete process.env.HARNESS__APPROVAL__TOKEN;
      else process.env.HARNESS__APPROVAL__TOKEN = original;
      if (originalAuth === undefined) delete process.env.HARNESS__AUTH__TOKEN;
      else process.env.HARNESS__AUTH__TOKEN = originalAuth;
    }
  });
});
