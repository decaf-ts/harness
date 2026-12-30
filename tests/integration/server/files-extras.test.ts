import "reflect-metadata";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { archive, archiveHost, testExtra } from "../../unit/plugins/files/extras-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { request, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "files-extras-token";
const harnessHome = mkdtempSync(join(tmpdir(), "harness-extras-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: files extras routes", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let host: Awaited<ReturnType<typeof archiveHost>>;
  let baseUrl = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const good = archive({ "package/dist/a.js": "export default 1;" });

  beforeAll(async () => {
    host = await archiveHost({
      "/good": (response) => response.end(good),
      "/stall": (response) => void response.writeHead(200).write(good.subarray(0, 5)),
    });
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "files-extras" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-files"],
    });
    baseUrl = serverUrl(server);
    const service = await libService<any>("harness-files-extras");
    service.configure({
      directory: join(harnessHome, "externals", "files"),
      extras: [testExtra(`${host.url}/good`, good), testExtra(`${host.url}/stall`, good, "word")],
    });
  });

  afterAll(async () => {
    await server?.close();
    await host.close();
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
  });

  const call = (method: string, path: string, headers: Record<string, string> = bearer) =>
    request<Record<string, any>>(`${baseUrl}/files/extras${path}`, { method, headers });
  const states = async () =>
    (await call("GET", "")).body.extras.map((extra: any) => extra.state);

  test("C59 extras routes keep installs local and files verified", async () => {
    expect(await states()).toEqual(["absent", "absent"]);
    expect((await call("GET", "", {})).status).toBe(401);
    expect((await call("POST", "/pdf/install", {})).status).toBe(401);
    expect((await call("POST", "/nope/install")).status).toBe(404);

    expect((await call("GET", "/events")).status).toBe(404);
    expect((await call("GET", "/job", {})).status).toBe(401);
    expect((await call("GET", "/job")).body).toEqual({ id: null, state: "idle" });

    expect((await call("POST", "/word/install")).status).toBe(202);
    expect((await call("POST", "/word/install")).status).toBe(200);
    expect((await call("GET", "/job")).body).toMatchObject({ id: "word", state: "downloading" });
    expect((await call("POST", "/pdf/install")).status).toBe(409);
    expect((await call("DELETE", "/word")).status).toBe(409);
    const cancelled = await call("DELETE", "/word/install");
    expect([cancelled.status, cancelled.body.state]).toEqual([200, "idle"]);

    expect((await call("POST", "/pdf/install")).status).toBe(202);
    let job: Record<string, any> = {};
    for (let i = 0; i < 100; i++) {
      job = (await call("GET", "/job")).body;
      if (job.state === "ready" || job.state === "failed") break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(job).toMatchObject({ id: "pdf", state: "ready" });
    expect(await states()).toEqual(["installed", "absent"]);

    const file = await fetch(`${baseUrl}/files/extras/pdf/files/a.js`, { headers: bearer });
    expect([file.status, await file.text()]).toEqual([200, "export default 1;"]);
    expect((await call("GET", "/pdf/files/a.js", {})).status).toBe(401);
    expect((await call("GET", "/pdf/files/b.js")).status).toBe(404);
    writeFileSync(join(harnessHome, "externals", "files", "pdf", "1", "a.js"), "changed");
    expect((await call("GET", "/pdf/files/a.js")).status).toBe(409);
    expect(await states()).toEqual(["damaged", "absent"]);
    expect((await call("DELETE", "/pdf")).status).toBe(200);
    expect((await call("GET", "/pdf/files/a.js")).status).toBe(404);
  });
});
