import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TaskTransitionError } from "../../../../src/backend/core/task/errors";
import type { TaskView } from "../../../../src/backend/core/task/types";
import {
  PR_REF,
  PR_URL,
  PullRequestHarness,
  prState,
  storedChecks,
} from "./pull-request-support";

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to be rejected");
}

let h: PullRequestHarness;

beforeEach(async () => {
  h = new PullRequestHarness();
  await h.setup("harness-task-pull-request", { checks: true, follow: true });
});

afterEach(async () => {
  await h.dispose();
});

async function sentRow(task: TaskView, head = "head-1"): Promise<void> {
  await h.unit.tasks.say({
    taskId: task.id,
    kind: "status",
    author: "program",
    text: `Sent to pull request #42: ${head.slice(0, 7)}`,
    facts: { pushed: head, number: 42 },
  });
}

async function openable(teamId?: string): Promise<TaskView> {
  const team = teamId ?? (await h.team());
  const task = await h.createTask({
    status: "in_review",
    teamId,
  });
  await h.unit.tasks.settle(task.id, {
    teamId: team,
    worktree: {
      path: `/wt/${task.id}`,
      branch: `wt/task-${task.id.slice(0, 8)}`,
      base: "main",
      baseCommit: "base-1",
      workspaceId: `wt-ws-${task.id}`,
    },
  } as any);
  return h.task(task.id);
}

