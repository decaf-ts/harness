/**
 * @module harness-audit/tests/integration/audit-projection.test
 * @summary Integration coverage for the append-only audit projection on a real
 * RAM adapter with a fake event bus: one classified entry per core channel,
 * newest-first reads, filters, counts, and the 404 mapping for unknown ids.
 */

import { afterAll, beforeAll, beforeEach, describe, expect } from "vitest";
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { AuditProjectionService } from "../../src/services/AuditProjectionService.js";
import "../../src/services/AuditProjectionService.js";
import { AuditNotFoundError } from "../../src/errors.js";

class FakeBus {
  private readonly handlers = new Map<
    string,
    Array<(payload: unknown) => unknown>
  >();

  register(
    event: string,
    _mode: string,
    handler: (payload: unknown) => unknown
  ): () => void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler);
    this.handlers.set(event, list);
    return () => {
      const current = this.handlers.get(event) ?? [];
      const index = current.indexOf(handler);
      if (index >= 0) current.splice(index, 1);
    };
  }

  async dispatch(event: string, payload: unknown): Promise<void> {
    for (const handler of [...(this.handlers.get(event) ?? [])]) {
      await handler(payload);
    }
  }
}

const ALIAS = `audit-projection-${randomUUID()}`;
const SESSION_CHANNEL = "session/event";

let adapter: RamAdapter;
let bus: FakeBus;
let audit: AuditProjectionService;

function sessionEvent(type: string, extra: Record<string, any> = {}) {
  return {
    type,
    sessionId: "session-1",
    ts: 1_000,
    payload: {},
    ...extra,
  };
}

async function findEntry(
  predicate: (entry: Record<string, any>) => boolean
): Promise<Record<string, any> | undefined> {
  return (await audit.list()).find(predicate);
}

beforeAll(async () => {
  adapter = new RamAdapter({ user: "harness" }, ALIAS);
  await adapter.initialize();
  Adapter.setCurrent(ALIAS);
  bus = new FakeBus();
  audit = Service.get<AuditProjectionService>("harness-audit-projection");
  audit.attach({ bus });
});

afterAll(() => {
  audit.detach();
  Adapter.unregister(ALIAS);
});

beforeEach(() => {
  adapter.client.clear();
});

describe("audit projection: session channel", () => {
  it("classifies lifecycle events as session entries", async () => {
    await bus.dispatch(
      SESSION_CHANNEL,
      sessionEvent("session/created", { seq: 7 })
    );
    await bus.dispatch(
      SESSION_CHANNEL,
      sessionEvent("turn/end", {
        ts: 1_100,
        payload: { status: "completed", finishReason: "stop" },
      })
    );
    await bus.dispatch(
      SESSION_CHANNEL,
      sessionEvent("tool/call", {
        ts: 1_200,
        payload: { call: { id: "call-1", name: "read_file" } },
      })
    );

    const created = await findEntry((entry) => entry.action === "session/created");
    expect(created).toMatchObject({
      category: "session",
      action: "session/created",
      summary: "Session created",
      sessionId: "session-1",
      at: 1_000,
    });
    expect(created?.details).toMatchObject({ seq: 7 });

    const turnEnd = await findEntry((entry) => entry.action === "turn/end");
    expect(turnEnd).toMatchObject({ category: "session" });
    expect(turnEnd?.summary).toContain("Turn completed");
    expect(turnEnd?.details).toMatchObject({
      status: "completed",
      finishReason: "stop",
    });

    const toolCall = await findEntry((entry) => entry.action === "tool/call");
    expect(toolCall?.summary).toBe("Tool call read_file");
    expect(toolCall?.refId).toBe("call-1");
  });

  it("classifies interaction events with their kind/status summary", async () => {
    await bus.dispatch(
      SESSION_CHANNEL,
      sessionEvent("interaction/approval", {
        payload: {
          interaction: { id: "int-1", kind: "approval", status: "pending" },
        },
      })
    );

    const entry = await findEntry(
      (candidate) => candidate.action === "interaction/approval"
    );

    expect(entry).toMatchObject({
      category: "interaction",
      action: "interaction/approval",
      summary: "approval pending",
      refId: "int-1",
      sessionId: "session-1",
    });
  });

  it("classifies permission events as permission entries", async () => {
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("permission/granted"));

    const entry = await findEntry(
      (candidate) => candidate.action === "permission/granted"
    );

    expect(entry?.category).toBe("permission");
  });
});

