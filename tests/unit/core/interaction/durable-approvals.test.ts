import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { InteractionService } from "../../../../src/backend/core/interaction/InteractionService";
import { bootInteractionUnit, type InteractionUnitContext } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("InteractionService durable approvals (filesystem reload)", () => {
  let root = "";
  let alias = "";
  let interactions: InteractionService;
  let context: InteractionUnitContext;

  beforeEach(async () => {
    context = await bootInteractionUnit("interaction-durable");
    root = await mkdtemp(join(tmpdir(), "harness-interaction-durable-"));
    alias = `harness-interaction-durable-${randomUUID()}`;
    interactions = new InteractionService();
    await interactions.initialize({ adapter: "fs", root, alias });
  });

  afterEach(async () => {
    await interactions.dispose();
    await rm(root, { recursive: true, force: true });
  });

  it("reloads a rejected approval decision after dispose + initialize", async () => {
    const sessionId = `session-${randomUUID()}`;
    await context.sessions.createSession({ sessionId });
    const created = await interactions.create({
      sessionId,
      kind: "approval",
      payload: {
        toolName: "shell",
        arguments: { command: "rm -rf /" },
        reason: "destructive command",
      },
      reason: "destructive command",
    });

    const submitted = await interactions.submit(created.id, {
      answer: { approved: false },
      reason: "rejected by policy",
    });
    expect(submitted.status).toBe("rejected");
    expect(submitted.answer).toEqual({ approved: false });
    expect(submitted.reason).toBe("rejected by policy");

    await interactions.dispose();
    await interactions.initialize({ adapter: "fs", root, alias });

    const reloaded = await interactions.read(created.id);
    expect(reloaded.id).toBe(created.id);
    expect(reloaded.kind).toBe("approval");
    expect(reloaded.status).toBe("rejected");
    expect(reloaded.answer).toEqual({ approved: false });
    expect(reloaded.reason).toBe("rejected by policy");
    expect(reloaded.payload.toolName).toBe("shell");
    expect(await interactions.listPending()).toEqual([]);
  });

  it("reloads an approved decision and leaves nothing pending", async () => {
    const sessionId = `session-${randomUUID()}`;
    await context.sessions.createSession({ sessionId });
    const created = await interactions.create({
      sessionId,
      kind: "approval",
      payload: { toolName: "fs_write", arguments: { path: "notes.md" } },
    });

    const submitted = await interactions.submit(created.id, {
      answer: { approved: true },
    });
    expect(submitted.status).toBe("approved");
    expect(submitted.answer).toEqual({ approved: true });
    expect(await interactions.listPending(sessionId)).toEqual([]);

    await interactions.dispose();
    await interactions.initialize({ adapter: "fs", root, alias });

    const reloaded = await interactions.read(created.id);
    expect(reloaded.status).toBe("approved");
    expect(reloaded.answer).toEqual({ approved: true });
    expect(await interactions.listPending()).toEqual([]);
  });
});
