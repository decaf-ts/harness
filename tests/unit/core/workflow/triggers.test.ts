import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  matches,
  triggerOf,
  type WorkflowEvent,
  type WorkflowTrigger,
} from "../../../../src/backend/core/workflow/triggers";
import type { WorkflowDocument } from "../../../../src/backend/core/workflow/types";
import { validateWorkflowDocument } from "../../../../src/backend/core/workflow/validation";

function event(
  kind: WorkflowEvent["kind"],
  data: Record<string, unknown> = {},
  extra: Partial<WorkflowEvent> = {}
): WorkflowEvent {
  return { id: `${kind}-1`, kind, text: `${kind} happened`, data, ...extra };
}

describe("triggerOf", () => {
  it("reads a document of before as manual", () => {
    const document: WorkflowDocument = {
      nodes: [{ id: "trigger", kind: "trigger" }],
      edges: [],
      entry: "trigger",
    };
    expect(triggerOf(document)).toEqual({ kind: "manual" });
  });

  it("reads the trigger of the first block", () => {
    const trigger: WorkflowTrigger = {
      kind: "task",
      event: "moved",
      columnId: "col-1",
    };
    const document: WorkflowDocument = {
      nodes: [
        { id: "trigger", kind: "trigger", trigger },
        { id: "notify", kind: "notify", message: "x" },
      ],
      edges: [{ from: "trigger", to: "notify" }],
      entry: "trigger",
    };
    expect(triggerOf(document)).toEqual(trigger);
  });

  it("reads an unknown kind as manual", () => {
    const document = {
      nodes: [
        {
          id: "trigger",
          kind: "trigger",
          trigger: { kind: "magic" },
        },
      ],
      edges: [],
    } as unknown as WorkflowDocument;
    expect(triggerOf(document)).toEqual({ kind: "manual" });
  });
});

describe("matches", () => {
  it("matches only when the kinds are equal, and manual never", () => {
    expect(matches({ kind: "manual" }, event("task", { event: "created" }))).toBe(false);
    expect(matches({ kind: "task", event: "created" }, event("ticket", { event: "created" }))).toBe(false);
    expect(matches({ kind: "schedule", timing: { kind: "at", at: 1 } }, event("schedule"))).toBe(true);
    expect(matches({ kind: "schedule", timing: { kind: "at", at: 1 } }, event("task", { event: "created" }))).toBe(false);
  });

  it("table of the task trigger fields", () => {
    const trigger: WorkflowTrigger = {
      kind: "task",
      event: "moved",
      columnId: "col-1",
      source: "jira",
      label: "urgent",
    };
    const base = {
      event: "moved",
      columnId: "col-1",
      source: "jira",
      labels: ["urgent", "other"],
    };
    const rows: Array<{
      name: string;
      data: Record<string, unknown>;
      projectId?: string;
      eventProjectId?: string;
      expected: boolean;
    }> = [
      { name: "all match", data: base, expected: true },
      { name: "other event", data: { ...base, event: "created" }, expected: false },
      { name: "other column", data: { ...base, columnId: "col-2" }, expected: false },
      { name: "no column", data: { ...base, columnId: undefined }, expected: false },
      { name: "other source", data: { ...base, source: "github" }, expected: false },
      { name: "label not in list", data: { ...base, labels: ["other"] }, expected: false },
      { name: "labels not a list", data: { ...base, labels: "urgent" }, expected: false },
      { name: "same project", data: base, projectId: "p1", eventProjectId: "p1", expected: true },
      { name: "other project", data: base, projectId: "p1", eventProjectId: "p2", expected: false },
      { name: "no project on event", data: base, projectId: "p1", expected: false },
      { name: "workflow with no project hears every project", data: base, eventProjectId: "p2", expected: true },
    ];
    for (const row of rows) {
      const what = event("task", row.data, {
        ...(row.eventProjectId ? { projectId: row.eventProjectId } : {}),
      });
      expect(matches(trigger, what, row.projectId), row.name).toBe(row.expected);
    }
  });

  it("task trigger with no optional field matches on its event alone", () => {
    const trigger: WorkflowTrigger = { kind: "task", event: "created" };
    expect(matches(trigger, event("task", { event: "created", columnId: "c" }))).toBe(true);
    expect(matches(trigger, event("task", { event: "approved" }))).toBe(false);
  });

  it("table of the ticket trigger fields", () => {
    const trigger: WorkflowTrigger = {
      kind: "ticket",
      source: "jira",
      event: "moved",
      status: "In Progress",
    };
    const base = { source: "jira", event: "moved", status: "in progress" };
    expect(matches(trigger, event("ticket", base, { projectId: "p1" }), "p1")).toBe(true);
    expect(matches(trigger, event("ticket", base, { projectId: "p2" }), "p1")).toBe(false);
    expect(matches(trigger, event("ticket", base))).toBe(true);
    expect(matches(trigger, event("ticket", { ...base, source: "github" }))).toBe(false);
    expect(matches(trigger, event("ticket", { ...base, event: "new" }))).toBe(false);
    expect(matches(trigger, event("ticket", { ...base, status: "Done" }))).toBe(false);
    expect(matches(trigger, event("ticket", { ...base, status: undefined }))).toBe(false);
    const anyStatus: WorkflowTrigger = { kind: "ticket", source: "jira", event: "new" };
    expect(matches(anyStatus, event("ticket", { source: "jira", event: "new" }))).toBe(true);
  });

  it("table of the github trigger fields", () => {
    const trigger: WorkflowTrigger = {
      kind: "github",
      event: "pull_request",
      action: "opened",
      repository: "acme/Harness",
      branch: "main",
    };
    const base = {
      event: "pull_request",
      action: "opened",
      repository: "ACME/harness",
      branch: "main",
    };
    expect(matches(trigger, event("github", base, { projectId: "other" }), "p1")).toBe(true);
    expect(matches(trigger, event("github", { ...base, event: "push" }))).toBe(false);
    expect(matches(trigger, event("github", { ...base, action: "closed" }))).toBe(false);
    expect(matches(trigger, event("github", { ...base, repository: "acme/other" }))).toBe(false);
    expect(matches(trigger, event("github", { ...base, branch: "dev" }))).toBe(false);
    const any: WorkflowTrigger = { kind: "github", event: "push" };
    expect(matches(any, event("github", { event: "push", branch: "x" }))).toBe(true);
  });
});

