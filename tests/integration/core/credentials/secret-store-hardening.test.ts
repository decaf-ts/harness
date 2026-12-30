import "reflect-metadata";
import {
  chmod,
  mkdtemp,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { HarnessSecretStore } from "../../../../src/backend/core/credentials/secretStore";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const KEY_SECRET_ENV = "HARNESS__SECRETS__KEY_SECRET";
const KEY_FILE_ENV = "HARNESS__SECRETS__KEY_SECRET_FILE";
const HOME_ENV = "HARNESS__HOME";

function resetSecretStoreSingleton(): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  const entry = cache[Symbol.for("harness-secret-store")];
  if (entry) entry.instance = undefined;
}

describe("integration: F5 master-key file hardening", () => {
  let unit: ScopingUnit;
  let workdirs: string[];

  beforeEach(async () => {
    delete process.env[KEY_SECRET_ENV];
    delete process.env[HOME_ENV];
    workdirs = [];
    unit = await bootScopingUnit("harness-secret-hardening");
    resetSecretStoreSingleton();
  });

  afterEach(async () => {
    await unit.dispose();
    delete process.env[KEY_SECRET_ENV];
    delete process.env[KEY_FILE_ENV];
    delete process.env[HOME_ENV];
    await Promise.all(
      workdirs.map((dir) => rm(dir, { recursive: true, force: true }))
    );
  });

  async function newWorkdir(prefix: string): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), `harness-${prefix}-`));
    workdirs.push(dir);
    return dir;
  }

  it("creates the generated key file 0600 inside a 0700 directory", async () => {
    const base = await newWorkdir("key-mode");
    const keyPath = join(base, "nested", "provider-secrets.key");
    process.env[KEY_FILE_ENV] = keyPath;

    const store = new HarnessSecretStore();
    await store.store("HARNESS_TEST_KEY", "sk-test-mode-value");

    const file = await stat(keyPath);
    expect(file.mode & 0o777).toBe(0o600);
    const dir = await stat(dirname(keyPath));
    expect(dir.mode & 0o777).toBe(0o700);
  });

  it("refuses an existing key file with 0644 permissions", async () => {
    const base = await newWorkdir("key-0644");
    const keyPath = join(base, "provider-secrets.key");
    await writeFile(keyPath, "preexisting-world-readable-key", {
      encoding: "utf8",
      mode: 0o644,
    });
    await chmod(keyPath, 0o644);
    process.env[KEY_FILE_ENV] = keyPath;

    const store = new HarnessSecretStore();
    await expect(
      store.store("HARNESS_TEST_KEY", "sk-test-0644-value")
    ).rejects.toBeDefined();
  });

  it("refuses a symlinked key file", async () => {
    const base = await newWorkdir("key-symlink");
    const target = join(base, "target.key");
    await writeFile(target, "symlink-target-key", { mode: 0o600 });
    await chmod(target, 0o600);
    const link = join(base, "provider-secrets.key");
    await symlink(target, link);
    process.env[KEY_FILE_ENV] = link;

    const store = new HarnessSecretStore();
    await expect(
      store.store("HARNESS_TEST_KEY", "sk-test-symlink-value")
    ).rejects.toBeDefined();
  });

  it("does not silently replace an already generated key file", async () => {
    const base = await newWorkdir("key-stable");
    const keyPath = join(base, "provider-secrets.key");
    process.env[KEY_FILE_ENV] = keyPath;

    const first = new HarnessSecretStore();
    await first.store("HARNESS_TEST_KEY_1", "sk-test-first-value");
    const before = await readFile(keyPath, "utf8");

    const second = new HarnessSecretStore();
    await second.store("HARNESS_TEST_KEY_2", "sk-test-second-value");
    const after = await readFile(keyPath, "utf8");

    expect(before.length).toBeGreaterThan(0);
    expect(after).toBe(before);
  });
});
