/**
 * @module harness-slack/tests/unit/slack-notices
 * @summary The Slack notices: what is told, once, masked, retried and joined.
 * The client is given and the clock is faked: no message reaches the real Slack.
 */
import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BadRequestError, InternalError } from "@decaf-ts/db-decorators";
import {
  SlackNoticesService,
  type SlackNoticeSettings,
  type SlackTaskEventLike,
  type SlackWorkflowRunLike,
} from "../../src/backend/services/SlackNoticesService";

interface Posted {
  channel: string;
  text: string;
  unfurlLinks?: boolean;
  unfurlMedia?: boolean;
}

interface WorkflowFixture {
  run?: SlackWorkflowRunLike;
  name?: string;
}

function harness(
  options: {
    settings?: Partial<SlackNoticeSettings>;
    resolveKey?: boolean;
    workflows?: Record<string, WorkflowFixture>;
    failure?: unknown;
  } = {}
) {
  const settings: SlackNoticeSettings = {
    enabled: true,
    credential: "${credential:HARNESS_SLACK_TOKEN}",
    channel: "#ops",
    waits: true,
    done: false,
    failed: true,
    notify: true,
    ...(options.settings ?? {}),
  };
  const posted: Posted[] = [];
  const states: string[] = [];
  const taskListeners = new Set<(event: SlackTaskEventLike) => void>();
  let workflowHandler: ((payload: unknown) => unknown) | undefined;
  const workflows = options.workflows ?? {};
  let calls = 0;
  const resolveKey = options.resolveKey ?? true;
  const service = new SlackNoticesService();
  const dispose = service.attach({
    tasks: {
      onTask: (listener) => {
        taskListeners.add(listener);
        return () => taskListeners.delete(listener);
      },
    },
    bus: {
      register: (_channel, _mode, handler) => {
        workflowHandler = handler;
        return () => {
          workflowHandler = undefined;
        };
      },
    },
    workflows: {
      getRun: async (runId) => workflows[runId]?.run,
      get: async (workflowId) => ({ name: workflows[workflowId]?.name ?? "Deploy" }),
    },
    settings: {
      get: async () => ({ ...settings }),
      resolveKey: async (row) => (resolveKey && row.credential ? "xoxb-test-key" : undefined),
      recordState: async (state) => {
        states.push(state);
      },
    },
    client: async () => ({
      postMessage: async (input) => {
        calls += 1;
        if (options.failure !== undefined) throw options.failure;
        posted.push(input);
        return { ok: true };
      },
    }),
  });
  return {
    service,
    settings,
    posted,
    states,
    get calls() {
      return calls;
    },
    emitTask: (event: SlackTaskEventLike) => {
      for (const listener of [...taskListeners]) listener(event);
    },
    emitWorkflow: (payload: Record<string, unknown>) => workflowHandler?.(payload),
    dispose,
  };
}

