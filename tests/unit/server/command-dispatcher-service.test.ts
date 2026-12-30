import "reflect-metadata";
import { CommandRegistry } from "../../../src/backend/plugins/commands/CommandRegistry";
import {
  CommandDisabledError,
  CommandError,
  CommandExecutionError,
  CommandTimeoutError,
  CommandUnavailableError,
  UnknownCommandError,
} from "../../../src/backend/plugins/commands/errors";
import type {
  CommandDescriptor,
  CommandHandler,
} from "../../../src/backend/plugins/commands/types";
import {
  CommandDispatcherService,
  type CommandDispatcherDependencies,
} from "../../../src/backend/server/services/CommandDispatcherService";
import { SessionNotFoundError } from "../../../src/shared/errors";
import { describe, it, expect, vi, type Mock } from "vitest";

interface Contribution {
  kind: string;
  id: string;
  pluginId?: string;
  data?: Record<string, unknown>;
}

interface EventRecord {
  sessionId: string;
  type: string;
  payload: Record<string, any>;
}

interface Harness {
  dispatcher: CommandDispatcherService;
  commands: CommandRegistry;
  contributions: Contribution[];
  events: EventRecord[];
  historyEvents: Array<{ seq: number; type: string; payload: Record<string, any> }>;
  sessions: { append: Mock; getSession: Mock; history: Mock; assertDeviceMayWrite: Mock };
  setStatuses(
    statuses: Array<{ id?: string; name?: string; enabled?: boolean }>
  ): void;
  setStatusError(on: boolean): void;
}

function harness(extra: Partial<CommandDispatcherDependencies> = {}): Harness {
  const commands = new CommandRegistry();
  const contributions: Contribution[] = [];
  const events: EventRecord[] = [];
  const historyEvents: Array<{
    seq: number;
    type: string;
    payload: Record<string, any>;
  }> = [];
  const sessions = {
    append: vi.fn(
      async (sessionId: string, type: string, payload: Record<string, any>) => {
        events.push({ sessionId, type, payload });
        return { sessionId, type, payload };
      }
    ),
    getSession: vi.fn(async (sessionId: string) => {
      if (sessionId !== "session-known") throw new Error("missing session");
      return { sessionId };
    }),
    history: vi.fn(async (sessionId: string) =>
      sessionId === "session-known"
        ? historyEvents.map((event) => ({ ...event, sessionId, ts: 0 }))
        : []
    ),
    assertDeviceMayWrite: vi.fn(async () => undefined),
  };
  let statuses: Array<{ id?: string; name?: string; enabled?: boolean }> = [];
  let statusError = false;
  const deps = {
    contributions: {
      contributionsOfKind: (kind: string) =>
        contributions.filter((entry) => entry.kind === kind),
    },
    loader: {
      commands,
      status: async () => {
        if (statusError) throw new Error("plugin state unavailable");
        return statuses;
      },
    },
    sessions,
    ...extra,
  } as unknown as CommandDispatcherDependencies;

  return {
    dispatcher: new CommandDispatcherService(deps),
    commands,
    contributions,
    events,
    historyEvents,
    sessions,
    setStatuses(next) {
      statuses = next;
    },
    setStatusError(on) {
      statusError = on;
    },
  };
}

function command(
  id: string,
  pluginId = "demo",
  extra: Record<string, unknown> = {}
): Contribution {
  return {
    kind: "command",
    id,
    pluginId,
    data: {
      title: `${id} title`,
      description: `${id} description`,
      ...extra,
    },
  };
}

