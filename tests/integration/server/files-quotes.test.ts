import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { request, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "files-quotes-token";
const harnessHome = mkdtempSync(join(tmpdir(), "harness-quotes-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: composer chip routes", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  const boot = () =>
    bootHarnessFromLib({
      persistence: { adapter: "fs", alias: "files-quotes", root: join(harnessHome, "data") },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-files"],
    });
  let baseUrl = "";
  let sessionId = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };

  beforeAll(async () => {
    server = await boot();
    baseUrl = serverUrl(server);
    const created = await request<Record<string, any>>(`${baseUrl}/sessions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...bearer },
      body: "{}",
    });
    sessionId = created.body.session?.id ?? created.body.id ?? created.body.sessionId;
    expect(typeof sessionId).toBe("string");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
  });

  const url = (id = sessionId) => `${baseUrl}/files/sessions/${id}/quotes`;
  const get = (id = sessionId, headers: Record<string, string> = bearer) =>
    request<Record<string, any>>(url(id), { headers });
  const put = (body: unknown, id = sessionId, headers: Record<string, string> = bearer) =>
    request<Record<string, any>>(url(id), {
      method: "PUT",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });

  test("C79 chips survive a restart on the fs adapter", async () => {
    const quotes = [{ id: "q1", kind: "file", path: "a.md", text: "@a.md" }];
    expect((await put({ quotes })).status).toBe(200);
    await server.close();
    server = await boot();
    baseUrl = serverUrl(server);
    expect((await get()).body).toEqual({ quotes });
    await put({ quotes: [] });
  });

  test("C79 quote routes keep bounded chips per session", async () => {
    const chip = { id: "q1", kind: "quote", path: "docs/a.md", lines: { start: 12, end: 15 }, text: "x" };
    const quotes = [chip, { id: "f1", kind: "folder", path: ".", text: "@./" }];
    expect((await get()).body).toEqual({ quotes: [] });
    expect((await put({ quotes })).body).toEqual({ quotes });
    expect((await get()).body).toEqual({ quotes });
    expect((await put({ quotes: [chip] })).body).toEqual({ quotes: [chip] });

    const bad = [
      { quotes: Array.from({ length: 201 }, (_, i) => ({ ...chip, id: `q${i}` })) },
      { quotes: [{ ...chip, text: "x".repeat(8193) }] },
      { quotes: [{ ...chip, extra: 1 }] },
      { quotes: [{ ...chip, path: "/etc/passwd" }] },
      { quotes: [{ ...chip, path: "../x" }] },
      { quotes: [{ ...chip, lines: { start: 2, end: 1 } }] },
      { quotes: [chip, chip] },
      { quotes: [], other: true },
    ];
    for (const body of bad) expect((await put(body)).status).toBe(400);
    const heavy = Array.from({ length: 70 }, (_, i) => ({ ...chip, id: `q${i}`, text: "x".repeat(8000) }));
    expect((await put({ quotes: heavy })).status).toBe(413);
    expect((await get()).body).toEqual({ quotes: [chip] });

    // While a row exists: no generated CRUD reaches it around the bounds.
    // The generated route of a model is its table name in kebab case.
    for (const path of [
      `harness-files-session-quotes/${sessionId}`,
      "harness-files-session-quotes/query/listBy/id",
    ]) {
      const generated = await request(`${baseUrl}/${path}`, { headers: bearer });
      expect([path, generated.status]).toEqual([path, 404]);
    }
    expect((await put({ quotes: [] })).body).toEqual({ quotes: [] });
    expect((await get()).body).toEqual({ quotes: [] });
    expect((await get("unknown")).status).toBe(404);
    expect((await put({ quotes: [] }, "unknown")).status).toBe(404);
    expect((await get("a%20b")).status).toBe(400);
    expect((await get(sessionId, {})).status).toBe(401);
    expect((await put({ quotes: [] }, sessionId, {})).status).toBe(401);
  });
});
