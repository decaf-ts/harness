import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { bootHarness, postJson, request, serverUrl } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const root = mkdtempSync(join(tmpdir(), "harness-last-used-"));

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("the last used model survives a restart on the fs adapter", () => {
  let server: HarnessServer | undefined;

  const boot = async (): Promise<string> => {
    server = await bootHarness({
      persistence: { adapter: "fs", root: join(root, "data"), alias: "last-used" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    return serverUrl(server);
  };

  beforeAll(() => {
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__HOME = join(root, "home");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(root);
  });

  it("reads back the row it wrote and then updated", async () => {
    let baseUrl = await boot();
    const { sessionId } = (
      await postJson<{ sessionId: string }>(`${baseUrl}/sessions`, {})
    ).body;
    for (const content of ["one", "two"]) {
      const sent = await postJson(`${baseUrl}/sessions/${sessionId}/messages`, {
        content,
      });
      expect(sent.status).toBeLessThan(300);
    }
    const read = async () =>
      (await request<Record<string, any>>(`${baseUrl}/sessions/last-used-models`))
        .body;
    const written = await read();
    expect(Object.keys(written.providers)).toEqual(["mock"]);

    await server!.close();
    baseUrl = await boot();

    expect(await read()).toEqual(written);
  });
});