describe("trigger validation", () => {
  function codes(trigger: unknown, kind: "trigger" | "notify" = "trigger"): string[] {
    const document: WorkflowDocument = {
      nodes: [
        { id: "trigger", kind: "trigger", ...(kind === "trigger" ? { trigger } : {}) } as never,
        { id: "notify", kind: "notify", message: "x", ...(kind === "notify" ? { trigger } : {}) } as never,
      ],
      edges: [{ from: "trigger", to: "notify" }],
      entry: "trigger",
    };
    return validateWorkflowDocument(document).issues.map((issue) => issue.code);
  }

  it("refuses a trigger on another kind of block", () => {
    const result = validateWorkflowDocument({
      nodes: [
        { id: "trigger", kind: "trigger" },
        {
          id: "notify",
          kind: "notify",
          message: "x",
          trigger: { kind: "manual" },
        },
      ],
      edges: [{ from: "trigger", to: "notify" }],
      entry: "trigger",
    });
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "trigger.place", nodeId: "notify" })
    );
  });

  it("refuses an unknown kind, a missing field and a long text", () => {
    expect(codes({ kind: "magic" })).toContain("trigger.fields");
    expect(codes({ kind: "schedule" })).toContain("trigger.fields");
    expect(codes({ kind: "task", event: "teleported" })).toContain("trigger.fields");
    expect(codes({ kind: "task", event: "created", columnId: "x".repeat(201) })).toContain(
      "trigger.fields"
    );
    expect(codes({ kind: "ticket", event: "new" })).toContain("trigger.fields");
    expect(codes({ kind: "ticket", source: "jira", event: "closed" })).toContain("trigger.fields");
    expect(codes({ kind: "github" })).toContain("trigger.fields");
    expect(codes({ kind: "github", event: "push", branch: "b".repeat(201) })).toContain(
      "trigger.fields"
    );
  });

  it("accepts every valid kind", () => {
    for (const trigger of [
      { kind: "manual" },
      { kind: "schedule", timing: { kind: "at", at: 10 } },
      { kind: "task", event: "approved", source: "local", label: "urgent" },
      { kind: "ticket", source: "jira", event: "moved", status: "In Progress" },
      { kind: "github", event: "push", action: "created", repository: "a/b", branch: "main" },
    ]) {
      expect(codes(trigger), JSON.stringify(trigger)).not.toContain("trigger.fields");
    }
  });
});
