/**
 * @module harness/tests/integration/server/session-pages.test
 * @summary The conversations of a menu by page over the file adapter: 10 and then 60 with no row repeated, no archived and no
 * delegated one, the pinned ones apart, the lineage of forks and rewinds, the search, and a message that moves its
 * conversation to the top.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Repository, Service, type Repo } from "@decaf-ts/core";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { SessionListPage } from "../../../src/shared/session/page";
import { Session } from "../../../src/shared/session/models";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "session-pages-token";
const workRoot = mkdtempSync(join(tmpdir(), "harness-pages-"));
const workspaceRoot = join(workRoot, "ws");
mkdirSync(workspaceRoot, { recursive: true });
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__HOME = join(workRoot, "home");
process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoot;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

describe("harness server integration: conversations by page", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let workspaceId = "";
  const headers = { "content-type": "application/json", authorization: `Bearer ${TOKEN}` };
  const call = <T>(method: string, path: string, body?: unknown) =>
    request<T>(`${baseUrl}${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
  const read = async (query: string): Promise<SessionListPage<Session>> => {
    const answer = await call<SessionListPage<Session>>("GET", `/sessions/page${query}`);
    expect(answer.status).toBe(200);
    return answer.body;
  };
  const ids = (rows: readonly Session[]): string[] => rows.map(({ sessionId }) => sessionId);
  const talk = async (sessionId: string, minute: number, more: Partial<Session> = {}): Promise<void> => {
    const at = new Date(Date.UTC(2026, 0, 1, 0, minute));
    await Repository.forModel<Session, Repo<Session>>(Session).create(
      new Session({ sessionId, title: `Talk ${sessionId}`, model: "mock-model", status: "active", workspaceId, createdAt: at, updatedAt: at, ...more })
    );
  };

  beforeAll(async () => {
    resetHarnessProcessState();
    server = await bootHarness({
      persistence: { adapter: "fs", alias: "session-pages", root: join(workRoot, "data") } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    workspaceId = (await call<any>("POST", "/workspaces", { path: workspaceRoot })).body.workspace.workspaceId;
    for (let index = 0; index < 150; index += 1) await talk(`s${String(index).padStart(3, "0")}`, index);
    await talk("loose", 500, { workspaceId: undefined });
    await talk("helper", 501, { origin: "subagent", parentSessionId: "s149" });
    // s000 was rewound twice, and the conversation that goes on from it was forked.
    await talk("rewound-1", 502, { origin: "rewind", parentSessionId: "s000", status: "archived" });
    await talk("rewound-2", 503, { origin: "rewind", parentSessionId: "rewound-1" });
    await talk("fork", 504, { origin: "fork", parentSessionId: "rewound-2" });
    for (const id of ["s000", "s149"]) expect((await call("POST", `/workspaces/sessions/${id}/archive`)).status).toBeLessThan(300);
    expect((await call("POST", "/workspaces/sessions/s001/pin")).status).toBeLessThan(300);
    await talk("orch-old", 0, {
      createdAt: new Date(Date.UTC(2025, 11, 30, 0, 0)),
      updatedAt: new Date(Date.UTC(2025, 11, 30, 0, 0)),
      orchestration: { teamId: "team-1", worktrees: false },
    });
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
    await removeDir(workRoot);
  });

  it("gives the first 10, then pages of 60 with each conversation once, and never an archived or a delegated one", async () => {
    const first = await read(`?workspace=${workspaceId}&limit=10`);
    // 150, less two archived and one pinned, and the two of the rewound conversation.
    expect(first.total).toBe(149);
    expect(ids(first.rows).slice(0, 3)).toEqual(["fork", "rewound-2", "s148"]);
    const pages = [1, 2, 3].map((page) => read(`?workspace=${workspaceId}&limit=60&page=${page}`));
    const rows = (await Promise.all(pages)).flatMap((page) => ids(page.rows));
    expect(rows).toHaveLength(149);
    expect(new Set(rows).size).toBe(149);
    expect(rows.slice(0, 10)).toEqual(ids(first.rows));
    for (const gone of ["s000", "s149", "rewound-1", "helper", "loose", "s001"]) expect(rows).not.toContain(gone);
    expect(await read(`?workspace=${workspaceId}&limit=60&page=9`)).toMatchObject({ rows: [], total: 149 });
    expect((await call("GET", "/sessions/page?limit=0")).status).toBe(400);
  });

  it("gives the pinned ones apart, with page 1 only", async () => {
    expect(ids((await read(`?workspace=${workspaceId}&limit=10`)).pinned)).toEqual(["s001"]);
    expect((await read(`?workspace=${workspaceId}&limit=60&page=2`)).pinned).toEqual([]);
    expect((await read("?workspace=none")).pinned).toEqual([]);
  });

  it("an orchestration older than the first page is in its own list", async () => {
    const first = await read(`?workspace=${workspaceId}&limit=10`);
    expect(ids(first.rows)).not.toContain("orch-old");
    expect(ids(first.orchestrations)).toEqual(["orch-old"]);
    expect(first.orchestrations[0].lineage).toEqual({ conversationId: "orch-old" });
    expect(ids((await read(`?workspace=${workspaceId}&limit=60&page=2`)).orchestrations)).toEqual([]);
  });

  it("the total and the pages do not count it, and a search finds it", async () => {
    const first = await read(`?workspace=${workspaceId}&limit=10`);
    expect(first.total).toBe(149);
    const pages = await Promise.all([1, 2, 3].map((page) => read(`?workspace=${workspaceId}&limit=60&page=${page}`)));
    expect(pages.flatMap((page) => ids(page.rows))).not.toContain("orch-old");
    const found = await read(`?workspace=${workspaceId}&search=orch-old`);
    expect(ids(found.rows)).toEqual(["orch-old"]);
    expect(found.orchestrations).toEqual([]);
    expect(found.total).toBe(1);
  });

  it("says where a fork and a rewind come from without sending what was archived", async () => {
    const { rows } = await read(`?workspace=${workspaceId}&limit=10`);
    const lineage = Object.fromEntries(rows.map((row) => [row.sessionId, row.lineage]));
    expect(lineage["fork"]).toEqual({ conversationId: "fork", forkedFrom: "rewound-2", parentConversationId: "s000" });
    expect(lineage["rewound-2"]).toEqual({ conversationId: "s000" });
    expect(lineage["s148"]).toEqual({ conversationId: "s148" });
  });

  it("searches every conversation that is not archived, the pinned ones too", async () => {
    const found = await read(`?workspace=${workspaceId}&search=TALK%20S00`);
    expect(ids(found.rows)).toEqual(["s009", "s008", "s007", "s006", "s005", "s004", "s003", "s002", "s001"]);
    expect(found).toMatchObject({ total: 9, pinned: [] });
    expect((await read(`?workspace=${workspaceId}&search=s149`)).total).toBe(0);
    expect(ids((await read("?workspace=none")).rows)).toEqual(["loose"]);
  });

  it("puts a conversation first when the person writes in it", async () => {
    await Service.get<SessionLogService>("harness-sessions").append("s050", "user/message", { id: "m", content: "x" });
    expect(ids((await read(`?workspace=${workspaceId}&limit=10`)).rows)[0]).toBe("s050");
  });

  it("a main conversation older than the first page is in its own list", async () => {
    for (let index = 0; index < 30; index += 1) await talk(`agent-new-${index}`, 600 + index);
    await talk("agent-old", 0, { agentMain: true, agentProfileId: "agent-1" });
    const first = await read(`?workspace=${workspaceId}&limit=10`);
    expect(ids(first.agents)).toEqual(["agent-old"]);
    expect(first.agents[0].lineage).toEqual({ conversationId: "agent-old" });
    expect(ids(first.rows)).not.toContain("agent-old");
    const total = first.total;
    const collected: string[] = [];
    for (let page = 1; page <= 4; page += 1) {
      const rows = await read(`?workspace=${workspaceId}&limit=60&page=${page}`);
      expect(rows.total).toBe(total);
      expect(ids(rows.rows)).not.toContain("agent-old");
      collected.push(...ids(rows.rows));
    }
    expect(collected).toHaveLength(total);
    expect(new Set(collected).size).toBe(total);
    expect((await read(`?workspace=${workspaceId}&limit=60&page=2`)).agents).toEqual([]);
    expect((await call("POST", "/workspaces/sessions/agent-old/pin")).status).toBeLessThan(300);
    const pinned = await read(`?workspace=${workspaceId}&limit=10`);
    expect(ids(pinned.pinned)).toContain("agent-old");
    expect(ids(pinned.agents)).not.toContain("agent-old");
    expect(pinned.total).toBe(total);
    expect((await call("POST", "/workspaces/sessions/agent-old/unpin")).status).toBeLessThan(300);
    const found = await read(`?workspace=${workspaceId}&search=agent-old`);
    expect(ids(found.rows)).toEqual(["agent-old"]);
    expect(found.agents).toEqual([]);
    expect(found.total).toBe(1);
    expect((await call("POST", "/workspaces/sessions/agent-old/archive")).status).toBeLessThan(300);
    const archived = await read(`?workspace=${workspaceId}&limit=10`);
    expect(ids(archived.rows)).not.toContain("agent-old");
    expect(ids(archived.pinned)).not.toContain("agent-old");
    expect(ids(archived.agents)).not.toContain("agent-old");
    expect(archived.total).toBe(total);
  });

  it("a room older than the first page is in the list of the agents, and the others do not count it", async () => {
    const before = await read(`?workspace=${workspaceId}&limit=10`);
    await talk("room-old", 0, { room: { members: [] } });
    const first = await read(`?workspace=${workspaceId}&limit=10`);
    expect(ids(first.agents)).toEqual(["room-old"]);
    expect(ids(first.rows)).not.toContain("room-old");
    expect(first.total).toBe(before.total);
  });
});