describe("audit projection: domain channels", () => {
  it("records workflow runs with failure severity", async () => {
    await bus.dispatch("workflow/run", {
      type: "workflow/run-end",
      status: "failed",
      runId: "run-1",
      workflowId: "wf-1",
      error: "boom",
    });

    const entry = await findEntry(
      (candidate) => candidate.action === "workflow/run-end"
    );

    expect(entry).toMatchObject({
      category: "workflow",
      action: "workflow/run-end",
      summary: "Workflow wf-1 failed",
      severity: "error",
      refId: "run-1",
    });
    expect(entry?.details).toMatchObject({
      workflowId: "wf-1",
      runId: "run-1",
      status: "failed",
      error: "Error (4 chars)",
    });
  });

  it("never exposes a raw secret-shaped workflow error in details", async () => {
    const secret = "sk-live-SECRET-abcdef123456";
    await bus.dispatch("workflow/run", {
      type: "workflow/run-end",
      status: "failed",
      runId: "run-secret",
      workflowId: "wf-secret",
      error: new Error(`provider rejected token ${secret}`),
    });
    await bus.dispatch("workflow/run", {
      type: "workflow/run-end",
      status: "failed",
      runId: "run-secret-object",
      workflowId: "wf-secret",
      error: {
        name: "ProviderError",
        code: "E_AUTH",
        message: `bad key ${secret}`,
      },
    });

    const entries = await audit.list();
    const secretEntry = entries.find((entry) => entry.refId === "run-secret");
    const objectEntry = entries.find(
      (entry) => entry.refId === "run-secret-object"
    );

    expect(secretEntry?.details?.error).toMatch(/^Error \(\d+ chars\)$/);
    expect(objectEntry?.details?.error).toMatch(
      /^ProviderError\/E_AUTH \(\d+ chars\)$/
    );

    for (const id of [secretEntry?.id, objectEntry?.id]) {
      const read = await audit.get(id as string);
      expect(JSON.stringify(read)).not.toContain(secret);
    }
    expect(JSON.stringify(entries)).not.toContain(secret);
  });

  it("records team task changes", async () => {
    await bus.dispatch("team/task/change", {
      task: {
        id: "task-1",
        status: "pending",
        subject: "Review PR",
        teamId: "team-1",
        revision: 3,
      },
    });

    const entry = await findEntry(
      (candidate) => candidate.action === "team/task/pending"
    );

    expect(entry).toMatchObject({
      category: "task",
      action: "team/task/pending",
      summary: "Team task pending: Review PR",
      refId: "task-1",
    });
    expect(entry?.details).toMatchObject({
      teamId: "team-1",
      revision: 3,
      status: "pending",
    });
  });

  it("records plugin catalog revisions", async () => {
    await bus.dispatch("plugin.catalog", {
      rev: 5,
      ids: { added: ["a", "b"], updated: ["c"], removed: [] },
    });

    const entry = await findEntry(
      (candidate) => candidate.action === "plugin.catalog.changed"
    );

    expect(entry).toMatchObject({
      category: "plugin",
      summary: "Plugin catalog revision 5",
    });
    expect(entry?.details).toMatchObject({
      rev: 5,
      added: 2,
      updated: 1,
      removed: 0,
    });
  });

  it("records workspace registry changes", async () => {
    await bus.dispatch("workspace/registry", {
      type: "added",
      workspaceId: "ws-1",
    });

    const entry = await findEntry(
      (candidate) => candidate.action === "workspace/added"
    );

    expect(entry).toMatchObject({
      category: "workspace",
      summary: "Workspace added",
      refId: "ws-1",
    });
  });

  it("records AI routing fallbacks as warnings", async () => {
    await bus.dispatch("ai/fallback", {
      from: { provider: "openai", model: "gpt" },
      to: { provider: "anthropic", model: "claude" },
      reason: "rate-limit",
      requestedRole: "coder",
      at: 5_000,
    });

    const entry = await findEntry(
      (candidate) => candidate.action === "ai/routing-fallback"
    );

    expect(entry).toMatchObject({
      category: "ai",
      summary: "Model routing fallback: openai/gpt -> anthropic/claude",
      severity: "warning",
      at: 5_000,
    });
    expect(entry?.details).toMatchObject({
      reason: "rate-limit",
      requestedRole: "coder",
    });
  });

  it("records permission preset changes", async () => {
    await bus.dispatch("permission-presets/changed", {
      preset: "strict",
      sessionId: "session-9",
      sandbox: "read-only",
      approval: "always",
    });

    const entry = await findEntry(
      (candidate) => candidate.action === "permission/preset-changed"
    );

    expect(entry).toMatchObject({
      category: "permission",
      summary: "Permission preset set to strict",
      sessionId: "session-9",
    });
    expect(entry?.details).toMatchObject({
      preset: "strict",
      sandbox: "read-only",
      approval: "always",
    });
  });

  it("records skill catalog changes", async () => {
    await bus.dispatch("skills/change", {
      revision: 9,
      providers: [{}, {}],
    });

    const entry = await findEntry(
      (candidate) => candidate.action === "skills/changed"
    );

    expect(entry).toMatchObject({
      category: "skills",
      summary: "Skill catalog revision 9",
    });
    expect(entry?.details).toMatchObject({ revision: 9, providers: 2 });
  });

  it("records system prompt changes", async () => {
    await bus.dispatch("system-prompt/change", {});

    const entry = await findEntry(
      (candidate) => candidate.action === "system-prompt/changed"
    );

    expect(entry).toMatchObject({
      category: "prompt",
      summary: "System prompt changed",
    });
  });

  it("records goal changes", async () => {
    await bus.dispatch("goal/changed", {
      operation: "created",
      ref: { id: "goal-1" },
      goal: { title: "Ship the release" },
      sessionId: "session-1",
    });

    const entry = await findEntry(
      (candidate) => candidate.action === "goal/created"
    );

    expect(entry).toMatchObject({
      category: "goal",
      action: "goal/created",
      summary: "Goal created: Ship the release",
      sessionId: "session-1",
      refId: "goal-1",
    });
  });
});

