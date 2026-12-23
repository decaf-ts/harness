import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import "../../../../src/backend/core/workspace/WorkspaceRegistry";
import type { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { removeDir, tempDir } from "../../core/tools/support";

function resetService(key: string): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  const entry = cache[Symbol.for(key)];
  if (entry) entry.instance = undefined;
}

/** A registered workspace with an `outside` sibling, and the way to drop both. */
export interface TestWorkspace {
  readonly id: string;
  readonly root: string;
  readonly outside: string;
  dispose(): Promise<void>;
}

export async function testWorkspace(): Promise<TestWorkspace> {
  const base = await tempDir("harness-files-confined-");
  const root = join(base, "workspace");
  const outside = join(base, "outside");
  await mkdir(root);
  await mkdir(outside);
  resetService("harness-workspace-registry");
  const registry = Service.get<WorkspaceRegistry>("harness-workspace-registry");
  await registry.initialize(
    {},
    {
      adapter: "ram",
      alias: `harness-files-confined-${randomUUID()}`,
      watch: false,
      allowedRoots: [base],
    }
  );
  const created = await registry.create({ path: root, title: randomUUID() });
  return {
    id: created.workspace.workspaceId,
    root,
    outside,
    async dispose() {
      await registry.dispose();
      resetService("harness-workspace-registry");
      await removeDir(base);
    },
  };
}
