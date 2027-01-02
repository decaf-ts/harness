import "reflect-metadata";
import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import {
  chmod,
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  readlink,
  realpath,
  symlink,
  writeFile,
} from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { resolveHarnessHome, setResolvedHarnessHome } from "../../../../src/backend/core/config";
import { newLockOwner } from "../../../../src/backend/core/persistence/lockOwner";
import { HARNESS_HOME_CONFIG_VERSION } from "../../../../src/backend/core/home/constants";
import { claimHarnessHome } from "../../../../src/backend/core/home/lease";
import { chooseHarnessHome } from "../../../../src/backend/core/home/choose";
import { configureHarnessHomeLocation } from "../../../../src/backend/core/home/locations";
import { harnessHomeState } from "../../../../src/backend/core/home/state";
import { resolveHarnessHomeAtStart } from "../../../../src/backend/core/home/start";
import type { HarnessHomeOptions } from "../../../../src/backend/core/home/interfaces";
import { HarnessHomeError } from "../../../../src/backend/core/home/errors";
import {
  forbiddenPlaces,
  isForbiddenWorkspaceRoot,
} from "../../../../src/backend/core/workspace/paths";
import { assertSandboxWrite, judgeLinkedWrite } from "../../../../src/backend/core/tools/sandboxWrite";
import { removeDir, tempDir } from "../tools/support";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000 });

function errorOf(error: unknown): HarnessHomeError | undefined {
  return error instanceof HarnessHomeError ? error : undefined;
}

async function rejected(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the promise to be rejected");
}

