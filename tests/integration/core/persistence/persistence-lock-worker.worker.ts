import "reflect-metadata";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { Model } from "@decaf-ts/decorator-validation";
import { Adapter } from "@decaf-ts/core";
import { describe, it, vi } from "vitest";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SessionEvent } from "../../../../src/shared/session/models";

/**
 * One harness server for the persistence lock tests, running in its own OS
 * process (spawned by `persistence-lock.test.ts` with its own Vitest config).
 * Commands arrive as files in `WORKER_COMMANDS_DIR` (`<id>.req.json`) and each
 * answer is written beside it (`<id>.res.json`), because a spawned Vitest
 * process does not forward stdin to the test. The parent can SIGKILL the
 * process mid-operation and keep the lock files it leaves behind.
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
          lock: { acquire(name: string): Promise<void> };
          shutdown(): Promise<void>;
        };
      }
    ).adapter;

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
            case "shutdown": {
              await adapter.shutdown();
              Adapter.unregister(alias);
              await respond(id, { ok: true });
              process.exit(0);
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