function register(
  unit: Harness,
  id: string,
  run: CommandHandler,
  pluginId = "demo",
  options: { recordInput?: boolean; timeoutMs?: number } = {}
): void {
  unit.commands.register({ id, run, ...options }, { pluginId });
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function rejection(promise: Promise<unknown>): Promise<any> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

describe("CommandDispatcherService (unit, injected doubles)", () => {
  it("lists command files per conversation and runs a typed one by its id", async () => {
    const sent: string[] = [];
    const row = (id: string, scope: "global" | "project") => ({
      id,
      name: "go",
      scope,
      origin: "file" as const,
      description: "d",
      argumentHint: "",
      enabled: true,
    });
    const unit = harness({
      source: () => ({
        available: async () => [
          row("project:a:go", "project"),
          row("global:go", "global"),
        ],
        send: async (_session: string, _line: string, id: string) => {
          sent.push(id);
          return { kind: "success" as const };
        },
      }),
    });

    const listed = await unit.dispatcher.listForSession("session-known");
    expect(listed.map((entry) => [entry.id, entry.scope])).toEqual([
      ["global:go", "global"],
      ["project:a:go", "project"],
    ]);
    await unit.dispatcher.executeLine("session-known", "/go now");
    expect(sent).toEqual(["project:a:go"]);
  });

  it("runs nothing and writes nothing in a conversation the caller may not write in", async () => {
    const unit = harness();
    const handler = vi.fn(() => ({}));
    unit.contributions.push(command("demo.echo", "demo", { handler: "demo.echo" }));
    register(unit, "demo.echo", handler);
    unit.sessions.assertDeviceMayWrite.mockRejectedValue(new Error("not in this conversation"));

    await expect(
      unit.dispatcher.dispatch("demo.echo", { sessionId: "session-known" })
    ).rejects.toThrow("not in this conversation");
    await expect(
      unit.dispatcher.executeLine("session-known", "/echo")
    ).rejects.toThrow("not in this conversation");
    expect(unit.sessions.assertDeviceMayWrite).toHaveBeenCalledWith("session-known");
    expect(handler).not.toHaveBeenCalled();
    expect(unit.events).toEqual([]);
  });

  it("lists a command from its contribution metadata with handler availability", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.echo", "demo", { handler: "demo.echo" }));
    register(unit, "demo.echo", ({ args }) => ({ echo: args }));

    const listed = await unit.dispatcher.list(undefined);
    const descriptor = listed.find(
      (entry: CommandDescriptor) => entry.id === "demo.echo"
    );

    expect(descriptor).toMatchObject({
      id: "demo.echo",
      pluginId: "demo",
      label: "demo.echo title",
      title: "demo.echo title",
      description: "demo.echo description",
      handler: "demo.echo",
      enabled: true,
      available: true,
    });
  });

  it("lists a handler-only registration so it never becomes unreachable", async () => {
    const unit = harness();
    register(unit, "demo.only", () => "ok", undefined as unknown as string);

    const listed = await unit.dispatcher.list(undefined);

    expect(listed.find((entry) => entry.id === "demo.only")).toMatchObject({
      id: "demo.only",
      label: "demo.only",
      available: true,
      enabled: true,
    });
  });

  it("omits a command owned by a disabled plugin and rejects dispatch with 403", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.echo"));
    register(unit, "demo.echo", () => "ok");
    unit.setStatuses([{ id: "demo", name: "@scope/demo", enabled: false }]);

    const listed = await unit.dispatcher.list(undefined);
    expect(listed.find((entry) => entry.id === "demo.echo")).toBeUndefined();

    const error = await rejection(unit.dispatcher.dispatch("demo.echo"));
    expect(error).toBeInstanceOf(CommandDisabledError);
    expect(error.code).toBe(403);
  });

  it("dispatches a command, returns the handler result, and appends command/run and command/done events", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.echo"));
    register(unit, "demo.echo", ({ args, pluginId, commandId, raw }) => ({
      echo: args,
      pluginId,
      commandId,
      raw,
    }));

    const result = await unit.dispatcher.dispatch("demo.echo", {
      sessionId: "session-known",
      taskId: "task-1",
      args: "hi",
    });
    await flush();

    expect(result.commandId).toBe("demo.echo");
    expect(result.pluginId).toBe("demo");
    expect(result.sessionId).toBe("session-known");
    expect(result.result).toEqual({
      echo: "hi",
      pluginId: "demo",
      commandId: "demo.echo",
      raw: "/demo.echo hi",
    });
    expect(typeof result.durationMs).toBe("number");

    const types = unit.events.map((event) => event.type);
    expect(types).toEqual(["command/run", "command/done"]);
    const runEvent = unit.events[0].payload;
    const doneEvent = unit.events[1].payload;
    expect(runEvent).toMatchObject({
      name: "demo-echo",
      rawInput: "hi",
    });
    expect(doneEvent.commandId).toBe(runEvent.commandId);
    expect(doneEvent.result).toEqual({
      kind: "success",
      text: JSON.stringify({
        echo: "hi",
        pluginId: "demo",
        commandId: "demo.echo",
        raw: "/demo.echo hi",
      }),
    });
  });

  it("accepts a leading slash on the command id", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.echo"));
    register(unit, "demo.echo", () => "ok");

    const result = await unit.dispatcher.dispatch("/demo.echo");

    expect(result.commandId).toBe("demo.echo");
    expect(result.result).toBe("ok");
  });

  it("rejects an unknown command id with 404", async () => {
    const unit = harness();

    const error = await rejection(unit.dispatcher.dispatch("demo.missing"));

    expect(error).toBeInstanceOf(UnknownCommandError);
    expect(error.code).toBe(404);
  });

  it("rejects a contribution without a handler with 409", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.unhandled"));

    const listed = await unit.dispatcher.list(undefined);
    expect(listed.find((entry) => entry.id === "demo.unhandled")).toMatchObject({
      available: false,
      enabled: true,
    });

    const error = await rejection(unit.dispatcher.dispatch("demo.unhandled"));
    expect(error).toBeInstanceOf(CommandUnavailableError);
    expect(error.code).toBe(409);
  });

  it("bounds oversized args before they reach the handler", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.args"));
    let observed = "";
    register(unit, "demo.args", ({ args }) => {
      observed = args;
      return args.length;
    });

    const result = await unit.dispatcher.dispatch("demo.args", {
      args: "x".repeat(9_000),
    });

    expect(observed).toHaveLength(8_000);
    expect(result.result).toBe(8_000);
  });

  it("aborts and rejects a handler that exceeds the timeout with 504", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.slow"));
    let signal: AbortSignal | undefined;
    register(unit, "demo.slow", (execution) => {
      signal = execution.signal;
      return new Promise(() => undefined);
    });

    const error = await rejection(
      unit.dispatcher.dispatch("demo.slow", {
        sessionId: "session-known",
        timeoutMs: 20,
      })
    );
    await flush();

    expect(error).toBeInstanceOf(CommandTimeoutError);
    expect(error.code).toBe(504);
    expect(signal?.aborted).toBe(true);
    expect(unit.events.map((event) => event.type)).toContain("command/done");
    const done = unit.events.find((event) => event.type === "command/done");
    expect(done?.payload.result).toMatchObject({ kind: "error" });
  });

  it("wraps a throwing handler in a 500 CommandExecutionError", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.boom"));
    register(unit, "demo.boom", () => {
      throw new Error("kaboom");
    });

    const error = await rejection(
      unit.dispatcher.dispatch("demo.boom", { sessionId: "session-known" })
    );
    await flush();

    expect(error).toBeInstanceOf(CommandExecutionError);
    expect(error.code).toBe(500);
    expect(error.message).toContain("kaboom");
    expect(unit.events.map((event) => event.type)).toContain("command/done");
    const done = unit.events.find((event) => event.type === "command/done");
    expect(done?.payload.result).toMatchObject({
      kind: "error",
      text: expect.stringContaining("kaboom"),
    });
  });

  it("redacts secret-shaped and environment secrets from a thrown handler error and its event", async () => {
    const unit = harness();
    const token = `sk-${"d".repeat(24)}`;
    const envSecret = "thrown-env-secret-value-456";
    process.env.HARNESS_TEST_COMMAND_ERROR_SECRET = envSecret;
    unit.contributions.push(command("demo.secret-error"));
    register(unit, "demo.secret-error", () => {
      throw new Error(`handler failed token=${token} value=${envSecret}`);
    });

    try {
      const error = await rejection(
        unit.dispatcher.dispatch("demo.secret-error", {
          sessionId: "session-known",
        })
      );
      await flush();

      expect(error).toBeInstanceOf(CommandExecutionError);
      expect(error.code).toBe(500);
      expect(error.message).not.toContain(token);
      expect(error.message).not.toContain(envSecret);

      const errorEvent = unit.events.find(
        (event) => event.type === "command/done"
      );
      expect(errorEvent).toBeDefined();
      expect(errorEvent?.payload.result).toMatchObject({ kind: "error" });
      const errorEventText = JSON.stringify(errorEvent?.payload);
      expect(errorEventText).not.toContain(token);
      expect(errorEventText).not.toContain(envSecret);
    } finally {
      delete process.env.HARNESS_TEST_COMMAND_ERROR_SECRET;
    }
  });

  it("redacts a thrown CommandError message and preserves its name and code", async () => {
    const unit = harness();
    const token = `sk-${"a".repeat(24)}`;
    const thrown = new CommandError(`leak ${token}`);
    unit.contributions.push(command("demo.command-error"));
    register(unit, "demo.command-error", () => {
      throw thrown;
    });

    const error = await rejection(
      unit.dispatcher.dispatch("demo.command-error", {
        sessionId: "session-known",
      })
    );
    await flush();

    expect(error).toBeInstanceOf(CommandError);
    expect(error).not.toBe(thrown);
    expect(error.code).toBe(thrown.code);
    expect(error.name).toBe(thrown.name);
    expect(error.message).not.toContain(token);
    expect(JSON.stringify(error)).not.toContain(token);

    const errorEvent = unit.events.find(
      (event) => event.type === "command/done"
    );
    expect(errorEvent).toBeDefined();
    expect(JSON.stringify(errorEvent?.payload)).not.toContain(token);
  });

  it("preserves a CommandExecutionError and CommandTimeoutError instance when redaction does not change the message", async () => {
    const unit = harness();
    unit.contributions.push(
      command("demo.execution-error"),
      command("demo.timeout-error")
    );
    const execution = new CommandExecutionError("plain execution failure");
    const timeout = new CommandTimeoutError("plain timeout failure");
    register(unit, "demo.execution-error", () => {
      throw execution;
    });
    register(unit, "demo.timeout-error", () => {
      throw timeout;
    });

    const executionError = await rejection(
      unit.dispatcher.dispatch("demo.execution-error", {
        sessionId: "session-known",
      })
    );
    const timeoutError = await rejection(
      unit.dispatcher.dispatch("demo.timeout-error", {
        sessionId: "session-known",
      })
    );
    await flush();

    expect(executionError).toBe(execution);
    expect(executionError.code).toBe(500);
    expect(executionError.name).toBe(execution.name);
    expect(timeoutError).toBe(timeout);
    expect(timeoutError.code).toBe(504);
    expect(timeoutError.name).toBe(timeout.name);
  });

  it("preserves the status code and name when redaction rebuilds a thrown CommandError", async () => {
    const unit = harness();
    const token = `sk-${"f".repeat(24)}`;
    unit.contributions.push(command("demo.execution-secret"));
    const thrown = new CommandExecutionError(`execution failed with ${token}`);
    register(unit, "demo.execution-secret", () => {
      throw thrown;
    });

    const error = await rejection(
      unit.dispatcher.dispatch("demo.execution-secret", {
        sessionId: "session-known",
      })
    );
    await flush();

    expect(error).toBeInstanceOf(CommandError);
    expect(error).not.toBe(thrown);
    expect(error.code).toBe(500);
    expect(error.name).toBe(thrown.name);
    expect(error.message).not.toContain(token);
  });

  it("fails closed with a 503 when plugin state cannot be read", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.echo"));
    register(unit, "demo.echo", () => "ok");
    unit.setStatusError(true);

    const listed = await unit.dispatcher.list(undefined);
    expect(listed).toEqual([]);

    const error = await rejection(unit.dispatcher.dispatch("demo.echo"));

    expect(error).toBeInstanceOf(CommandError);
    expect(error.code).toBe(503);
    expect(error.message).toContain("Plugin state is unavailable");
    expect(unit.events).toHaveLength(0);
  });

  it("redacts token-shaped and environment secrets from the result and the result event", async () => {
    const unit = harness();
    const token = `sk-${"a".repeat(24)}`;
    const envSecret = "env-secret-value-123";
    process.env.HARNESS_TEST_COMMAND_SECRET = envSecret;
    unit.contributions.push(command("demo.secret"));
    register(unit, "demo.secret", () => ({
      token,
      echoed: `value ${envSecret} end`,
      nested: { token },
    }));

    try {
      const result = await unit.dispatcher.dispatch("demo.secret", {
        sessionId: "session-known",
      });
      await flush();

      const text = JSON.stringify(result.result);
      expect(text).not.toContain(token);
      expect(text).not.toContain(envSecret);
      expect(result.result).toEqual({
        token: "[REDACTED]",
        echoed: "value [REDACTED] end",
        nested: { token: "[REDACTED]" },
      });

      const resultEvent = unit.events.find(
        (event) => event.type === "command/done"
      );
      const eventText = JSON.stringify(resultEvent?.payload);
      expect(eventText).not.toContain(token);
      expect(eventText).not.toContain(envSecret);
      expect(resultEvent?.payload.result.kind).toBe("success");
      const parsed = JSON.parse(resultEvent?.payload.result.text);
      expect(parsed.token).toBe("[REDACTED]");
      expect(parsed.nested.token).toBe("[REDACTED]");
    } finally {
      delete process.env.HARNESS_TEST_COMMAND_SECRET;
    }
  });

  it("stores redacted args in the command/run event when the caller passes a token", async () => {
    const unit = harness();
    const token = `sk-${"e".repeat(24)}`;
    unit.contributions.push(command("demo.echo"));
    register(unit, "demo.echo", ({ args }) => ({ echo: args }));

    await unit.dispatcher.dispatch("demo.echo", {
      sessionId: "session-known",
      args: `token=${token}`,
    });
    await flush();

    const dispatchEvent = unit.events.find(
      (event) => event.type === "command/run"
    );
    expect(dispatchEvent).toBeDefined();
    expect(dispatchEvent?.payload.rawInput).toBe("token=[REDACTED]");
    const dispatchText = JSON.stringify(dispatchEvent?.payload);
    expect(dispatchText).not.toContain(token);
  });

  it("rejects dispatch into a session that does not exist", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.echo"));
    register(unit, "demo.echo", () => "ok");

    const error = await rejection(
      unit.dispatcher.dispatch("demo.echo", { sessionId: "session-missing" })
    );

    expect(error).toBeInstanceOf(SessionNotFoundError);
    expect(error.code).toBe(404);
    expect(unit.events).toHaveLength(0);
  });

  it("C3 a disabled plugin gives 403 and a missing handler 409 on a line", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.echo"));
    register(unit, "demo.echo", () => "ok");
    unit.contributions.push(command("demo.unhandled"));
    unit.setStatuses([{ id: "demo", name: "@scope/demo", enabled: false }]);

    const disabled = await rejection(
      unit.dispatcher.executeLine("session-known", "/demo-echo")
    );
    expect(disabled).toBeInstanceOf(CommandDisabledError);
    expect(disabled.code).toBe(403);
    expect(unit.events).toHaveLength(0);

    unit.setStatuses([]);
    const unhandled = await rejection(
      unit.dispatcher.executeLine("session-known", "/demo-unhandled")
    );
    expect(unhandled).toBeInstanceOf(CommandUnavailableError);
    expect(unhandled.code).toBe(409);
    expect(unit.events).toHaveLength(0);

    const unknown = await rejection(
      unit.dispatcher.executeLine("session-known", "/nope")
    );
    expect(unknown).toBeInstanceOf(UnknownCommandError);
    expect(unknown.code).toBe(404);
    expect(unit.events).toHaveLength(0);
  });

  it("C4 command run and done pair by commandId and a throw settles as error", async () => {
    const unit = harness();
    unit.contributions.push(
      command("demo.echo"),
      command("demo.boom"),
      command("demo.fail")
    );
    register(unit, "demo.echo", () => ({ kind: "success", text: "ok" }));
    const token = `sk-${"c".repeat(24)}`;
    register(unit, "demo.boom", () => {
      throw new Error(`boom ${token}`);
    });
    register(unit, "demo.fail", () => ({ kind: "error", text: "bad input" }));

    const execution = await unit.dispatcher.executeLine(
      "session-known",
      "/demo-echo hi"
    );
    expect(execution.result).toEqual({ kind: "success", text: "ok" });
    expect(unit.events.map((event) => event.type)).toEqual([
      "command/run",
      "command/done",
    ]);
    expect(unit.events[0].payload).toMatchObject({
      commandId: execution.commandId,
      name: "demo-echo",
      rawInput: " hi",
    });
    expect(unit.events[1].payload).toMatchObject({
      commandId: execution.commandId,
      result: { kind: "success", text: "ok" },
    });

    unit.events.length = 0;
    const thrown = await unit.dispatcher.executeLine(
      "session-known",
      "/demo-boom"
    );
    expect(thrown.result).toMatchObject({ kind: "error" });
    expect(JSON.stringify(thrown.result)).not.toContain(token);
    expect(unit.events.map((event) => event.type)).toEqual([
      "command/run",
      "command/done",
    ]);
    expect(unit.events[0].payload.commandId).toBe(
      unit.events[1].payload.commandId
    );
    expect(unit.events[1].payload.result).toMatchObject({ kind: "error" });

    const failed = await unit.dispatcher.executeLine(
      "session-known",
      "/demo-fail"
    );
    expect(failed.result).toEqual({ kind: "error", text: "bad input" });
  });

  it("C5 recordInput false omits rawInput", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.quiet"));
    register(unit, "demo.quiet", () => ({ kind: "success", text: "ok" }), "demo", {
      recordInput: false,
    });

    await unit.dispatcher.executeLine(
      "session-known",
      "/demo-quiet token=sk-abc1234567890abcdef"
    );

    const run = unit.events.find((event) => event.type === "command/run");
    expect(run).toBeDefined();
    expect("rawInput" in (run?.payload ?? {})).toBe(false);
  });

  it("C6 sourceEventSeq is kept only for an existing domain event", async () => {
    const unit = harness();
    unit.historyEvents.push(
      { seq: 3, type: "user/message", payload: {} },
      { seq: 4, type: "command/run", payload: {} }
    );
    unit.contributions.push(command("demo.seq"));
    register(unit, "demo.seq", ({ rawInput }) => ({
      kind: "success",
      text: "ok",
      sourceEventSeq: Number(rawInput.trim()),
    }));

    const kept = await unit.dispatcher.executeLine("session-known", "/demo-seq 3");
    expect(kept.result).toEqual({
      kind: "success",
      text: "ok",
      sourceEventSeq: 3,
    });
    expect(unit.events[1].payload.result).toMatchObject({ sourceEventSeq: 3 });

    unit.events.length = 0;
    const missing = await unit.dispatcher.executeLine(
      "session-known",
      "/demo-seq 9"
    );
    expect(missing.result).toEqual({ kind: "success", text: "ok" });
    expect("sourceEventSeq" in missing.result).toBe(false);
    expect(unit.events[1].payload.result).toEqual({
      kind: "success",
      text: "ok",
    });

    unit.events.length = 0;
    const commandSeq = await unit.dispatcher.executeLine(
      "session-known",
      "/demo-seq 4"
    );
    expect("sourceEventSeq" in commandSeq.result).toBe(false);
  });

  it("C7 undeclared attachments settle as error before the handler", async () => {
    const unit = harness();
    unit.contributions.push(
      command("demo.plain"),
      command("demo.files", "demo", {
        input: { hint: "files", attachments: true },
      })
    );
    const plain = vi.fn(() => ({ kind: "success", text: "ok" }));
    let received: readonly unknown[] = [];
    register(unit, "demo.plain", plain);
    register(unit, "demo.files", ({ attachments }) => {
      received = attachments;
      return { kind: "success", text: "ok" };
    });

    const refused = await unit.dispatcher.executeLine(
      "session-known",
      "/demo-plain",
      [{ id: "att-1" }]
    );
    expect(refused.result).toEqual({
      kind: "error",
      text: "This command does not accept attachments.",
    });
    expect(plain).not.toHaveBeenCalled();
    const done = unit.events.find((event) => event.type === "command/done");
    expect(done?.payload.result).toEqual({
      kind: "error",
      text: "This command does not accept attachments.",
    });

    unit.events.length = 0;
    const accepted = await unit.dispatcher.executeLine(
      "session-known",
      "/demo-files",
      [{ id: "att-1" }, { id: "att-2" }]
    );
    expect(accepted.result).toEqual({ kind: "success", text: "ok" });
    expect(received).toEqual([{ id: "att-1" }, { id: "att-2" }]);
  });

  it("C10 legacy handler results are wrapped as success", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.echo"), command("demo.big"));
    register(unit, "demo.echo", ({ args }) => ({ echo: args }));
    register(unit, "demo.big", () => ({ blob: "x".repeat(20_000) }));

    const result = await unit.dispatcher.dispatch("demo.echo", {
      sessionId: "session-known",
      args: "hi",
    });
    expect(result.result).toEqual({ echo: "hi" });
    const done = unit.events.find((event) => event.type === "command/done");
    expect(done?.payload.result).toEqual({
      kind: "success",
      text: '{"echo":"hi"}',
    });

    unit.events.length = 0;
    await unit.dispatcher.dispatch("demo.big", { sessionId: "session-known" });
    const bigDone = unit.events.find((event) => event.type === "command/done");
    expect(bigDone?.payload.result.kind).toBe("success");
    expect(bigDone?.payload.result.text.length).toBe(8_000);
  });

  it("C37 handler timeouts settle as error at the declared bound", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.slow"), command("demo.slow-line"));
    register(unit, "demo.slow", () => new Promise(() => undefined), "demo", {
      timeoutMs: 25,
    });
    register(
      unit,
      "demo.slow-line",
      () => new Promise(() => undefined),
      "demo",
      { timeoutMs: 25 }
    );

    const lookup = await rejection(
      unit.dispatcher.dispatch("demo.slow", {
        sessionId: "session-known",
        timeoutMs: 25,
      })
    );
    expect(lookup).toBeInstanceOf(CommandTimeoutError);
    expect(lookup.code).toBe(504);
    const lookupDone = unit.events.find(
      (event) => event.type === "command/done"
    );
    expect(lookupDone?.payload.result).toMatchObject({ kind: "error" });

    unit.events.length = 0;
    const started = Date.now();
    const line = await rejection(
      unit.dispatcher.executeLine("session-known", "/demo-slow-line")
    );
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(line).toBeInstanceOf(CommandTimeoutError);
    expect(line.code).toBe(504);
    const lineDone = unit.events.find(
      (event) => event.type === "command/done"
    );
    expect(lineDone?.payload.result).toMatchObject({ kind: "error" });
  });
});
