import "reflect-metadata";
import { PassThrough } from "node:stream";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SessionNotFoundError } from "../../../src/shared/errors";
import {
  PresetRegistry,
  STANDARD_PRESET_ID,
  WEB_PRESETS,
  composeAgentPreset,
} from "../../../src/backend/core/preset";
import {
  HarnessSdkJsonRpcServer,
  SDK_SESSION_PRESET_EVENT_TYPE,
  type HarnessSdkPresetRuntime,
  type HarnessSdkRuntime,
} from "../../../src/backend/sdk/server";
import { JsonRpcLineTransport } from "../../../src/backend/sdk/protocol";
import {
  installReporter,
  newReport,
  submitReport,
} from "../core/tools/support";
import { describe, afterEach } from "vitest";

interface FakeSession {
  sessionId: string;
  title?: string;
  model?: string;
  events: Array<{
    id: string;
    sessionId: string;
    seq: number;
    type: string;
    payload: Record<string, any>;
    ts: number;
  }>;
}

interface FakeSdk {
  runtime: HarnessSdkRuntime;
  registry: PresetRegistry;
  appended: Array<{
    sessionId: string;
    type: string;
    payload: Record<string, any>;
  }>;
  runTurns: Array<{
    sessionId: string;
    prompt: string;
    options: Record<string, any>;
  }>;
  sessions: Map<string, FakeSession>;
}

function fakeSdk(): FakeSdk {
  const bus = new EventBus();
  const registry = new PresetRegistry();
  registry.initialize({
    presets: [...WEB_PRESETS],
    default: STANDARD_PRESET_ID,
  });

  let selected = STANDARD_PRESET_ID;
  const presets: HarnessSdkPresetRuntime = {
    list: () => registry.list(),
    selectedId: () => selected,
    select: (id?: string) => {
      const wanted = id ?? registry.defaultId ?? selected;
      if (registry.has(wanted)) selected = wanted;
      return selected;
    },
    resolve: (id?: string) => registry.resolve(id ?? selected),
    composition: (id?: string) =>
      composeAgentPreset(registry.resolve(id ?? selected)),
  };

  const sessions = new Map<string, FakeSession>();
  const appended: FakeSdk["appended"] = [];
  const runTurns: FakeSdk["runTurns"] = [];

  const sessionsApi = {
    async getSession(sessionId: string) {
      const session = sessions.get(sessionId);
      if (!session) {
        throw new SessionNotFoundError(`Session "${sessionId}" was not found`);
      }
      return session;
    },
    async createSession(data: {
      sessionId: string;
      title?: string;
      model?: string;
    }) {
      const session: FakeSession = {
        sessionId: data.sessionId,
        title: data.title,
        model: data.model,
        events: [],
      };
      sessions.set(session.sessionId, session);
      return session;
    },
    async append(
      sessionId: string,
      type: string,
      payload: Record<string, any>
    ) {
      const session = sessions.get(sessionId);
      if (!session) {
        throw new SessionNotFoundError(`Session "${sessionId}" was not found`);
      }
      const event = {
        id: `${sessionId}:${session.events.length}`,
        sessionId,
        seq: session.events.length,
        type,
        payload,
        ts: Date.now(),
      };
      session.events.push(event);
      appended.push({ sessionId, type, payload });
      return event;
    },
    async history(sessionId: string) {
      return [...(sessions.get(sessionId)?.events ?? [])];
    },
  };

  const agentsApi = {
    async runTurn(
      sessionId: string,
      prompt: string,
      options: Record<string, any>
    ) {
      runTurns.push({ sessionId, prompt, options });
      return {
        turnId: `turn-${runTurns.length}`,
        finishReason: "stop",
        response: {
          message: { role: "assistant", content: `reply: ${prompt}` },
        },
        steps: 1,
        events: [],
      };
    },
  };

  const runtime = {
    sessions: sessionsApi,
    agents: agentsApi,
    bus,
    presets,
    async close() {
      return undefined;
    },
  } as unknown as HarnessSdkRuntime;

  return { runtime, registry, appended, runTurns, sessions };
}

interface Harness {
  server: HarnessSdkJsonRpcServer;
  fake: FakeSdk;
  shutdown: () => Promise<void>;
}

function connect(fake: FakeSdk): Harness {
  const input = new PassThrough();
  const output = new PassThrough();
  const transport = new JsonRpcLineTransport(input, output);
  const server = new HarnessSdkJsonRpcServer(transport, fake.runtime);
  return {
    server,
    fake,
    shutdown: async () => {
      await server.shutdown();
      input.destroy();
      output.destroy();
    },
  };
}

