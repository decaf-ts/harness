import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  EventBus,
  SESSION_EVENT_CHANNEL,
} from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import type { SessionEvent } from "../../../../src/shared/session/models";
import {
  defaultToolRegistryConfig,
  ToolRegistry,
} from "../../../../src/backend/core/tools/ToolRegistry";
import {
  TOOL_POST_EXECUTE_EVENT,
  TOOL_PRE_EXECUTE_EVENT,
  type ToolPipelineContext,
  type ToolPostExecutionContext,
} from "../../../../src/backend/core/tools/pipeline";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  ProbeTool,
  sleep,
  submitReport,
  toolCall,
} from "./support";
import { describe, beforeEach, afterEach } from "vitest";

describe("ToolRegistry pipeline, guards and batching", () => {
  const reporter = installReporter("unit-tool-pipeline");
  const workspaceRoot = process.cwd();

  let bus: EventBus;
  let sessions: SessionLogService;
  let registry: ToolRegistry;
  let sessionId: string;
  const cleanups: Array<() => void> = [];

  const track = <T extends () => void>(dispose: T): T => {
    cleanups.push(dispose);
    return dispose;
  };

  beforeEach(async () => {
    bus = new EventBus();
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `harness-tools-test-${randomUUID()}`,
    });
    registry = new ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    const session = await sessions.createSession({ title: "tools" });
    sessionId = session.sessionId;
  });

  afterEach(() => {
    while (cleanups.length) cleanups.pop()!();
  });

  void itReportsOnFailure(
    "STEP 1 - pipeline runs pre-execute, body, post-execute, then appends tool/result in order",
    async () => {
      const report = newReport();
      const order: string[] = [];
      const tool = new ProbeTool("probe-order", async () => {
        order.push("body");
        return { content: "probe-ok" };
      });
      track(registry.register(tool));
      const subscription = bus
        .observable<SessionEvent>(SESSION_EVENT_CHANNEL)
        .subscribe(() => order.push("append"));
      track(() => subscription.unsubscribe());
      track(
        bus.register<ToolPipelineContext>(
          TOOL_PRE_EXECUTE_EVENT,
          "bail",
          (payload) => {
            order.push("pre");
            return payload;
          }
        )
      );
      track(
        bus.register<ToolPostExecutionContext>(
          TOOL_POST_EXECUTE_EVENT,
          "serial",
          (payload) => {
            order.push("post");
            return payload;
          }
        )
      );

      const [result] = await registry.execute(sessionId, [
        toolCall("call-order", "probe-order"),
      ]);

      report.assertToEqual(
        ["pre", "body", "post", "append"],
        order,
        "pipeline order"
      );
      report.assertToBe("probe-ok", result.content, "result content");
      report.assertToBe(false, result.isError, "result isError");

      const history = await sessions.history(sessionId);
      report.assertToBe(1, history.length, "history length");
      report.assertToBe("tool/result", history[0].type, "history type");

      await submitReport(reporter, report, { status: 200, data: { order } });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a guard denial skips the body but still traverses post-execute and appends a failed result",
    async () => {
      const report = newReport();
      registry.configure({
        guardMode: "never",
        workspaceRoot,
        approvalHandler: undefined,
        maxConcurrent: 1,
      });
      const order: string[] = [];
      const tool = new ProbeTool(
        "probe-denied",
        async () => {
          order.push("body");
          return { content: "should-not-run" };
        },
        { requiresApproval: true }
      );
      track(registry.register(tool));
      const subscription = bus
        .observable<SessionEvent>(SESSION_EVENT_CHANNEL)
        .subscribe(() => order.push("append"));
      track(() => subscription.unsubscribe());
      track(
        bus.register<ToolPipelineContext>(
          TOOL_PRE_EXECUTE_EVENT,
          "bail",
          (payload) => {
            order.push("pre");
            return payload;
          }
        )
      );
      track(
        bus.register<ToolPostExecutionContext>(
          TOOL_POST_EXECUTE_EVENT,
          "serial",
          (payload) => {
            order.push("post");
            return payload;
          }
        )
      );

      const [result] = await registry.execute(sessionId, [
        toolCall("call-denied", "probe-denied"),
      ]);

      report.assertToBe(0, tool.calls, "tool body calls");
      report.assertToEqual(["post", "append"], order, "pipeline order");
      report.assertToBe(true, result.isError, "denied result isError");
      report.assertToBe(
        "APPROVAL_REJECTED",
        result.error?.code,
        "denial code"
      );

      const history = await sessions.history(sessionId);
      report.assertToBe(1, history.length, "history length");
      report.assertToBe(
        true,
        (history[0].payload as any).result.isError,
        "appended result isError"
      );

      await submitReport(reporter, report, { status: 200, data: { order } });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - disposing a tool registration removes only that tool",
    async () => {
      const report = newReport();
      const alpha = new ProbeTool("tool-alpha", () => "alpha");
      const beta = new ProbeTool("tool-beta", () => "beta");
      const disposeAlpha = track(registry.register(alpha));
      track(registry.register(beta));

      report.assertToBe(alpha, registry.get("tool-alpha"), "alpha present");
      report.assertToBe(beta, registry.get("tool-beta"), "beta present");

      disposeAlpha();

      report.assertToBe(
        undefined,
        registry.get("tool-alpha"),
        "alpha removed"
      );
      report.assertToBe(true, registry.has("tool-beta"), "beta retained");
      report.assertToEqual(
        ["tool-beta"],
        registry.list().map((entry) => entry.name),
        "remaining list"
      );

      const [missing] = await registry.execute(sessionId, [
        toolCall("call-alpha", "tool-alpha"),
      ]);
      report.assertToBe(true, missing.isError, "missing tool isError");
      report.assertToContain(
        missing.content,
        "ToolNotFoundError",
        "missing tool error identity"
      );
      report.assertToBe("404", missing.error?.code, "missing tool error code");

      const history = await sessions.history(sessionId);
      report.assertToBe(1, history.length, "missing tool still appends");

      await submitReport(reporter, report, {
        status: 200,
        data: { remaining: registry.list() },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - disposing an event listener stops it receiving dispatches",
    async () => {
      const report = newReport();
      let received = 0;
      const disposeListener = track(
        bus.register<ToolPipelineContext>(
          TOOL_PRE_EXECUTE_EVENT,
          "bail",
          (payload) => {
            received += 1;
            return payload;
          }
        )
      );
      track(registry.register(new ProbeTool("tool-listener", () => "ok")));

      await registry.execute(sessionId, [
        toolCall("call-listener-1", "tool-listener"),
      ]);
      report.assertToBe(1, received, "received before dispose");

      disposeListener();

      await registry.execute(sessionId, [
        toolCall("call-listener-2", "tool-listener"),
      ]);
      report.assertToBe(1, received, "received after dispose");

      await submitReport(reporter, report, { status: 200, data: { received } });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - guard mode auto allows a requiresApproval tool",
    async () => {
      const report = newReport();
      registry.configure({
        guardMode: "auto",
        workspaceRoot,
        approvalHandler: undefined,
        maxConcurrent: 1,
      });
      const tool = new ProbeTool("tool-auto", () => ({ content: "allowed" }), {
        requiresApproval: true,
      });
      track(registry.register(tool));

      const [result] = await registry.execute(sessionId, [
        toolCall("call-auto", "tool-auto"),
      ]);

      report.assertToBe(1, tool.calls, "body calls");
      report.assertToBe(false, result.isError, "isError");
      report.assertToBe("allowed", result.content, "content");

      await submitReport(reporter, report, { status: 200, data: { result } });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - guard mode never denies a requiresApproval tool with APPROVAL_REJECTED",
    async () => {
      const report = newReport();
      registry.configure({
        guardMode: "never",
        workspaceRoot,
        approvalHandler: undefined,
        maxConcurrent: 1,
      });
      const tool = new ProbeTool("tool-never", () => "nope", {
        requiresApproval: true,
      });
      track(registry.register(tool));

      const [result] = await registry.execute(sessionId, [
        toolCall("call-never", "tool-never"),
      ]);

      report.assertToBe(0, tool.calls, "body calls");
      report.assertToBe(true, result.isError, "isError");
      report.assertToBe(
        "APPROVAL_REJECTED",
        result.error?.code,
        "denial code"
      );

      await submitReport(reporter, report, { status: 200, data: { result } });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - guard mode ask allows with an approving handler and denies with a rejecting handler",
    async () => {
      const report = newReport();
      const tool = new ProbeTool("tool-ask", () => "asked", {
        requiresApproval: true,
      });
      track(registry.register(tool));

      const approvalRequests: Array<Record<string, any>> = [];
      registry.configure({
        guardMode: "ask",
        workspaceRoot,
        maxConcurrent: 1,
        approvalHandler: (request) => {
          approvalRequests.push({
            callId: request.call.id,
            tool: request.tool.name,
          });
          return true;
        },
      });
      const [approved] = await registry.execute(sessionId, [
        toolCall("call-ask-allow", "tool-ask"),
      ]);
      report.assertToBe(1, tool.calls, "body calls after approval");
      report.assertToBe(false, approved.isError, "approved isError");
      report.assertToEqual(
        [{ callId: "call-ask-allow", tool: "tool-ask" }],
        approvalRequests,
        "approval request"
      );

      registry.configure({
        guardMode: "ask",
        workspaceRoot,
        maxConcurrent: 1,
        approvalHandler: () => ({ approved: false, reason: "not now" }),
      });
      const [rejected] = await registry.execute(sessionId, [
        toolCall("call-ask-reject", "tool-ask"),
      ]);
      report.assertToBe(1, tool.calls, "body calls after rejection");
      report.assertToBe(true, rejected.isError, "rejected isError");
      report.assertToBe(
        "APPROVAL_REJECTED",
        rejected.error?.code,
        "rejected code"
      );
      report.assertToContain(
        rejected.content,
        "not now",
        "rejected reason surfaced"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { approvalRequests },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 8 - guard mode ask denies APPROVAL_UNAVAILABLE when no handler exists",
    async () => {
      const report = newReport();
      registry.configure({
        guardMode: "ask",
        workspaceRoot,
        approvalHandler: undefined,
        maxConcurrent: 1,
      });
      const tool = new ProbeTool("tool-unavailable", () => "unused", {
        requiresApproval: true,
      });
      track(registry.register(tool));

      const [result] = await registry.execute(sessionId, [
        toolCall("call-unavailable", "tool-unavailable"),
      ]);

      report.assertToBe(0, tool.calls, "body calls");
      report.assertToBe(true, result.isError, "isError");
      report.assertToBe(
        "APPROVAL_UNAVAILABLE",
        result.error?.code,
        "unavailable code"
      );

      await submitReport(reporter, report, { status: 200, data: { result } });
    }
  );

  void itReportsOnFailure(
    "STEP 9 - the module default config runs one tool at a time with guard mode ask",
    async () => {
      const report = newReport();
      const defaults = defaultToolRegistryConfig();

      report.assertToBe(1, defaults.maxConcurrent, "default maxConcurrent");
      report.assertToBe("ask", defaults.guardMode, "default guardMode");
      report.assertToBeTruthy(defaults.workspaceRoot, "default workspaceRoot");

      await submitReport(reporter, report, { status: 200, data: defaults });
    }
  );

  void itReportsOnFailure(
    "only consecutive alongside calls of one tool run together, up to the small limit, and mixed order holds",
    async () => {
      const report = newReport();
      const events: string[] = [];
      let active = 0;
      let maxActive = 0;
      const alongside = new ProbeTool(
        "probe-alongside",
        async (args) => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          events.push(`start:${args.id}`);
          await sleep(args.wait ?? 20);
          events.push(`end:${args.id}`);
          active -= 1;
          return String(args.id);
        },
        { runsAlongside: true }
      );
      const alone = new ProbeTool("probe-alone", async (args) => {
        events.push(`start:${args.id}`);
        await sleep(10);
        events.push(`end:${args.id}`);
        return String(args.id);
      });
      track(registry.register(alongside));
      track(registry.register(alone));

      const first = await registry.execute(
        sessionId,
        Array.from({ length: 6 }, (_, index) =>
          toolCall(`call-six-${index}`, "probe-alongside", {
            id: `six-${index}`,
            wait: 25,
          })
        )
      );
      report.assertToBe(6, first.length, "six results");
      report.assertToBe(4, maxActive, "small alongside limit");

      events.length = 0;
      active = 0;
      maxActive = 0;
      const mixed = await registry.execute(sessionId, [
        toolCall("call-a", "probe-alongside", { id: "a", wait: 25 }),
        toolCall("call-b", "probe-alongside", { id: "b", wait: 25 }),
        toolCall("call-c", "probe-alone", { id: "c" }),
        toolCall("call-d", "probe-alongside", { id: "d", wait: 10 }),
      ]);
      report.assertToEqual(
        ["call-a", "call-b", "call-c", "call-d"],
        mixed.map((entry) => entry.callId),
        "mixed result order"
      );
      report.assertToEqual(
        ["a", "b", "c", "d"],
        mixed.map((entry) => entry.content),
        "mixed result contents"
      );
      report.assertToBe(2, maxActive, "the two consecutive alongside calls overlapped");
      const startedAlone = events.indexOf("start:c");
      report.assertToBe(
        true,
        startedAlone > events.indexOf("end:a") && startedAlone > events.indexOf("end:b"),
        "the other call waited for the consecutive alongside group"
      );
      report.assertToBe(
        true,
        events.indexOf("start:d") > events.indexOf("end:c"),
        "the call after another waited for it"
      );
      await submitReport(reporter, report, { status: 200, data: { events } });
    }
  );

  void itReportsOnFailure(
    "STEP 10 - batch results preserve input order even when execution finishes out of order",
    async () => {
      const report = newReport();
      registry.configure({
        guardMode: "auto",
        workspaceRoot,
        approvalHandler: undefined,
        maxConcurrent: 2,
      });
      const slow = new ProbeTool("tool-slow", async () => {
        await sleep(40);
        return "slow-done";
      });
      const fast = new ProbeTool("tool-fast", async () => "fast-done");
      track(registry.register(slow));
      track(registry.register(fast));

      const results = await registry.execute(sessionId, [
        toolCall("call-slow", "tool-slow"),
        toolCall("call-fast", "tool-fast"),
      ]);

      report.assertToEqual(
        ["call-slow", "call-fast"],
        results.map((entry) => entry.callId),
        "result order"
      );
      report.assertToEqual(
        ["slow-done", "fast-done"],
        results.map((entry) => entry.content),
        "result contents"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: results.map((entry) => entry.callId),
      });
    }
  );

  void itReportsOnFailure(
    "STEP 11 - maxConcurrent 1 keeps a batch strictly sequential",
    async () => {
      const report = newReport();
      registry.configure({
        guardMode: "auto",
        workspaceRoot,
        approvalHandler: undefined,
        maxConcurrent: 1,
      });
      let active = 0;
      let maxActive = 0;
      const tool = new ProbeTool("tool-sequential", async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await sleep(15);
        active -= 1;
        return "done";
      });
      track(registry.register(tool));

      const results = await registry.execute(sessionId, [
        toolCall("call-seq-1", "tool-sequential"),
        toolCall("call-seq-2", "tool-sequential"),
        toolCall("call-seq-3", "tool-sequential"),
      ]);

      report.assertToBe(3, results.length, "result count");
      report.assertToBe(1, maxActive, "max concurrent executions");

      await submitReport(reporter, report, { status: 200, data: { maxActive } });
    }
  );

  void itReportsOnFailure(
    "STEP 12 - an unknown tool yields an error result and still appends tool/result",
    async () => {
      const report = newReport();

      const [result] = await registry.execute(sessionId, [
        toolCall("call-ghost", "ghost-tool", { anything: true }),
      ]);

      report.assertToBe(true, result.isError, "isError");
      report.assertToContain(
        result.content,
        "ToolNotFoundError",
        "error identity"
      );
      report.assertToBe("404", result.error?.code, "error code");
      report.assertToContain(
        result.content,
        "not registered",
        "error content"
      );

      const history = await sessions.history(sessionId);
      report.assertToBe(1, history.length, "history length");
      report.assertToBe("tool/result", history[0].type, "event type");
      report.assertToBe(
        "ghost-tool",
        (history[0].payload as any).result.name,
        "appended result name"
      );

      await submitReport(reporter, report, { status: 200, data: { result } });
    }
  );

  void itReportsOnFailure(
    "STEP 13 - tool/result payload is { call, result, message } and derives a tool-role message",
    async () => {
      const report = newReport();
      const tool = new ProbeTool("tool-echo", (args) => ({
        content: `echo:${args.text}`,
      }));
      track(registry.register(tool));

      const [result] = await registry.execute(sessionId, [
        toolCall("call-echo", "tool-echo", { text: "hi" }),
      ]);

      const [event] = await sessions.history(sessionId);
      const payload = event.payload as Record<string, any>;
      report.assertToEqual(
        ["call", "result", "message"],
        Object.keys(payload),
        "payload keys"
      );
      report.assertToBe("call-echo", payload.call.id, "payload call id");
      report.assertToBe("call-echo", payload.result.callId, "payload result");
      report.assertToEqual(
        {
          id: "call-echo",
          role: "tool",
          name: "tool-echo",
          tool_call_id: "call-echo",
          content: "echo:hi",
        },
        payload.message,
        "payload message"
      );

      const messages = await sessions.deriveMessages(sessionId);
      const toolMessages = messages.filter((message) => message.role === "tool");
      report.assertToBe(1, toolMessages.length, "derived tool messages");
      report.assertToBe("call-echo", toolMessages[0].id, "derived message id");
      report.assertToBe(
        result.content,
        toolMessages[0].content,
        "derived message content"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { payload },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 14 - an aliased call reaches guards under the canonical name and keeps one result",
    async () => {
      const report = newReport();
      class AliasedProbeTool extends ProbeTool {
        override readonly aliases = ["probe_alias"];
      }
      const tool = new AliasedProbeTool("probe_canonical", async () => ({
        content: "ran",
      }));
      track(registry.register(tool));
      const seen: Array<{ pre?: string; post?: string; supplied?: string }> = [];
      track(
        bus.register<ToolPipelineContext>(
          TOOL_PRE_EXECUTE_EVENT,
          "bail",
          (payload) => {
            const entry: { pre?: string; post?: string; supplied?: string } = {
              pre: payload.call.name,
              supplied: payload.tool?.name,
            };
            seen.push(entry);
            if (payload.call.name === "probe_canonical") {
              return {
                ...payload,
                decision: {
                  kind: "deny",
                  reason: "read-only guard",
                  code: "READONLY_MODE",
                },
              };
            }
            return payload;
          }
        )
      );
      track(
        bus.register<ToolPostExecutionContext>(
          TOOL_POST_EXECUTE_EVENT,
          "serial",
          (payload) => {
            const found = seen.find((entry) => entry.post === undefined);
            if (found) found.post = payload.call.name;
            return payload;
          }
        )
      );

      const [canonical, alias] = await registry.execute(sessionId, [
        toolCall("call-canonical", "probe_canonical"),
        toolCall("call-alias", "probe_alias"),
      ]);

      report.assertToBe(true, canonical.isError, "canonical denied");
      report.assertToBe(true, alias.isError, "alias denied");
      report.assertToBe("READONLY_MODE", alias.error?.code, "alias denial code");
      report.assertToBe("probe_canonical", alias.name, "result canonical name");
      report.assertToEqual(
        ["probe_canonical", "probe_canonical"],
        seen.map((entry) => entry.pre),
        "guards see canonical call names"
      );
      report.assertToEqual(
        ["probe_canonical", "probe_canonical"],
        seen.map((entry) => entry.post),
        "post-execute sees canonical call names"
      );
      report.assertToBe(0, tool.calls, "body never runs");

      const history = await sessions.history(sessionId);
      report.assertToBe(
        "probe_canonical",
        (history[1].payload as any).call.name,
        "persisted call uses the canonical name"
      );

      await submitReport(reporter, report, { status: 200, data: { seen } });
    }
  );
});
