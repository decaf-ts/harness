import "reflect-metadata";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPackagedFileSearchBackend } from "../../../../src/backend/core/tools/builtin/glob.shared";
import { describe, expect, it } from "vitest";

describe("packaged file search backend environment", () => {
  it("starts ripgrep with the filtered environment and hidden names as absent", async () => {
    const root = await mkdtemp(join(tmpdir(), "harness-search-env-"));
    const envFile = join(root, "rg-env.json");
    const fakeRg = join(root, "rg");
    await writeFile(
      fakeRg,
      `#!/usr/bin/env node\nrequire("node:fs").writeFileSync(process.env.SEARCH_ENV_FILE, JSON.stringify(process.env));\nprocess.exit(1);\n`,
      "utf8"
    );
    await chmod(fakeRg, 0o755);
    const saved = {
      DECAF_RIPGREP_BINARY: process.env.DECAF_RIPGREP_BINARY,
      SEARCH_ENV_FILE: process.env.SEARCH_ENV_FILE,
      FAKE_API_KEY: process.env.FAKE_API_KEY,
      HARNESS__X: process.env.HARNESS__X,
      DATABASE_URL: process.env.DATABASE_URL,
    };
    process.env.DECAF_RIPGREP_BINARY = fakeRg;
    process.env.SEARCH_ENV_FILE = envFile;
    process.env.FAKE_API_KEY = "fake-provider-key";
    process.env.HARNESS__X = "fake-internal";
    process.env.DATABASE_URL = "postgres://user:fake@db/app";
    try {
      const backend = await loadPackagedFileSearchBackend();
      const result = await backend.glob({ pattern: "**/*.ts" }, { cwd: root });
      expect(result.paths).toEqual([]);
      const seen = JSON.parse(await readFile(envFile, "utf8")) as Record<string, string>;
      expect(seen.FAKE_API_KEY).toBeUndefined();
      expect(seen.HARNESS__X).toBeUndefined();
      expect(seen.DATABASE_URL).toBe("postgres://user:fake@db/app");
      expect(seen.PATH).toBeTruthy();
      expect(seen.HOME).toBeTruthy();
    } finally {
      for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      await rm(root, { recursive: true, force: true });
    }
  });
});
