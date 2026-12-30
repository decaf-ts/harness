import "reflect-metadata";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { Model } from "@decaf-ts/decorator-validation";
import { ConflictError } from "@decaf-ts/db-decorators";
import { Repository } from "@decaf-ts/core";
import { FilesystemAdapter } from "@decaf-ts/core/fs";
import { describe, it, vi } from "vitest";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { WorkflowRun } from "../../../../src/backend/core/workflow/models";
import { updateIfVersion } from "../../../../src/backend/core/workflow/resume-cas";
import { SessionEvent } from "../../../../src/shared/session/models";

/**
 * One harness server for the persistence lock tests, running in its own OS
 * process (spawned by `persistence-lock.test.ts` with its own Vitest config).
 * Commands arrive as files in `WORKER_COMMANDS_DIR` (`<id>.req.json`) and each
 * answer is written beside it (`<id>.res.json`), because a spawned Vitest
 * process does not forward stdin to the test. The parent can SIGKILL the
 * process mid-operation and keep the lock files it leaves behind. Commands run
 * one after the other.
 */
vi.setConfig({ testTimeout: 200000, hookTimeout: 200000 });

const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

describe("persistence lock worker", () => {
  it("serves commands from the spawning test", async () => {
    const root = process.env.PERSISTENCE_ROOT;
    const alias = process.env.PERSISTENCE_ALIAS;
    const commandsDir = process.env.WORKER_COMMANDS_DIR;
    const workerId = process.env.WORKER_ID;
    if (!root || !alias || !commandsDir || !workerId) {
      throw new Error(
        "persistence lock worker needs PERSISTENCE_ROOT, PERSISTENCE_ALIAS, WORKER_COMMANDS_DIR and WORKER_ID"
      );
    }
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "fs", root, alias });
    const adapter = (
      sessions as unknown as {
        adapter: {
          lock: {
            acquire(name: string): Promise<void>;
            release(name: string): void;
          };
          initialize(): Promise<void>;
          shutdown(): Promise<void>;
          getStoragePath(): string;
          recordPath(table: string, id: string): string;
        };
      }
    ).adapter;
    // What a server of the previous version holds: the lock of the library.
    const { lock: libraryLock } = new FilesystemAdapter(
      { user: "harness", lockDir: join(adapter.getStoragePath(), "locks") },
      `library-${workerId}`
    ) as unknown as typeof adapter;

    const respond = async (id: string, value: unknown): Promise<void> => {
      const temp = join(commandsDir, `.${id}-${randomUUID()}.tmp`);
      await writeFile(temp, JSON.stringify(value), "utf8");
      await rename(temp, join(commandsDir, `${id}.res.json`));
    };

    await mkdir(commandsDir, { recursive: true });
    await writeFile(join(commandsDir, `${workerId}.ready`), "ready");
    const processed = new Set<string>();
    for (;;) {
      const names = (await readdir(commandsDir).catch(() => [] as string[]))
        .filter(
          (name) =>
            name.startsWith(`${workerId}-`) && name.endsWith(".req.json")
        )
        .sort();
      for (const name of names) {
        if (processed.has(name)) continue;
        processed.add(name);
        const id = name.slice(0, -".req.json".length);
        const command = JSON.parse(
          await readFile(join(commandsDir, name), "utf8")
        ) as Record<string, any>;
        try {
          switch (command.cmd) {
            case "createSession": {
              const session = await sessions.createSession({
                title: command.title ?? "worker",
              });
              await respond(id, { ok: true, sessionId: session.sessionId });
              break;
            }
            case "append": {
              const event = await sessions.append(
                command.sessionId,
                "user/message",
                { n: command.n }
              );
              await respond(id, { ok: true, seq: event.seq, id: event.id });
              break;
            }
            case "history": {
              const events = await sessions.history(command.sessionId);
              await respond(id, {
                ok: true,
                events: events.map((event) => event.payload?.n),
              });
              break;
            }
            case "holdLock": {
              const table = command.table ?? Model.tableName(SessionEvent);
              await adapter.lock.acquire(table);
              await respond(id, { ok: true, held: table });
              break;
            }
            case "releaseLock": {
              adapter.lock.release(command.table);
              await respond(id, { ok: true });
              break;
            }
            case "holdLibraryLock": {
              await libraryLock.acquire(command.table);
              await respond(id, { ok: true });
              break;
            }
            case "releaseLibraryLock": {
              libraryLock.release(command.table);
              await respond(id, { ok: true });
              break;
            }
            case "initializeAgain": {
              await adapter.initialize();
              await respond(id, { ok: true });
              break;
            }
            case "shutdownAdapter": {
              await adapter.shutdown();
              await respond(id, { ok: true });
              break;
            }
            // Takes every table once and reports the ones another holder was in.
            case "enterTables": {
              const overlaps: string[] = [];
              await Promise.all(
                (command.tables as string[]).map(async (table) => {
                  await adapter.lock.acquire(table);
                  const inside = join(root, `inside-${table}`);
                  try {
                    await writeFile(inside, workerId, { flag: "wx" });
                    await delay(15);
                    await rm(inside);
                  } catch {
                    overlaps.push(table);
                  } finally {
                    adapter.lock.release(table);
                  }
                })
              );
              await respond(id, { ok: true, overlaps });
              break;
            }
            // Leaves no free block on the disk of the data root.
            case "fillDisk": {
              const full = await writeFile(
                join(root, "filler"),
                Buffer.alloc(command.bytes)
              ).then(
                () => undefined,
                (error: NodeJS.ErrnoException) => error.code
              );
              await respond(id, { ok: true, full });
              break;
            }
            case "deleteRun": {
              await Repository.forModel(WorkflowRun, alias).delete(
                command.runId
              );
              const file = adapter.recordPath(
                Model.tableName(WorkflowRun),
                command.runId
              );
              await respond(id, {
                ok: true,
                left: await readFile(file).then(
                  () => true,
                  () => false
                ),
              });
              break;
            }
            case "createRun": {
              const run = await Repository.forModel(WorkflowRun, alias).create(
                new WorkflowRun({
                  id: command.runId,
                  workflowId: "workflow",
                  workflowRevision: 0,
                  status: "running",
                  input: "go",
                  document: { nodes: [], edges: [], entry: "" },
                  state: { variables: {}, results: {}, takenEdges: [] },
                  totalCost: 0,
                  totalTokens: 0,
                  currency: "USD",
                  startedAt: 1,
                  updatedAt: 1,
                } as any)
              );
              await respond(id, { ok: true, runId: run.id });
              break;
            }
            // Adds one token at a time to the run on disk, by compare and swap.
            case "addTokens": {
              const repo = Repository.forModel(WorkflowRun, alias);
              const file = adapter.recordPath(
                Model.tableName(WorkflowRun),
                command.runId
              );
              const tokensColumn = Model.columnName(WorkflowRun, "totalTokens");
              const onDisk = async () =>
                JSON.parse(await readFile(file, "utf8")).record;
              const run = await repo.read(command.runId);
              let won = 0;
              while (won < command.count) {
                const record = await onDisk();
                const version = record.version ?? 0;
                try {
                  await updateIfVersion(
                    { repo } as any,
                    new WorkflowRun({
                      ...(run as any),
                      totalTokens: record[tokensColumn] + 1,
                      version: version + 1,
                    }),
                    version
                  );
                  won += 1;
                } catch (error: unknown) {
                  if (!(error instanceof ConflictError)) throw error;
                }
              }
              const tokens = (await onDisk())[tokensColumn];
              await respond(id, { ok: true, won, tokens });
              break;
            }
            default:
              await respond(id, {
                ok: false,
                error: `unknown command ${String(command.cmd)}`,
              });
          }
        } catch (error: unknown) {
          const err = error as {
            name?: string;
            code?: number;
            message?: string;
            constructor?: { name?: string };
          };
          await respond(id, {
            ok: false,
            name: err?.constructor?.name ?? err?.name,
            code: err?.code,
            error: err?.message ?? String(error),
          });
        }
      }
      await delay(10);
    }
  });
});
