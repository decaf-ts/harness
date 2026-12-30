import "reflect-metadata";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { childEnvironment } from "../../../../../src/backend/core/tools/childEnvironment";
import { PlaywrightDriver } from "../../../../../plugins/browser/src/backend/browser/playwright-driver";
import { describe, expect, it } from "vitest";

describe("browser launch environment", () => {
  it("passes the filtered environment to chromium.launch and keeps display and proxy variables", async () => {
    const root = await mkdtemp(join(tmpdir(), "browser-env-"));
    const envFile = join(root, "browser-env.json");
    const fake = join(root, "fake-chrome");
    await writeFile(
      fake,
      `#!/usr/bin/env node\nrequire("node:fs").writeFileSync(process.env.BROWSER_PROBE_FILE, JSON.stringify(process.env));\nprocess.exit(1);\n`,
      "utf8"
    );
    await chmod(fake, 0o755);
    const saved = {
      BROWSER_PROBE_FILE: process.env.BROWSER_PROBE_FILE,
      FAKE_API_KEY: process.env.FAKE_API_KEY,
      HARNESS__X: process.env.HARNESS__X,
      DATABASE_URL: process.env.DATABASE_URL,
      XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
      DISPLAY: process.env.DISPLAY,
      HTTPS_PROXY: process.env.HTTPS_PROXY,
    };
    process.env.BROWSER_PROBE_FILE = envFile;
    process.env.FAKE_API_KEY = "fake-provider-key";
    process.env.HARNESS__X = "fake-internal";
    process.env.DATABASE_URL = "postgres://user:fake@db/app";
    process.env.XDG_CONFIG_HOME = "/tmp/fake-xdg";
    process.env.DISPLAY = ":99";
    process.env.HTTPS_PROXY = "http://proxy.test:3128";
    try {
      const driver = new PlaywrightDriver(() => childEnvironment());
      await expect(
        driver.launch({
          executablePath: fake,
          headless: true,
          args: ["--no-sandbox"],
          pipe: true,
          viewport: null,
          timeoutMs: 5000,
        })
      ).rejects.toBeTruthy();
      const seen = JSON.parse(await readFile(envFile, "utf8")) as Record<string, string>;
      expect(seen.FAKE_API_KEY).toBeUndefined();
      expect(seen.HARNESS__X).toBeUndefined();
      expect(seen.DATABASE_URL).toBe("postgres://user:fake@db/app");
      expect(seen.XDG_CONFIG_HOME).toBe("/tmp/fake-xdg");
      expect(seen.DISPLAY).toBe(":99");
      expect(seen.HTTPS_PROXY).toBe("http://proxy.test:3128");
      expect(seen.PATH).toBeTruthy();
      expect(seen.HOME).toBeTruthy();
    } finally {
      for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      await rm(root, { recursive: true, force: true });
    }
  }, 20_000);
});
