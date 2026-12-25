import "reflect-metadata";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { childEnvironment, isolatedEnvironment } from "../../../../src/backend/core/tools/childEnvironment";
import { ProcessOfficeSandboxRunner } from "../../../../plugins/office/src/backend/services/OfficeSandbox";
import { describe, expect, it } from "vitest";

describe("office sandbox environment", () => {
  it("starts the engine with the filtered isolated environment and explicit entries", async () => {
    const root = await mkdtemp(join(tmpdir(), "office-env-"));
    const envFile = join(root, "engine-env.json");
    const engine = join(root, "fake-office");
    await writeFile(
      engine,
      `#!/usr/bin/env node\nconst fs = require("node:fs");\nconst path = require("node:path");\nfs.writeFileSync(process.env.OFFICE_PROBE_FILE, JSON.stringify(process.env));\nconst out = process.argv[process.argv.indexOf("--outdir") + 1];\nfs.writeFileSync(path.join(out, "source.pdf"), "fake-pdf-bytes");\n`,
      "utf8"
    );
    await chmod(engine, 0o755);
    const saved = {
      FAKE_API_KEY: process.env.FAKE_API_KEY,
      HARNESS__X: process.env.HARNESS__X,
      DATABASE_URL: process.env.DATABASE_URL,
    };
    process.env.FAKE_API_KEY = "fake-provider-key";
    process.env.HARNESS__X = "fake-internal";
    process.env.DATABASE_URL = "postgres://user:fake@db/app";
    try {
      const runner = new ProcessOfficeSandboxRunner({
        executable: engine,
        scratchDirectory: join(root, "scratch"),
        timeoutMs: 15_000,
        graceMs: 500,
        maxOutputBytes: 1024 * 1024,
        requireConfinement: false,
        env: isolatedEnvironment(
          childEnvironment({
            OFFICE_PROBE_FILE: envFile,
            OFFICE_EXPLICIT_TOKEN: "office-config-token",
          })
        ),
      });
      const output = await runner.run({
        operation: "convert",
        extension: "docx",
        bytes: new Uint8Array([1, 2, 3]),
        format: "pdf",
      } as any);
      expect(output.kind).toBe("file");
      const seen = JSON.parse(await readFile(envFile, "utf8")) as Record<string, string>;
      expect(seen.FAKE_API_KEY).toBeUndefined();
      expect(seen.HARNESS__X).toBeUndefined();
      expect(seen.DATABASE_URL).toBe("postgres://user:fake@db/app");
      expect(seen.OFFICE_EXPLICIT_TOKEN).toBe("office-config-token");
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