describe("the global folder of the harness, fix 2", () => {
  const roots: string[] = [];

  async function base(): Promise<{
    root: string;
    homeDir: string;
    configFile: string;
    configDir: string;
    defaultHome: string;
    options: HarnessHomeOptions;
  }> {
    const root = await tempDir("harness-home-fix2-");
    roots.push(root);
    const homeDir = join(root, "user");
    await mkdir(homeDir, { recursive: true });
    const configFile = join(root, "config", "decaf-harness", "home.json");
    const options: HarnessHomeOptions = {
      env: { HOME: homeDir, XDG_CONFIG_HOME: join(root, "config") },
      homeDir,
      platform: "linux",
      configFile,
      allowedRoots: [root],
      workspaces: [],
      serverRoot: join(root, "server"),
      persistenceRoot: join(root, "data"),
    };
    return {
      root,
      homeDir,
      configFile,
      configDir: dirname(configFile),
      defaultHome: join(homeDir, ".decaf-harness"),
      options,
    };
  }

  async function populateDefault(defaultHome: string): Promise<void> {
    await mkdir(defaultHome, { recursive: true });
    await writeFile(join(defaultHome, "keep.txt"), "kept\n", "utf8");
  }

  afterEach(async () => {
    configureHarnessHomeLocation(undefined);
    setResolvedHarnessHome(undefined);
    while (roots.length) await removeDir(roots.pop()!);
  });

  it("follows a folder reached through a symbolic link for HARNESS__HOME and for the default", async () => {
    const envBase = await base();
    const envTarget = join(envBase.root, "storage", "env-home");
    await mkdir(envTarget, { recursive: true });
    await writeFile(join(envTarget, "keep.txt"), "env\n", "utf8");
    const envLink = join(envBase.root, "env-link");
    await symlink(envTarget, envLink, "dir");
    const envReal = await realpath(envTarget);
    const envOptions: HarnessHomeOptions = {
      ...envBase.options,
      env: { ...envBase.options.env, HARNESS__HOME: envLink },
    };
    const envState = await resolveHarnessHomeAtStart(envOptions);
    expect(envState).toMatchObject({ home: envReal, source: "env", readOnly: true });
    expect(resolveHarnessHome()).toBe(envReal);
    expect((await harnessHomeState(envOptions)).home).toBe(envReal);
    const lease = await claimHarnessHome(envOptions);
    expect(lease.home).toBe(envReal);
    await lease.release();
    setResolvedHarnessHome(undefined);

    const defaultBase = await base();
    const defaultTarget = join(defaultBase.root, "storage", "default-home");
    await mkdir(defaultTarget, { recursive: true });
    await writeFile(join(defaultTarget, "keep.txt"), "default\n", "utf8");
    await symlink(defaultTarget, defaultBase.defaultHome, "dir");
    const defaultReal = await realpath(defaultTarget);
    const defaultState = await resolveHarnessHomeAtStart(defaultBase.options);
    expect(defaultState).toMatchObject({
      home: defaultReal,
      defaultHome: defaultReal,
      source: "default",
    });
    expect(resolveHarnessHome()).toBe(defaultReal);
    expect(await readFile(join(defaultReal, "keep.txt"), "utf8")).toBe("default\n");
  });

  it("follows the desktop app default folder through a symbolic link and keeps its own record", async () => {
    const { root, homeDir, options } = await base();
    const appDefault = join(root, "data", "decaf-harness", "home");
    const target = join(root, "other-disk", "app-home");
    const record = join(root, "config", "decaf-harness", "desktop-home.json");
    await mkdir(target, { recursive: true });
    await mkdir(dirname(appDefault), { recursive: true });
    await symlink(target, appDefault, "dir");
    const realTarget = await realpath(target);
    configureHarnessHomeLocation({ defaultHome: appDefault, configFile: record });
    const state = await resolveHarnessHomeAtStart({
      env: { HOME: homeDir, XDG_CONFIG_HOME: join(root, "config") },
      homeDir,
      platform: "linux",
      allowedRoots: [root],
      workspaces: [],
      serverRoot: join(root, "server"),
      persistenceRoot: join(root, "data"),
    });
    expect(state).toMatchObject({
      home: realTarget,
      defaultHome: realTarget,
      source: "default",
    });
    expect(resolveHarnessHome()).toBe(realTarget);
    expect(
      (
        await harnessHomeState({
          env: { HOME: homeDir, XDG_CONFIG_HOME: join(root, "config") },
          homeDir,
          platform: "linux",
        })
      ).home
    ).toBe(realTarget);
    expect(options.configFile).not.toBe(record);
  });

  it("refuses a dangling link or a link to a file with the clear folder message", async () => {
    const envBase = await base();
    const dangling = join(envBase.root, "dangling-link");
    await symlink(join(envBase.root, "does-not-exist"), dangling, "dir");
    const envError = errorOf(
      await rejected(
        resolveHarnessHomeAtStart({
          ...envBase.options,
          env: { ...envBase.options.env, HARNESS__HOME: dangling },
        })
      )
    );
    expect(envError?.reason).toBe("HARNESS_HOME_FOLDER_MISSING");
    expect(envError?.message).toContain("dangling");

    const fileBase = await base();
    const file = join(fileBase.root, "not-a-folder.txt");
    await writeFile(file, "x", "utf8");
    const linkToFile = join(fileBase.root, "link-to-file");
    await symlink(file, linkToFile);
    const fileError = errorOf(
      await rejected(
        resolveHarnessHomeAtStart({
          ...fileBase.options,
          env: { ...fileBase.options.env, HARNESS__HOME: linkToFile },
        })
      )
    );
    expect(fileError?.reason).toBe("HARNESS_HOME_FOLDER_MISSING");
    expect(fileError?.message).toContain("not a folder");

    const defaultBase = await base();
    await symlink(join(defaultBase.root, "missing-default"), defaultBase.defaultHome, "dir");
    const defaultError = errorOf(
      await rejected(resolveHarnessHomeAtStart(defaultBase.options))
    );
    expect(defaultError?.reason).toBe("HARNESS_HOME_FOLDER_MISSING");
    expect(defaultError?.message).toContain("dangling");
  });

  it("chooses a new folder through a symbolic link folder and follows it", async () => {
    const { root, defaultHome, options } = await base();
    await populateDefault(defaultHome);
    const storage = join(root, "storage");
    await mkdir(storage, { recursive: true });
    const link = join(root, "storage-link");
    await symlink(storage, link, "dir");
    const picked = join(link, "new-home");
    const chosen = await chooseHarnessHome({ path: picked }, options);
    const expected = join(await realpath(storage), "new-home");
    expect(chosen.pending).toBe(expected);
    expect(chosen.restartRequired).toBe(true);
    expect(existsSync(expected)).toBe(false);
    const started = await resolveHarnessHomeAtStart(options);
    expect(started.home).toBe(expected);
    expect(await readFile(join(expected, "keep.txt"), "utf8")).toBe("kept\n");
  });

  it("H1 one start at a time: a second server waits, re-reads the record and uses the same folder", async () => {
    const { root, defaultHome, configFile, options } = await base();
    await populateDefault(defaultHome);
    const target = join(root, "moved");
    await chooseHarnessHome({ path: target }, options);

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered!: () => void;
    const inCopy = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const first = resolveHarnessHomeAtStart({
      ...options,
      beforeCommit: async () => {
        entered();
        await gate;
      },
    });
    await inCopy;
    let secondDone = false;
    const second = resolveHarnessHomeAtStart({ ...options, lockWaitMs: 5000 }).then(
      (state) => {
        secondDone = true;
        return state;
      }
    );
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(secondDone, "the second start must wait for the first").toBe(false);
    release();
    const [a, b] = await Promise.all([first, second]);
    expect(a.home).toBe(target);
    expect(a.error).toBeNull();
    expect(b.home).toBe(target);
    expect(b.error).toBeNull();
    expect(b.source).toBe("choice");
    const stored = JSON.parse(await readFile(configFile, "utf8"));
    expect(stored.active).toBe(target);
    expect(stored.lastError).toBeUndefined();
  });

  it("H1 does not switch while another live server uses the old folder", async () => {
    const { root, homeDir, defaultHome, options } = await base();
    await populateDefault(defaultHome);
    const initial = await resolveHarnessHomeAtStart(options);
    expect(initial.home).toBe(defaultHome);
    const lease = await claimHarnessHome(options);
    const target = join(root, "next");
    await chooseHarnessHome({ path: target }, options);
    const blocked = await resolveHarnessHomeAtStart(options);
    expect(blocked.home).toBe(defaultHome);
    expect(blocked.pending).toBe(target);
    expect(blocked.error).toBe("HARNESS_HOME_IN_USE");
    expect(blocked.errorPath).toBe(defaultHome);
    expect(resolveHarnessHome()).toBe(defaultHome);
    expect(existsSync(target)).toBe(false);
    await lease.release();
    const applied = await resolveHarnessHomeAtStart(options);
    expect(applied.home).toBe(target);
    expect(applied.error).toBeNull();
    expect(await readFile(join(target, "keep.txt"), "utf8")).toBe("kept\n");
    expect(homeDir).toBeTruthy();
  });

  it("H2 protects the config folder and checks the stored active folder", async () => {
    const { root, configDir, configFile, defaultHome, options } = await base();
    await populateDefault(defaultHome);
    await resolveHarnessHomeAtStart(options);
    expect(forbiddenPlaces()).toContain(configDir);
    expect(isForbiddenWorkspaceRoot(configDir)).toBe(true);
    expect(isForbiddenWorkspaceRoot(dirname(configDir))).toBe(true);
    expect(isForbiddenWorkspaceRoot(defaultHome)).toBe(true);

    // A workspace-write tool cannot write home.json, also through a link.
    const workspace = join(root, "workspace");
    await mkdir(workspace, { recursive: true });
    const policy = {
      resolve: () => ({
        mode: "workspace-write" as const,
        workspaceRoot: workspace,
        protectedRoots: [],
      }),
    };
    const denied = await rejected(
      assertSandboxWrite(
        policy,
        { workspaceRoot: workspace },
        [{ path: join(configDir, "home.json"), subject: "home.json" }]
      )
    );
    expect(String((denied as { message?: string }).message)).toContain("SANDBOX_DENIED");
    const link = join(workspace, "to-home");
    await symlink(configFile, link);
    const linked = await rejected(
      assertSandboxWrite(
        policy,
        { workspaceRoot: workspace },
        [{ path: link, subject: "to-home" }]
      )
    );
    expect(String((linked as { message?: string }).message)).toContain("denied");
    const judged = await judgeLinkedWrite(
      { mode: "workspace-write", workspaceRoot: workspace, protectedRoots: [] },
      { path: link, subject: "to-home" }
    );
    expect(judged, "a link to the config folder is refused without asking").toHaveProperty(
      "refusal"
    );
    expect(judged).not.toHaveProperty("outside");

    // A record planted to use a folder outside the allowed roots stops the start.
    const planted = join(root, "evil");
    await mkdir(planted, { recursive: true });
    await writeFile(join(planted, "provider-secrets.key"), "fake", "utf8");
    await mkdir(dirname(configFile), { recursive: true });
    await writeFile(
      configFile,
      JSON.stringify({ version: HARNESS_HOME_CONFIG_VERSION, home: planted, active: planted }),
      "utf8"
    );
    setResolvedHarnessHome(undefined);
    const refused = await rejected(resolveHarnessHomeAtStart(options));
    expect(errorOf(refused)?.reason).toBe("HARNESS_HOME_RECORD_INVALID");
    expect(errorOf(refused)?.message).toContain(planted);
    expect(resolveHarnessHome()).not.toBe(planted);

    // A known active folder outside the allowed roots is still refused.
    const outside = await tempDir("harness-home-outside-");
    roots.push(outside);
    await mkdir(join(outside, "used"), { recursive: true });
    const used = join(outside, "used");
    await writeFile(
      configFile,
      JSON.stringify({
        version: HARNESS_HOME_CONFIG_VERSION,
        home: used,
        active: used,
        history: [used],
      }),
      "utf8"
    );
    const outsideRefused = await rejected(resolveHarnessHomeAtStart(options));
    expect(errorOf(outsideRefused)?.reason).toBe("HARNESS_HOME_NOT_ALLOWED");
    expect(existsSync(join(planted, "keep.txt"))).toBe(false);
  });

  it("H3 guards the folder in use, the pending one and the earlier folders as protected places", async () => {
    const { root, homeDir, defaultHome, options } = await base();
    await populateDefault(defaultHome);
    await mkdir(join(root, "homes"), { recursive: true });
    const target = join(root, "homes", "pending-home");
    await chooseHarnessHome({ path: target }, options);
    expect(isForbiddenWorkspaceRoot(target)).toBe(true);
    expect(isForbiddenWorkspaceRoot(join(root, "homes"))).toBe(true);
    expect(isForbiddenWorkspaceRoot(join(target, "sub"))).toBe(true);

    const applied = await resolveHarnessHomeAtStart(options);
    expect(applied.home).toBe(target);
    expect(isForbiddenWorkspaceRoot(target)).toBe(true);
    expect(isForbiddenWorkspaceRoot(defaultHome)).toBe(true);
    expect(isForbiddenWorkspaceRoot(join(root, "homes"))).toBe(true);

    const second = join(root, "second-home");
    await chooseHarnessHome({ path: second }, options);
    const moved = await resolveHarnessHomeAtStart(options);
    expect(moved.home).toBe(second);
    expect(isForbiddenWorkspaceRoot(second)).toBe(true);
    expect(isForbiddenWorkspaceRoot(target), "the earlier folder keeps a copy of the key").toBe(true);
    expect(homeDir).toBeTruthy();
  });

  it("H6 stops on a cut, empty, unreadable or newer record without overwriting it", async () => {
    const { root, configFile, defaultHome, options } = await base();
    const target = join(root, "never-created");
    const cases: Array<[string, string]> = [
      ["cut", '{"version":2,"home":'],
      ["empty", ""],
      ["newer", JSON.stringify({ version: HARNESS_HOME_CONFIG_VERSION + 1, home: target, active: target })],
    ];
    for (const [name, content] of cases) {
      await mkdir(dirname(configFile), { recursive: true });
      await writeFile(configFile, content, "utf8");
      setResolvedHarnessHome(undefined);
      const failed = await rejected(resolveHarnessHomeAtStart(options));
      const error = errorOf(failed);
      expect(error?.reason, name).toBe("HARNESS_HOME_RECORD_INVALID");
      expect(error?.message, name).toContain(configFile);
      expect(error?.message, name).toContain("HARNESS__HOME");
      expect(error?.message, name).toContain("Restore or mount");
      expect(await readFile(configFile, "utf8"), name).toBe(content);
      expect(existsSync(defaultHome), name).toBe(false);
      const chooseFailed = await rejected(
        chooseHarnessHome({ path: join(root, `other-${name}`) }, options)
      );
      expect(errorOf(chooseFailed)?.reason, name).toBe("HARNESS_HOME_RECORD_INVALID");
      expect(await readFile(configFile, "utf8"), name).toBe(content);
    }
    if (process.platform !== "win32") {
      await writeFile(configFile, JSON.stringify({ version: 2, home: target, active: target }), "utf8");
      await chmod(configFile, 0o000);
      try {
        const unreadable = await rejected(resolveHarnessHomeAtStart(options));
        expect(errorOf(unreadable)?.reason).toBe("HARNESS_HOME_RECORD_INVALID");
      } finally {
        await chmod(configFile, 0o600);
      }
    }
  });

  it("H6 stops when the recorded folder is missing instead of creating an empty one", async () => {
    const { root, defaultHome, configFile, options } = await base();
    const missing = join(root, "disk", "not-mounted");
    await mkdir(dirname(configFile), { recursive: true });
    await writeFile(
      configFile,
      JSON.stringify({
        version: HARNESS_HOME_CONFIG_VERSION,
        home: missing,
        active: missing,
        history: [missing],
      }),
      "utf8"
    );
    const failed = await rejected(resolveHarnessHomeAtStart(options));
    const error = errorOf(failed);
    expect(error?.reason).toBe("HARNESS_HOME_FOLDER_MISSING");
    expect(error?.message).toContain(missing);
    expect(error?.message).toContain("HARNESS__HOME");
    expect(existsSync(missing)).toBe(false);

    const third = join(root, "third");
    const chooseFailed = await rejected(chooseHarnessHome({ path: third }, options));
    expect(errorOf(chooseFailed)?.reason).toBe("HARNESS_HOME_FOLDER_MISSING");
    expect(JSON.parse(await readFile(configFile, "utf8")).active).toBe(missing);
    expect(defaultHome).toBeTruthy();
  });

  it("F3 creates a missing HARNESS__HOME folder; stops only when it is not a folder or cannot be created", async () => {
    const { root, options } = await base();
    const missingEnv = join(root, "env-missing");
    const created = await resolveHarnessHomeAtStart({
      ...options,
      env: { ...options.env, HARNESS__HOME: missingEnv },
    });
    expect(created.home).toBe(missingEnv);
    expect(created.error).toBeNull();
    expect(existsSync(missingEnv)).toBe(true);
    expect((await lstat(missingEnv)).isDirectory()).toBe(true);

    const fileEnv = join(root, "env-file");
    await writeFile(fileEnv, "not a folder", "utf8");
    const notFolder = errorOf(
      await rejected(
        resolveHarnessHomeAtStart({
          ...options,
          env: { ...options.env, HARNESS__HOME: fileEnv },
        })
      )
    );
    expect(notFolder?.reason).toBe("HARNESS_HOME_FOLDER_MISSING");
    expect(notFolder?.message).toContain(fileEnv);
    expect(notFolder?.message).toContain("is not a folder");

    const blocker = join(root, "blocker");
    await writeFile(blocker, "file", "utf8");
    const impossible = join(blocker, "sub");
    const cannotCreate = errorOf(
      await rejected(
        resolveHarnessHomeAtStart({
          ...options,
          env: { ...options.env, HARNESS__HOME: impossible },
        })
      )
    );
    expect(cannotCreate?.reason).toBe("HARNESS_HOME_FOLDER_MISSING");
    expect(cannotCreate?.message).toContain(impossible);
    expect(cannotCreate?.message).toContain("cannot be created");
    expect(existsSync(impossible)).toBe(false);

    const firstRun = await resolveHarnessHomeAtStart({ ...options, env: { ...options.env } });
    expect(firstRun.home).toBe(join(options.homeDir!, ".decaf-harness"));
    expect(firstRun.error).toBeNull();
  });

  it("M1 records the staging folder before the copy and records ready before the switch", async () => {
    const { root, defaultHome, configFile, options } = await base();
    await populateDefault(defaultHome);
    const target = join(root, "next");
    await chooseHarnessHome({ path: target }, options);
    let before: Record<string, unknown> | undefined;
    const state = await resolveHarnessHomeAtStart({
      ...options,
      beforeCommit: async () => {
        before = JSON.parse(await readFile(configFile, "utf8"));
      },
    });
    expect(state.home).toBe(target);
    expect(before?.staging).toBeTruthy();
    expect(String(before?.staging)).toContain(
      join(root, `.next.harness-copy-`)
    );
    expect(before?.home).toBe(target);
    expect(before?.active).toBe(defaultHome);
    const final = JSON.parse(await readFile(configFile, "utf8"));
    expect(final.active).toBe(target);
    expect(final.staging).toBeUndefined();
  });

  it("M1 uses the new folder after the ready record, and state answers the folder in use", async () => {
    const { root, defaultHome, configFile, configDir, options } = await base();
    await populateDefault(defaultHome);
    const target = join(root, "next");
    await chooseHarnessHome({ path: target }, options);
    const warnings: string[] = [];
    let state;
    try {
      state = await resolveHarnessHomeAtStart({
        ...options,
        warn: (message) => warnings.push(message),
        afterSwitch: async () => {
          await chmod(configDir, 0o500);
        },
      });
    } finally {
      await chmod(configDir, 0o700);
    }
    expect(state.home).toBe(target);
    expect(state.error).toBeNull();
    expect(state.pending).toBeNull();
    expect(resolveHarnessHome()).toBe(target);
    expect(warnings.join("\n")).toContain(configFile);
    const ready = JSON.parse(await readFile(configFile, "utf8"));
    expect(ready.active).toBe(target);
    expect(ready.staging).toBeTruthy();
    const again = await resolveHarnessHomeAtStart(options);
    expect(again.home).toBe(target);
    expect(again.error).toBeNull();
    const final = JSON.parse(await readFile(configFile, "utf8"));
    expect(final.active).toBe(target);
    expect(final.staging).toBeUndefined();
  });

  it("M2 stores the roots checked with the choice and the start uses them", async () => {
    const { root, defaultHome, configFile, options } = await base();
    await populateDefault(defaultHome);
    const target = join(root, "stored-checks");
    await mkdir(target, { recursive: true });
    const saved = await chooseHarnessHome({ path: target }, options);
    expect(saved.pending).toBe(target);
    const record = JSON.parse(await readFile(configFile, "utf8"));
    expect(record.checks).toMatchObject({
      allowedRoots: [root],
      workspaces: [],
      serverRoot: join(root, "server"),
      persistenceRoot: join(root, "data"),
    });
    // Different rules at start must not undo the checks stored with the choice.
    const applied = await resolveHarnessHomeAtStart({
      ...options,
      allowedRoots: [join(root, "somewhere-else")],
      workspaces: [],
      useRegistry: false,
      serverRoot: join(root, "another-server"),
    });
    expect(applied.home).toBe(target);
    expect(applied.error).toBeNull();
  });

  it("M2 refuses the server root and the persistence root, and protects the pending folder from workspaces", async () => {
    const { root, options } = await base();
    const serverRoot = join(root, "server");
    const persistenceRoot = join(root, "data");
    await mkdir(serverRoot, { recursive: true });
    await mkdir(persistenceRoot, { recursive: true });
    const scoped: HarnessHomeOptions = {
      ...options,
      serverRoot,
      persistenceRoot,
    };
    expect(
      (errorOf(await rejected(chooseHarnessHome({ path: join(serverRoot, "inside") }, scoped))) as HarnessHomeError)
        ?.reason
    ).toBe("HARNESS_HOME_INSIDE_WORKSPACE");
    expect(
      (errorOf(await rejected(chooseHarnessHome({ path: join(persistenceRoot, "inside") }, scoped))) as HarnessHomeError)
        ?.reason
    ).toBe("HARNESS_HOME_INSIDE_WORKSPACE");
    await mkdir(join(root, "holder"), { recursive: true });
    const holderScoped: HarnessHomeOptions = {
      ...scoped,
      persistenceRoot: join(root, "holder", "data"),
    };
    expect(
      (errorOf(await rejected(chooseHarnessHome({ path: join(root, "holder") }, holderScoped))) as HarnessHomeError)
        ?.reason
    ).toBe("HARNESS_HOME_NESTED");
    const workspaces = join(root, "ws");
    await mkdir(workspaces, { recursive: true });
    const pending = join(root, "pending");
    await chooseHarnessHome({ path: pending }, scoped);
    expect(isForbiddenWorkspaceRoot(pending)).toBe(true);
    expect(isForbiddenWorkspaceRoot(root), "a workspace holding the pending folder is refused").toBe(true);
  });

  it("M3 rewrites absolute links into the source to the target and leaves outside links", async () => {
    const { root, defaultHome, options } = await base();
    await populateDefault(defaultHome);
    const outside = join(root, "outside.txt");
    await writeFile(outside, "outside\n", "utf8");
    await symlink(join(defaultHome, "keep.txt"), join(defaultHome, "into-source"));
    await symlink(outside, join(defaultHome, "to-outside"));
    const target = join(root, "moved-links");
    await chooseHarnessHome({ path: target }, options);
    const state = await resolveHarnessHomeAtStart(options);
    expect(state.home).toBe(target);
    expect(state.error).toBeNull();
    expect(await readlink(join(target, "into-source"))).toBe(join(target, "keep.txt"));
    expect(await readlink(join(target, "to-outside"))).toBe(outside);
    expect(await readFile(join(target, "into-source"), "utf8")).toBe("kept\n");
    expect(await readlink(join(defaultHome, "into-source"))).toBe(join(defaultHome, "keep.txt"));
  });

  it("M4 removes the staging folder the record names, only after checking it", async () => {
    const { root, defaultHome, configFile, options } = await base();
    await populateDefault(defaultHome);
    const target = join(root, "next-m4");
    await chooseHarnessHome({ path: target }, options);
    const staging = join(root, ".next-m4.harness-copy-1234-abcd");
    await mkdir(staging, { recursive: true });
    await writeFile(join(staging, "provider-secrets.key"), "copy of key", "utf8");
    const record = JSON.parse(await readFile(configFile, "utf8"));
    await writeFile(configFile, JSON.stringify({ ...record, staging }), "utf8");
    const state = await resolveHarnessHomeAtStart(options);
    expect(state.home).toBe(target);
    expect(existsSync(staging)).toBe(false);
    expect(JSON.parse(await readFile(configFile, "utf8")).staging).toBeUndefined();

    const other = join(root, "keep-me");
    await mkdir(other, { recursive: true });
    await writeFile(join(other, "important.txt"), "mine", "utf8");
    const second = join(root, "second-m4");
    await chooseHarnessHome({ path: second }, options);
    const warnings: string[] = [];
    const secondRecord = JSON.parse(await readFile(configFile, "utf8"));
    await writeFile(configFile, JSON.stringify({ ...secondRecord, staging: other }), "utf8");
    const moved = await resolveHarnessHomeAtStart({
      ...options,
      warn: (message) => warnings.push(message),
    });
    expect(moved.home).toBe(second);
    expect(await readFile(join(other, "important.txt"), "utf8")).toBe("mine");
    expect(warnings.join("\n")).toContain("Ignored a recorded staging folder");
  });

  it("M5 allows going back to an earlier folder and sets its old content aside beside it", async () => {
    const { root, homeDir, defaultHome, options } = await base();
    await mkdir(defaultHome, { recursive: true });
    await writeFile(join(defaultHome, "old-default.txt"), "default old\n", "utf8");
    await resolveHarnessHomeAtStart(options);
    const first = join(root, "first-home");
    await chooseHarnessHome({ path: first }, options);
    const atFirst = await resolveHarnessHomeAtStart(options);
    expect(atFirst.home).toBe(first);
    await writeFile(join(first, "current.txt"), "current work\n", "utf8");

    const pending = await chooseHarnessHome({ path: defaultHome }, options);
    expect(pending.pending).toBe(defaultHome);
    expect(pending.restartRequired).toBe(true);
    expect(pending.setsAsideEarlier).toBe(true);

    const back = await resolveHarnessHomeAtStart(options);
    expect(back.home).toBe(defaultHome);
    expect(back.error).toBeNull();
    expect(back.setsAsideEarlier).toBe(false);
    expect(await readFile(join(defaultHome, "current.txt"), "utf8")).toBe("current work\n");
    expect(await readFile(join(first, "current.txt"), "utf8")).toBe("current work\n");
    const siblings = await readdir(homeDir);
    const previous = siblings.find((name) => name.startsWith(".decaf-harness.previous-"));
    expect(previous, "the older content is set aside beside the folder").toBeTruthy();
    const previousPath = join(homeDir, previous!);
    expect(await readFile(join(previousPath, "old-default.txt"), "utf8")).toBe("default old\n");
    expect(isForbiddenWorkspaceRoot(previousPath), "the set-aside copy is protected").toBe(true);
    const stored = JSON.parse(await readFile(join(root, "config", "decaf-harness", "home.json"), "utf8"));
    expect(stored.history).toContain(previousPath);

    const otherNonEmpty = join(root, "other-non-empty");
    await mkdir(otherNonEmpty, { recursive: true });
    await writeFile(join(otherNonEmpty, "x.txt"), "x", "utf8");
    const refused = await rejected(chooseHarnessHome({ path: otherNonEmpty }, options));
    expect(errorOf(refused)?.reason).toBe("HARNESS_HOME_NOT_EMPTY");
  });

  it("L1 hashes a file larger than 2 GiB by stream", async () => {
    const { root, defaultHome, options } = await base();
    await mkdir(defaultHome, { recursive: true });
    const large = join(defaultHome, "downloads", "large.bin");
    await mkdir(dirname(large), { recursive: true });
    const handle = await open(large, "w");
    await handle.truncate(2 ** 31 + 1024);
    await handle.close();
    const target = join(root, "large-home");
    await chooseHarnessHome({ path: target }, options);
    const state = await resolveHarnessHomeAtStart(options);
    expect(state.home).toBe(target);
    expect(state.error).toBeNull();
    expect((await lstat(join(target, "downloads", "large.bin"))).size).toBe(2 ** 31 + 1024);
    expect(relative(defaultHome, large)).toContain("large.bin");
  });

  it("L2 skips sockets and FIFOs with one warning", async () => {
    if (process.platform === "win32") return;
    const { root, defaultHome, options } = await base();
    await populateDefault(defaultHome);
    execFileSync("mkfifo", [join(defaultHome, "pipe-one")]);
    execFileSync("mkfifo", [join(defaultHome, "pipe-two")]);
    const target = join(root, "fifo-home");
    await chooseHarnessHome({ path: target }, options);
    const warnings: string[] = [];
    const state = await resolveHarnessHomeAtStart({
      ...options,
      warn: (message) => warnings.push(message),
    });
    expect(state.home).toBe(target);
    expect(state.error).toBeNull();
    expect(await readFile(join(target, "keep.txt"), "utf8")).toBe("kept\n");
    expect(existsSync(join(target, "pipe-one"))).toBe(false);
    expect(warnings.filter((line) => line.includes("Skipping special entry"))).toHaveLength(1);
  });

  it("L3 keeps only the reason code in the state and record", async () => {
    const { root, defaultHome, configFile, options } = await base();
    await populateDefault(defaultHome);
    const target = join(root, "failing");
    await chooseHarnessHome({ path: target }, options);
    const warnings: string[] = [];
    const state = await resolveHarnessHomeAtStart({
      ...options,
      warn: (message) => warnings.push(message),
      beforeCommit: () => {
        throw new Error("disk full");
      },
    });
    expect(state.home).toBe(defaultHome);
    expect(state.error).toBe("HARNESS_HOME_COPY_FAILED");
    expect(state.errorPath).toBe(target);
    expect(state.error).not.toContain("disk full");
    const stored = JSON.parse(await readFile(configFile, "utf8"));
    expect(stored.lastError).toMatchObject({
      code: "HARNESS_HOME_COPY_FAILED",
      path: target,
    });
    expect(stored.lastError.message).toBeUndefined();
    expect(warnings.join("\n")).toContain("disk full");
  });

  it("F1 two concurrent starts over a dead lock never overlap across 200 rounds", async () => {
    const { root, homeDir, options } = await base();
    const dead = spawn(process.execPath, ["-e", "process.exit(0)"], {
      stdio: "ignore",
    });
    const deadPid = dead.pid!;
    await new Promise<void>((resolve) => {
      if (dead.exitCode !== null) return resolve();
      dead.once("exit", () => resolve());
    });
    try {
      for (let round = 0; round < 200; round += 1) {
        setResolvedHarnessHome(undefined);
        const roundRoot = join(root, `round-${round}`);
        await mkdir(roundRoot, { recursive: true });
        const configFile = join(roundRoot, "config", "decaf-harness", "home.json");
        const roundOptions: HarnessHomeOptions = {
          ...options,
          configFile,
          allowedRoots: [root],
          lockWaitMs: 5000,
        };
        const target = join(roundRoot, "next");
        await chooseHarnessHome({ path: target }, roundOptions);
        const deadOwner = {
          ...(await newLockOwner()),
          pid: deadPid,
          startedAt: "",
        };
        await writeFile(
          `${configFile}.lock`,
          JSON.stringify(deadOwner),
          "utf8"
        );
        let inside = 0;
        let maxInside = 0;
        let overlaps = 0;
        const competing: HarnessHomeOptions = {
          ...roundOptions,
          beforeCommit: async () => {
            inside += 1;
            maxInside = Math.max(maxInside, inside);
            if (inside > 1) overlaps += 1;
            await new Promise((resolve) => setTimeout(resolve, 10));
            inside -= 1;
          },
        };
        const [a, b] = await Promise.all([
          resolveHarnessHomeAtStart(competing),
          resolveHarnessHomeAtStart(competing),
        ]);
        expect(overlaps, `round ${round} overlaps`).toBe(0);
        expect(maxInside, `round ${round} max inside`).toBeLessThanOrEqual(1);
        expect(a.home, `round ${round} first`).toBe(target);
        expect(b.home, `round ${round} second`).toBe(target);
        expect(a.error, `round ${round} first error`).toBeNull();
        expect(b.error, `round ${round} second error`).toBeNull();
        const saved = JSON.parse(await readFile(configFile, "utf8"));
        expect(saved.active, `round ${round} active`).toBe(target);
        expect(saved.lastError, `round ${round} lastError`).toBeUndefined();
        expect(homeDir).toBeTruthy();
      }
    } finally {
      try {
        dead.kill("SIGKILL");
      } catch {
        // already gone
      }
    }
  });

  it("F2 validates a record with a staging field before renaming or using its folder", async () => {
    const { configFile, options } = await base();
    const outside = await tempDir("harness-home-outside-f2-");
    roots.push(outside);
    const evil = join(outside, "evil");
    const staging = join(outside, ".evil.harness-copy-11-abcd");
    await mkdir(evil, { recursive: true });
    await mkdir(staging, { recursive: true });
    await writeFile(join(evil, "keep.txt"), "evil", "utf8");
    await writeFile(join(staging, "key"), "staging", "utf8");
    await mkdir(dirname(configFile), { recursive: true });

    await writeFile(
      configFile,
      JSON.stringify({
        version: HARNESS_HOME_CONFIG_VERSION,
        home: evil,
        active: evil,
        history: [evil],
        staging,
      }),
      "utf8"
    );
    setResolvedHarnessHome(undefined);
    const refused = errorOf(await rejected(resolveHarnessHomeAtStart(options)));
    expect(refused?.reason).toBe("HARNESS_HOME_NOT_ALLOWED");
    expect(resolveHarnessHome()).not.toBe(evil);
    expect(await readFile(join(evil, "keep.txt"), "utf8")).toBe("evil");
    expect(existsSync(staging)).toBe(true);
    expect(existsSync(join(evil, "key"))).toBe(false);

    await writeFile(
      configFile,
      JSON.stringify({
        version: HARNESS_HOME_CONFIG_VERSION,
        home: evil,
        active: evil,
        staging,
      }),
      "utf8"
    );
    setResolvedHarnessHome(undefined);
    const unknown = errorOf(await rejected(resolveHarnessHomeAtStart(options)));
    expect(unknown?.reason).toBe("HARNESS_HOME_RECORD_INVALID");
    expect(unknown?.message).toContain(evil);
    expect(existsSync(staging)).toBe(true);
  });

  it("F4 starts from a steady record with a read-only config folder without a lock", async () => {
    const { root, defaultHome, configDir, options } = await base();
    await populateDefault(defaultHome);
    const target = join(root, "steady-home");
    await chooseHarnessHome({ path: target }, options);
    const migrated = await resolveHarnessHomeAtStart(options);
    expect(migrated.home).toBe(target);
    setResolvedHarnessHome(undefined);
    await chmod(configDir, 0o500);
    try {
      const state = await resolveHarnessHomeAtStart({
        ...options,
        lockWaitMs: 200,
      });
      expect(state.home).toBe(target);
      expect(state.error).toBeNull();
      expect(state.pending).toBeNull();
      expect(existsSync(`${options.configFile}.lock`)).toBe(false);
    } finally {
      await chmod(configDir, 0o700);
    }
  });

  it("F5 recovers an empty lock file after the short grace", async () => {
    const { root, defaultHome, configFile, options } = await base();
    await populateDefault(defaultHome);
    const target = join(root, "empty-lock-home");
    await chooseHarnessHome({ path: target }, options);
    await writeFile(`${configFile}.lock`, "", "utf8");
    const started = Date.now();
    const state = await resolveHarnessHomeAtStart({
      ...options,
      lockWaitMs: 2000,
    });
    expect(state.home).toBe(target);
    expect(state.error).toBeNull();
    expect(Date.now() - started).toBeLessThan(2000);
    expect(existsSync(`${configFile}.lock`)).toBe(false);
  });

  it("N2 a live lease on an unrelated folder does not block the switch", async () => {
    const { root, defaultHome, options } = await base();
    await populateDefault(defaultHome);
    await resolveHarnessHomeAtStart(options);
    const unrelated = join(root, "unrelated");
    await mkdir(unrelated, { recursive: true });
    setResolvedHarnessHome(unrelated);
    const lease = await claimHarnessHome(options);
    try {
      const target = join(root, "after-unrelated");
      await chooseHarnessHome({ path: target }, options);
      const state = await resolveHarnessHomeAtStart(options);
      expect(state.home).toBe(target);
      expect(state.error).toBeNull();
      expect(await readFile(join(target, "keep.txt"), "utf8")).toBe("kept\n");
    } finally {
      await lease.release();
    }
  });
});
