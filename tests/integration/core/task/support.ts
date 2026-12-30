import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Repository, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { Injectables } from "@decaf-ts/injectable-decorators";
import "../../../../src/backend/core/board/BoardService";
import "../../../../src/backend/core/board/BoardSourceRegistry";
import "../../../../src/backend/core/task/TaskService";
import type { BoardService } from "../../../../src/backend/core/board/BoardService";
import type { BoardSourceRegistry } from "../../../../src/backend/core/board/BoardSourceRegistry";
import type { TaskService } from "../../../../src/backend/core/task/TaskService";

const SERVICE_KEYS = [
  "harness-tasks",
  "harness-board-sources",
  "harness-board-columns",
  "harness-board",
];

const MODEL_SERVICE_KEYS = [
  "TaskService",
  "TaskDependencyService",
  "TaskMessageService",
];

const TABLE_PREFIXES = [
  "harness_tasks",
  "harness_task_dependencies",
  "harness_task_messages",
];

interface RegistryCache {
  cache: Record<symbol, { instance?: unknown }>;
}

function registryCache(): RegistryCache["cache"] {
  return (Injectables.getRegistry() as unknown as RegistryCache).cache;
}

/**
 * Drops the cached task/board singletons and their repositories so the next
 * boot binds to the adapter that is current now, mirroring the reset used by
 * the memory and files plugin unit suites.
 */
export function resetTaskSingletons(): void {
  const cache = registryCache();
  for (const key of [...SERVICE_KEYS, ...MODEL_SERVICE_KEYS]) {
    const entry = cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
  const repositories = (Repository as unknown as {
    _cache: Record<string, unknown>;
  })._cache;
  for (const key of Object.keys(repositories ?? {})) {
    if (TABLE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      delete repositories[key];
    }
  }
}

export interface TaskUnit {
  alias: string;
  tasks: TaskService;
  sources: BoardSourceRegistry;
  board: BoardService;
  dispose(): Promise<void>;
}

/**
 * Boots the real task, board, and board-source services on a fresh RAM adapter.
 * No network and no production bootstrap are involved; the services resolve
 * each other through the same decaf injectable registry the server uses.
 */
export async function bootTaskUnit(prefix: string): Promise<TaskUnit> {
  const alias = `${prefix}-${randomUUID()}`;
  const adapter = new RamAdapter({ user: "harness" }, alias);
  await adapter.initialize();
  Adapter.setCurrent(alias);
  resetTaskSingletons();

  const tasks = Service.get<TaskService>("harness-tasks");
  const sources = Service.get<BoardSourceRegistry>("harness-board-sources");
  const board = Service.get<BoardService>("harness-board");

  return {
    alias,
    tasks,
    sources,
    board,
    async dispose(): Promise<void> {
      Adapter.unregister(alias);
      resetTaskSingletons();
    },
  };
}
