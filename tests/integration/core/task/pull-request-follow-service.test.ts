import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PR_REF,
  PullRequestHarness,
  prState,
  storedChecks,
} from "./pull-request-support";

let h: PullRequestHarness;

const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
    await new Promise((resolve) => setImmediate(resolve));
  }
};

const advance = async (ms: number): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms);
  await h.drain();
  await flush();
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  h = new PullRequestHarness();
  await h.setup("harness-pr-follow", { checks: true, follow: true });
});

afterEach(async () => {
  await h.dispose();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function twoTasks() {
  const first = await h.inReview();
  const second = await h.inReview();
  return { first, second };
}

describe("PullRequestFollowService", () => {
  it("reads one at a time, at the interval of the setting", async () => {
    h.flow.configure({ ...h.flow.settings(), pullRequestSeconds: 30 });
    const { first, second } = await twoTasks();
    let active = 0;
    let maxActive = 0;
    h.delivery.stateImpl = async (ref) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      h.delivery.states.push(ref);
      await new Promise((resolve) => setImmediate(resolve));
      active -= 1;
      return { ok: true as const, state: prState() };
    };
    await h.follow.begin();
    expect(h.delivery.states).toHaveLength(0);
    await advance(29_999);
    expect(h.delivery.states).toHaveLength(0);
    await advance(1);
    expect(h.delivery.states).toHaveLength(2);
    expect(maxActive).toBe(1);
    expect(h.follow.reading(first.id).state?.number).toBe(42);
    expect(h.follow.reading(second.id).state?.number).toBe(42);
    await advance(29_999);
    expect(h.delivery.states).toHaveLength(2);
    await advance(1);
    expect(h.delivery.states).toHaveLength(4);
  });

  it("a failure waits twice as long, up to 10 minutes, and changes no task", async () => {
    h.flow.configure({ ...h.flow.settings(), pullRequestSeconds: 30 });
    const task = await h.inReview();
    h.delivery.stateImpl = async () => {
      h.delivery.states.push(PR_REF);
      return { ok: false as const, reason: "unreachable" as const };
    };
    const before = await h.task(task.id);
    const rowsBefore = (await h.thread(task.id)).length;
    await h.follow.begin();
    const delays = [60, 120, 240, 480, 600];
    for (let index = 0; index < delays.length; index += 1) {
      const seconds = index === 0 ? 30 : delays[index - 1];
      const wait = index === 0 ? 30_000 : seconds * 1000;
      await advance(wait - 1);
      expect(h.delivery.states, `before failure ${index + 1}`).toHaveLength(index);
      await advance(1);
      expect(h.delivery.states, `failure ${index + 1}`).toHaveLength(index + 1);
      expect(h.follow.reading(task.id)).toMatchObject({
        problem: "unreachable",
        readAt: expect.any(Number),
      });
      expect(h.follow.reading(task.id).state).toBeUndefined();
    }
    const after = await h.task(task.id);
    expect(after.revision).toBe(before.revision);
    expect(after.status).toBe("in_review");
    expect((await h.thread(task.id)).length).toBe(rowsBefore);
  });

  it("none to follow arms no timer", async () => {
    await h.follow.begin();
    expect(vi.getTimerCount()).toBe(0);
    const task = await h.inReview();
    h.follow.follow(task.id);
    h.follow.unfollow(task.id);
    await advance(120_000);
    expect(h.delivery.states).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("two asks for one task make one reading", async () => {
    const task = await h.inReview();
    let release!: (value: { ok: true; state: ReturnType<typeof prState> }) => void;
    const pending = new Promise<{ ok: true; state: ReturnType<typeof prState> }>(
      (resolve) => {
        release = resolve;
      }
    );
    h.delivery.stateImpl = async (ref) => {
      h.delivery.states.push(ref);
      return pending;
    };
    const first = h.follow.readNow(task.id);
    const second = h.follow.readNow(task.id);
    await flush();
    expect(h.delivery.states).toHaveLength(1);
    release({ ok: true, state: prState() });
    const [a, b] = await Promise.all([first, second]);
    expect(a.state?.state).toBe("open");
    expect(b.state?.state).toBe("open");
    expect(h.delivery.states).toHaveLength(1);
  });

  it("git off reads nothing and says so; on again, it goes on", async () => {
    h.flow.configure({ ...h.flow.settings(), pullRequestSeconds: 30 });
    const task = await h.inReview();
    const spy = vi.spyOn(h.unit.tasks, "get");
    h.disconnectDelivery();
    await h.follow.begin();
    await advance(30_000);
    expect(h.delivery.states).toHaveLength(0);
    expect(spy).not.toHaveBeenCalled();
    expect(h.follow.reading(task.id).problem).toBe("git-off");
    expect(vi.getTimerCount()).toBe(0);
    await advance(120_000);
    expect(h.follow.reading(task.id).problem).toBe("git-off");
    h.connectDelivery();
    await advance(0);
    expect(h.delivery.states).toHaveLength(1);
    expect(h.follow.reading(task.id).state?.state).toBe("open");
    expect(h.follow.reading(task.id).problem).toBeUndefined();
  });

  it("a service made again follows what did not end", async () => {
    h.flow.configure({ ...h.flow.settings(), pullRequestSeconds: 30 });
    const open = await h.inReview();
    const ended = await h.inReview();
    await h.unit.tasks.settle(ended.id, { status: "done" } as any);
    await h.follow.begin();
    await advance(30_000);
    expect(h.delivery.states).toHaveLength(1);
    h.follow.unfollow(open.id);
    h.restartFollow();
    h.delivery.states = [];
    await h.follow.begin();
    await advance(30_000);
    expect(h.delivery.states).toHaveLength(1);
    expect(h.follow.reading(open.id).state?.state).toBe("open");
    expect(h.follow.reading(ended.id)).toEqual({});
  });

  it("a sending cut by a stop is sent again", async () => {
    const task = await h.inReview();
    await h.unit.tasks.settle(task.id, {
      holder: "pull-request-old",
      waiting: {
        on: "external",
        who: "program",
        why: "Sending the work to pull request #42",
      },
    } as any);
    await h.flow.recover();
    await h.drain();
    await h.waitUntil(async () => {
      const stored = await h.task(task.id);
      return h.delivery.updates.length === 1 && !stored.holder;
    });
    const stored = await h.task(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting).toEqual({
      on: "external",
      who: "pull-request",
      why: "Pull request #42 is open",
    });
    expect(
      (await h.thread(task.id)).some((row) => row.text === "Sent to pull request #42: head-1")
    ).toBe(true);
  });

  it("a stop in the middle of the checks of a correction runs them again and sends nothing before", async () => {
    const task = await h.inReview();
    await h.sessions.createSession({
      sessionId: "agentic-1",
      title: "Work",
      model: "mock-model",
    });
    await h.sessions.append("agentic-1", "user/message", {
      id: "u1",
      role: "user",
      content: "Work",
    });
    await h.unit.tasks.say({
      taskId: task.id,
      kind: "report",
      author: h.lead.id,
      text: "Done.\nSTATUS: DONE",
    });
    await h.unit.tasks.say({
      taskId: task.id,
      kind: "status",
      author: "person",
      text: "Approved by person",
      facts: { step: "pull-request", by: "person" },
    });
    await h.unit.tasks.settle(task.id, {
      runId: "agentic-1",
      sessionId: "agentic-1",
      holder: "pull-request-old",
      waiting: { on: "checks", who: "program", why: "Running the checks" },
    } as any);
    h.checks.resolveImpl = () =>
      storedChecks([{ name: "types", run: "true", minutes: 1 }]);
    let release!: (value: Array<{ name: string; result: "pass"; seconds: number; tail: string }>) => void;
    const pending = new Promise<Array<{ name: string; result: "pass"; seconds: number; tail: string }>>((resolve) => {
      release = resolve;
    });
    h.checks.runQueue.push(() => pending);
    await h.flow.recover();
    await h.drain();
    await h.waitUntil(() => h.checks.runCalls >= 1);
    await flush();
    expect(h.delivery.updates).toHaveLength(0);
    const stored = await h.task(task.id);
    expect(stored.status).not.toBe("done");
    expect(stored.holder?.startsWith("pull-request-")).not.toBe(true);
    release([{ name: "types", result: "pass", seconds: 1, tail: "ok" }]);
    await flush();
    await h.drain();
    await flush();
    const after = await h.task(task.id);
    expect(after.status).not.toBe("done");
  });

  it("a change of the interval holds at the next reading", async () => {
    h.flow.configure({ ...h.flow.settings(), pullRequestSeconds: 30 });
    await h.inReview();
    await h.follow.begin();
    await advance(30_000);
    expect(h.delivery.states).toHaveLength(1);
    h.flow.configure({ ...h.flow.settings(), pullRequestSeconds: 60 });
    await advance(59_999);
    expect(h.delivery.states).toHaveLength(1);
    await advance(1);
    expect(h.delivery.states).toHaveLength(2);
  });

  it("before begin nothing is read", async () => {
    h.flow.configure({ ...h.flow.settings(), pullRequestSeconds: 30 });
    const task = await h.inReview();
    h.follow.follow(task.id);
    expect(vi.getTimerCount()).toBe(0);
    await advance(120_000);
    expect(h.delivery.states).toHaveLength(0);
    expect(h.follow.reading(task.id)).toEqual({});
    await h.follow.begin();
    await advance(0);
    expect(h.delivery.states).toHaveLength(1);
  });

  it("an approval that reads the site from inside the queue of its task ends", async () => {
    const task = await h.inReview();
    h.delivery.stateImpl = async (ref) => {
      h.delivery.states.push(ref);
      return { ok: true as const, state: prState({ state: "open" }) };
    };
    await h.flow.approve(task.id, { by: "person" });
    await h.waitUntil(async () => {
      const stored = await h.task(task.id);
      return h.delivery.updates.length === 1 && !stored.holder;
    });
    const stored = await h.task(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting?.who).toBe("pull-request");
    expect(h.delivery.pullRequests).toHaveLength(0);
  });
});
