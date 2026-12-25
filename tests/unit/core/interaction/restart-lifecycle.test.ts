import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApprovalUnavailableError, InteractionCancelledError, InteractionConflictError, QuestionUnavailableError } from "../../../../src/backend/core/interaction/errors";
import { InteractionService } from "../../../../src/backend/core/interaction/InteractionService";
import { SessionSecretService } from "../../../../src/backend/core/interaction/SessionSecretService";
import { endedBeforeReboot, newLockOwner, type LockOwner } from "../../../../src/backend/core/persistence/lockOwner";
import { waitFor } from "../tools/support";
import { bootInteractionUnit } from "./support";
import { afterEach, describe, expect, it, vi } from "vitest";

const SECRET = "fake-restart-secret-value-771";

/** Lock identity of another process of this machine, read as a server reads its own. */
async function ownerOf(pid: number, token: string): Promise<LockOwner> {
  const stat = await readFile(`/proc/${pid}/stat`, "utf8");
  const startedAt = stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19];
  return { ...(await newLockOwner()), pid, startedAt, token };
}

async function allFiles(folder: string): Promise<string> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const texts: string[] = [];
  for (const entry of entries) {
    if (entry.isFile()) {
      // A lock file may go away between the two reads.
      texts.push(await readFile(join(entry.parentPath, entry.name), "utf8").catch(() => ""));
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
    interactions.attachSurface();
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
    row.waiter = { ...row.waiter, pid: 999999, startedAt: "1", token: "dead-server-token" };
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
    row.waiter = await ownerOf(child.pid!, "other-live-server-token");
    // Its own limit passed: still the live server ends it, never this one.
    row.expiresAt = Date.now() - 1;
    await repo.update(row);
    (interactions as any).pending.clear();

    await interactions.initialize({ alias });
    // This server cannot answer it, so it does not offer it; the row stays.
    expect(await interactions.listPending(sessionId)).toEqual([]);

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
    row.waiter = { ...row.waiter, pid: 999999, startedAt: "1", token: "dead-token" };
    await repo.update(row);
    (interactions as any).pending.clear();
    await interactions.initialize({ alias });
    expect(await interactions.listPending(sessionId)).toEqual([]);
    expect((await interactions.read(orphan.id)).status).toBe("cancelled");
  });

  describe("rows this server does not wait for", () => {
    type Edit = (row: any) => void | Promise<void>;

    /** A row as another server wrote it on disk while this one runs. */
    async function foreignRow(edit: Edit, secret = false) {
      const root = await newRoot();
      const alias = `restart-foreign-${randomUUID()}`;
      const booted = await boot(alias, root);
      const { interactions, sessionId } = booted;
      const { id } = await interactions.create({
        sessionId,
        kind: "question",
        payload: { questions: [{ question: "Old?", ...(secret ? { secret } : {}) }] },
      });
      const file = join(root, alias, "harness_interactions", `${id}.json`);
      const stored = JSON.parse(await readFile(file, "utf8"));
      await edit(stored.record);
      await writeFile(file, JSON.stringify(stored));
      (interactions as any).pending.clear();
      return { ...booted, id, root };
    }

    const cases: Array<[string, Edit]> = [
      ["has no waiter record", (row) => void delete row.waiter],
      [
        "has the waiter record of the previous version",
        (row) =>
          void (row.waiter = { pid: 999999, startedAt: "proc:1", host: row.waiter.host, token: "old" }),
      ],
      [
        "comes from another host name",
        (row) => void (row.waiter = { ...row.waiter, host: "recreated-container", token: "x" }),
      ],
      [
        "comes from a container with this host name and process id",
        (row) => void (row.waiter = { ...row.waiter, pidNamespace: "pid:[1]", token: "x" }),
      ],
    ];

    it.each(cases)(
      "a row that %s is kept, not offered, takes no answer and hides no new question",
      async (_name, edit) => {
        const { interactions, secrets, sessionId, id, root } = await foreignRow(edit, true);
        expect(await interactions.listPending(sessionId)).toEqual([]);

        const asking = interactions.askQuestions(sessionId, [{ question: "New?" }]);
        const [listed, ...others] = await waitFor(
          () => interactions.listPending(sessionId),
          (rows) => rows.length > 0
        );
        expect(others).toEqual([]);
        expect(listed.payload.questions?.[0].question).toBe("New?");
        await interactions.submit(listed.id, {
          answer: { answers: [{ selected: [], custom: "yes" }] },
        });
        expect((await asking).answers[0].custom).toBe("yes");

        await expect(
          interactions.submit(id, {
            answer: { answers: [{ selected: [], custom: SECRET }] },
          })
        ).rejects.toMatchObject({ code: 409 });
        await expect(interactions.cancel(id)).rejects.toMatchObject({ code: 409 });
        expect(secrets.environment(sessionId)).toEqual({});
        expect((await interactions.read(id)).status).toBe("pending");
        expect(await allFiles(root)).not.toContain(SECRET);
      }
    );

    it.each(cases)("a row that %s is settled by the list once its limit passed", async (_name, edit) => {
      const { context, interactions, sessionId, id } = await foreignRow(async (row) => {
        await edit(row);
        row.expiresAt = Date.now() - 1;
      });
      const lists = await Promise.all([1, 2, 3].map(() => interactions.listPending(sessionId)));
      expect(lists).toEqual([[], [], []]);
      expect(await interactions.read(id)).toMatchObject({
        status: "cancelled",
        endReason: "timed_out",
      });
      const ends = (await context.sessions.history(sessionId)).filter(
        (event) => event.type === "interaction/cancelled"
      );
      expect(ends).toHaveLength(1);
    });

    it("settles a dead waiter when listed, also when its process id is in use again", async () => {
      const { interactions, sessionId, id } = await foreignRow((row) => {
        // The runner's parent is alive, but started at another time.
        row.waiter = { ...row.waiter, pid: process.ppid, startedAt: "1", token: "reused" };
      });
      expect(await interactions.listPending(sessionId)).toEqual([]);
      expect(await interactions.read(id)).toMatchObject({
        status: "cancelled",
        endReason: "stopped",
      });
    });

    it("settles a row of an earlier boot where the lock rules prove it", async () => {
      let owner!: LockOwner;
      const { interactions, sessionId, id, root } = await foreignRow((row) => {
        owner = row.waiter = { ...row.waiter, bootId: "an-earlier-boot", token: "rebooted" };
      });
      const proven = await endedBeforeReboot(owner, root);
      expect(await interactions.listPending(sessionId)).toEqual([]);
      expect((await interactions.read(id)).status).toBe(proven ? "cancelled" : "pending");
    });

    it("reads only names and open rows from disk when it lists", async () => {
      const root = await newRoot();
      const alias = `restart-cost-${randomUUID()}`;
      const { interactions, sessionId } = await boot(alias, root);
      const { id } = await interactions.create({
        sessionId,
        kind: "question",
        payload: { questions: [{ question: "Template?" }] },
      });
      await interactions.cancel(id);
      const folder = join(root, alias, "harness_interactions");
      const template = await readFile(join(folder, `${id}.json`), "utf8");
      await Promise.all(
        Array.from({ length: 1000 }, () => randomUUID()).map((copy) =>
          writeFile(join(folder, `${copy}.json`), template.replaceAll(id, copy))
        )
      );
      const store = (interactions as any).adapter;
      const apply = vi.spyOn(store, "applyRecord");
      await interactions.listPending(sessionId);
      expect(apply).toHaveBeenCalledTimes(1000);
      apply.mockClear();
      const started = performance.now();
      for (let i = 0; i < 20; i += 1) await interactions.listPending(sessionId);
      const each = (performance.now() - started) / 20;
      process.stderr.write(`listPending with 1000 settled rows: ${each.toFixed(2)} ms\n`);
      expect(apply).not.toHaveBeenCalled();
      expect(each).toBeLessThan(150);
    });
  });

  it("drops a secret captured while the question was aborted", async () => {
    const { interactions, secrets, sessionId } = await boot(`restart-abort-${randomUUID()}`, await newRoot());
    const capture = secrets.capture.bind(secrets);
    secrets.capture = async (...args: Parameters<typeof capture>) => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      return capture(...args);
    };
    const controller = new AbortController();
    const asking = interactions
      .askQuestions(sessionId, [{ question: "Password?", secret: true }], { signal: controller.signal })
      .catch((error: unknown) => error);
    const [row] = await waitFor(
      () => interactions.listPending(sessionId),
      (rows) => rows.length === 1
    );
    const answering = interactions
      .submit(row.id, { answer: { answers: [{ selected: [], custom: SECRET }] } })
      .catch((error: unknown) => error);
    await new Promise((resolve) => setTimeout(resolve, 50));
    controller.abort();
    expect(await answering).toBeInstanceOf(InteractionConflictError);
    expect(await asking).toMatchObject({ reason: "aborted" });
    expect(secrets.environment(sessionId)).toEqual({});
    expect((await interactions.read(row.id)).status).toBe("cancelled");
  });

  it("refuses a question at once while no surface can answer, and again after the last one left", async () => {
    const { interactions, sessionId } = await boot(`restart-surface-${randomUUID()}`, await newRoot());
    (interactions as any).surfaces = 0;
    const ask = () => interactions.askQuestions(sessionId, [{ question: "Anyone?" }]);
    await expect(ask()).rejects.toBeInstanceOf(QuestionUnavailableError);
    const detach = interactions.attachSurface();
    detach();
    detach();
    await expect(ask()).rejects.toBeInstanceOf(QuestionUnavailableError);
    expect((interactions as any).surfaces).toBe(0);
  });

  it("stop wakes the waiters and takes no new question until the next start", async () => {
    const alias = `restart-stop-${randomUUID()}`;
    const { interactions, sessionId } = await boot(alias, await newRoot());
    const ask = () =>
      interactions.askQuestions(sessionId, [{ question: "Open?" }]).catch((error: unknown) => error);
    const open = ask();
    await waitFor(
      () => interactions.listPending(sessionId),
      (rows) => rows.length === 1
    );
    await interactions.stop();
    expect(await open).toMatchObject({ reason: "stopped" });
    expect(await ask()).toMatchObject({ reason: "stopped" });
    expect(await interactions.listPending(sessionId)).toEqual([]);
  });
});
