import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import { CONTROL_EVENT_CHANNEL } from "../../src/shared/index.js";
import { InMemoryStoryboardAdapter } from "../../src/backend/providers/storyboardAdapter.js";
import {
  captureRejection,
  createControl,
  executeControl,
  queryControl,
} from "./support.js";

function eventBus() {
  const events: Array<Record<string, any>> = [];
  return {
    events,
    bus: {
      dispatch: vi.fn(async (event: string, payload: unknown) => {
        if (event === CONTROL_EVENT_CHANNEL) {
          events.push(payload as Record<string, any>);
        }
        return undefined;
      }),
    },
  };
}

function storyboardEvents(events: Array<Record<string, any>>) {
  return events.filter((event) => event.surface === "storyboard");
}

describe("storyboard control surface", () => {
  it("runs the in-memory adapter lifecycle: start, list, get, state, patch, nav, complete, end and events", async () => {
    const bus = eventBus();
    const harness = createControl({ bus: bus.bus });
    try {
      const started = await executeControl(
        harness.control,
        {
          surface: "storyboard",
          op: "storyboard.start",
          session: "ctrl-session-1",
          args: {
            title: "Demo run",
            targetRef: "target-1",
            whitelistRefs: ["ref-1", "ref-2"],
            steps: [
              { title: "First" },
              { title: "Second" },
              { id: "custom-third", title: "Third" },
            ],
          },
        },
        { session: "ctrl-session-1" }
      );
      expect(started.ok).toBe(true);
      const run = started.result;
      expect(run).toMatchObject({
        rev: 1,
        status: "running",
        title: "Demo run",
        controlSession: "ctrl-session-1",
        currentStep: "step-1",
        completedSteps: [],
        targetRef: "target-1",
        whitelistRefs: ["ref-1", "ref-2"],
      });
      expect(run.run).toMatch(/^sbr_/);
      expect(run.steps.map((step: any) => step.id)).toEqual([
        "step-1",
        "step-2",
        "custom-third",
      ]);
      expect(run.startedAt).toBe(run.updatedAt);
      expect(storyboardEvents(bus.events).map((event) => event.name)).toEqual([
        "step.shown",
      ]);
      expect(storyboardEvents(bus.events)[0]).toMatchObject({
        surface: "storyboard",
        target: run.run,
        payload: {
          run: run.run,
          rev: 1,
          step: "step-1",
          index: 0,
        },
      });
      expect(
        storyboardEvents(bus.events)[0].payload.stepDescriptor
      ).toMatchObject({ id: "step-1", title: "First" });

      const listed = await queryControl(
        harness.control,
        {
          surface: "storyboard",
          query: "storyboard.list",
          session: "ctrl-session-1",
          args: { status: "running", limit: 10 },
        },
        { session: "ctrl-session-1" }
      );
      expect(listed.result.runs).toHaveLength(1);
      expect(listed.result.runs[0].run).toBe(run.run);

      const fetched = await executeControl(
        harness.control,
        {
          surface: "storyboard",
          op: "storyboard.get",
          session: "ctrl-session-1",
          args: { run: run.run },
        },
        { session: "ctrl-session-1" }
      );
      expect(fetched.result.run).toMatchObject({
        run: run.run,
        rev: 1,
        status: "running",
      });

      const state = await queryControl(
        harness.control,
        {
          surface: "storyboard",
          query: "storyboard.state",
          session: "ctrl-session-1",
          args: { run: run.run },
        },
        { session: "ctrl-session-1" }
      );
      expect(state.result.run).toEqual(run);

      const patched = await executeControl(
        harness.control,
        {
          surface: "storyboard",
          op: "storyboard.patch",
          session: "ctrl-session-1",
          args: {
            run: run.run,
            patch: {
              title: "Renamed run",
              currentStep: "step-2",
              targetRef: "target-2",
              whitelistRefs: ["ref-2"],
              steps: [
                { id: "step-1", title: "First" },
                {
                  id: "step-2",
                  title: "Second",
                  action: {
                    type: "control",
                    surface: "usage",
                    op: "usage.cost.summary",
                    args: { project: "ALP" },
                  },
                },
                { id: "step-3", title: "Third" },
              ],
            },
          },
          expect: { rev: 1 },
        },
        { session: "ctrl-session-1" }
      );
      expect(patched.ok).toBe(true);
      expect(patched.result).toMatchObject({
        run: run.run,
        rev: 2,
        title: "Renamed run",
        currentStep: "step-2",
        targetRef: "target-2",
        whitelistRefs: ["ref-2"],
        status: "running",
      });
      expect(patched.result.steps[1].action).toEqual({
        type: "control",
        surface: "usage",
        op: "usage.cost.summary",
        args: { project: "ALP" },
      });
      const lastPatchEvent = storyboardEvents(bus.events).at(-1);
      expect(lastPatchEvent).toMatchObject({
        name: "step.shown",
        target: run.run,
        payload: {
          run: run.run,
          rev: 2,
          step: "step-2",
          index: 1,
          patched: true,
        },
      });

      const stale = await captureRejection(() =>
        executeControl(
          harness.control,
          {
            surface: "storyboard",
            op: "storyboard.patch",
            session: "ctrl-session-1",
            args: { run: run.run, patch: { title: "Stale" } },
            expect: { rev: 1 },
          },
          { session: "ctrl-session-1" }
        )
      );
      expect(stale.controlCode).toBe("STALE_REVISION");
      expect(stale.details).toMatchObject({
        rev: 2,
        current: {
          run: run.run,
          rev: 2,
          title: "Renamed run",
          status: "running",
          currentStep: "step-2",
          targetRef: "target-2",
          whitelistRefs: ["ref-2"],
        },
      });

      const next = await executeControl(
        harness.control,
        {
          surface: "storyboard",
          op: "storyboard.nav",
          session: "ctrl-session-1",
          args: { run: run.run, direction: "next" },
          expect: { rev: 2 },
        },
        { session: "ctrl-session-1" }
      );
      expect(next.result).toMatchObject({
        rev: 3,
        currentStep: "step-3",
      });
      const byId = await executeControl(
        harness.control,
        {
          surface: "storyboard",
          op: "storyboard.nav",
          session: "ctrl-session-1",
          args: { run: run.run, to: "step-1" },
          expect: { rev: 3 },
        },
        { session: "ctrl-session-1" }
      );
      expect(byId.result).toMatchObject({ rev: 4, currentStep: "step-1" });

      const outOfRange = await captureRejection(() =>
        executeControl(
          harness.control,
          {
            surface: "storyboard",
            op: "storyboard.nav",
            session: "ctrl-session-1",
            args: { run: run.run, to: 99 },
            expect: { rev: 4 },
          },
          { session: "ctrl-session-1" }
        )
      );
      expect(outOfRange.controlCode).toBe("VALIDATION");

      const completedFirst = await executeControl(
        harness.control,
        {
          surface: "storyboard",
          op: "storyboard.complete",
          session: "ctrl-session-1",
          args: { run: run.run },
          expect: { rev: 4 },
        },
        { session: "ctrl-session-1" }
      );
      expect(completedFirst.result).toMatchObject({
        rev: 5,
        status: "running",
        currentStep: "step-2",
        completedSteps: ["step-1"],
      });
      const completionEvents = storyboardEvents(bus.events).slice(-2);
      expect(completionEvents.map((event) => event.name)).toEqual([
        "step.completed",
        "step.shown",
      ]);
      expect(completionEvents[0].payload).toMatchObject({
        run: run.run,
        step: "step-1",
        rev: 5,
      });

      const completedSecond = await executeControl(
        harness.control,
        {
          surface: "storyboard",
          op: "storyboard.complete",
          session: "ctrl-session-1",
          args: { run: run.run, step: "step-2" },
          expect: { rev: 5 },
        },
        { session: "ctrl-session-1" }
      );
      expect(completedSecond.result).toMatchObject({
        rev: 6,
        currentStep: "step-3",
        completedSteps: ["step-1", "step-2"],
      });

      const finished = await executeControl(
        harness.control,
        {
          surface: "storyboard",
          op: "storyboard.complete",
          session: "ctrl-session-1",
          args: { run: run.run },
          expect: { rev: 6 },
        },
        { session: "ctrl-session-1" }
      );
      expect(finished.result).toMatchObject({
        rev: 7,
        status: "completed",
        completedSteps: ["step-1", "step-2", "step-3"],
      });
      expect(typeof finished.result.finishedAt).toBe("string");
      const finalEvents = storyboardEvents(bus.events).slice(-2);
      expect(finalEvents.map((event) => event.name)).toEqual([
        "step.completed",
        "run.finished",
      ]);
      expect(finalEvents[1].payload).toMatchObject({
        run: run.run,
        status: "completed",
        rev: 7,
      });

      const afterComplete = await captureRejection(() =>
        executeControl(
          harness.control,
          {
            surface: "storyboard",
            op: "storyboard.complete",
            session: "ctrl-session-1",
            args: { run: run.run },
          },
          { session: "ctrl-session-1" }
        )
      );
      expect(afterComplete.controlCode).toBe("CONFLICT");
    } finally {
      harness.dispose();
    }
  });

  it("aborts and ends runs with run.finished events", async () => {
    const bus = eventBus();
    const harness = createControl({ bus: bus.bus });
    try {
      const started = await executeControl(
        harness.control,
        {
          surface: "storyboard",
          op: "storyboard.start",
          session: "s1",
          args: {
            title: "Abort me",
            steps: [{ id: "a" }, { id: "b" }],
          },
        },
        { session: "s1" }
      );
      const runId = started.result.run;
      const aborted = await executeControl(
        harness.control,
        {
          surface: "storyboard",
          op: "storyboard.abort",
          session: "s1",
          args: { run: runId, reason: "user cancelled" },
        },
        { session: "s1" }
      );
      expect(aborted.result).toMatchObject({
        run: runId,
        rev: 2,
        status: "aborted",
      });
      expect(typeof aborted.result.finishedAt).toBe("string");
      const abortEvent = storyboardEvents(bus.events).at(-1);
      expect(abortEvent).toMatchObject({
        name: "run.finished",
        target: runId,
        payload: {
          run: runId,
          status: "aborted",
          rev: 2,
          reason: "user cancelled",
        },
      });

      const second = await executeControl(
        harness.control,
        {
          surface: "storyboard",
          op: "storyboard.start",
          session: "s1",
          args: { title: "End me", steps: [{ id: "a" }] },
        },
        { session: "s1" }
      );
      const ended = await executeControl(
        harness.control,
        {
          surface: "storyboard",
          op: "storyboard.end",
          session: "s1",
          args: { run: second.result.run },
        },
        { session: "s1" }
      );
      expect(ended.result).toMatchObject({
        run: second.result.run,
        rev: 2,
        status: "completed",
      });
      const endEvent = storyboardEvents(bus.events).at(-1);
      expect(endEvent).toMatchObject({
        name: "run.finished",
        payload: { run: second.result.run, status: "completed", rev: 2 },
      });

      const abortEnded = await captureRejection(() =>
        executeControl(
          harness.control,
          {
            surface: "storyboard",
            op: "storyboard.abort",
            session: "s1",
            args: { run: second.result.run },
          },
          { session: "s1" }
        )
      );
      expect(abortEnded.controlCode).toBe("CONFLICT");

      const empty = await executeControl(
        harness.control,
        {
          surface: "storyboard",
          op: "storyboard.start",
          session: "s1",
          args: { title: "Empty" },
        },
        { session: "s1" }
      );
      expect(empty.result).toMatchObject({
        status: "running",
        steps: [],
        completedSteps: [],
      });
      expect(empty.result.currentStep).toBeUndefined();
      expect(
        storyboardEvents(bus.events).filter(
          (event) => event.name === "step.shown"
        )
      ).toHaveLength(2);
    } finally {
      harness.dispose();
    }
  });

  it("scopes runs to their control session", async () => {
    const harness = createControl();
    try {
      const started = await executeControl(
        harness.control,
        {
          surface: "storyboard",
          op: "storyboard.start",
          session: "session-a",
          args: { title: "Scoped", steps: [{ id: "a" }] },
        },
        { session: "session-a" }
      );
      const runId = started.result.run;
      expect(started.result.controlSession).toBe("session-a");

      const fromOther = await captureRejection(() =>
        executeControl(
          harness.control,
          {
            surface: "storyboard",
            op: "storyboard.get",
            session: "session-b",
            args: { run: runId },
          },
          { session: "session-b" }
        )
      );
      expect(fromOther.controlCode).toBe("NOT_FOUND");

      const stateFromOther = await captureRejection(() =>
        queryControl(
          harness.control,
          {
            surface: "storyboard",
            query: "storyboard.state",
            session: "session-b",
            args: { run: runId },
          },
          { session: "session-b" }
        )
      );
      expect(stateFromOther.controlCode).toBe("NOT_FOUND");

      const listFromOther = await queryControl(
        harness.control,
        {
          surface: "storyboard",
          query: "storyboard.list",
          session: "session-b",
          args: {},
        },
        { session: "session-b" }
      );
      expect(listFromOther.result.runs).toEqual([]);

      const listOwn = await queryControl(
        harness.control,
        {
          surface: "storyboard",
          query: "storyboard.list",
          session: "session-a",
          args: {},
        },
        { session: "session-a" }
      );
      expect(listOwn.result.runs.map((entry: any) => entry.run)).toEqual([runId]);
    } finally {
      harness.dispose();
    }
  });

  it("validates control-backed step actions, selector/screenshot fallback, targetRef and whitelistRefs", async () => {
    const harness = createControl();
    try {
      const valid = await executeControl(harness.control, {
        surface: "storyboard",
        op: "storyboard.start",
        args: {
          targetRef: "window-1",
          whitelistRefs: ["panel-1", "panel-2"],
          steps: [
            {
              id: "step-action",
              title: "Run cost summary",
              action: {
                type: "control",
                surface: "usage",
                op: "usage.cost.summary",
                target: "project-1",
                args: { project: "ALP" },
              },
              selector: "#costs",
              screenshot: "costs.png",
              fallback: true,
              targetRef: "window-1",
            },
          ],
        },
      });
      expect(valid.ok).toBe(true);
      expect(valid.result.targetRef).toBe("window-1");
      expect(valid.result.whitelistRefs).toEqual(["panel-1", "panel-2"]);
      expect(valid.result.steps[0]).toMatchObject({
        id: "step-action",
        action: {
          type: "control",
          surface: "usage",
          op: "usage.cost.summary",
          target: "project-1",
          args: { project: "ALP" },
        },
        selector: "#costs",
        screenshot: "costs.png",
        fallback: true,
        targetRef: "window-1",
      });

      const invalidSteps: Array<Record<string, unknown>> = [
        { title: "No fallback", selector: "#x" },
        { title: "No fallback screenshot", screenshot: true },
        {
          title: "Bad action type",
          action: { type: "shell", surface: "usage", op: "usage.cost.summary" },
        },
        {
          title: "Missing surface",
          action: { type: "control", op: "usage.cost.summary" },
        },
        {
          title: "Missing op",
          action: { type: "control", surface: "usage" },
        },
        {
          title: "Bad action args",
          action: {
            type: "control",
            surface: "usage",
            op: "usage.cost.summary",
            args: ["not", "object"],
          },
        },
        { title: "Bad targetRef", targetRef: 42 },
      ];
      for (const step of invalidSteps) {
        const error = await captureRejection(() =>
          executeControl(harness.control, {
            surface: "storyboard",
            op: "storyboard.start",
            args: { steps: [step] },
          })
        );
        expect(error.controlCode).toBe("VALIDATION");
      }

      const invalidWhitelist = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "storyboard",
          op: "storyboard.start",
          args: { whitelistRefs: ["ok", 2] },
        })
      );
      expect(invalidWhitelist.controlCode).toBe("VALIDATION");

      const invalidTarget = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "storyboard",
          op: "storyboard.start",
          args: { targetRef: 12 },
        })
      );
      expect(invalidTarget.controlCode).toBe("VALIDATION");

      const patchInvalid = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "storyboard",
          op: "storyboard.patch",
          args: {
            run: valid.result.run,
            patch: { currentStep: "missing-step" },
          },
        })
      );
      expect(patchInvalid.controlCode).toBe("VALIDATION");

      const patchWhitelist = await executeControl(harness.control, {
        surface: "storyboard",
        op: "storyboard.patch",
        args: {
          run: valid.result.run,
          patch: { whitelistRefs: ["panel-3"], targetRef: "window-2" },
        },
      });
      expect(patchWhitelist.result).toMatchObject({
        whitelistRefs: ["panel-3"],
        targetRef: "window-2",
      });
    } finally {
      harness.dispose();
    }
  });

  it("InMemoryStoryboardAdapter enforces CAS with the compact current state projection", async () => {
    let tick = 0;
    const adapter = new InMemoryStoryboardAdapter(
      () => `2026-01-01T00:00:${String(tick++).padStart(2, "0")}.000Z`
    );
    const started = await adapter.start(
      { title: "CAS", steps: [{ id: "a" }, { id: "b" }] },
      { controlSession: "s1" }
    );
    const runId = started.run.run;
    expect(started.events?.map((event) => event.name)).toEqual(["step.shown"]);
    expect(started.run.rev).toBe(1);

    const updated = await adapter.patch(
      { run: runId, patch: { title: "CAS renamed" }, rev: 1 },
      { controlSession: "s1" }
    );
    expect(updated.run.rev).toBe(2);
    expect(updated.events?.[0]).toMatchObject({
      name: "step.shown",
      payload: { run: runId, rev: 2, step: "a", index: 0, patched: true },
    });

    const stale = await captureRejection(() =>
      adapter.patch(
        { run: runId, patch: { title: "Stale" }, rev: 1 },
        { controlSession: "s1" }
      )
    );
    expect(stale.controlCode).toBe("STALE_REVISION");
    expect(stale.details.rev).toBe(2);
    expect(stale.details.current).toEqual({
      run: runId,
      rev: 2,
      status: "running",
      title: "CAS renamed",
      controlSession: "s1",
      currentStep: "a",
      completedSteps: [],
      steps: started.run.steps,
      whitelistRefs: [],
      startedAt: started.run.startedAt,
      updatedAt: updated.run.updatedAt,
    });
    expect(stale.details.current).not.toHaveProperty("reason");
  });
});
