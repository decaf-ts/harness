import "reflect-metadata";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli } from "../../../src/backend/cli";
import { HARNESS_HOME_CONFIG_VERSION } from "../../../src/backend/core/home/harnessHome";
import { setResolvedHarnessHome } from "../../../src/backend/core/config";
import { afterEach, describe, expect, it } from "vitest";

describe("harness config command (L5, F6)", () => {
  const folders: string[] = [];
  const originalXdg = process.env.XDG_CONFIG_HOME;
  const originalHome = process.env.HOME;
  const originalHarnessHome = process.env.HARNESS__HOME;

  afterEach(() => {
    setResolvedHarnessHome(undefined);
    if (originalXdg === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = originalXdg;
    if (originalHome === undefined) delete process.env.HOME;
    else process.env.HOME = originalHome;
    if (originalHarnessHome === undefined) delete process.env.HARNESS__HOME;
    else process.env.HARNESS__HOME = originalHarnessHome;
    while (folders.length) rmSync(folders.pop()!, { recursive: true, force: true });
  });

  it("prints the folder of the stored record through the real command, without copying or writing", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-cli-home-"));
    folders.push(root);
    const homeDir = join(root, "user");
    const xdg = join(root, "config");
    const active = join(root, "chosen");
    const pending = join(root, "pending-not-copied");
    mkdirSync(homeDir, { recursive: true });
    mkdirSync(active, { recursive: true });
    mkdirSync(join(xdg, "decaf-harness"), { recursive: true });
    const configFile = join(xdg, "decaf-harness", "home.json");
    const record = JSON.stringify({
      version: HARNESS_HOME_CONFIG_VERSION,
      home: pending,
      active,
      history: [active],
    });
    writeFileSync(configFile, record, "utf8");
    process.env.HOME = homeDir;
    process.env.XDG_CONFIG_HOME = xdg;
    delete process.env.HARNESS__HOME;
    setResolvedHarnessHome(undefined);

    const stdout: string[] = [];
    const originalOut = process.stdout.write;
    (process.stdout as unknown as { write: (chunk: unknown) => boolean }).write = (chunk: unknown): boolean => {
      stdout.push(String(chunk));
      return true;
    };
    let code: number;
    try {
      code = await runCli(["node", "harness", "config", "get", "harness.home"]);
    } finally {
      (process.stdout as unknown as { write: (chunk: unknown) => boolean }).write = originalOut;
    }
    expect(code).toBe(0);
    expect(stdout.join("").trim()).toBe(active);
    expect(readFileSync(configFile, "utf8")).toBe(record);
    expect(readdirSync(join(xdg, "decaf-harness")).sort()).toEqual(["home.json"]);
  });
});
