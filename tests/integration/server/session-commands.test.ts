import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { allPluginDirs, request, serverUrl, type JsonResponse } from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-session-commands-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-session-commands-home-"));
const DUMMY_PLUGIN = "@decaf-ts/harness-dummy";

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface SessionView {
  sessionId: string;
}

interface SessionEvent {
  sessionId: string;
  seq: number;
  type: string;
  payload: Record<string, any>;
}

interface CommandDescriptorView {
  id: string;
  name: string;
  description?: string;
  definitionId?: string;
  input?: { hint: string; attachments?: boolean };
  pluginId?: string;
  enabled: boolean;
  available: boolean;
  handler?: string;
  label?: string;
}

interface CommandExecutionView {
  commandId: string;
  result: {
    kind: "success" | "error";
    text?: string;
    sourceEventSeq?: number;
  };
}

interface LegacyDispatchView {
  commandId: string;
  pluginId?: string;
  result: unknown;
  durationMs: number;
  sessionId?: string;
}

async function send<T = any>(
  method: string,
  url: string,
  body?: unknown
): Promise<JsonResponse<T>> {
  return request<T>(url, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("session slash-command routes over the real harness (Nest e2e)", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  async function createSession(title: string): Promise<string> {
    const created = await send<SessionView>("POST", `${baseUrl}/sessions`, {
      title,
    });
    expect(created.status).toBe(201);
    return created.body.sessionId;
  }

  async function readEvents(sessionId: string): Promise<SessionEvent[]> {
    const response = await send<SessionEvent[]>(
      "GET",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/events`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: {
        adapter: "ram",
        alias: `session-commands-${randomUUID()}`,
      },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      pluginDirs: allPluginDirs(),
      enabledPlugins: [DUMMY_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
    delete process.env.HARNESS__HOME;
  });

  it("C1 a command line runs the handler and the goal driver starts the round", async () => {
    const sessionId = await createSession("Goal line");
    const llm = await libService<{ providerService: { enqueue(response: object): void } }>(
      "harness-llm"
    );
    llm.providerService.enqueue({
      text: "working",
      finishReason: "stop",
      delayMs: 2_000,
    });

    const response = await send<CommandExecutionView>(
      "POST",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/commands`,
      { line: "/goal ship it" }
    );

    expect(response.status).toBe(200);
    expect(response.body.result.kind).toBe("success");
    expect(response.body.result.text).toContain("Goal created");
    expect(response.body.result.text).toContain("Objective: ship it");

    // The command itself adds no model turn; the goal driver starts the round on its own.
    await waitFor(
      async () =>
        (await readEvents(sessionId)).filter((event) => event.type === "user/message")
          .length,
      (count) => count >= 1,
      5000
    );
    const goals = await libService<{
      get(sessionId: string): Promise<{ id: string; revision: number } | undefined>;
      pause(sessionId: string, ref: { id: string; revision: number }): Promise<unknown>;
    }>("harness-goals");
    const goal = await goals.get(sessionId);
    expect(goal).toBeDefined();
    await goals.pause(sessionId, { id: goal!.id, revision: goal!.revision });
    await waitFor(
      async () =>
        (await readEvents(sessionId)).filter((event) => event.type === "turn/end")
          .length,
      (count) => count >= 1,
      5000
    );

    const events = await readEvents(sessionId);
    const run = events.find((event) => event.type === "command/run");
    const done = events.find((event) => event.type === "command/done");
    expect(run?.payload).toMatchObject({
      name: "goal",
      definitionId: "harness.command.goal",
      rawInput: " ship it",
    });
    expect(done?.payload).toMatchObject({
      commandId: run?.payload.commandId,
      result: { kind: "success" },
    });
    expect(events.find((event) => event.type === "goal/change")).toBeDefined();
    const userMessages = events.filter((event) => event.type === "user/message");
    expect(userMessages).toHaveLength(1);
    expect(userMessages[0].payload.source).toMatchObject({
      kind: "goal",
      round: 1,
    });
    const starts = events.filter((event) => event.type === "turn/start");
    expect(starts).toHaveLength(1);
    expect(String(starts[0].payload.inputId)).toMatch(/^goal-round-/);
  });

  it("C2 an invalid line returns 400 and appends nothing", async () => {
    const sessionId = await createSession("Invalid command lines");
    const before = await readEvents(sessionId);

    for (const line of ["hello", "/", "/9x", "/a/b"]) {
      const response = await send(
        "POST",
        `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/commands`,
        { line }
      );
      expect(response.status).toBe(400);
    }

    expect(await readEvents(sessionId)).toHaveLength(before.length);
  });

  it("C3 an unknown command returns 404 and appends nothing", async () => {
    const sessionId = await createSession("Unknown command");
    const before = await readEvents(sessionId);

    const response = await send(
      "POST",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/commands`,
      { line: "/nope" }
    );

    expect(response.status).toBe(404);
    expect(await readEvents(sessionId)).toHaveLength(before.length);
  });

  it("C8 the session catalogue lists effective descriptors sorted by name", async () => {
    const sessionId = await createSession("Command catalogue");
    const disposeContribution = server.contributions.register({
      kind: "command",
      id: "catalog.custom",
      description: "Custom catalogue row",
      data: {
        name: "custom",
        definitionId: "example.command.custom",
        input: { hint: "<value>", attachments: true },
      },
    } as any);
    const disposeHandler = server.loader.commands.register({
      id: "catalog.custom",
      run: () => ({ kind: "success", text: "ok" }),
    });

    try {
      const response = await send<CommandDescriptorView[]>(
        "GET",
        `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/commands`
      );
      expect(response.status).toBe(200);
      const names = response.body.map((entry) => entry.name);
      expect(names).toEqual([...names].sort((left, right) => left.localeCompare(right)));
      const custom = response.body.find((entry) => entry.id === "catalog.custom");
      expect(custom).toMatchObject({
        id: "catalog.custom",
        name: "custom",
        description: "Custom catalogue row",
        definitionId: "example.command.custom",
        input: { hint: "<value>", attachments: true },
        enabled: true,
        available: true,
      });
      expect("handler" in (custom ?? {})).toBe(false);
      const echo = response.body.find((entry) => entry.id === "dummy.echo");
      expect(echo).toMatchObject({
        id: "dummy.echo",
        name: "dummy-echo",
        pluginId: "dummy",
        enabled: true,
        available: true,
      });
      expect("handler" in (echo ?? {})).toBe(false);

      const pluginPath = encodeURIComponent(DUMMY_PLUGIN);
      expect(
        (await send("POST", `${baseUrl}/plugins/${pluginPath}/disable`)).status
      ).toBeLessThan(300);
      const hidden = await send<CommandDescriptorView[]>(
        "GET",
        `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/commands`
      );
      expect(
        hidden.body.find((entry) => entry.id === "dummy.echo")
      ).toBeUndefined();
      expect(
        (await send("POST", `${baseUrl}/plugins/${pluginPath}/enable`)).status
      ).toBeLessThan(300);
    } finally {
      disposeHandler();
      disposeContribution();
    }

    const missing = await send(
      "GET",
      `${baseUrl}/sessions/session-missing/commands`
    );
    expect(missing.status).toBe(404);
  });

  it("C10 the legacy commandId body still dispatches dummy.echo", async () => {
    const sessionId = await createSession("Legacy command body");

    const response = await send<LegacyDispatchView>(
      "POST",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/commands`,
      { commandId: "dummy.echo", args: "hi" }
    );

    expect(response.status).toBe(201);
    expect(response.body.commandId).toBe("dummy.echo");
    expect(response.body.result).toEqual({ echo: "hi", plugin: "dummy" });
    expect(typeof response.body.durationMs).toBe("number");

    const events = await readEvents(sessionId);
    const run = events.find((event) => event.type === "command/run");
    const done = events.find((event) => event.type === "command/done");
    expect(run?.payload).toMatchObject({ name: "dummy-echo", rawInput: "hi" });
    expect(done?.payload).toMatchObject({
      commandId: run?.payload.commandId,
      result: {
        kind: "success",
        text: JSON.stringify({ echo: "hi", plugin: "dummy" }),
      },
    });
  });

  it("C34 command bounds reject 8001 chars and 11 attachments", async () => {
    const sessionId = await createSession("Command bounds");
    const disposeContribution = server.contributions.register({
      kind: "command",
      id: "bounds.attach",
      description: "Accepts attachments",
      data: {
        name: "test-attach",
        input: { hint: "<files>", attachments: true },
      },
    } as any);
    const disposeHandler = server.loader.commands.register({
      id: "bounds.attach",
      run: () => ({ kind: "success", text: "ok" }),
    });
    const url = `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/commands`;

    try {
      const prefix = "/test-attach ";
      const acceptedLine = `${prefix}${"x".repeat(8_000 - prefix.length)}`;
      expect(acceptedLine).toHaveLength(8_000);
      const accepted = await send<CommandExecutionView>("POST", url, {
        line: acceptedLine,
      });
      expect(accepted.status).toBe(200);
      expect(accepted.body.result.kind).toBe("success");

      const acceptedAttachments = await send<CommandExecutionView>(
        "POST",
        url,
        {
          line: "/test-attach",
          attachments: Array.from({ length: 10 }, (_, index) => ({
            id: `att-${index}`,
          })),
        }
      );
      expect(acceptedAttachments.status).toBe(200);
      expect(acceptedAttachments.body.result.kind).toBe("success");

      const before = (await readEvents(sessionId)).length;
      const tooLong = await send("POST", url, {
        line: `${acceptedLine}x`,
      });
      expect(tooLong.status).toBe(400);

      const tooMany = await send("POST", url, {
        line: "/test-attach",
        attachments: Array.from({ length: 11 }, (_, index) => ({
          id: `att-${index}`,
        })),
      });
      expect(tooMany.status).toBe(400);
      expect((await readEvents(sessionId)).length).toBe(before);
    } finally {
      disposeHandler();
      disposeContribution();
    }
  });
});
