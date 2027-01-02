import "reflect-metadata";
import { chmod, lstat, mkdir, readlink, readFile, symlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { resolveHarnessHome, setResolvedHarnessHome } from "../../../../src/backend/core/config";
import { chooseHarnessHome } from "../../../../src/backend/core/home/choose";
import { configureHarnessHomeLocation, defaultHarnessHome, harnessHomeConfigFile } from "../../../../src/backend/core/home/locations";
import { harnessHomeState } from "../../../../src/backend/core/home/state";
import { resolveHarnessHomeAtStart } from "../../../../src/backend/core/home/start";
import type { HarnessHomeOptions } from "../../../../src/backend/core/home/interfaces";
import { harnessHomeProtectedPlaces } from "../../../../src/backend/core/home/locations";
import { HarnessHomeError } from "../../../../src/backend/core/home/errors";
import { removeDir, tempDir } from "../tools/support";
import { afterEach, describe, expect, it } from "vitest";

describe("the global folder of the harness", () => {
  const roots: string[] = [];

  async function base(): Promise<{ root: string; homeDir: string; configFile: string; options: HarnessHomeOptions }> {
    const root = await tempDir("harness-home-owner-");
    roots.push(root);
    const homeDir = join(root, "user");
    await mkdir(homeDir, { recursive: true });
    const configFile = join(root, "config", "decaf-harness", "home.json");
    const options: HarnessHomeOptions = {
      env: {},
      homeDir,
      platform: "linux",
      configFile,
      allowedRoots: [root],
      workspaces: [],
    };
    return { root, homeDir, configFile, options };
  }

  afterEach(async () => {
    configureHarnessHomeLocation(undefined);
    setResolvedHarnessHome(undefined);
    while (roots.length) await removeDir(roots.pop()!);
  });

  it("resolves the folder in the order env then choice then default", async () => {
    const { root, homeDir, configFile, options } = await base();
    const defaultHome = join(homeDir, ".decaf-harness");

    const initial = await resolveHarnessHomeAtStart(options);
    expect(initial).toMatchObject({
      home: defaultHome,
      source: "default",
      readOnly: false,
      pending: null,
      restartRequired: false,
      error: null,
      defaultHome,
    });
    expect(resolveHarnessHome()).toBe(defaultHome);

    const chosen = join(root, "harness-home");
    await mkdir(defaultHome, { recursive: true });
    await writeFile(join(defaultHome, "keep.txt"), "kept\n", "utf8");
    const pending = await chooseHarnessHome({ path: chosen }, options);
    expect(pending.home).toBe(defaultHome);
    expect(pending.pending).toBe(chosen);
    expect(pending.restartRequired).toBe(true);
    expect(existsSync(chosen)).toBe(false);
    expect(existsSync(configFile)).toBe(true);
    expect(resolveHarnessHome()).toBe(defaultHome);

    const applied = await resolveHarnessHomeAtStart(options);
    expect(applied).toMatchObject({
      home: chosen,
      source: "choice",
      readOnly: false,
      pending: null,
      restartRequired: false,
      error: null,
    });
    expect(resolveHarnessHome()).toBe(chosen);
    expect(await readFile(join(chosen, "keep.txt"), "utf8")).toBe("kept\n");

    const envFolder = join(root, "from-env");
    await mkdir(envFolder, { recursive: true });
    const envOptions: HarnessHomeOptions = { ...options, env: { HARNESS__HOME: envFolder } };
    const withEnv = await harnessHomeState(envOptions);
    expect(withEnv).toMatchObject({
      home: envFolder,
      source: "env",
      readOnly: true,
      pending: null,
      restartRequired: false,
      error: null,
      defaultHome,
    });
    const resolvedEnv = await resolveHarnessHomeAtStart(envOptions);
    expect(resolvedEnv.home).toBe(envFolder);
    expect(resolveHarnessHome()).toBe(envFolder);
    await expect(chooseHarnessHome({ path: join(root, "other") }, envOptions)).rejects.toMatchObject({
      reason: "HARNESS_HOME_ENV_READ_ONLY",
      code: 400,
    });
  });

  it("chooses a new folder only when it is new or empty and not inside a workspace", async () => {
    const { root, homeDir, options } = await base();
    const defaultHome = join(homeDir, ".decaf-harness");
    const workspace = join(root, "workspace");
    await mkdir(workspace, { recursive: true });
    await mkdir(join(workspace, "sub"), { recursive: true });
    const nonEmpty = join(root, "not-empty");
    await mkdir(nonEmpty, { recursive: true });
    await writeFile(join(nonEmpty, "file.txt"), "data", "utf8");
    const insideDefault = join(defaultHome, "next");
    const optionsInWorkspace: HarnessHomeOptions = { ...options, workspaces: [workspace] };

    const refusals: Array<[unknown, string]> = [
      ["", "HARNESS_HOME_EMPTY"],
      ["   ", "HARNESS_HOME_EMPTY"],
      ["relative/folder", "HARNESS_HOME_RELATIVE"],
      [nonEmpty, "HARNESS_HOME_NOT_EMPTY"],
      [join(workspace, "sub"), "HARNESS_HOME_INSIDE_WORKSPACE"],
      [workspace, "HARNESS_HOME_INSIDE_WORKSPACE"],
    ];
    for (const [path, reason] of refusals) {
      let caught: unknown;
      try {
        await chooseHarnessHome({ path }, optionsInWorkspace);
      } catch (error) {
        caught = error;
      }
      expect(caught, `refusal of ${JSON.stringify(path)}`).toBeInstanceOf(HarnessHomeError);
      expect((caught as HarnessHomeError).reason, JSON.stringify(path)).toBe(reason);
      expect((caught as HarnessHomeError).code).toBe(400);
    }
    await expect(chooseHarnessHome({ path: insideDefault }, optionsInWorkspace)).rejects.toMatchObject({
      reason: "HARNESS_HOME_NESTED",
    });
    await expect(chooseHarnessHome({ path: "/etc/decaf-harness" }, optionsInWorkspace)).rejects.toMatchObject({
      reason: "HARNESS_HOME_FORBIDDEN",
    });
    const outside = await tempDir("harness-home-outside-");
    roots.push(outside);
    await expect(chooseHarnessHome({ path: join(outside, "home") }, options)).rejects.toMatchObject({
      reason: "HARNESS_HOME_NOT_ALLOWED",
    });

    const fresh = join(root, "fresh-home");
    const saved = await chooseHarnessHome({ path: fresh }, options);
    expect(saved.pending).toBe(fresh);
    expect(saved.restartRequired).toBe(true);
    expect(saved.error).toBeNull();

    const empty = join(root, "empty-home");
    await mkdir(empty, { recursive: true });
    const chosenEmpty = await chooseHarnessHome({ path: empty }, options);
    expect(chosenEmpty.pending).toBe(empty);
    expect(chosenEmpty.restartRequired).toBe(true);
  });

  it("copies the content keeping modes and verifies it before using the new folder", async () => {
    const { root, homeDir, options } = await base();
    const source = join(homeDir, ".decaf-harness");
    await mkdir(join(source, "plugins", "one"), { recursive: true });
    await writeFile(join(source, "key.bin"), "secret-bytes", "utf8");
    await chmod(join(source, "key.bin"), 0o600);
    await writeFile(join(source, "plugins", "one", "pkg.json"), "{}", "utf8");
    await chmod(join(source, "plugins", "one", "pkg.json"), 0o640);
    await chmod(join(source, "plugins", "one"), 0o750);
    await symlink("key.bin", join(source, "shortcut"));

    const target = join(root, "moved-home");
    await chooseHarnessHome({ path: target }, options);
    const state = await resolveHarnessHomeAtStart(options);
    expect(state.home).toBe(target);
    expect(state.source).toBe("choice");

    expect(await readFile(join(target, "key.bin"), "utf8")).toBe("secret-bytes");
    expect((await lstat(join(target, "key.bin"))).mode & 0o7777).toBe(0o600);
    expect((await lstat(join(target, "plugins", "one"))).mode & 0o7777).toBe(0o750);
    expect((await lstat(join(target, "plugins", "one", "pkg.json"))).mode & 0o7777).toBe(0o640);
    expect(await readlink(join(target, "shortcut"))).toBe("key.bin");
    // The old folder keeps everything.
    expect(await readFile(join(source, "key.bin"), "utf8")).toBe("secret-bytes");
    expect(await readFile(join(source, "plugins", "one", "pkg.json"), "utf8")).toBe("{}");

    // A second start uses the folder with no new copy.
    const again = await resolveHarnessHomeAtStart(options);
    expect(again.home).toBe(target);
    expect(again.restartRequired).toBe(false);
  });

  it("keeps the old folder when the copy fails or is interrupted", async () => {
    const { root, homeDir, options } = await base();
    const source = join(homeDir, ".decaf-harness");
    await mkdir(source, { recursive: true });
    await writeFile(join(source, "important.txt"), "never lost\n", "utf8");
    const target = join(root, "broken-home");
    await chooseHarnessHome({ path: target }, options);

    const failing: HarnessHomeOptions = {
      ...options,
      beforeCommit: () => {
        throw new Error("disk full");
      },
    };
    const state = await resolveHarnessHomeAtStart(failing);
    expect(state.home).toBe(source);
    expect(state.pending).toBe(target);
    expect(state.restartRequired).toBe(true);
    expect(state.error).toBe("HARNESS_HOME_COPY_FAILED");
    expect(resolveHarnessHome()).toBe(source);
    expect(existsSync(target)).toBe(false);
    expect(await readFile(join(source, "important.txt"), "utf8")).toBe("never lost\n");
    const siblings = await import("node:fs/promises").then((fs) => fs.readdir(root));
    expect(siblings.some((name) => name.includes("harness-copy"))).toBe(false);

    // The next start tries again and succeeds.
    const retried = await resolveHarnessHomeAtStart(options);
    expect(retried.home).toBe(target);
    expect(retried.error).toBeNull();
    expect(await readFile(join(target, "important.txt"), "utf8")).toBe("never lost\n");
    expect(await readFile(join(source, "important.txt"), "utf8")).toBe("never lost\n");
  });

  it("keeps the old folder when the target is not empty", async () => {
    const { root, homeDir, options } = await base();
    const source = join(homeDir, ".decaf-harness");
    const target = join(root, "occupied-home");
    await mkdir(source, { recursive: true });
    await mkdir(target, { recursive: true });
    await writeFile(join(source, "a.txt"), "A", "utf8");
    // The folder was empty at the choice and received content before the restart.
    const chosen = await chooseHarnessHome({ path: target }, options);
    expect(chosen.pending).toBe(target);
    await writeFile(join(target, "mine.txt"), "mine", "utf8");
    const state = await resolveHarnessHomeAtStart(options);
    expect(state.home).toBe(source);
    expect(state.pending).toBe(target);
    expect(state.error).toBe("HARNESS_HOME_NOT_EMPTY");
    expect(state.errorPath).toBe(target);
    expect(await readFile(join(target, "mine.txt"), "utf8")).toBe("mine");
    expect(await readFile(join(source, "a.txt"), "utf8")).toBe("A");
  });

  it("reports the state of the global folder", async () => {
    const { root, homeDir, options } = await base();
    const defaultHome = join(homeDir, ".decaf-harness");
    const initial = await harnessHomeState(options);
    expect(initial).toEqual({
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
    const target = join(root, "pending-home");
    await chooseHarnessHome({ path: target }, options);
    expect(await harnessHomeState(options)).toEqual({
      home: defaultHome,
      source: "default",
      readOnly: false,
      pending: target,
      restartRequired: true,
      error: null,
      errorPath: null,
      setsAsideEarlier: false,
      defaultHome,
    });
  });

  it("keeps the app default folder and its record apart from a source run on the same HOME", async () => {
    const root = await tempDir("harness-home-separate-");
    roots.push(root);
    const homeDir = join(root, "user");
    const configDir = join(root, "config");
    const dataDir = join(root, "data");
    await mkdir(homeDir, { recursive: true });
    await mkdir(configDir, { recursive: true });
    await mkdir(dataDir, { recursive: true });
    const env = { HOME: homeDir, XDG_CONFIG_HOME: configDir, XDG_DATA_HOME: dataDir };
    const sourceDefault = join(homeDir, ".decaf-harness");
    const sourceRecord = join(configDir, "decaf-harness", "home.json");
    const appDefault = join(dataDir, "decaf-harness", "home");
    const appRecord = join(configDir, "decaf-harness", "desktop-home.json");
    const sourceOptions: HarnessHomeOptions = {
      env,
      homeDir,
      platform: "linux",
      configFile: sourceRecord,
      allowedRoots: [root, homeDir],
      workspaces: [],
    };
    const source = await resolveHarnessHomeAtStart(sourceOptions);
    expect(source).toMatchObject({
      home: sourceDefault,
      source: "default",
      readOnly: false,
      defaultHome: sourceDefault,
    });
    setResolvedHarnessHome(undefined);

    configureHarnessHomeLocation({ defaultHome: appDefault, configFile: appRecord });
    const app = await resolveHarnessHomeAtStart({
      env,
      homeDir,
      platform: "linux",
      allowedRoots: [root, homeDir],
      workspaces: [],
    });
    expect(app).toMatchObject({
      home: appDefault,
      source: "default",
      readOnly: false,
      defaultHome: appDefault,
    });
    await mkdir(appDefault, { recursive: true });
    await writeFile(join(appDefault, "keep.txt"), "app\n", "utf8");
    const chosen = await chooseHarnessHome(
      { path: join(root, "app-chosen-home") },
      { env, homeDir, platform: "linux", allowedRoots: [root, homeDir], workspaces: [] }
    );
    expect(chosen.pending).toBe(join(root, "app-chosen-home"));
    expect(existsSync(appRecord)).toBe(true);
    expect(existsSync(sourceRecord)).toBe(false);

    configureHarnessHomeLocation(undefined);
    setResolvedHarnessHome(undefined);
    const sourceAgain = await resolveHarnessHomeAtStart(sourceOptions);
    expect(sourceAgain.home).toBe(sourceDefault);
    expect(sourceAgain.pending).toBeNull();
    expect(sourceAgain.defaultHome).toBe(sourceDefault);
    expect(await readFile(join(appDefault, "keep.txt"), "utf8")).toBe("app\n");
  });

  it("keeps the choice in the OS config folder outside the folder itself", async () => {
    const { homeDir } = await base();
    expect(
      harnessHomeConfigFile({ env: { XDG_CONFIG_HOME: "/xdg" }, homeDir, platform: "linux" })
    ).toBe(join("/xdg", "decaf-harness", "home.json"));
    expect(
      harnessHomeConfigFile({ env: {}, homeDir, platform: "linux" })
    ).toBe(join(homeDir, ".config", "decaf-harness", "home.json"));
    expect(
      harnessHomeConfigFile({ env: { APPDATA: "/appdata" }, homeDir, platform: "win32" })
    ).toBe(join("/appdata", "decaf-harness", "home.json"));
    expect(
      harnessHomeConfigFile({ env: {}, homeDir, platform: "darwin" })
    ).toBe(join(homeDir, "Library", "Application Support", "decaf-harness", "home.json"));
  });

  it("uses HARNESS__DEFAULT_HOME as the default folder without locking it", async () => {
    const { root, homeDir } = await base();
    const devDefault = join(homeDir, ".decaf-harness-dev");
    const env = { HOME: homeDir, XDG_CONFIG_HOME: join(root, "config"), HARNESS__DEFAULT_HOME: devDefault };
    const devOptions: HarnessHomeOptions = {
      env,
      homeDir,
      platform: "linux",
      allowedRoots: [root],
      workspaces: [],
    };
    expect(
      defaultHarnessHome({ env, homeDir, defaultHome: join(root, "explicit") })
    ).toBe(join(root, "explicit"));
    const state = await resolveHarnessHomeAtStart(devOptions);
    expect(state).toMatchObject({
      home: devDefault,
      defaultHome: devDefault,
      source: "default",
      readOnly: false,
      pending: null,
    });
    expect(resolveHarnessHome()).toBe(devDefault);
    expect(await harnessHomeState(devOptions)).toMatchObject({
      home: devDefault,
      defaultHome: devDefault,
      source: "default",
      readOnly: false,
    });
    const chosen = join(root, "chosen-dev");
    const pending = await chooseHarnessHome({ path: chosen }, devOptions);
    expect(pending.pending).toBe(chosen);
  });

  it("keeps the record apart for another default folder and protects its config folder", async () => {
    const { root, homeDir } = await base();
    const devDefault = join(homeDir, ".decaf-harness-dev");
    const configBase = join(root, "config");
    const env = { HOME: homeDir, XDG_CONFIG_HOME: configBase, HARNESS__DEFAULT_HOME: devDefault };
    const devRecord = join(configBase, "decaf-harness-dev", "home.json");
    const installedRecord = join(configBase, "decaf-harness", "home.json");
    expect(harnessHomeConfigFile({ env, homeDir, platform: "linux" })).toBe(devRecord);
    expect(
      harnessHomeConfigFile({
        env: { HOME: homeDir, XDG_CONFIG_HOME: configBase },
        homeDir,
        platform: "linux",
      })
    ).toBe(installedRecord);
    const devOptions: HarnessHomeOptions = {
      env,
      homeDir,
      platform: "linux",
      allowedRoots: [root],
      workspaces: [],
    };
    const chosen = join(root, "dev-chosen");
    await chooseHarnessHome({ path: chosen }, devOptions);
    expect(existsSync(devRecord)).toBe(true);
    expect(existsSync(installedRecord)).toBe(false);
    setResolvedHarnessHome(undefined);
    const installed = await resolveHarnessHomeAtStart({
      env: { HOME: homeDir, XDG_CONFIG_HOME: configBase },
      homeDir,
      platform: "linux",
      allowedRoots: [root],
      workspaces: [],
    });
    expect(installed).toMatchObject({
      home: join(homeDir, ".decaf-harness"),
      source: "default",
      readOnly: false,
      pending: null,
      defaultHome: join(homeDir, ".decaf-harness"),
    });
    const previous = {
      HARNESS__DEFAULT_HOME: process.env.HARNESS__DEFAULT_HOME,
      XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
      HOME: process.env.HOME,
    };
    try {
      process.env.HARNESS__DEFAULT_HOME = devDefault;
      process.env.XDG_CONFIG_HOME = configBase;
      process.env.HOME = homeDir;
      expect(harnessHomeProtectedPlaces("linux")).toContain(
        join(configBase, "decaf-harness-dev")
      );
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("keeps HARNESS__HOME winning over HARNESS__DEFAULT_HOME and locks the folder", async () => {
    const { root, homeDir, options } = await base();
    const devDefault = join(homeDir, ".decaf-harness-dev");
    const envFolder = join(root, "from-env");
    await mkdir(envFolder, { recursive: true });
    const envOptions: HarnessHomeOptions = {
      ...options,
      env: { HOME: homeDir, HARNESS__HOME: envFolder, HARNESS__DEFAULT_HOME: devDefault },
    };
    expect(await harnessHomeState(envOptions)).toMatchObject({
      home: envFolder,
      source: "env",
      readOnly: true,
      defaultHome: devDefault,
    });
    await expect(
      chooseHarnessHome({ path: join(root, "other") }, envOptions)
    ).rejects.toMatchObject({ reason: "HARNESS_HOME_ENV_READ_ONLY" });
  });
});
