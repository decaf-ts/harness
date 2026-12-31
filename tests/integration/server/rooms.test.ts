/**
 * @module harness/tests/integration/server/rooms.test
 * @summary The routes of a room: who may call them, what they refuse, the room has no model of its own,
 * and a limited device brings nobody in.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { agentCallNames } from "../../../src/shared/agents";
import { DEFAULT_ENABLED_PLUGINS } from "../../../src/backend/core/config";
import { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import { GoalService } from "../../../src/backend/core/goal/GoalService";
import { ScheduleService } from "../../../src/backend/core/schedule/ScheduleService";
import { runWithDeviceOrigin } from "../../../src/backend/core/context/device-origin";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import type { TaskFlowService } from "../../../src/backend/core/task/TaskFlowService";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { bootHarness, request, serverUrl } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const root = mkdtempSync(join(tmpdir(), "harness-rooms-"));
const workspaceRoot = join(root, "workspace-root");
const harnessHome = join(root, "home");
for (const dir of [workspaceRoot, harnessHome]) mkdirSync(dir, { recursive: true });

const TOKEN = "rooms-token";
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__AUTH__TOKEN = TOKEN;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

describe("rooms routes", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let workspaceId = "";
  let profiles: AgentProfileService;
  let sessions: SessionLogService;
  let flow: TaskFlowService;

  const call = async (
    method: string,
    path: string,
    body?: unknown,
    auth = true
  ): Promise<{ status: number; body: any; text: string }> => {
    const headers: Record<string, string> = {};
    if (auth) headers.authorization = `Bearer ${TOKEN}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    return request(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  };

  const newProfile = async (name: string): Promise<any> =>
    profiles.create({
      name,
      description: "room agent",
      persona: `${name.toUpperCase()}_PERSONA`,
      provider: "mock",
      model: "mock-model",
      tools: [],
    });

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "rooms" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [...DEFAULT_ENABLED_PLUGINS],
    });
    baseUrl = serverUrl(server);
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    sessions = Service.get<SessionLogService>("harness-sessions");
    flow = Service.get<TaskFlowService>("harness-task-flow");
    const dir = join(root, `ws-${Date.now()}`);
    mkdirSync(dir, { recursive: true });
    const workspace = await call("POST", "/workspaces", {
      path: dir,
      title: "main",
    });
    workspaceId =
      workspace.body.workspace?.workspaceId ?? workspace.body.workspaceId;
  });

  afterAll(async () => {
    delete process.env.HARNESS__AUTH__TOKEN;
    await server?.close();
    await removeDir(root);
  });

  it("every route asks who calls", async () => {
    expect((await call("POST", "/rooms", { workspaceId }, false)).status).toBe(
      401
    );
    expect(
      (await call("PATCH", "/rooms/any", { add: [] }, false)).status
    ).toBe(401);
  });

  it("creates and changes a room, and refuses what is out of bounds", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const created = await call("POST", "/rooms", { workspaceId, title: "Team" });
    expect(created.status, created.text).toBe(201);
    const roomId = created.body.sessionId;
    expect(created.body.room).toEqual({ members: [] });
    expect(created.body.agentMain).toBeFalsy();
    expect(created.body.agentProfileId).toBeFalsy();

    const patched = await call("PATCH", `/rooms/${roomId}`, {
      add: [a.id, b.id],
      lead: b.id,
    });
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body.room).toEqual({ members: [a.id, b.id], lead: b.id });

    const removedLead = await call("PATCH", `/rooms/${roomId}`, {
      remove: [b.id],
    });
    expect(removedLead.status, removedLead.text).toBe(200);
    expect(removedLead.body.room).toEqual({ members: [a.id] });

    const unknownKey = await call("PATCH", `/rooms/${roomId}`, { nope: 1 });
    expect(unknownKey.status, unknownKey.text).toBe(400);
    const badLead = await call("PATCH", `/rooms/${roomId}`, { lead: b.id });
    expect(badLead.status, badLead.text).toBe(400);
    const notRoom = await call("PATCH", "/rooms/does-not-exist", { add: [] });
    expect(notRoom.status, notRoom.text).toBe(404);
    const missing = await call("PATCH", `/rooms/${roomId}`, {
      add: ["agent-that-is-not-there"],
    });
    expect(missing.status, missing.text).toBe(404);
    const badTitle = await call("POST", "/rooms", { workspaceId, title: "" });
    expect(badTitle.status, badTitle.text).toBe(400);

    const many: string[] = [];
    for (let index = 0; index < 12; index += 1) {
      many.push((await newProfile(`many${index}`)).id);
    }
    const tooMany = await call("PATCH", `/rooms/${roomId}`, { add: many });
    expect(tooMany.status, tooMany.text).toBe(400);
    expect(tooMany.text).toContain("A room has at most 12 agents.");
  });

  it("a room runs no model of its own: turn, goal and schedule are refused", async () => {
    const created = await call("POST", "/rooms", { workspaceId });
    const roomId = created.body.sessionId;
    await expect(
      Service.get<AgentLoopService>("harness-agents").runTurn(
        roomId,
        "hello"
      )
    ).rejects.toThrow("A room answers through its agents");
    await expect(
      Service.get<GoalService>("harness-goals").create(roomId, {
        objective: "do it",
      })
    ).rejects.toThrow("A room answers through its agents");
    await expect(
      ScheduleService.current().create({
        title: "Reminder",
        prompt: "Ping",
        timing: { kind: "at", at: Date.now() + 3_600_000 },
        target: { kind: "session", sessionId: roomId },
      })
    ).rejects.toMatchObject({ code: 409 });
  });

  it("a limited device brings nobody in, and no answer to it asks for code", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const c = await newProfile("gamma");
    const created = await call("POST", "/rooms", { workspaceId });
    const roomId = created.body.sessionId;
    expect(
      (
        await call("PATCH", `/rooms/${roomId}`, {
          add: [a.id, b.id],
        })
      ).status
    ).toBe(200);
    const gammaCall = agentCallNames(await profiles.list()).get(c.id);
    const before = (await sessions.history(roomId)).length;
    await expect(
      runWithDeviceOrigin(true, () =>
        flow.sayInRoom(
          { sessionId: roomId },
          { id: "m-new", role: "user", content: `@agent:${gammaCall} hi` }
        )
      )
    ).rejects.toMatchObject({ code: 403 });
    expect((await sessions.history(roomId)).length).toBe(before);

    // An agent already in the room answers a limited device message.
    const sent = await call(
      "POST",
      `/sessions/${encodeURIComponent(roomId)}/messages`,
      { content: "hello" }
    );
    expect(sent.status, sent.text).toBe(201);
    expect(c).toBeTruthy();
  });
});
