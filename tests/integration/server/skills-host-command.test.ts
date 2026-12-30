import "reflect-metadata";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import {
  bootHarness,
  postJson,
  request,
  serverUrl,
  sessionsApi,
  type SessionsApiLike,
} from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const homeRoot = mkdtempSync(join(tmpdir(), "harness-skills-host-command-home-"));
const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-skills-host-command-ws-")
);
const dataRoot = mkdtempSync(
  join(tmpdir(), "harness-skills-host-command-data-")
);

process.env.HOME = homeRoot;
process.env.HARNESS__HOME = homeRoot;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
delete process.env.HARNESS__CORS__ORIGINS;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

function writeSkill(name: string, body: string): void {
  const directory = join(workspaceRoot, ".harness", "skills", name);
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, "SKILL.md"),
    `---\nname: ${name}\ndescription: Skill named ${name}.\n---\n\n${body}\n`,
    "utf8"
  );
}

interface CapturedRequest {
  messages?: Array<{ role?: string; content?: unknown }>;
}

interface EventBusLike {
  register: (
    event: string,
    mode: string,
    handler: (payload: any) => any
  ) => () => void;
}

async function service<T>(key: string): Promise<T> {
  const { Service } = await import("@decaf-ts/core");
  return Service.get<T>(key);
}

describe("harness server integration: host command wins over a skill of the same name", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let api: SessionsApiLike;
  let captured: CapturedRequest[] = [];
  let disposeObserver: (() => void) | undefined;

  async function createSession(title: string): Promise<string> {
    const created = await postJson<Record<string, any>>(
      `${baseUrl}/sessions`,
      { title }
    );
    expect(created.status).toBe(201);
    return String(created.body.sessionId);
  }

  async function eventsOf(sessionId: string): Promise<any[]> {
    const response = await request<any[]>(
      `${baseUrl}/sessions/${sessionId}/events`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  async function sendAndWait(sessionId: string, content: string): Promise<void> {
    const sent = await postJson(`${baseUrl}/sessions/${sessionId}/messages`, {
      content,
    });
    expect(sent.status).toBe(201);
    await api.whenIdle(sessionId);
    expect(api.failureOf(sessionId)).toBeUndefined();
  }

  beforeAll(async () => {
    writeSkill("goal", "GOAL SKILL BODY that must never be injected.");
    writeSkill("helper", "HELPER SKILL BODY injected for a plain skill name.");
    server = await bootHarness({
      persistence: { adapter: "fs", root: dataRoot, alias: "skills-host-command" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
      disabledPlugins: ["@decaf-ts/harness-genui"],
    });
    baseUrl = serverUrl(server);
    api = await sessionsApi(server);
    const bus = await service<EventBusLike>("harness-event-bus");
    disposeObserver = bus.register("agent/request", "serial", (payload) => {
      captured.push(JSON.parse(JSON.stringify(payload)));
      return payload;
    });
  });

  afterAll(async () => {
    disposeObserver?.();
    await server?.close();
  });

  it("[C13] /goal x with a skill also named goal runs the host command and injects no skill, also on the message route", async () => {
    const skills = await request<
      Array<{ name: string; invocation: { userInvocable: boolean } }>
    >(`${baseUrl}/skills`);
    expect(skills.status).toBe(200);
    const goalSkill = skills.body.find((entry) => entry.name === "goal");
    expect(goalSkill).toBeDefined();
    expect(goalSkill?.invocation.userInvocable).toBe(true);

    const commandSession = await createSession("goal command");
    const dispatched = await postJson<Record<string, any>>(
      `${baseUrl}/sessions/${commandSession}/commands`,
      { line: "/goal ship it" }
    );
    expect(dispatched.status).toBe(200);
    expect(dispatched.body.result.kind).toBe("success");
    const commandEvents = await eventsOf(commandSession);
    const run = commandEvents.find((event) => event.type === "command/run");
    expect(run?.payload.name).toBe("goal");
    expect(
      commandEvents.filter(
        (event) =>
          event.type === "developer/message" &&
          event.payload?.source?.kind === "skill"
      )
    ).toHaveLength(0);

    captured = [];
    const messageSession = await createSession("goal message");
    await sendAndWait(messageSession, "/goal ship it");
    const messageEvents = await eventsOf(messageSession);
    const userEvent = messageEvents.find(
      (event) => event.type === "user/message"
    );
    expect(JSON.stringify(userEvent?.payload.content)).toContain("/goal ship it");
    expect(
      messageEvents.filter(
        (event) =>
          event.type === "developer/message" &&
          event.payload?.source?.name === "goal"
      )
    ).toHaveLength(0);
    expect(JSON.stringify(captured)).not.toContain(
      '<skill_content name="goal">'
    );

    captured = [];
    await sendAndWait(messageSession, "/helper now");
    const helperEvents = await eventsOf(messageSession);
    const injected = helperEvents.filter(
      (event) =>
        event.type === "developer/message" &&
        event.payload?.source?.kind === "skill"
    );
    expect(injected).toHaveLength(1);
    expect(injected[0].payload.source.name).toBe("helper");
    expect(injected[0].payload.message.content).toContain(
      '<skill_content name="helper">'
    );
  });
});
