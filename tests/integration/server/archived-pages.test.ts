/**
 * @module harness/tests/integration/server/archived-pages.test
 * @summary The archived conversations by page over the file adapter: order, total, no row repeated or
 * skipped, search and workspace filter of the server, a page after the last one, the ids for Delete all and
 * the refusal to delete a conversation that was restored meanwhile.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Repository, Service, type Repo } from "@decaf-ts/core";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import type { ArchivedGroup, SessionPage } from "../../../src/shared/session/page";
import { Session } from "../../../src/shared/session/models";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "archived-pages-token";
const workRoot = mkdtempSync(join(tmpdir(), "harness-archived-"));
const workspaceRoot = join(workRoot, "ws");
mkdirSync(workspaceRoot, { recursive: true });
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__HOME = join(workRoot, "home");
process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoot;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

describe("harness server integration: archived conversations by page", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let workspaceId = "";
  const headers = { "content-type": "application/json", authorization: `Bearer ${TOKEN}` };

  async function boot(): Promise<void> {
    resetHarnessProcessState();
    server = await bootHarness({
      persistence: { adapter: "fs", alias: "archived-pages", root: join(workRoot, "data") } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  }
  const call = <T>(method: string, path: string, body?: unknown) =>
    request<T>(`${baseUrl}${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
  const read = async (query: string): Promise<SessionPage<Session>> => {
    const answer = await call<SessionPage<Session>>("GET", `/sessions/archived${query}`);
    expect(answer.status).toBe(200);
    return answer.body;
  };
  const idsOf = (page: SessionPage<Session>): string[] => page.rows.map(({ sessionId }) => sessionId);

  beforeAll(async () => {
    await boot();
    const created = await call<any>("POST", "/workspaces", { path: workspaceRoot });
    workspaceId = created.body.workspace.workspaceId;
    const repo = Repository.forModel<Session, Repo<Session>>(Session);
    // Written straight to the rows: the dates of the test are its own. Two by two they have the same moment.
    const fixture: Session[] = [];
    for (let index = 0; index < 25; index += 1) {
      const at = new Date(Date.UTC(2026, 0, 1, 0, Math.floor(index / 2)));
      const id = `s${String(index).padStart(2, "0")}`;
      const row = new Session({
        sessionId: id,
        title: index % 5 === 0 ? `Ação (${index})` : `Talk ${index}`,
        model: "mock-model",
        status: index === 24 ? "archived" : "active",
        ...(index % 2 ? { workspaceId } : {}),
        createdAt: at,
        updatedAt: at,
      });
      fixture.push(row);
      await repo.create(row);
      // s23 stays out of the archive; s24 is archived on its own row, as a rewind leaves its source.
      if (index < 23) expect((await call("POST", `/workspaces/sessions/${id}/archive`)).status).toBeLessThan(300);
    }
    // Cleared through the route that stores "": the filter has to find them with the rows that never had one.
    const cleared = [2, 4, 6, 8, 12, 14, 16, 18, 22];
    for (const index of cleared) {
      const id = fixture[index].sessionId;
      expect((await call("POST", `/sessions/${id}/context`, { workspaceId: null })).status).toBe(201);
      // The dates are the test's own again: the context write touched updatedAt.
      await repo.update(
        new Session({
          ...fixture[index],
          workspaceId: "",
          updatedAt: new Date(Date.UTC(2026, 0, 1, 0, Math.floor(index / 2))),
        })
      );
    }
    // The dates come from the files again.
    Service.get<{ sources?: Map<string, unknown> }>("harness-update-sources").sources?.clear();
    await server.close();
    await boot();
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
    await removeDir(workRoot);
  });

  it("gives every archived conversation once, the most recent first, with the total", async () => {
    const pages = [await read("?limit=10"), await read("?limit=10&page=2"), await read("?limit=10&page=3")];
    expect(pages.map(({ rows }) => rows.length)).toEqual([10, 10, 4]);
    expect(pages.map(({ total }) => total)).toEqual([24, 24, 24]);
    const rows = pages.flatMap((page) => page.rows);
    expect(new Set(rows.map(({ sessionId }) => sessionId)).size).toBe(24);
    const expected = [...rows].sort(
      (left, right) => +new Date(right.updatedAt) - +new Date(left.updatedAt) || (left.sessionId < right.sessionId ? -1 : 1)
    );
    expect(rows).toEqual(expected);
    expect(rows[0].sessionId).toBe("s24");
    expect(rows.some(({ sessionId }) => sessionId === "s23")).toBe(false);
  });

  it("answers no rows and the total for a page after the last one, and refuses a page that is not one", async () => {
    expect(await read("?limit=10&page=9")).toMatchObject({ rows: [], total: 24 });
    for (const query of [
      "?page=0",
      "?page=x",
      "?limit=601",
      "?limit=1.5",
      "?page=1e2",
      "?limit=0x10",
      "?page=%2B1",
      "?limit=%205",
    ])
      expect((await call("GET", `/sessions/archived${query}`)).status).toBe(400);
  });

  it("searches every row, in any case and with the signs as text, and filters by workspace", async () => {
    expect(idsOf(await read("?limit=2&search=AÇÃO"))).toEqual(["s20", "s15"]);
    expect((await read("?limit=2&search=AÇÃO")).total).toBe(5);
    expect(idsOf(await read(`?search=${encodeURIComponent("(20)")}`))).toEqual(["s20"]);
    const own = await read(`?workspace=${workspaceId}`);
    expect(own.total).toBe(11);
    expect(own.rows.every((row) => row.workspaceId === workspaceId)).toBe(true);
    expect((await read("?workspace=none")).total).toBe(13);
  });

  it("counts by workspace with no conversation in the answer, and a search keeps the workspaces and their order", async () => {
    const groups = async (query = "") => (await call<ArchivedGroup[]>("GET", `/sessions/archived/groups${query}`)).body;
    const title = expect.any(String);
    expect(await groups()).toEqual([{ workspace: "none", total: 13 }, { workspace: workspaceId, title, total: 11 }]);
    // s05 and s15 have a workspace; s00, s10 and s20 have none.
    expect((await groups(`?search=${encodeURIComponent("ação")}`)).map(({ total }) => total)).toEqual([3, 2]);
    expect((await groups("?search=nothing")).map(({ total }) => total)).toEqual([0, 0]);
    // A page of 10 and then one of 60 from the start, as a list that is opened does.
    const first = idsOf(await read(`?workspace=${workspaceId}&limit=10`));
    const whole = idsOf(await read(`?workspace=${workspaceId}&limit=60`));
    expect([first.length, whole.length]).toEqual([10, 11]);
    expect(whole.slice(0, 10)).toEqual(first);
  });

  it("pages and counts the conversations without a workspace, cleared ones included, after the restart", async () => {
    const pages = [
      await read("?workspace=none&limit=5"),
      await read("?workspace=none&limit=5&page=2"),
      await read("?workspace=none&limit=5&page=3"),
    ];
    expect(pages.map(({ rows }) => rows.length)).toEqual([5, 5, 3]);
    expect(pages.map(({ total }) => total)).toEqual([13, 13, 13]);
    const rows = pages.flatMap((page) => page.rows);
    expect(new Set(rows.map(({ sessionId }) => sessionId)).size).toBe(13);
    expect(
      rows
        .filter(({ workspaceId }) => workspaceId === "")
        .map(({ sessionId }) => sessionId)
        .sort()
    ).toEqual(["s02", "s04", "s06", "s08", "s12", "s14", "s16", "s18", "s22"]);
    expect(rows.some(({ sessionId }) => sessionId === "s24")).toBe(true);
    const ids = await call<{ ids: string[] }>("GET", "/sessions/archived/ids?workspace=none");
    expect(ids.body.ids).toHaveLength(13);
    expect(ids.body.ids).toContain("s02");
  });

  it("gives the ids of the whole filter", async () => {
    const all = await call<{ ids: string[] }>("GET", "/sessions/archived/ids");
    expect(all.body.ids).toHaveLength(24);
    expect((await call<{ ids: string[] }>("GET", `/sessions/archived/ids?workspace=${workspaceId}`)).body.ids).toHaveLength(11);
  });

  it("deletes with archivedOnly only what is still archived", async () => {
    // The setting belongs to the workspaces plugin, which this server does not have.
    const deletion = Service.get<{ deletionAllowed(): Promise<boolean> }>("harness-session-deletion");
    vi.spyOn(deletion, "deletionAllowed").mockResolvedValue(true);
    const remove = (id: string) => call<any>("DELETE", `/sessions/${id}?archivedOnly=true`);
    const refused = await remove("s23");
    expect(refused.status).toBe(409);
    expect((await call("GET", "/sessions/s23")).status).toBe(200);
    expect((await remove("s24")).status).toBe(200);
    expect((await remove("s22")).status).toBe(200);
    vi.restoreAllMocks();
    expect((await read("")).total).toBe(22);
  });

  it("lists the sessions by their creation, the newest first, after the restart", async () => {
    const all = (await call<Session[]>("GET", "/sessions")).body.map(({ createdAt }) => +new Date(createdAt));
    expect(all.length).toBeGreaterThan(20);
    expect(all).toEqual([...all].sort((left, right) => right - left));
  });
});
