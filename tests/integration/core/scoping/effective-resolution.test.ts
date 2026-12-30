import "reflect-metadata";
import type { BoardSourceProvider } from "../../../../src/backend/core/board/types";
import { ScopeError } from "../../../../src/backend/core/scoping/errors";
import { environmentScopedCredentialResolver } from "../../../../src/backend/core/scoping/ScopedCredentialResolver";
import { bootScopingUnit, type ScopingUnit } from "./support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "sk-effective-resolution-secret";

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

async function expectScopeError(
  promise: Promise<unknown>,
  scopeCode: string,
  code: number
): Promise<ScopeError> {
  const error = await rejection(promise);
  expect(error).toBeInstanceOf(ScopeError);
  expect((error as ScopeError).scopeCode).toBe(scopeCode);
  expect((error as ScopeError).code).toBe(code);
  return error as ScopeError;
}

describe("effective binding resolution and tenant isolation (integration)", () => {
  let unit: ScopingUnit;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-scoping-effective");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("resolves project over workspace over organization", async () => {
    const { credentials, projects, effective } = unit;
    const workspaceId = await unit.newWorkspace("Alpha");
    const project = await projects.create({
      name: "Project",
      key: "PROJ",
      workspaceId,
    });

    const orgBinding = await credentials.create("organization", undefined, {
      key: "DEEPSEEK",
      secretRef: "secretRef:ORG_SECRET",
    });
    const workspaceBinding = await credentials.create(
      "workspace",
      workspaceId,
      { key: "DEEPSEEK", secretRef: "secretRef:WORKSPACE_SECRET" }
    );
    const projectBinding = await credentials.create("project", project.id, {
      key: "DEEPSEEK",
      secretRef: "secretRef:PROJECT_SECRET",
    });

    const atProject = await effective.resolveCredential(
      { projectId: project.id },
      "DEEPSEEK"
    );
    expect(atProject).toMatchObject({
      effectiveScope: "project",
      sourceId: project.id,
    });
    expect(atProject.binding.id).toBe(projectBinding.id);

    await credentials.delete(projectBinding.id);
    const atWorkspace = await effective.resolveCredential(
      { projectId: project.id },
      "DEEPSEEK"
    );
    expect(atWorkspace).toMatchObject({
      effectiveScope: "workspace",
      sourceId: workspaceId,
    });
    expect(atWorkspace.binding.id).toBe(workspaceBinding.id);

    await credentials.delete(workspaceBinding.id);
    const atOrganization = await effective.resolveCredential(
      { projectId: project.id },
      "DEEPSEEK"
    );
    expect(atOrganization).toMatchObject({
      effectiveScope: "organization",
      sourceId: "organization",
    });
    expect(atOrganization.binding.id).toBe(orgBinding.id);
  });

  it("uses an explicitly named workspace instead of the project's assignment", async () => {
    const { credentials, projects, effective } = unit;
    const assigned = await unit.newWorkspace("Assigned");
    const explicit = await unit.newWorkspace("Explicit");
    const project = await projects.create({
      name: "Project",
      key: "PROJ",
      workspaceId: assigned,
    });
    await credentials.create("workspace", assigned, {
      key: "KEY",
      secretRef: "secretRef:ASSIGNED",
    });
    const explicitBinding = await credentials.create(
      "workspace",
      explicit,
      { key: "KEY", secretRef: "secretRef:EXPLICIT" }
    );

    const resolved = await effective.resolveCredential(
      { projectId: project.id, workspaceId: explicit },
      "KEY"
    );

    expect(resolved.effectiveScope).toBe("workspace");
    expect(resolved.sourceId).toBe(explicit);
    expect(resolved.binding.id).toBe(explicitBinding.id);
  });

  it("returns 404 for a missing credential key or integration provider", async () => {
    const { effective } = unit;

    await expectScopeError(
      effective.resolveCredential({}, "MISSING"),
      "BINDING_NOT_FOUND",
      404
    );
    await expectScopeError(
      effective.resolveIntegration({}, "missing-provider"),
      "BINDING_NOT_FOUND",
      404
    );
    await expect(
      effective.findIntegration({}, "missing-provider")
    ).resolves.toBeUndefined();
  });

  it("skips a disabled integration binding and falls through to an enabled ancestor (F3)", async () => {
    const { integrations, projects, effective } = unit;
    const project = await projects.create({ name: "Project", key: "PROJ" });

    const orgIntegration = await integrations.create("organization", undefined, {
      provider: "jira",
      config: { baseUrl: "https://org.example" },
    });
    const disabledProject = await integrations.create("project", project.id, {
      provider: "jira",
      config: { projectKey: "DISABLED" },
      enabled: false,
    });

    const found = await effective.findIntegration(
      { projectId: project.id },
      "jira"
    );
    expect(found).toMatchObject({
      effectiveScope: "organization",
      sourceId: "organization",
    });
    expect(found?.binding.id).toBe(orgIntegration.id);
    expect(found?.binding.id).not.toBe(disabledProject.id);

    const resolved = await effective.resolveIntegration(
      { projectId: project.id },
      "jira"
    );
    expect(resolved.binding.id).toBe(orgIntegration.id);

    await integrations.delete(orgIntegration.id);
    await expectScopeError(
      effective.resolveIntegration({ projectId: project.id }, "jira"),
      "BINDING_NOT_FOUND",
      404
    );
  });

  it("returns not-found when the only integration binding is disabled", async () => {
    const { integrations, effective } = unit;
    const disabled = await integrations.create("organization", undefined, {
      provider: "slack",
      config: { team: "disabled" },
      enabled: false,
    });
    expect(disabled.enabled).toBe(false);

    await expect(
      effective.findIntegration({}, "slack")
    ).resolves.toBeUndefined();
    await expectScopeError(
      effective.resolveIntegration({}, "slack"),
      "BINDING_NOT_FOUND",
      404
    );
  });

  it("returns the integration's credential binding metadata and never a secret value", async () => {
    const { credentials, integrations, projects, effective } = unit;
    const project = await projects.create({ name: "Project", key: "PROJ" });
    const credential = await credentials.create("project", project.id, {
      key: "JIRA",
      secretRef: "secretRef:JIRA_TOKEN",
    });
    await integrations.create("project", project.id, {
      provider: "jira",
      config: { projectKey: "DECAF" },
      credentialBindingId: credential.id,
    });

    const resolved = await effective.resolveIntegration(
      { projectId: project.id },
      "jira"
    );

    expect(resolved).toMatchObject({
      effectiveScope: "project",
      sourceId: project.id,
    });
    expect(resolved.binding.provider).toBe("jira");
    expect(resolved.credential).toMatchObject({
      id: credential.id,
      key: "JIRA",
      secretRef: "secretRef:JIRA_TOKEN",
    });
    expect(JSON.stringify(resolved)).not.toContain(SECRET);
  });

  it("isolates the same key and scope bindings by organization", async () => {
    const { credentials, projects, effective } = unit;
    const workspaceId = await unit.newWorkspace("Alpha");
    const project = await projects.create({
      name: "Project",
      key: "PROJ",
      workspaceId,
    });

    const acme = await credentials.create("organization", undefined, {
      key: "SHARED",
      secretRef: "secretRef:ACME_SECRET",
      organizationId: "acme",
    });
    const other = await credentials.create("organization", undefined, {
      key: "SHARED",
      secretRef: "secretRef:OTHER_SECRET",
      organizationId: "other",
    });
    await credentials.create("workspace", workspaceId, {
      key: "WORKSPACE_ONLY",
      secretRef: "secretRef:ACME_WORKSPACE",
      organizationId: "acme",
    });
    await credentials.create("project", project.id, {
      key: "PROJECT_ONLY",
      secretRef: "secretRef:ACME_PROJECT",
      organizationId: "acme",
    });

    const acmeResolved = await effective.resolveCredential(
      { organizationId: "acme" },
      "SHARED"
    );
    const otherResolved = await effective.resolveCredential(
      { organizationId: "other" },
      "SHARED"
    );
    expect(acmeResolved.binding.id).toBe(acme.id);
    expect(otherResolved.binding.id).toBe(other.id);

    await expectScopeError(
      effective.resolveCredential(
        {
          organizationId: "other",
          projectId: project.id,
          workspaceId,
        },
        "PROJECT_ONLY"
      ),
      "BINDING_NOT_FOUND",
      404
    );
    await expectScopeError(
      effective.resolveCredential(
        { organizationId: "other", workspaceId },
        "WORKSPACE_ONLY"
      ),
      "BINDING_NOT_FOUND",
      404
    );
  });

  it("follows workspace reassignment for inherited bindings", async () => {
    const { credentials, projects, effective } = unit;
    const first = await unit.newWorkspace("First");
    const second = await unit.newWorkspace("Second");
    const project = await projects.create({
      name: "Project",
      key: "PROJ",
      workspaceId: first,
    });
    await credentials.create("workspace", first, {
      key: "KEY",
      secretRef: "secretRef:FIRST_SECRET",
    });
    const secondBinding = await credentials.create("workspace", second, {
      key: "KEY",
      secretRef: "secretRef:SECOND_SECRET",
    });

    const before = await effective.resolveCredential(
      { projectId: project.id },
      "KEY"
    );
    expect(before.sourceId).toBe(first);

    await projects.assignWorkspace(project.id, second, { reassign: true });
    const after = await effective.resolveCredential(
      { projectId: project.id },
      "KEY"
    );
    expect(after.sourceId).toBe(second);
    expect(after.binding.id).toBe(secondBinding.id);
  });

  it("resolves ${credential:KEY} through the scoped binding without logging the secret", async () => {
    const { credentials, projects, effective } = unit;
    const project = await projects.create({ name: "Project", key: "PROJ" });
    const envName = "HARNESS_SCOPING_TEST_SECRET";

    const captured: string[] = [];
    const capture = (...args: unknown[]): void => {
      captured.push(args.map((value) => String(value)).join(" "));
    };
    const spies = [
      vi.spyOn(console, "log").mockImplementation(capture),
      vi.spyOn(console, "info").mockImplementation(capture),
      vi.spyOn(console, "warn").mockImplementation(capture),
      vi.spyOn(console, "error").mockImplementation(capture),
      vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
        captured.push(String(chunk));
        return true;
      }),
    ];

    try {
      const binding = await credentials.create("project", project.id, {
        key: "DEEPSEEK",
        secretRef: `secretRef:${envName}`,
      });
      expect(JSON.stringify(binding)).not.toContain(SECRET);
      expect(captured.join("\n")).not.toContain(SECRET);

      const resolver = environmentScopedCredentialResolver(
        effective,
        { projectId: project.id },
        { [envName]: SECRET }
      );
      const resolved = await resolver.resolve("Bearer ${credential:DEEPSEEK}");
      expect(resolved).toBe(`Bearer ${SECRET}`);

      const metadata = await effective.resolveCredential(
        { projectId: project.id },
        "DEEPSEEK"
      );
      expect(JSON.stringify(metadata)).not.toContain(SECRET);
      expect(captured.join("\n")).not.toContain(SECRET);

      const missing = await rejection(
        resolver.resolve("${credential:HARNESS_MISSING_SECRET}")
      );
      expect(missing).toBeInstanceOf(ScopeError);
      expect((missing as Error).message).not.toContain(SECRET);
      expect(captured.join("\n")).not.toContain(SECRET);
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });

  it("hands the effective integration and credential binding to a scoped board intake", async () => {
    const { credentials, integrations, projects, board, sources } = unit;
    const project = await projects.create({ name: "Project", key: "PROJ" });
    const credential = await credentials.create("project", project.id, {
      key: "INTAKE",
      secretRef: "secretRef:INTAKE_SECRET",
    });
    const integration = await integrations.create("project", project.id, {
      provider: "saa3637",
      config: { board: "test" },
      credentialBindingId: credential.id,
    });

    const scopes: Array<Record<string, any> | undefined> = [];
    let call = 0;
    const provider: BoardSourceProvider = {
      id: "saa3637",
      title: "SAA-3637 board",
      provider: "saa3637",
      source: "jira",
      async intake(scope) {
        call += 1;
        scopes.push(scope as Record<string, any> | undefined);
        return [
          {
            externalId: `SAA-3637-${call}`,
            title: `Imported ${call}`,
          },
        ];
      },
    };
    const dispose = sources.register(provider);

    try {
      const scoped = await board.intake("saa3637", { projectId: project.id });
      expect(scoped.imported).toHaveLength(1);
      expect(scopes[0]).toMatchObject({
        projectId: project.id,
        integration: {
          effectiveScope: "project",
          sourceId: project.id,
        },
        credential: {
          effectiveScope: "project",
          sourceId: project.id,
        },
      });
      expect(scopes[0]?.integration?.binding?.id).toBe(integration.id);
      expect(scopes[0]?.credential?.binding?.id).toBe(credential.id);
      expect(JSON.stringify(scopes[0])).not.toContain(SECRET);

      const unscoped = await board.intake("saa3637");
      expect(unscoped.imported).toHaveLength(1);
      expect(scopes[1]).toBeUndefined();
    } finally {
      dispose();
    }
  });

  it("a folder asks its project first", async () => {
    const { credentials, projects, effective } = unit;
    const folder = await unit.newWorkspace("Folder");
    const project = await projects.create({
      name: "Folder project",
      key: "FPROJ",
      workspaceId: folder,
    });
    const orgBinding = await credentials.create("organization", undefined, {
      key: "KEY",
      secretRef: "secretRef:ORG_SECRET",
    });
    const folderBinding = await credentials.create("workspace", folder, {
      key: "KEY",
      secretRef: "secretRef:FOLDER_SECRET",
    });
    const projectBinding = await credentials.create("project", project.id, {
      key: "KEY",
      secretRef: "secretRef:PROJECT_SECRET",
    });

    const atFolder = await effective.resolveCredential(
      { workspaceId: folder },
      "KEY"
    );
    expect(atFolder).toMatchObject({
      effectiveScope: "project",
      sourceId: project.id,
    });
    expect(atFolder.binding.id).toBe(projectBinding.id);

    await credentials.delete(projectBinding.id);
    const atWorkspace = await effective.resolveCredential(
      { workspaceId: folder },
      "KEY"
    );
    expect(atWorkspace).toMatchObject({
      effectiveScope: "workspace",
      sourceId: folder,
    });
    expect(atWorkspace.binding.id).toBe(folderBinding.id);

    await credentials.delete(folderBinding.id);
    const atOrganization = await effective.resolveCredential(
      { workspaceId: folder },
      "KEY"
    );
    expect(atOrganization).toMatchObject({
      effectiveScope: "organization",
      sourceId: "organization",
    });
    expect(atOrganization.binding.id).toBe(orgBinding.id);
  });

  it("rejects a spaced, unsubstitutable credential token with BINDING_REFERENCE_UNRESOLVED (F7)", async () => {
    const { credentials, projects, effective } = unit;
    const project = await projects.create({ name: "Project", key: "PROJ" });
    const envName = "HARNESS_SCOPING_UNRESOLVED_SECRET";

    await credentials.create("project", project.id, {
      key: "KEY",
      secretRef: `secretRef:${envName}`,
    });

    const resolver = environmentScopedCredentialResolver(
      effective,
      { projectId: project.id },
      { [envName]: SECRET }
    );

    const error = await expectScopeError(
      resolver.resolve("Bearer ${credential: KEY }"),
      "BINDING_REFERENCE_UNRESOLVED",
      500
    );
    expect(error.message).not.toContain(SECRET);
  });
});
