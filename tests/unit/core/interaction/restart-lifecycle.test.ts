import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { ApprovalUnavailableError, InteractionCancelledError, InteractionConflictError } from "../../../../src/backend/core/interaction/errors";
import { InteractionService } from "../../../../src/backend/core/interaction/InteractionService";
import { SessionSecretService } from "../../../../src/backend/core/interaction/SessionSecretService";
import { bootInteractionUnit } from "./support";
import { afterEach, describe, expect, it } from "vitest";

const SECRET = "fake-restart-secret-value-771";

function processStartTag(pid: number): string | undefined {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    const close = stat.lastIndexOf(")");
    if (close < 0) return undefined;
    const fields = stat.slice(close + 2).trim().split(/\s+/);
    return fields[19] ? `proc:${fields[19]}` : undefined;
  } catch {
    return undefined;
  }
}

async function allFiles(folder: string): Promise<string> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const texts: string[] = [];
  for (const entry of entries) {
    if (entry.isFile()) {
      texts.push(await readFile(join(entry.parentPath, entry.name), "utf8"));
    }
  }
  return texts.join("\n");
}

describe("InteractionService restart lifecycle", () => {
  const cleanups: Array<() => Promise<void> | void> = [];
  const roots: string[] = [];

  afterEach(async () => {
    while (cleanups.length) await cleanups.pop()!();
    while (roots.length) await rm(roots.pop()!, { recursive: true, force: true });
  });

  async function boot(alias: string, root: string) {
    const context = await bootInteractionUnit("interaction-restart");
    await context.sessions.initialize({ adapter: "fs", root, alias });
    const interactions = new InteractionService();
    const secrets = new SessionSecretService();
    (secrets as any).sessions = context.sessions;
    (interactions as any).sessions = context.sessions;
    (interactions as any).secrets = secrets;
    (interactions as any).bus = context.bus;
    await interactions.initialize({ alias });
    cleanups.push(async () => {
      await interactions.dispose();
    });
    const session = await context.sessions.createSession({ title: "restart" });
    return { context, interactions, secrets, sessionId: session.sessionId };
  }

  async function newRoot(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "harness-interaction-restart-"));
    roots.push(root);
    return root;
  }

  it("settles its rows on a clean stop and keeps them in the session adapter", async () => {
    const root = await newRoot();
    const alias = `restart-clean-${randomUUID()}`;
    const { context, interactions, secrets, sessionId } = await boot(alias, root);
    const asking = interactions.askQuestions(sessionId, [
      { question: "Password?", secret: true },
    ]);
    const rejected = asking.catch((error: unknown) => error);
    let pending = await interactions.listPending(sessionId);
    for (let i = 0; i < 100 && pending.length === 0; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      pending = await interactions.listPending(sessionId);
    }
    expect(pending).toHaveLength(1);
    const id = pending[0].id;
    expect(await readdir(root)).toContain(alias);
    const stored = await allFiles(root);
    expect(stored).toContain(id);
    expect(stored).toContain('"status":"pending"');

    await interactions.dispose();
    const error = await rejected;
    expect(error).toBeInstanceOf(InteractionCancelledError);
    expect((error as InteractionCancelledError).reason).toBe("stopped");

    await interactions.initialize({ alias });
    expect(await interactions.listPending(sessionId)).toEqual([]);
    const conflict = await interactions
      .submit(id, {
        answer: { answers: [{ selected: [], custom: SECRET }] },
      })
      .then(
        () => undefined,
        (failure: unknown) => failure
      );
    expect(conflict).toBeInstanceOf(InteractionConflictError);
    expect((conflict as InteractionConflictError).code).toBe(409);
    expect(secrets.environment(sessionId)).toEqual({});
    const events = await context.sessions.history(sessionId);
    const cancelled = events.find((event) => event.type === "interaction/cancelled");
    expect(cancelled?.payload).toMatchObject({
      interaction: { status: "cancelled", reason: "server stopped" },
    });
    expect(await allFiles(root)).not.toContain(SECRET);
  });

  it("settles a row left pending by a crash at boot, with no answer and no captured secret", async () => {
    const root = await newRoot();
    const alias = `restart-crash-${randomUUID()}`;
    const { interactions, secrets, sessionId } = await boot(alias, root);
    const created = await interactions.create({
      sessionId,
      kind: "question",
      payload: { questions: [{ question: "Password?", secret: true }] },
    });
    expect(await allFiles(root)).toContain(created.id);
    const repo = (interactions as any).repo();
    const row = await repo.read(created.id);
    row.waiter = {
      pid: 999999,
      startedAt: "proc:1",
      host: hostname(),
      token: "dead-server-token",
    };
    await repo.update(row);
    (interactions as any).pending.clear();

    await interactions.initialize({ alias });
    expect(await interactions.listPending(sessionId)).toEqual([]);
    const settled = await interactions.read(created.id);
    expect(settled.status).toBe("cancelled");
    expect(settled.reason).toBe("server stopped");
    expect(settled.endReason).toBe("stopped");
    const conflict = await interactions
      .submit(created.id, {
        answer: { answers: [{ selected: [], custom: SECRET }] },
      })
      .then(
        () => undefined,
        (failure: unknown) => failure
      );
    expect(conflict).toBeInstanceOf(InteractionConflictError);
    expect((conflict as InteractionConflictError).code).toBe(409);
    expect(secrets.environment(sessionId)).toEqual({});
    expect(await allFiles(root)).not.toContain(SECRET);
  });

  it("never settles a row whose waiter is alive in another live process and refuses a waiterless submit", async () => {
    const root = await newRoot();
    const alias = `restart-live-${randomUUID()}`;
    const { interactions, secrets, sessionId } = await boot(alias, root);
    const child = spawn(
      process.execPath,
      ["-e", "setInterval(() => {}, 1000)"],
      { stdio: "ignore" }
    );
    cleanups.push(() => {
      if (child.exitCode === null) child.kill("SIGKILL");
    });
    const created = await interactions.create({
      sessionId,
      kind: "question",
      payload: { questions: [{ question: "Password?", secret: true }] },
    });
    const repo = (interactions as any).repo();
    const row = await repo.read(created.id);
    const startedAt = processStartTag(child.pid!);
    row.waiter = {
      pid: child.pid!,
      ...(startedAt ? { startedAt } : {}),
      host: hostname(),
      token: "other-live-server-token",
    };
    await repo.update(row);
    (interactions as any).pending.clear();

    await interactions.initialize({ alias });
    const stillPending = await interactions.listPending(sessionId);
    expect(stillPending.map((entry) => entry.id)).toEqual([created.id]);

    const conflict = await interactions
      .submit(created.id, {
        answer: { answers: [{ selected: [], custom: SECRET }] },
      })
      .then(
        () => undefined,
        (failure: unknown) => failure
      );
    expect(conflict).toBeInstanceOf(InteractionConflictError);
    expect((conflict as InteractionConflictError).code).toBe(409);
    expect((conflict as Error).message).toContain("no live waiter");
    expect(secrets.environment(sessionId)).toEqual({});
    expect(await allFiles(root)).not.toContain(SECRET);
    expect((await interactions.read(created.id)).status).toBe("pending");
  });

  it("settles approval rows the same way and refuses a waiterless approval", async () => {
    const root = await newRoot();
    const alias = `restart-approval-${randomUUID()}`;
    const { interactions, sessionId } = await boot(alias, root);
    const requesting = interactions.requestApproval({
      sessionId,
      toolName: "shell",
      arguments: { argv: ["ls"] },
    });
    const rejected = requesting.catch((error: unknown) => error);
    let pending = await interactions.listPending(sessionId);
    for (let i = 0; i < 100 && pending.length === 0; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      pending = await interactions.listPending(sessionId);
    }
    expect(pending).toHaveLength(1);
    const id = pending[0].id;
    await interactions.dispose();
    const error = await rejected;
    expect(error).toBeInstanceOf(ApprovalUnavailableError);

    await interactions.initialize({ alias });
    expect(await interactions.listPending(sessionId)).toEqual([]);
    expect((await interactions.read(id)).reason).toBe("server stopped");
    const conflict = await interactions
      .submit(id, { answer: { approved: true } })
      .then(
        () => undefined,
        (failure: unknown) => failure
      );
    expect(conflict).toBeInstanceOf(InteractionConflictError);
    expect((conflict as InteractionConflictError).code).toBe(409);

    const orphan = await interactions.create({
      sessionId,
      kind: "approval",
      payload: { toolName: "shell" },
    });
    const repo = (interactions as any).repo();
    const row = await repo.read(orphan.id);
    row.waiter = {
      pid: 999999,
      startedAt: "proc:1",
      host: hostname(),
      token: "dead-token",
    };
    await repo.update(row);
    (interactions as any).pending.clear();
    await interactions.initialize({ alias });
    expect(await interactions.listPending(sessionId)).toEqual([]);
    expect((await interactions.read(orphan.id)).status).toBe("cancelled");
  });
});