describe("SDK preset runtime (unit)", () => {
  const reporter = installReporter("unit-sdk-preset");
  const harnesses: Harness[] = [];

  const boot = (): Harness => {
    const harness = connect(fakeSdk());
    harnesses.push(harness);
    return harness;
  };

  afterEach(async () => {
    while (harnesses.length) {
      const harness = harnesses.pop()!;
      try {
        await harness.shutdown();
      } catch {
        // Shutdown is best-effort during teardown.
      }
    }
  });

  void itReportsOnFailure(
    "initialize selects and returns the requested web preset",
    async () => {
      const report = newReport();
      const harness = boot();

      const ids = harness.fake.runtime.presets!.list().map((row) => row.id);
      report.assertToEqual(
        ["standard", "chat", "ptc", "minimal", "cordis"],
        ids,
        "runtime exposes the five-preset roster"
      );
      report.assertToBe(
        STANDARD_PRESET_ID,
        harness.fake.runtime.presets!.selectedId(),
        "selection starts at standard"
      );

      const init = (await harness.server.handleRequest("initialize", {
        preset: "chat",
      })) as Record<string, any>;
      report.assertToBe("chat", init.preset, "initialize returns the selected preset");
      report.assertToBe(
        "chat",
        harness.fake.runtime.presets!.selectedId(),
        "runtime selection moves to chat"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { ids, preset: init.preset },
      });
    }
  );

  void itReportsOnFailure(
    "session/prompt records one preset event and passes the chat persona to runTurn",
    async () => {
      const report = newReport();
      const harness = boot();

      await harness.server.handleRequest("initialize", { preset: "chat" });
      const result = (await harness.server.handleRequest("session/prompt", {
        sessionId: "session-chat",
        prompt: "hello chat",
      })) as Record<string, any>;

      const recorded = harness.fake.appended.filter(
        (event) =>
          event.type === SDK_SESSION_PRESET_EVENT_TYPE &&
          event.sessionId === "session-chat"
      );
      report.assertToBe(1, recorded.length, "one sdk/session-preset event");
      report.assertToBe("chat", recorded[0]?.payload.preset, "recorded preset id");

      report.assertToBe("chat", result.preset, "prompt result reports the preset");
      report.assertToBe(1, harness.fake.runTurns.length, "one runTurn call");
      report.assertToBe(
        "You are a helpful assistant.",
        harness.fake.runTurns[0]?.options.systemPrompt,
        "chat persona passed as the system prompt"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          recorded: recorded.map((event) => event.payload),
          options: harness.fake.runTurns[0]?.options,
        },
      });
    }
  );

  void itReportsOnFailure(
    "a resumed session keeps its recorded preset after the default changes",
    async () => {
      const report = newReport();
      const harness = boot();

      await harness.server.handleRequest("initialize", { preset: "chat" });
      await harness.server.handleRequest("session/prompt", {
        sessionId: "session-resume",
        prompt: "first turn",
      });

      await harness.server.handleRequest("initialize", { preset: "minimal" });

      const resumed = (await harness.server.handleRequest("session/prompt", {
        sessionId: "session-resume",
        prompt: "second turn",
      })) as Record<string, any>;

      const recorded = harness.fake.appended.filter(
        (event) =>
          event.type === SDK_SESSION_PRESET_EVENT_TYPE &&
          event.sessionId === "session-resume"
      );
      report.assertToBe(
        1,
        recorded.length,
        "resume does not record a second preset event"
      );
      report.assertToBe("chat", recorded[0]?.payload.preset, "stored preset stays chat");
      report.assertToBe("chat", resumed.preset, "resumed turn reports chat");
      report.assertToBe(2, harness.fake.runTurns.length, "two turns ran");
      report.assertToBe(
        "You are a helpful assistant.",
        harness.fake.runTurns[1]?.options.systemPrompt,
        "resumed turn keeps the chat persona"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          recorded: recorded.map((event) => event.payload),
          resumed: resumed.preset,
        },
      });
    }
  );

  void itReportsOnFailure(
    "a prompt without a selected preset uses standard and no persona system prompt",
    async () => {
      const report = newReport();
      const harness = boot();

      await harness.server.handleRequest("initialize", {});
      const result = (await harness.server.handleRequest("session/prompt", {
        sessionId: "session-standard",
        prompt: "hello standard",
      })) as Record<string, any>;

      report.assertToBe("standard", result.preset, "standard preset reported");
      const recorded = harness.fake.appended.filter(
        (event) => event.type === SDK_SESSION_PRESET_EVENT_TYPE
      );
      report.assertToBe(1, recorded.length, "standard preset recorded once");
      report.assertToBe("standard", recorded[0]?.payload.preset, "stored standard");
      report.assertToBe(
        undefined,
        harness.fake.runTurns[0]?.options.systemPrompt,
        "standard composition has no persona system prompt"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { recorded: recorded.map((event) => event.payload) },
      });
    }
  );
});
