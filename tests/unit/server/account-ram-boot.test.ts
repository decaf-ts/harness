/**
 * @module harness/tests/unit/server/account-ram-boot.test
 * @summary Regression: a server booted from the built `lib/esm` with the RAM adapter answers HTTP
 * requests through the account gate (no filesystem adapter is registered under the current flavour).
 */
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { request, resetHarnessProcessState, serverUrl } from "../../integration/server/server-support";
import { bootHarnessFromLib } from "../../integration/server/terminal-server-support";
import { removeDir } from "../core/tools/support";

const harnessHome = mkdtempSync(join(tmpdir(), "harness-account-ram-home-"));

process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
delete process.env.HARNESS__AUTH__TOKEN;

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

describe("[C1] account gate on a lib RAM boot", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let base = "";

  beforeAll(async () => {
    resetHarnessProcessState();
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "account-ram-boot" } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    base = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
    await removeDir(harnessHome);
  });

  it("[C1] answers HTTP instead of 500 when Adapter.current has no registered flavour", async () => {
    const session = await request<Record<string, unknown>>(`${base}/auth/session`);
    expect(session.status).toBe(200);
    expect(session.body).toMatchObject({ admitted: true, account: false, session: false });
    expect((await request(`${base}/sessions`)).status).toBe(200);
  });
});
