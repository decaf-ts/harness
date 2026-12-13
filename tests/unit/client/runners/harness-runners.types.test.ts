import "reflect-metadata";
import {
  mergeRunnerView,
  type HarnessRunnerCatalogView,
  type HarnessRunnerView,
} from "../../../../src/client/app/services/harness-runners.types";

function view(
  id: string,
  assigned = false,
  assignedAt: string | null = null,
): HarnessRunnerView {
  return {
    id,
    label: `Runner ${id}`,
    description: null,
    capabilities: [],
    order: null,
    pluginId: null,
    plugin: {
      installed: true,
      id: null,
      name: null,
      enabled: true,
      error: null,
    },
    health: { state: "healthy", reasons: [] },
    auth: {
      state: "authenticated",
      required: [],
      present: [],
      missing: [],
    },
    registration: { registered: false, registeredAt: null },
    assignment: { assigned, assignedAt },
  };
}

function catalog(
  runners: HarnessRunnerView[],
  assignedRunnerId: string | null = null,
): HarnessRunnerCatalogView {
  return { catalogRevision: 1, assignedRunnerId, runners };
}

describe("mergeRunnerView", () => {
  it("replaces the matching runner with the server-returned view", () => {
    const before = catalog([view("a"), view("b")]);
    const updated: HarnessRunnerView = {
      ...view("a"),
      registration: { registered: true, registeredAt: "2026-01-02T03:04:05Z" },
    };

    const merged = mergeRunnerView(before, updated);

    expect(merged.runners[0]).toBe(updated);
    expect(merged.runners[1]).toBe(before.runners[1]);
    expect(merged.catalogRevision).toBe(1);
    expect(merged.assignedRunnerId).toBeNull();
  });

  it("clears the previous runner when the new view is assigned", () => {
    const before = catalog(
      [view("a"), view("b", true, "2026-01-01T00:00:00Z")],
      "b",
    );

    const merged = mergeRunnerView(
      before,
      view("a", true, "2026-01-02T00:00:00Z"),
    );

    expect(merged.assignedRunnerId).toBe("a");
    expect(merged.runners[0].assignment).toEqual({
      assigned: true,
      assignedAt: "2026-01-02T00:00:00Z",
    });
    expect(merged.runners[1].assignment).toEqual({
      assigned: false,
      assignedAt: null,
    });
    expect(merged.runners[1].id).toBe("b");
  });

  it("clears assignedRunnerId only when unassigning the assigned runner", () => {
    const before = catalog([view("a", true), view("b")], "a");

    const merged = mergeRunnerView(before, view("a", false));

    expect(merged.assignedRunnerId).toBeNull();
    expect(merged.runners[0].assignment.assigned).toBe(false);
    expect(merged.runners[1]).toBe(before.runners[1]);
  });

  it("keeps assignedRunnerId when unassigning a runner that was not assigned", () => {
    const before = catalog([view("a", true), view("b")], "a");

    const merged = mergeRunnerView(before, view("b", false));

    expect(merged.assignedRunnerId).toBe("a");
    expect(merged.runners[0]).toBe(before.runners[0]);
    expect(merged.runners[1].assignment.assigned).toBe(false);
  });

  it("does not mutate the input snapshot or its runners", () => {
    const before = catalog([view("a"), view("b", true)], "b");
    const snapshot = JSON.parse(JSON.stringify(before));

    mergeRunnerView(before, view("a", true));

    expect(before).toEqual(snapshot);
  });

  it("assigns a runner when no runner was previously assigned", () => {
    const before = catalog([view("a"), view("b")]);

    const merged = mergeRunnerView(before, view("b", true));

    expect(merged.assignedRunnerId).toBe("b");
    expect(merged.runners[1].assignment.assigned).toBe(true);
    expect(merged.runners[0].assignment.assigned).toBe(false);
  });
});