describe("the task that follows its pull request", () => {
  it("a pull request that opens leaves the task in review, and what waits for it does not start", async () => {
    const main = await openable();
    const waited = await h.createTask({
      title: "Waits for the merge",
      status: "todo",
      kind: "work",
      agentProfileId: h.worker.id,
    });
    await h.unit.tasks.setDependencies(waited.id, [main.id]);
    const refused = await rejection(h.flow.start(waited.id, { by: "person" }));
    expect(refused).toBeInstanceOf(TaskTransitionError);
    expect((refused as Error).message).toContain("Waits for:");
    await h.flow.approve(main.id, { by: "person" });
    await h.waitUntil(async () => {
      const task = await h.task(main.id);
      return task.waiting?.who === "pull-request" && !task.holder;
    });
    const stored = await h.task(main.id);
    expect(stored.status).toBe("in_review");
    expect(stored.pullRequest).toEqual(PR_REF);
    expect(stored.waiting).toEqual({
      on: "external",
      who: "pull-request",
      why: "Pull request #42 is open",
    });
    expect(h.delivery.pullRequests).toHaveLength(1);
    expect(h.delivery.updates).toHaveLength(1);
    const thread = await h.thread(main.id);
    expect(thread.some((row) => row.text === "Sent to pull request #42: head-1")).toBe(true);
    expect((await h.task(waited.id)).status).toBe("todo");
    expect(h.runs.workStarts(waited.id)).toHaveLength(0);
  });

  it("merged with everything sent ends the task, closes the folder and starts what waited", async () => {
    const main = await h.inReview();
    await sentRow(main);
    const waited = await h.createTask({
      title: "Starts after the merge",
      status: "todo",
      kind: "work",
      teamId: main.teamId,
      agentProfileId: h.worker.id,
    });
    await h.unit.tasks.setDependencies(waited.id, [main.id]);
    await h.flow.pullRequestRead(
      main.id,
      prState({ state: "merged", mergedCommit: "m1" })
    );
    await h.drain();
    await h.waitUntil(async () => (await h.task(main.id)).status === "done");
    const stored = await h.task(main.id);
    expect(stored.waiting).toBeUndefined();
    expect(h.delivery.closes).toHaveLength(1);
    expect(h.delivery.closes[0]).toMatchObject({ pushed: "head-1" });
    const merge = (await h.thread(main.id)).find((row) => row.kind === "merge");
    expect(merge).toMatchObject({
      text: "Pull request #42 was merged",
      facts: { number: 42, url: PR_URL, commit: "m1" },
    });
    expect(h.delivery.closes[0].path).toBe(stored.worktree?.path);
    await h.waitUntil(() => h.runs.workStarts(waited.id).length > 0);
    expect((await h.task(waited.id)).status).toBe("in_progress");
  });

  it("the folder and the branch follow the choice after a merge on the site", async () => {
    for (const choice of ["remove", "keep-branch", "keep"] as const) {
      h.delivery.closes = [];
      const task = await h.inReview({ afterMerge: choice });
      await sentRow(task);
      await h.flow.pullRequestRead(task.id, prState({ state: "merged" }));
      await h.drain();
      const stored = await h.task(task.id);
      expect(stored.status, choice).toBe("done");
      expect(h.delivery.closes, choice).toHaveLength(choice === "keep" ? 0 : 1);
      if (choice === "remove") {
        expect(h.delivery.closes[0].keepBranch).toBeUndefined();
        expect(stored.folderKept).toBeUndefined();
      } else if (choice === "keep-branch") {
        expect(h.delivery.closes[0].keepBranch).toBe(true);
        expect(stored.folderKept).toBe("branch");
      } else {
        expect(stored.folderKept).toBe("folder");
        await h.flow.removeFolder(task.id, { by: "person" });
        expect(h.delivery.closes).toHaveLength(1);
        expect(h.delivery.closes[0]).toMatchObject({ pushed: "head-1" });
        expect((await h.task(task.id)).folderKept).toBeUndefined();
      }
    }
    h.delivery.closes = [];
    h.flow.configure({ ...h.flow.settings(), afterMerge: "keep" });
    const bySetting = await h.inReview();
    await sentRow(bySetting);
    await h.flow.pullRequestRead(bySetting.id, prState({ state: "merged" }));
    await h.drain();
    expect((await h.task(bySetting.id)).folderKept).toBe("folder");
    expect(h.delivery.closes).toHaveLength(0);
  });

  it("merged with work not sent waits for the person, and the approval opens another", async () => {
    const task = await h.inReview();
    h.delivery.headValue = "head-2";
    await h.flow.pullRequestRead(task.id, prState({ state: "merged" }));
    await h.drain();
    const waiting = await h.task(task.id);
    expect(waiting.status).toBe("in_review");
    expect(waiting.waiting).toEqual({
      on: "external",
      who: "person",
      why: "Pull request #42 was merged, and the folder has work that is not in it. Approve to open another one.",
    });
    const rows = await h.thread(task.id);
    expect(
      rows.some((row) => row.id === `pr-42-${task.id}-merged` && row.kind === "status")
    ).toBe(true);
    h.delivery.stateImpl = async (ref) => {
      h.delivery.states.push(ref);
      return { ok: true, state: prState({ state: "merged" }) };
    };
    h.delivery.headValue = "head-3";
    await h.flow.approve(task.id, { by: "person" });
    await h.waitUntil(async () => h.delivery.updates.length === 1 && !(await h.task(task.id)).holder);
    const opened = await h.task(task.id);
    expect(opened.status).toBe("in_review");
    expect(opened.pullRequest).toEqual(PR_REF);
    expect(h.delivery.pullRequests).toHaveLength(1);
    expect((await h.thread(task.id)).filter((row) => row.kind === "merge")).toHaveLength(1);
  });

  it("closed waits for the person, and opened again it is followed again", async () => {
    const task = await h.inReview();
    await h.flow.pullRequestRead(task.id, prState({ state: "closed", head: "head-9" }));
    await h.drain();
    let stored = await h.task(task.id);
    expect(stored.waiting).toEqual({
      on: "external",
      who: "person",
      why: "Pull request #42 was closed without a merge. Approve to open another one, or cancel the task.",
    });
    expect(
      (await h.thread(task.id)).some(
        (row) => row.id === `pr-42-${task.id}-closed-head-9`
      )
    ).toBe(true);
    await h.flow.pullRequestRead(task.id, prState({ state: "open" }));
    await h.drain();
    stored = await h.task(task.id);
    expect(stored.waiting).toEqual({
      on: "external",
      who: "pull-request",
      why: "Pull request #42 is open",
    });
  });

  it("an approval with an open one sends and does not open another", async () => {
    const task = await h.inReview();
    await h.flow.approve(task.id, { by: "person" });
    await h.waitUntil(async () => {
      const stored = await h.task(task.id);
      return h.delivery.updates.length === 1 && !stored.holder;
    });
    const stored = await h.task(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.pullRequest).toEqual(PR_REF);
    expect(h.delivery.pullRequests).toHaveLength(0);
    expect(h.delivery.updates).toHaveLength(1);
    const rows = await h.thread(task.id);
    expect(rows.some((row) => row.facts?.step === "pull-request" && row.facts?.by === "person")).toBe(true);
    expect(rows.some((row) => row.text === "Sent to pull request #42: head-1")).toBe(true);
  });

  it("commits of somebody else are brought in and the checks run again", async () => {
    const task = await h.inReview();
    h.checks.resolveImpl = () => storedChecks([{ name: "types", run: "true", minutes: 1 }]);
    let calls = 0;
    h.delivery.updateImpl = async (request) => {
      h.delivery.updates.push({ ...request });
      calls += 1;
      return calls === 1
        ? { ok: false as const, reason: "behind" as const, detail: "behind" }
        : { ok: true as const, head: "head-1", pushed: true };
    };
    await h.flow.approve(task.id, { by: "person" });
    await h.waitUntil(async () => {
      const stored = await h.task(task.id);
      return h.delivery.updates.length === 2 && !stored.holder && stored.waiting?.who === "pull-request";
    });
    expect(h.delivery.brings).toHaveLength(1);
    expect(h.delivery.brings[0]).toMatchObject({
      from: "branch",
      branch: task.worktree?.branch,
      base: task.worktree?.base,
      ref: PR_REF,
    });
    expect(h.checks.runCalls).toBe(1);
    const rows = await h.thread(task.id);
    expect(rows.some((row) => row.kind === "status" && row.facts?.head === "head-1")).toBe(true);
    expect((await h.task(task.id)).waiting?.who).toBe("pull-request");
  });

  it("a refusal waits for the person with its reason", async () => {
    const task = await h.inReview();
    h.delivery.updateImpl = async (request) => {
      h.delivery.updates.push({ ...request });
      return { ok: false as const, reason: "refused" as const, detail: "protected branch" };
    };
    await h.flow.approve(task.id, { by: "person" });
    await h.waitUntil(async () => (await h.task(task.id)).waiting?.who === "person");
    const stored = await h.task(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.holder).toBeUndefined();
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Pull request #42 did not take the commits: protected branch",
    });
  });

  it("cancel leaves it open on the site and says so", async () => {
    const task = await h.inReview();
    await sentRow(task);
    await h.flow.cancel(task.id, { by: "person" });
    await h.drain();
    const stored = await h.task(task.id);
    expect(stored.status).toBe("cancelled");
    expect(h.delivery.closes).toHaveLength(1);
    expect(h.delivery.closes[0]).toMatchObject({ pushed: "head-1" });
    expect(
      (await h.thread(task.id)).some(
        (row) => row.text === "Pull request #42 stays open on the site"
      )
    ).toBe(true);
  });

  it("finished by the person ends it, and work not sent keeps the folder", async () => {
    const sent = await h.inReview();
    await sentRow(sent);
    await h.flow.finishPullRequest(sent.id, { by: "person" });
    await h.drain();
    expect((await h.task(sent.id)).status).toBe("done");
    expect(h.delivery.closes).toHaveLength(1);
    expect(h.delivery.closes[0]).toMatchObject({ pushed: "head-1" });
    expect(
      (await h.thread(sent.id)).some(
        (row) =>
          row.text ===
          "Finished by you; pull request #42 stays as it is on the site"
      )
    ).toBe(true);

    h.delivery.closes = [];
    const unsent = await h.inReview();
    h.delivery.headValue = "head-2";
    await h.flow.finishPullRequest(unsent.id, { by: "person" });
    await h.drain();
    const kept = await h.task(unsent.id);
    expect(kept.status).toBe("done");
    expect(kept.folderKept).toBe("folder");
    expect(h.delivery.closes).toHaveLength(0);
    expect(
      (await h.thread(unsent.id)).some(
        (row) =>
          row.kind === "warning" &&
          String(row.text).includes(String(unsent.worktree?.path))
      )
    ).toBe(true);
  });

  it("a reading while an agent works changes nothing", async () => {
    const task = await h.inReview();
    await h.unit.tasks.settle(task.id, {
      status: "in_progress",
      holder: "flow-1",
    } as any);
    const before = await h.thread(task.id);
    const beforeTask = await h.task(task.id);
    await h.flow.pullRequestRead(task.id, prState({ state: "merged" }));
    await h.drain();
    const after = await h.task(task.id);
    expect(after.status).toBe("in_progress");
    expect(after.holder).toBe("flow-1");
    expect(after.waiting).toEqual(beforeTask.waiting);
    expect((await h.thread(task.id)).length).toBe(before.length);
    expect(h.delivery.closes).toHaveLength(0);
  });

  it("the same reading twice writes nothing", async () => {
    const task = await h.inReview();
    await h.flow.pullRequestRead(task.id, prState({ state: "closed", head: "h" }));
    await h.drain();
    const rows = await h.thread(task.id);
    const stored = await h.task(task.id);
    await h.flow.pullRequestRead(task.id, prState({ state: "closed", head: "h" }));
    await h.drain();
    expect((await h.thread(task.id)).length).toBe(rows.length);
    const again = await h.task(task.id);
    expect(again.waiting).toEqual(stored.waiting);
    expect(again.revision).toBe(stored.revision);
  });

  it("cancel does not wait for the push, and its result is ignored", async () => {
    const task = await h.inReview();
    let release!: (value: { ok: true; head: string; pushed: boolean }) => void;
    const pending = new Promise<{ ok: true; head: string; pushed: boolean }>((resolve) => {
      release = resolve;
    });
    h.delivery.updateImpl = async (request) => {
      h.delivery.updates.push({ ...request });
      return pending;
    };
    await h.flow.approve(task.id, { by: "person" });
    const pushing = await h.task(task.id);
    expect(pushing.holder?.startsWith("pull-request-")).toBe(true);
    expect(h.delivery.updates).toHaveLength(1);
    await h.flow.cancel(task.id, { by: "person" });
    await h.drain();
    expect((await h.task(task.id)).status).toBe("cancelled");
    release({ ok: true, head: "head-1", pushed: true });
    await h.drain();
    await new Promise((resolve) => setImmediate(resolve));
    const stored = await h.task(task.id);
    expect(stored.status).toBe("cancelled");
    expect(stored.holder).toBeUndefined();
    expect(
      (await h.thread(task.id)).some((row) => String(row.text).startsWith("Sent to pull request"))
    ).toBe(false);
  });

  it("two approvals at once send once", async () => {
    const task = await h.inReview();
    let release!: (value: { ok: true; head: string; pushed: boolean }) => void;
    const pending = new Promise<{ ok: true; head: string; pushed: boolean }>((resolve) => {
      release = resolve;
    });
    h.delivery.updateImpl = async (request) => {
      h.delivery.updates.push({ ...request });
      return pending;
    };
    const results = await Promise.allSettled([
      h.flow.approve(task.id, { by: "person" }),
      h.flow.approve(task.id, { by: "person" }),
    ]);
    expect(results.filter((entry) => entry.status === "rejected")).toHaveLength(1);
    expect(h.delivery.updates).toHaveLength(1);
    release({ ok: true, head: "head-1", pushed: true });
    await h.waitUntil(async () => !(await h.task(task.id)).holder);
    expect(h.delivery.updates).toHaveLength(1);
  });

  it("an approval cut after the site made the pull request finds the same one", async () => {
    const task = await openable();
    await h.unit.tasks.say({
      taskId: task.id,
      kind: "merge",
      author: "program",
      text: `Pull request #42: ${PR_URL}`,
      facts: { url: PR_URL, number: 42 },
    });
    await h.flow.approve(task.id, { by: "person" });
    await h.waitUntil(async () => {
      const stored = await h.task(task.id);
      return h.delivery.updates.length === 1 && !stored.holder;
    });
    expect(h.delivery.pullRequests).toHaveLength(1);
    const stored = await h.task(task.id);
    expect(stored.pullRequest).toEqual(PR_REF);
    expect(stored.status).toBe("in_review");
  });

  it("a folder that is gone does not hold the end", async () => {
    const task = await h.inReview();
    await sentRow(task);
    h.delivery.presentValue = false;
    await h.flow.pullRequestRead(task.id, prState({ state: "merged" }));
    await h.drain();
    const stored = await h.task(task.id);
    expect(stored.status).toBe("done");
    expect(h.delivery.closes).toHaveLength(0);
  });

  it("the copy of the person moves ahead after the merge, and one with work of its own is left and told", async () => {
    const task = await h.inReview();
    await sentRow(task);
    await h.flow.pullRequestRead(task.id, prState({ state: "merged" }));
    await h.waitUntil(async () =>
      (await h.thread(task.id)).some(
        (row) => row.text === "Your copy of main is up to date."
      )
    );
    expect(h.delivery.brings).toHaveLength(1);
    expect(h.delivery.brings[0]).toMatchObject({
      branch: "main",
      from: "base",
      base: "main",
      ref: PR_REF,
      onlyAhead: true,
    });
    expect(String(h.delivery.brings[0].path).length).toBeGreaterThan(0);

    h.delivery.brings = [];
    h.delivery.bringImpl = async (request) => {
      h.delivery.brings.push({ ...request });
      return { ok: false as const, reason: "no-remote" as const, detail: "local" };
    };
    const second = await h.inReview();
    await sentRow(second);
    await h.flow.pullRequestRead(second.id, prState({ state: "merged" }));
    await h.waitUntil(async () =>
      (await h.thread(second.id)).some(
        (row) =>
          row.text ===
          "Your copy of main does not have it yet: bring it with git pull."
      )
    );
    expect((await h.task(second.id)).status).toBe("done");
  });
});
