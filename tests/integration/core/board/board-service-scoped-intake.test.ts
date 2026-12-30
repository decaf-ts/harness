/**
 * @module harness/tests/integration/core/board/board-service-scoped-intake
 * @summary Integration coverage for scoped BoardService intake over the real
 * scoping engine: a disabled project/workspace binding falls through to an
 * enabled ancestor, only-disabled or no-binding scopes reject
 * BINDING_NOT_FOUND, and an unscoped call hands the provider `undefined`.
 */

import "reflect-metadata";
import type {
  BoardIntakeScope,
  BoardSourceProvider,
} from "../../../../src/backend/core/board/types";
import { ScopeError } from "../../../../src/backend/core/scoping/errors";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

interface RecordingProvider {
  scopes: Array<BoardIntakeScope | undefined>;
  provider: BoardSourceProvider;
  dispose(): void;
}

function registerRecordingProvider(unit: ScopingUnit): RecordingProvider {
  const scopes: Array<BoardIntakeScope | undefined> = [];
  const provider: BoardSourceProvider = {
    id: "jira",
    title: "Jira",
    provider: "jira",
    source: "jira",
    async intake(scope?: BoardIntakeScope) {
      scopes.push(scope);
      return [{ externalId: `SCOPED-${scopes.length}`, title: "Scoped row" }];
    },
  };
  const dispose = unit.sources.register(provider);
  return { scopes, provider, dispose };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

async function expectBindingNotFound(promise: Promise<unknown>): Promise<ScopeError> {
  const error = await rejection(promise);
  expect(error).toBeInstanceOf(ScopeError);
  expect((error as ScopeError).scopeCode).toBe("BINDING_NOT_FOUND");
  expect((error as ScopeError).code).toBe(404);
  return error as ScopeError;
}

describe("BoardService scoped intake over the effective binding resolver (integration)", () => {
  let unit: ScopingUnit;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-board-scoped-intake");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("skips a disabled project binding and uses the enabled workspace ancestor", async () => {
    const { projects, integrations, board } = unit;
    const workspaceId = await unit.newWorkspace("Scoped");
    const project = await projects.create({
      name: "Project",
      key: "PROJ",
      workspaceId,
    });
    const workspaceBinding = await integrations.create(
      "workspace",
      workspaceId,
      {
        provider: "jira",
        config: { projectKey: "WORKSPACE" },
      }
    );
    const disabledProject = await integrations.create("project", project.id, {
      provider: "jira",
      config: { projectKey: "PROJECT" },
      enabled: false,
    });
    const { scopes, dispose } = registerRecordingProvider(unit);

    try {
      const result = await board.intake("jira", { projectId: project.id });

      expect(result.imported).toHaveLength(1);
      expect(scopes).toHaveLength(1);
      expect(scopes[0]).toMatchObject({
        projectId: project.id,
        integration: {
          effectiveScope: "workspace",
          sourceId: workspaceId,
        },
      });
      expect(scopes[0]?.integration?.binding?.id).toBe(workspaceBinding.id);
      expect(scopes[0]?.integration?.binding?.id).not.toBe(
        disabledProject.id
      );
      expect(scopes[0]?.integration?.binding?.config).toEqual({
        projectKey: "WORKSPACE",
      });
    } finally {
      dispose();
    }
  });

  it("skips disabled project and workspace bindings and uses the enabled organization ancestor", async () => {
    const { projects, integrations, board } = unit;
    const workspaceId = await unit.newWorkspace("Scoped");
    const project = await projects.create({
      name: "Project",
      key: "PROJ",
      workspaceId,
    });
    const orgBinding = await integrations.create("organization", undefined, {
      provider: "jira",
      config: { projectKey: "ORG" },
    });
    await integrations.create("workspace", workspaceId, {
      provider: "jira",
      config: { projectKey: "WORKSPACE" },
      enabled: false,
    });
    await integrations.create("project", project.id, {
      provider: "jira",
      config: { projectKey: "PROJECT" },
      enabled: false,
    });
    const { scopes, dispose } = registerRecordingProvider(unit);

    try {
      await board.intake("jira", { projectId: project.id });

      expect(scopes).toHaveLength(1);
      expect(scopes[0]).toMatchObject({
        integration: {
          effectiveScope: "organization",
          sourceId: "organization",
        },
      });
      expect(scopes[0]?.integration?.binding?.id).toBe(orgBinding.id);
      expect(scopes[0]?.integration?.binding?.config).toEqual({
        projectKey: "ORG",
      });
    } finally {
      dispose();
    }
  });

  it("rejects BINDING_NOT_FOUND when the only binding in scope is disabled", async () => {
    const { projects, integrations, board } = unit;
    const project = await projects.create({ name: "Project", key: "PROJ" });
    await integrations.create("project", project.id, {
      provider: "jira",
      config: { projectKey: "PROJECT" },
      enabled: false,
    });
    const { scopes, dispose } = registerRecordingProvider(unit);

    try {
      await expectBindingNotFound(
        board.intake("jira", { projectId: project.id })
      );
      expect(scopes).toEqual([]);
    } finally {
      dispose();
    }
  });

  it("rejects BINDING_NOT_FOUND when no binding exists anywhere in the scope", async () => {
    const { projects, board } = unit;
    const project = await projects.create({ name: "Project", key: "PROJ" });
    const { scopes, dispose } = registerRecordingProvider(unit);

    try {
      await expectBindingNotFound(
        board.intake("jira", { projectId: project.id })
      );
      expect(scopes).toEqual([]);
    } finally {
      dispose();
    }
  });

  it("passes undefined scope to the provider for every unscoped call shape", async () => {
    const { board } = unit;
    const { scopes, dispose } = registerRecordingProvider(unit);

    try {
      const noOptions = await board.intake("jira");
      const emptyOptions = await board.intake("jira", {});
      const undefinedIds = await board.intake("jira", {
        organizationId: undefined,
        projectId: undefined,
        workspaceId: undefined,
      });

      expect(noOptions.imported).toHaveLength(1);
      expect(emptyOptions.imported).toHaveLength(1);
      expect(undefinedIds.imported).toHaveLength(1);
      expect(scopes).toEqual([undefined, undefined, undefined]);
    } finally {
      dispose();
    }
  });
});
