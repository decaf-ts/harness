import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setResolvedHarnessHome } from "../../../src/backend/core/config";
import { configSnapshot } from "../../../src/backend/cli/commands/config";
import { afterEach, describe, expect, it } from "vitest";

describe("harness config command (L5)", () => {
  const folders: string[] = [];

  afterEach(() => {
    setResolvedHarnessHome(undefined);
    while (folders.length) rmSync(folders.pop()!, { recursive: true, force: true });
  });

  it("prints the folder in use, not the environment default", () => {
    const chosen = mkdtempSync(join(tmpdir(), "harness-cli-home-"));
    folders.push(chosen);
    setResolvedHarnessHome(chosen);
    expect(configSnapshot().harness.home).toBe(chosen);
  });
});
