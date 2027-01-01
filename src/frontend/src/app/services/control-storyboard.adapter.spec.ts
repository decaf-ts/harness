import { describe, expect, it, vi } from "vitest";
import { ControlStoryboardAdapter } from "./control-storyboard.adapter";

function makeAdapter(executeControl = vi.fn(async () => ({ ok: true }))) {
  let tick = 0;
  let id = 0;
  return {
    executeControl,
    adapter: new ControlStoryboardAdapter({
      executeControl,
      now: () => `2026-01-01T00:00:${String(tick++).padStart(2, "0")}.000Z`,
      idFactory: () => `sbr_test_${++id}`,
    }),
  };
}

const steps = [
  { id: "one", title: "One", description: "First" },
  { id: "two", title: "Two" },
];

describe("control storyboard adapter backed by the for-angular engine", () => {
  it("starts a run, scopes it by control session and emits step.shown", async () => {
    const { adapter } = makeAdapter();
    const started = await adapter.start(
      { title: "Tour", steps, targetRef: "run.ref", whitelistRefs: ["ws.active"] },
      { controlSession: "cs-1" }
    );
    expect(started.run).toMatchObject({
      run: "sbr_test_1",
      rev: 1,
      status: "running",
      title: "Tour",
      controlSession: "cs-1",
      currentStep: "one",
      targetRef: "run.ref",
      whitelistRefs: ["ws.active"],
    });
    expect(started.events?.map((event) => event.name)).toEqual(["step.shown"]);
    expect(started.events?.[0].payload['stepDescriptor']).toMatchObject({ id: "one" });

    await expect(adapter.state({ run: "sbr_test_1" }, { controlSession: "cs-2" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const listed = await adapter.list({}, { controlSession: "cs-2" });
    expect(listed.runs).toHaveLength(0);
    await expect(adapter.state({ run: "sbr_test_1" }, { controlSession: "cs-1" })).resolves.toMatchObject({
      run: { run: "sbr_test_1", currentStep: "one" },
    });
  });

  it("patches with revision CAS and returns the compact current state on stale revisions", async () => {
    const { adapter } = makeAdapter();
    await adapter.start({ title: "Tour", steps }, { controlSession: "cs" });
    const patched = await adapter.patch(
      {
        run: "sbr_test_1",
        rev: 1,
        patch: {
          title: "Patched",
          targetRef: "run.next",
          whitelistRefs: ["panel.right"],
          steps: [{ id: "one", title: "One" }, { id: "three", title: "Three" }],
        },
      },
      { controlSession: "cs" }
    );
    expect(patched.run).toMatchObject({
      rev: 2,
      title: "Patched",
      targetRef: "run.next",
      whitelistRefs: ["panel.right"],
    });
    expect(patched.run.steps.map((step) => step.id)).toEqual(["one", "three"]);
    expect(patched.events?.[0].payload).toMatchObject({ patched: true, rev: 2 });

    await expect(
      adapter.patch(
        { run: "sbr_test_1", rev: 1, patch: { title: "Stale" } },
        { controlSession: "cs" }
      )
    ).rejects.toMatchObject({
      code: "STALE_REVISION",
      details: { current: { run: "sbr_test_1", rev: 2 }, rev: 2 },
    });
  });

  it("navigates, completes with step events and finishes the run", async () => {
    const { adapter } = makeAdapter();
    await adapter.start({ steps }, { controlSession: "cs" });
    const nav = await adapter.nav({ run: "sbr_test_1", direction: "next" }, { controlSession: "cs" });
    expect(nav.run.currentStep).toBe("two");
    expect(nav.events?.map((event) => event.name)).toEqual(["step.shown"]);

    const completed = await adapter.complete({ run: "sbr_test_1" }, { controlSession: "cs" });
    expect(completed.run).toMatchObject({
      status: "completed",
      completedSteps: ["two"],
    });
    expect(completed.events?.map((event) => event.name)).toEqual(["step.completed", "run.finished"]);
  });

  it("preserves requireAction gating and runs control-backed actions before completing", async () => {
    const { adapter, executeControl } = makeAdapter();
    await adapter.start(
      {
        steps: [
          {
            id: "focus",
            action: { type: "control", surface: "session", op: "session.focus", target: "s:session:one" },
            completion: { requireAction: true },
          },
          { id: "two" },
        ],
      },
      { controlSession: "cs" }
    );
    const completed = await adapter.complete({ run: "sbr_test_1" }, { controlSession: "cs" });
    expect(executeControl).toHaveBeenCalledWith(
      { type: "control", surface: "session", op: "session.focus", target: "s:session:one" },
      { controlSession: "cs" }
    );
    expect(completed.run.currentStep).toBe("two");
    expect(completed.run.rev).toBeGreaterThan(1);
  });

  it("aborts and ends runs with run.finished", async () => {
    const { adapter } = makeAdapter();
    await adapter.start({ steps }, { controlSession: "cs" });
    const aborted = await adapter.abort({ run: "sbr_test_1", reason: "stop" }, { controlSession: "cs" });
    expect(aborted.run.status).toBe("aborted");
    expect(aborted.events?.[0]).toMatchObject({
      name: "run.finished",
      payload: { status: "aborted", reason: "stop" },
    });

    await adapter.start({ steps }, { controlSession: "cs" });
    const ended = await adapter.end({ run: "sbr_test_2" }, { controlSession: "cs" });
    expect(ended.run.status).toBe("completed");
    expect(ended.events?.[0]).toMatchObject({ name: "run.finished", payload: { status: "completed" } });
  });

  it("validates fallback and control-action step descriptors", async () => {
    const { adapter } = makeAdapter();
    await expect(
      adapter.start({ steps: [{ id: "one", selector: "#x" }] }, { controlSession: "cs" })
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      adapter.start(
        { steps: [{ id: "one", selector: "div *", fallback: true }] },
        { controlSession: "cs" }
      )
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      adapter.start(
        { steps: [{ id: "one", action: { type: "control", surface: "session" } }] },
        { controlSession: "cs" }
      )
    ).rejects.toMatchObject({ code: "VALIDATION" });
  });
});