describe("audit projection: append-only reads", () => {
  it("appends a new entry per event and exposes no update/delete path", async () => {
    const first = await audit.count();
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/updated"));

    const afterOne = await audit.count();
    expect(afterOne.total).toBe(first.total + 1);

    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/updated"));
    const afterTwo = await audit.count();
    expect(afterTwo.total).toBe(first.total + 2);

    expect((audit as unknown as Record<string, unknown>).update).toBeUndefined();
    expect((audit as unknown as Record<string, unknown>).delete).toBeUndefined();
  });

  it("lists newest first", async () => {
    await bus.dispatch(
      SESSION_CHANNEL,
      sessionEvent("session/created", { ts: 1_000 })
    );
    await bus.dispatch(
      SESSION_CHANNEL,
      sessionEvent("session/updated", { ts: 3_000 })
    );

    const entries = await audit.list();

    expect(entries.map((entry) => entry.at)).toEqual([3_000, 1_000]);
  });

  it("filters by category, action, sessionId, since, until, and limit", async () => {
    await bus.dispatch(
      SESSION_CHANNEL,
      sessionEvent("session/created", { ts: 1_000, sessionId: "s-1" })
    );
    await bus.dispatch(
      SESSION_CHANNEL,
      sessionEvent("session/updated", { ts: 2_000, sessionId: "s-2" })
    );
    await bus.dispatch(
      SESSION_CHANNEL,
      sessionEvent("session/closed", { ts: 3_000, sessionId: "s-1" })
    );

    expect(
      (await audit.list({ category: "session" })).every(
        (entry) => entry.category === "session"
      )
    ).toBe(true);
    expect(await audit.list({ action: "session/updated" })).toHaveLength(1);
    expect(await audit.list({ sessionId: "s-1" })).toHaveLength(2);
    expect(await audit.list({ since: 2_000 })).toHaveLength(2);
    expect(await audit.list({ until: 1_500 })).toHaveLength(1);
    expect(await audit.list({ since: 1_500, until: 2_500 })).toHaveLength(1);
    expect(await audit.list({ limit: 2 })).toHaveLength(2);

    // Filters keep the newest-first ordering and limit applies after it.
    expect(
      (await audit.list({ category: "session" })).map((entry) => entry.at)
    ).toEqual([3_000, 2_000, 1_000]);
    expect(
      (await audit.list({ sessionId: "s-1" })).map((entry) => entry.at)
    ).toEqual([3_000, 1_000]);
    expect((await audit.list({ limit: 2 })).map((entry) => entry.at)).toEqual([
      3_000, 2_000,
    ]);
  });

  it("counts entries matching a filter and splits by category", async () => {
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/created"));
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/updated"));
    await bus.dispatch("plugin.catalog", { rev: 1, ids: {} });

    const all = await audit.count();
    expect(all.total).toBe(3);
    expect(all.byCategory).toEqual({ session: 2, plugin: 1 });

    const sessions = await audit.count({ category: "session" });
    expect(sessions.total).toBe(2);
    expect(sessions.byCategory).toEqual({ session: 2 });
  });

  it("reads one entry and maps an unknown id to AuditNotFoundError (404)", async () => {
    await bus.dispatch(SESSION_CHANNEL, sessionEvent("session/created"));
    const [entry] = await audit.list();

    expect((await audit.get(entry.id)).id).toBe(entry.id);

    const error = await audit.get("missing").catch((reason) => reason);
    expect(error).toBeInstanceOf(AuditNotFoundError);
    expect((error as AuditNotFoundError).code).toBe(404);
  });
});

describe("audit projection: change channel", () => {
  it("a change of a project is an entry with no value of a field", async () => {
    await bus.dispatch("change/recorded", {
      id: "change-1",
      at: 5_000,
      by: "person",
      subject: "project",
      subjectId: "project-1",
      action: "update",
      before: { name: "Old project value", description: "Before text" },
      after: {
        name: "New project value",
        description: "After text",
        pinned: true,
      },
    });

    const entries = await audit.list({ category: "change" });
    expect(entries).toHaveLength(1);
    const [entry] = entries;
    expect(entry).toMatchObject({
      category: "change",
      action: "project/update",
      summary: "project update",
      actor: "person",
      refId: "project-1",
      at: 5_000,
    });
    expect(entry.details.fields).toEqual(
      expect.arrayContaining(["name", "description", "pinned"])
    );
    const whole = JSON.stringify(entry);
    expect(whole).not.toContain("Old project value");
    expect(whole).not.toContain("New project value");
    expect(whole).not.toContain("Before text");
    expect(whole).not.toContain("After text");
  });
});
