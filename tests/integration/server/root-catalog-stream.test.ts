/**
 * @module harness/tests/integration/server/root-catalog-stream.test
 * @summary The web client reads the plugin catalogue stream at `/catalog/stream`,
 * without the `/sse` prefix. Boots the built harness from `lib/esm`.
 */
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-catalog-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-catalog-home-"));
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: catalogue stream", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "root-catalog-stream" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  it("answers the path the client uses with an event stream", async () => {
    const abort = new AbortController();
    const response = await fetch(`${serverUrl(server)}/catalog/stream`, {
      headers: { accept: "text/event-stream" },
      signal: abort.signal,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    abort.abort();
  });
});
