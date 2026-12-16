import "reflect-metadata";
import { CommandRegistry } from "../../../src/plugins/commands/CommandRegistry";
import {
  CommandDisabledError,
  CommandError,
  CommandExecutionError,
  CommandTimeoutError,
  CommandUnavailableError,
  UnknownCommandError,
} from "../../../src/plugins/commands/errors";
import type {
  CommandDescriptor,
  CommandHandler,
} from "../../../src/plugins/commands/types";
import {
  CommandDispatcherService,
  type CommandDispatcherDependencies,
} from "../../../src/server/services/CommandDispatcherService";
import { SessionNotFoundError } from "../../../src/shared/errors";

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
  sessions: { append: jest.Mock; getSession: jest.Mock };
  setStatuses(
    statuses: Array<{ id?: string; name?: string; enabled?: boolean }>
  ): void;
  setStatusError(on: boolean): void;
}

function harness(): Harness {
  const commands = new CommandRegistry();
  const contributions: Contribution[] = [];
  const events: EventRecord[] = [];
  const sessions = {
    append: jest.fn(
      async (sessionId: string, type: string, payload: Record<string, any>) => {
        events.push({ sessionId, type, payload });
        return { sessionId, type, payload };
      }
    ),
    getSession: jest.fn(async (sessionId: string) => {
      if (sessionId !== "session-known") throw new Error("missing session");
      return { sessionId };
    }),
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
  } as unknown as CommandDispatcherDependencies;

  return {
    dispatcher: new CommandDispatcherService(deps),
    commands,
    contributions,
    events,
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
  pluginId = "demo"
): void {
  unit.commands.register({ id, run }, { pluginId });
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
  it("lists a command from its contribution metadata with handler availability", async () => {
    const unit = harness();
    unit.contributions.push(command("demo.echo", "demo", { handler: "demo.echo" }));
    register(unit, "demo.echo", ({ args }) => ({ echo: args }));

    const listed = await unit.dispatcher.list();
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

    const listed = await unit.dispatcher.list();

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

    const listed = await unit.dispatcher.list();
    expect(listed.find((entry) => entry.id === "demo.echo")).toBeUndefined();

    const error = await rejection(unit.dispatcher.dispatch("demo.echo"));
    expect(error).toBeInstanceOf(CommandDisabledError);
    expect(error.code).toBe(403);
  });

  it("dispatches a command, returns the handler result, and appends dispatch/result events", async () => {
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
    expect(types).toEqual(["command/dispatch", "command/result"]);
    expect(unit.events[1].payload).toMatchObject({
      commandId: "demo.echo",
      pluginId: "demo",
      taskId: "task-1",
      result: { echo: "hi" },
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

    const listed = await unit.dispatcher.list();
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
    expect(unit.events.map((event) => event.type)).toContain("command/error");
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
    expect(unit.events.map((event) => event.type)).toContain("command/error");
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
        (event) => event.type === "command/error"
      );
      expect(errorEvent).toBeDefined();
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
      (event) => event.type === "command/error"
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

    const listed = await unit.dispatcher.list();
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
        (event) => event.type === "command/result"
      );
      const eventText = JSON.stringify(resultEvent?.payload);
      expect(eventText).not.toContain(token);
      expect(eventText).not.toContain(envSecret);
      expect(resultEvent?.payload.result.token).toBe("[REDACTED]");
    } finally {
      delete process.env.HARNESS_TEST_COMMAND_SECRET;
    }
  });

  it("stores redacted args in the command/dispatch event when the caller passes a token", async () => {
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
      (event) => event.type === "command/dispatch"
    );
    expect(dispatchEvent).toBeDefined();
    expect(dispatchEvent?.payload.args).toBe("token=[REDACTED]");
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
});
