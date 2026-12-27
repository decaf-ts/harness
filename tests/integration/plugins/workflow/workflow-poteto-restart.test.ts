import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Adapter, ModelService } from "@decaf-ts/core";
import { FilesystemAdapter } from "@decaf-ts/core/fs";
import { WorkflowPotetoService } from "../../../../plugins/workflow/src/backend/services/WorkflowPotetoService";
import { WorkflowPotetoMode } from "../../../../plugins/workflow/src/shared/models/WorkflowPotetoMode";
import { removeDir, tempDir } from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

class AdapterBoundModelService extends ModelService<WorkflowPotetoMode> {
  constructor(repository: unknown) {
    super(WorkflowPotetoMode);
    (this as unknown as { _repository: unknown })._repository = repository;
  }
}

interface PotetoStatus {
  enabled: boolean;
  source: "session" | "default";
}

describe("workflow poteto per-session selection survives service restart (fs adapter)", () => {
  let root: string;
  const aliases: string[] = [];
  const appended: Array<Record<string, any>> = [];

  const preferences = {
    async get(): Promise<{ potetoDefault: boolean; updatedAt: number }> {
      return { potetoDefault: false, updatedAt: 0 };
    },
  };
  const sessions = {
    async getSession(sessionId: string): Promise<{ sessionId: string }> {
      return { sessionId };
    },
    async append(
      sessionId: string,
      type: string,
      payload: Record<string, any>
    ): Promise<Record<string, any>> {
      appended.push({ sessionId, type, payload });
      return { sessionId, type, payload };
    },
  };
  const prompts = {
    section: () => () => undefined,
  };

  const makeService = (adapter: Adapter<any, any, any, any>): WorkflowPotetoService => {
    const service = new WorkflowPotetoService();
    const injected = service as unknown as Record<string, unknown>;
    injected.preferences = preferences;
    injected.sessions = sessions;
    injected.prompts = prompts;
    const RepositoryCtor = adapter.repository() as new (
      adapter: unknown,
      model: unknown,
      force?: boolean
    ) => unknown;
    injected.persistence = new AdapterBoundModelService(
      new RepositoryCtor(adapter, WorkflowPotetoMode, true)
    );
    return service;
  };

  const adapterFor = async (alias: string): Promise<FilesystemAdapter> => {
    const adapter = new FilesystemAdapter(
      { user: "harness", rootDir: root, watch: false },
      alias
    );
    aliases.push(alias);
    await adapter.initialize();
    return adapter;
  };

  beforeEach(async () => {
    root = await tempDir("harness-workflow-poteto-restart-");
    appended.length = 0;
  });

  afterEach(async () => {
    while (aliases.length) Adapter.unregister(aliases.pop()!);
    await removeDir(root);
  });

  it("rehydrates an explicit session switch from disk while an untouched session keeps the default", async () => {
    const aliasOne = `harness-poteto-restart-${randomUUID()}`;
    const firstAdapter = await adapterFor(aliasOne);

    const first = makeService(firstAdapter);
    await first.initialize("Poteto instructions");

    expect(first.status("session-durable")).toEqual({
      enabled: false,
      source: "default",
    } satisfies PotetoStatus);

    const enabled = await first.setEnabled("session-durable", true);
    expect(enabled).toEqual({ enabled: true, source: "session" });
    expect(first.status("session-durable")).toEqual({
      enabled: true,
      source: "session",
    });
    expect(
      appended.some((entry) => entry.type === "workflow/poteto/mode")
    ).toBe(true);

    const durableTable = join(
      root,
      aliasOne,
      "harness_workflow_poteto_modes"
    );
    expect(existsSync(durableTable)).toBe(true);
    expect(
      readdirSync(durableTable).some((name) => name.endsWith(".json"))
    ).toBe(true);

    // Simulate a restart: tear the adapter down, then boot a new adapter on the
    // same fs root and a fresh service instance that only sees disk state.
    await firstAdapter.shutdown();
    Adapter.unregister(aliasOne);
    aliases.splice(aliases.indexOf(aliasOne), 1);

    const secondAdapter = await adapterFor(aliasOne);

    const second = makeService(secondAdapter);
    await second.initialize("Poteto instructions");

    expect(second.status("session-durable")).toEqual({
      enabled: true,
      source: "session",
    } satisfies PotetoStatus);
    expect(second.status("session-untouched")).toEqual({
      enabled: false,
      source: "default",
    } satisfies PotetoStatus);
  });
});