function cardEvent(
  id: string,
  title: string,
  status: string,
  extra: {
    waiting?: SlackTaskEventLike["task"]["waiting"];
    from?: SlackTaskEventLike["from"];
    parentId?: string | null;
  } = {}
): SlackTaskEventLike {
  return {
    type: "changed",
    task: {
      id,
      title,
      status,
      ...(extra.parentId !== undefined ? { parentId: extra.parentId } : {}),
      ...(extra.waiting ? { waiting: extra.waiting } : {}),
    },
    from: extra.from,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T12:00:00"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("slack notices", () => {
  it("tells only what was chosen", async () => {
    const cardRows: Array<{
      name: string;
      event: SlackTaskEventLike;
      settings?: Partial<SlackNoticeSettings>;
      expected: number;
      startsWith?: string;
    }> = [
      {
        name: "card waits for person in review",
        event: cardEvent("t1", "Review me", "in_review", {
          waiting: { on: "person", who: "person", why: "Ready for review" },
          from: { status: "in_progress" },
        }),
        expected: 1,
        startsWith: "Waiting for you: Review me",
      },
      {
        name: "card waits off",
        event: cardEvent("t2", "Review me", "in_review", {
          waiting: { on: "person", who: "person", why: "Ready for review" },
          from: { status: "in_progress" },
        }),
        settings: { waits: false },
        expected: 0,
      },
      {
        name: "card blocked for external work is failed",
        event: cardEvent("t3", "Awaiting vendor", "blocked", {
          waiting: { on: "external", who: "person", why: "Waiting on vendor" },
          from: { status: "in_progress" },
        }),
        expected: 1,
        startsWith: "Failed: Awaiting vendor\nWaiting on vendor",
      },
      {
        name: "card blocked for external work with failed off",
        event: cardEvent("t4", "Awaiting vendor", "blocked", {
          waiting: { on: "external", who: "person", why: "Waiting on vendor" },
          from: { status: "in_progress" },
        }),
        settings: { failed: false },
        expected: 0,
      },
      {
        name: "card blocked for the person is waits, not failed",
        event: cardEvent("t5", "Needs answer", "blocked", {
          waiting: { on: "person", who: "person", why: "Answer the question" },
          from: { status: "in_progress" },
        }),
        settings: { failed: true, waits: false },
        expected: 0,
      },
      {
        name: "card done",
        event: cardEvent("t6", "Ship it", "done", { from: { status: "in_review" } }),
        settings: { done: true },
        expected: 1,
        startsWith: "Done: Ship it",
      },
      {
        name: "card done off",
        event: cardEvent("t7", "Ship it", "done", { from: { status: "in_review" } }),
        settings: { done: false },
        expected: 0,
      },
    ];
    for (const row of cardRows) {
      const h = harness({ settings: row.settings });
      h.emitTask(row.event);
      await h.service.whenIdle();
      expect(h.posted.length, row.name).toBe(row.expected);
      if (row.startsWith) expect(h.posted[0]!.text, row.name).toContain(row.startsWith);
      h.dispose();
    }

    const workflowRows: Array<{
      name: string;
      payload: Record<string, unknown>;
      settings?: Partial<SlackNoticeSettings>;
      expected: number;
      contains?: string;
    }> = [
      {
        name: "workflow waits",
        payload: { type: "workflow/run-end", runId: "run-1", workflowId: "wf", status: "awaiting_human" },
        expected: 1,
        contains: "Deploy: Waiting for you",
      },
      {
        name: "workflow waits off",
        payload: { type: "workflow/run-end", runId: "run-2", workflowId: "wf", status: "awaiting_human" },
        settings: { waits: false },
        expected: 0,
      },
      {
        name: "workflow gate late waits",
        payload: { type: "workflow/gate-late", runId: "run-3", workflowId: "wf", label: "Approve release" },
        expected: 1,
        contains: "Deploy: Waiting for you\nApprove release",
      },
      {
        name: "workflow succeeded is done",
        payload: { type: "workflow/run-end", runId: "run-4", workflowId: "wf", status: "succeeded" },
        settings: { done: true },
        expected: 1,
        contains: "Deploy: Done",
      },
      {
        name: "workflow succeeded off",
        payload: { type: "workflow/run-end", runId: "run-5", workflowId: "wf", status: "succeeded" },
        settings: { done: false },
        expected: 0,
      },
      {
        name: "workflow failed",
        payload: { type: "workflow/run-end", runId: "run-6", workflowId: "wf", status: "failed", error: "boom" },
        expected: 1,
        contains: "Deploy: Failed\nboom",
      },
      {
        name: "workflow failed off",
        payload: { type: "workflow/run-end", runId: "run-7", workflowId: "wf", status: "blocked", error: "stuck" },
        settings: { failed: false },
        expected: 0,
      },
      {
        name: "workflow notify",
        payload: { type: "workflow/notify", runId: "run-8", workflowId: "wf", message: "The release is live" },
        expected: 1,
        contains: "Deploy: The release is live",
      },
      {
        name: "workflow notify off",
        payload: { type: "workflow/notify", runId: "run-9", workflowId: "wf", message: "The release is live" },
        settings: { notify: false },
        expected: 0,
      },
    ];
    for (const row of workflowRows) {
      const h = harness({ settings: row.settings, workflows: { wf: { name: "Deploy" } } });
      h.emitWorkflow(row.payload);
      await h.service.whenIdle();
      expect(h.posted.length, row.name).toBe(row.expected);
      if (row.contains) expect(h.posted[0]!.text, row.name).toContain(row.contains);
      h.dispose();
    }

    // One card that runs its checks, then waits for its reviewer, then for the person: one message, at the last.
    const progress = harness();
    progress.emitTask(
      cardEvent("t-progress", "Code card", "in_review", {
        waiting: { on: "checks", who: "program", why: "Checks are running" },
        from: { status: "in_progress" },
      })
    );
    progress.emitTask(
      cardEvent("t-progress", "Code card", "in_review", {
        waiting: { on: "reviewer", who: "reviewer", why: "Reviewer is reading" },
        from: { status: "in_review", waitingWho: "program" },
      })
    );
    await progress.service.whenIdle();
    expect(progress.posted.length).toBe(0);
    progress.emitTask(
      cardEvent("t-progress", "Code card", "in_review", {
        waiting: { on: "person", who: "person", why: "Review passed" },
        from: { status: "in_review", waitingWho: "reviewer" },
      })
    );
    await progress.service.whenIdle();
    expect(progress.posted.length).toBe(1);
    expect(progress.posted[0]!.text).toContain("Waiting for you: Code card");
    progress.dispose();
  });

  it("tells each thing once, and a run of a card only by the card", async () => {
    const h = harness({ settings: { done: true, notify: true } });
    const done = cardEvent("t-once", "Release", "done", { from: { status: "in_review" } });
    h.emitTask(done);
    h.emitTask(done);
    await h.service.whenIdle();
    expect(h.posted.length).toBe(1);
    vi.advanceTimersByTime(61_000);
    h.emitTask(done);
    await h.service.whenIdle();
    expect(h.posted.length).toBe(2);
    h.dispose();

    const reader = harness({
      settings: { done: true, notify: true, waits: true },
      workflows: { wf: { name: "Deploy" }, "run-card": { run: { variables: { taskId: "t-card" } } } },
    });
    reader.emitWorkflow({ type: "workflow/run-end", runId: "run-card", workflowId: "wf", status: "succeeded" });
    reader.emitWorkflow({ type: "workflow/run-end", runId: "run-card", workflowId: "wf", status: "succeeded" });
    await reader.service.whenIdle();
    expect(reader.posted.length).toBe(0);
    reader.emitWorkflow({ type: "workflow/notify", runId: "run-card", workflowId: "wf", message: "Done here" });
    await reader.service.whenIdle();
    expect(reader.posted.length).toBe(1);
    expect(reader.posted[0]!.text).toContain("Deploy: Done here");
    reader.dispose();
  });

  it("a title calls nobody and a key is masked", async () => {
    const h = harness({ settings: { done: true } });
    const secret = "sk-abc1234567890xyz";
    const slackKey = "xoxb-1234567890-abcdefghij";
    h.emitTask(
      cardEvent(
        "t-mask",
        `<!channel> token=${secret} and ${slackKey}`,
        "done",
        { from: { status: "in_review" } }
      )
    );
    await h.service.whenIdle();
    expect(h.posted.length).toBe(1);
    const message = h.posted[0]!;
    expect(message.text).toContain("&lt;!channel&gt;");
    expect(message.text).not.toContain("<!channel>");
    expect(message.text).not.toContain(secret);
    expect(message.text).not.toContain(slackKey);
    expect(message.unfurlLinks).toBe(false);
    expect(message.unfurlMedia).toBe(false);
    h.dispose();

    const long = harness({ settings: { done: true } });
    long.emitTask(cardEvent("t-long", "x".repeat(2000), "done", { from: { status: "in_review" } }));
    await long.service.whenIdle();
    expect(long.posted[0]!.text.length).toBeLessThanOrEqual(1000);
    long.dispose();
  });

  it("a failure is tried again and never holds the card", async () => {
    const h = harness({ settings: { done: true }, failure: new Error("boom") });
    h.emitTask(cardEvent("t-fail", "Write me", "done", { from: { status: "in_review" } }));
    // The write returns at once; the first try has not started yet.
    expect(h.calls).toBe(0);
    await h.service.whenIdle();
    expect(h.calls).toBe(1);
    expect(h.states.at(-1)).toContain("Slack could not be reached");
    await vi.advanceTimersByTimeAsync(10_000);
    await h.service.whenIdle();
    expect(h.calls).toBe(2);
    await vi.advanceTimersByTimeAsync(60_000);
    await h.service.whenIdle();
    expect(h.calls).toBe(3);
    await vi.advanceTimersByTimeAsync(300_000);
    await h.service.whenIdle();
    expect(h.calls).toBe(4);
    await vi.advanceTimersByTimeAsync(300_000);
    await h.service.whenIdle();
    expect(h.calls).toBe(4);
    expect(h.states.at(-1)).toContain("Slack could not be reached");
    h.dispose();

    const permanent = harness({
      settings: { done: true },
      failure: new InternalError("Slack API chat.postMessage failed: invalid_auth"),
    });
    permanent.emitTask(cardEvent("t-auth", "No key", "done", { from: { status: "in_review" } }));
    await permanent.service.whenIdle();
    expect(permanent.calls).toBe(1);
    expect(permanent.states.at(-1)).toBe("Slack refused the key");
    await vi.advanceTimersByTimeAsync(300_000);
    await permanent.service.whenIdle();
    expect(permanent.calls).toBe(1);
    permanent.dispose();

    const network = harness({
      settings: { done: true },
      failure: new InternalError(
        "Slack API chat.postMessage failed: connect ECONNREFUSED 127.0.0.1:443"
      ),
    });
    network.emitTask(cardEvent("t-network", "No socket", "done", { from: { status: "in_review" } }));
    await network.service.whenIdle();
    expect(network.calls).toBe(1);
    expect(network.states.at(-1)).toContain("Slack could not be reached");
    await vi.advanceTimersByTimeAsync(10_000);
    await network.service.whenIdle();
    expect(network.calls).toBe(2);
    await vi.advanceTimersByTimeAsync(60_000);
    await network.service.whenIdle();
    expect(network.calls).toBe(3);
    await vi.advanceTimersByTimeAsync(300_000);
    await network.service.whenIdle();
    expect(network.calls).toBe(4);
    expect(network.states.at(-1)).toContain("Slack could not be reached");
    network.dispose();

    const limited = harness({
      settings: { done: true },
      failure: new BadRequestError(
        'Slack API chat.postMessage failed with HTTP 429: {"ok":false,"error":"ratelimited"}'
      ),
    });
    limited.emitTask(cardEvent("t-429", "Slow down", "done", { from: { status: "in_review" } }));
    await limited.service.whenIdle();
    expect(limited.calls).toBe(1);
    expect(limited.states.at(-1)).toContain("Slack is limiting requests");
    await vi.advanceTimersByTimeAsync(10_000);
    await limited.service.whenIdle();
    expect(limited.calls).toBe(2);
    await vi.advanceTimersByTimeAsync(60_000);
    await limited.service.whenIdle();
    expect(limited.calls).toBe(3);
    await vi.advanceTimersByTimeAsync(300_000);
    await limited.service.whenIdle();
    expect(limited.calls).toBe(4);
    limited.dispose();
  });

  it("too many are joined", async () => {
    const h = harness({ settings: { done: true } });
    for (let index = 0; index < 25; index += 1) {
      h.emitTask(
        cardEvent(`t-many-${index}`, `Card ${index}`, "done", { from: { status: "in_review" } })
      );
    }
    await h.service.whenIdle();
    expect(h.posted.length).toBe(20);
    expect(h.posted.some((message) => message.text.includes("left out"))).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    await h.service.whenIdle();
    expect(h.posted.length).toBe(21);
    expect(h.posted.at(-1)!.text).toContain("5 were left out");
    h.dispose();
  });

  it("turned off, or with no channel or key, it sends nothing", async () => {
    const cases: Array<{ name: string; settings?: Partial<SlackNoticeSettings>; resolveKey?: boolean }> = [
      { name: "disabled", settings: { enabled: false } },
      { name: "no channel", settings: { channel: "" } },
      { name: "no key", settings: { credential: "" } },
      { name: "key not in vault", resolveKey: false },
    ];
    for (const row of cases) {
      const h = harness({ settings: row.settings, resolveKey: row.resolveKey });
      h.emitTask(cardEvent(`t-${row.name}`, "Quiet", "done", { from: { status: "in_review" } }));
      h.emitWorkflow({ type: "workflow/notify", runId: `run-${row.name}`, workflowId: "wf", message: "Hi" });
      await h.service.whenIdle();
      await vi.advanceTimersByTimeAsync(300_000);
      await h.service.whenIdle();
      expect(h.calls, row.name).toBe(0);
      expect(h.posted.length, row.name).toBe(0);
      h.dispose();
    }
  });
});
