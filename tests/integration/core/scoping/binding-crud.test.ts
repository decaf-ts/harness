import "reflect-metadata";
import { ScopeError } from "../../../../src/backend/core/scoping/errors";
import { validateSecretRef } from "../../../../src/backend/core/scoping/scope";
import { bootScopingUnit, type ScopingUnit } from "./support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const RAW_SECRET = "sk-live-raw-secret-value";

const RAW_SECRET_REFERENCES = [
  "secretRef:ghp_0123456789abcdefABCDEF0123456789ab",
  "${credential:ghp_0123456789abcdefABCDEF0123456789ab}",
  "${credential:AKIAIOSFODNN7EXAMPLE}",
  "secretRef:sk-live_0123456789abcdefABCDEF0123456789",
];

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

describe("credential and integration binding CRUD over a RAM adapter (integration)", () => {
  let unit: ScopingUnit;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-scoping-crud");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("supports credential CRUD at organization, project, and workspace scope", async () => {
    const { credentials, projects } = unit;
    const workspaceId = await unit.newWorkspace("Alpha");
    const project = await projects.create({ name: "Project", key: "PROJ" });

    const org = await credentials.create("organization", undefined, {
      key: "DEEPSEEK",
      secretRef: "${credential:ENV_DEEPSEEK}",
    });
    const projectBinding = await credentials.create("project", project.id, {
      key: "DEEPSEEK",
      secretRef: "secretRef:PROJECT_SECRET",
    });
    const workspaceBinding = await credentials.create("workspace", workspaceId, {
      key: "DEEPSEEK",
      secretRef: "secretRef:WORKSPACE_SECRET",
    });

    expect(org).toMatchObject({
      scopeType: "organization",
      scopeId: "organization",
      organizationId: "organization",
      key: "DEEPSEEK",
      secretRef: "${credential:ENV_DEEPSEEK}",
    });
    expect(projectBinding).toMatchObject({
      scopeType: "project",
      scopeId: project.id,
    });
    expect(workspaceBinding).toMatchObject({
      scopeType: "workspace",
      scopeId: workspaceId,
    });

    await expect(
      credentials.list("organization", undefined)
    ).resolves.toEqual([expect.objectContaining({ id: org.id })]);
    await expect(
      credentials.list("project", project.id)
    ).resolves.toEqual([expect.objectContaining({ id: projectBinding.id })]);
    await expect(
      credentials.list("workspace", workspaceId)
    ).resolves.toEqual([
      expect.objectContaining({ id: workspaceBinding.id }),
    ]);

    const updated = await credentials.update(projectBinding.id, {
      secretRef: "secretRef:PROJECT_SECRET_V2",
      description: "rotated",
    });
    expect(updated).toMatchObject({
      secretRef: "secretRef:PROJECT_SECRET_V2",
      description: "rotated",
    });
    await expect(credentials.get(projectBinding.id)).resolves.toMatchObject({
      secretRef: "secretRef:PROJECT_SECRET_V2",
    });

    await expect(credentials.delete(workspaceBinding.id)).resolves.toEqual({
      deleted: true,
    });
    await expectScopeError(
      credentials.get(workspaceBinding.id),
      "BINDING_NOT_FOUND",
      404
    );
    await expect(credentials.list("workspace", workspaceId)).resolves.toEqual(
      []
    );
  });

  it("rejects a duplicate key in the same scope but allows it in another scope", async () => {
    const { credentials, projects } = unit;
    const workspaceId = await unit.newWorkspace("Alpha");
    const project = await projects.create({ name: "Project", key: "PROJ" });

    await credentials.create("organization", undefined, {
      key: "SHARED",
      secretRef: "secretRef:ORG_SECRET",
    });
    await expectScopeError(
      credentials.create("organization", undefined, {
        key: "shared",
        secretRef: "secretRef:OTHER_ORG_SECRET",
      }),
      "BINDING_CONFLICT",
      409
    );

    await expect(
      credentials.create("project", project.id, {
        key: "SHARED",
        secretRef: "secretRef:PROJECT_SECRET",
      })
    ).resolves.toMatchObject({ key: "SHARED", scopeType: "project" });
    await expect(
      credentials.create("workspace", workspaceId, {
        key: "SHARED",
        secretRef: "secretRef:WORKSPACE_SECRET",
      })
    ).resolves.toMatchObject({ key: "SHARED", scopeType: "workspace" });
  });

  it("rejects a raw secret in secretRef with a 400 that does not echo it", async () => {
    const { credentials } = unit;

    const error = await expectScopeError(
      credentials.create("organization", undefined, {
        key: "RAW",
        secretRef: RAW_SECRET,
      }),
      "BINDING_REFERENCE_INVALID",
      400
    );
    expect(error.message).not.toContain(RAW_SECRET);
    await expect(credentials.list("organization", undefined)).resolves.toEqual(
      []
    );
  });

  it.each(RAW_SECRET_REFERENCES)(
    "rejects the raw-in-reference create %s and persists nothing",
    async (secretRef) => {
      const { credentials } = unit;

      const error = await expectScopeError(
        credentials.create("organization", undefined, {
          key: "RAW",
          secretRef,
        }),
        "BINDING_REFERENCE_INVALID",
        400
      );
      expect(error.message).not.toContain(secretRef);
      await expect(
        credentials.list("organization", undefined)
      ).resolves.toEqual([]);
    }
  );

  it.each(RAW_SECRET_REFERENCES)(
    "rejects the raw-in-reference update %s and preserves the stored reference",
    async (secretRef) => {
      const { credentials } = unit;
      const created = await credentials.create("organization", undefined, {
        key: "RAW",
        secretRef: "secretRef:SAFE_NAME",
      });

      const error = await expectScopeError(
        credentials.update(created.id, { secretRef }),
        "BINDING_REFERENCE_INVALID",
        400
      );
      expect(error.message).not.toContain(secretRef);
      await expect(credentials.get(created.id)).resolves.toMatchObject({
        secretRef: "secretRef:SAFE_NAME",
      });
      await expect(
        credentials.list("organization", undefined)
      ).resolves.toEqual([
        expect.objectContaining({
          id: created.id,
          secretRef: "secretRef:SAFE_NAME",
        }),
      ]);
    }
  );

  it("validates that a project or workspace scope target exists", async () => {
    const { credentials, integrations } = unit;

    await expectScopeError(
      credentials.create("project", "project-missing", {
        key: "KEY",
        secretRef: "secretRef:ENV",
      }),
      "SCOPE_NOT_FOUND",
      404
    );
    await expectScopeError(
      credentials.create("workspace", "workspace-missing", {
        key: "KEY",
        secretRef: "secretRef:ENV",
      }),
      "SCOPE_NOT_FOUND",
      404
    );
    await expectScopeError(
      integrations.create("organization", undefined, {
        provider: "jira",
        credentialBindingId: "credential-missing",
      }),
      "BINDING_NOT_FOUND",
      404
    );
  });

  it("never returns a resolved secret value from a binding view", async () => {
    const { credentials } = unit;
    const secret = "sk-never-in-view";
    const created = await credentials.create("organization", undefined, {
      key: "VIEW",
      secretRef: "secretRef:VIEW_SECRET",
    });
    const fetched = await credentials.get(created.id);
    const listed = await credentials.list("organization", undefined);

    for (const value of [created, fetched, listed[0]]) {
      expect(JSON.stringify(value)).not.toContain(secret);
      expect(value.secretRef).toBe("secretRef:VIEW_SECRET");
    }
  });

  it("supports integration CRUD and rejects a duplicate provider in one scope", async () => {
    const { integrations, credentials, projects } = unit;
    const project = await projects.create({ name: "Project", key: "PROJ" });
    const credential = await credentials.create("project", project.id, {
      key: "JIRA",
      secretRef: "secretRef:JIRA_TOKEN",
    });

    const org = await integrations.create("organization", undefined, {
      provider: "jira",
      config: { baseUrl: "https://jira.example" },
    });
    const projectIntegration = await integrations.create("project", project.id, {
      provider: "jira",
      config: { projectKey: "DECAF" },
      credentialBindingId: credential.id,
    });

    expect(org).toMatchObject({
      scopeType: "organization",
      provider: "jira",
      config: { baseUrl: "https://jira.example" },
      enabled: true,
    });
    expect(projectIntegration).toMatchObject({
      scopeType: "project",
      scopeId: project.id,
      credentialBindingId: credential.id,
    });

    await expect(
      integrations.list("project", project.id)
    ).resolves.toEqual([
      expect.objectContaining({ id: projectIntegration.id }),
    ]);

    const updated = await integrations.update(projectIntegration.id, {
      config: { projectKey: "SAA" },
      enabled: false,
    });
    expect(updated).toMatchObject({
      config: { projectKey: "SAA" },
      enabled: false,
    });

    await expectScopeError(
      integrations.create("project", project.id, {
        provider: "JIRA",
      }),
      "BINDING_CONFLICT",
      409
    );

    await expect(
      integrations.delete(projectIntegration.id)
    ).resolves.toEqual({ deleted: true });
    await expectScopeError(
      integrations.get(projectIntegration.id),
      "BINDING_NOT_FOUND",
      404
    );
  });

  it("forbids a credential from another organization or an unrelated workspace", async () => {
    const { integrations, credentials, projects } = unit;
    const workspaceId = await unit.newWorkspace("Assigned");
    const otherWorkspaceId = await unit.newWorkspace("Other");
    const project = await projects.create({
      name: "Project",
      key: "PROJ",
      workspaceId,
    });

    const foreignOrgCredential = await credentials.create(
      "organization",
      undefined,
      {
        key: "FOREIGN",
        secretRef: "secretRef:FOREIGN",
        organizationId: "acme",
      }
    );
    await expectScopeError(
      integrations.create("project", project.id, {
        provider: "jira",
        credentialBindingId: foreignOrgCredential.id,
      }),
      "BINDING_NOT_FOUND",
      404
    );

    const unrelatedCredential = await credentials.create(
      "workspace",
      otherWorkspaceId,
      { key: "UNRELATED", secretRef: "secretRef:UNRELATED" }
    );
    await expectScopeError(
      integrations.create("project", project.id, {
        provider: "jira",
        credentialBindingId: unrelatedCredential.id,
      }),
      "SCOPE_FORBIDDEN",
      403
    );

    const assignedCredential = await credentials.create(
      "workspace",
      workspaceId,
      { key: "ASSIGNED", secretRef: "secretRef:ASSIGNED" }
    );
    await expect(
      integrations.create("project", project.id, {
        provider: "jira",
        credentialBindingId: assignedCredential.id,
      })
    ).resolves.toMatchObject({
      scopeType: "project",
      credentialBindingId: assignedCredential.id,
    });
  });

  it("returns 404 for a cross-org credential GET/PATCH/DELETE by id and leaves the row intact", async () => {
    const { credentials } = unit;
    const acme = await credentials.create("organization", undefined, {
      key: "CROSS_ORG",
      secretRef: "secretRef:CROSS_ORG",
      description: "acme-owned",
      organizationId: "acme",
    });

    await expectScopeError(
      credentials.get(acme.id),
      "BINDING_NOT_FOUND",
      404
    );
    await expectScopeError(
      credentials.update(acme.id, { description: "hijacked" }),
      "BINDING_NOT_FOUND",
      404
    );
    await expectScopeError(
      credentials.delete(acme.id),
      "BINDING_NOT_FOUND",
      404
    );

    await expect(credentials.get(acme.id, "acme")).resolves.toMatchObject({
      organizationId: "acme",
      description: "acme-owned",
    });
  });

  it("returns 404 for a cross-org integration GET/PATCH/DELETE by id and leaves the row intact", async () => {
    const { integrations } = unit;
    const acme = await integrations.create("organization", undefined, {
      provider: "linear",
      config: { team: "acme" },
      description: "acme-owned",
      organizationId: "acme",
    });

    await expectScopeError(
      integrations.get(acme.id),
      "BINDING_NOT_FOUND",
      404
    );
    await expectScopeError(
      integrations.update(acme.id, { description: "hijacked" }),
      "BINDING_NOT_FOUND",
      404
    );
    await expectScopeError(
      integrations.delete(acme.id),
      "BINDING_NOT_FOUND",
      404
    );

    await expect(integrations.get(acme.id, "acme")).resolves.toMatchObject({
      organizationId: "acme",
      description: "acme-owned",
    });
  });

  it("rejects raw-secret-looking descriptions on create and update", async () => {
    const { credentials, integrations, projects } = unit;
    const project = await projects.create({ name: "Project", key: "PROJ" });

    await expectScopeError(
      credentials.create("organization", undefined, {
        key: "DESC_RAW",
        secretRef: "secretRef:DESC_RAW",
        description: "ghp_abcdef",
      }),
      "BINDING_REFERENCE_INVALID",
      400
    );

    const created = await credentials.create("organization", undefined, {
      key: "DESC_OK",
      secretRef: "secretRef:DESC_OK",
      description: "rotation note",
    });
    await expectScopeError(
      credentials.update(created.id, { description: "Bearer abcdef" }),
      "BINDING_REFERENCE_INVALID",
      400
    );

    await expectScopeError(
      integrations.create("project", project.id, {
        provider: "jira",
        description: "-----BEGIN RSA PRIVATE KEY",
      }),
      "BINDING_REFERENCE_INVALID",
      400
    );
  });

  it("rejects secret-shaped integration config at the top level (F6)", async () => {
    const { integrations, projects } = unit;
    const project = await projects.create({ name: "Project", key: "PROJ" });

    await expectScopeError(
      integrations.create("project", project.id, {
        provider: "jira",
        config: { apiKey: "not-even-secret-shaped" },
      }),
      "BINDING_REFERENCE_INVALID",
      400
    );
    await expectScopeError(
      integrations.create("project", project.id, {
        provider: "linear",
        config: { password: "not-even-secret-shaped" },
      }),
      "BINDING_REFERENCE_INVALID",
      400
    );
    await expectScopeError(
      integrations.create("project", project.id, {
        provider: "slack",
        config: { baseUrl: RAW_SECRET },
      }),
      "BINDING_REFERENCE_INVALID",
      400
    );

    await expect(integrations.list("project", project.id)).resolves.toEqual(
      []
    );
  });

  it("rejects secret-shaped config nested in connection/headers (F6)", async () => {
    const { integrations, projects } = unit;
    const project = await projects.create({ name: "Project", key: "PROJ" });

    await expectScopeError(
      integrations.create("project", project.id, {
        provider: "jira",
        config: { connection: { "x-api-key": RAW_SECRET } },
      }),
      "BINDING_REFERENCE_INVALID",
      400
    );
    await expectScopeError(
      integrations.create("project", project.id, {
        provider: "linear",
        config: { headers: { authorization: `Bearer ${RAW_SECRET}` } },
      }),
      "BINDING_REFERENCE_INVALID",
      400
    );
    await expect(integrations.list("project", project.id)).resolves.toEqual(
      []
    );
  });

  it("rejects blank and whitespace-only secretRef values (F7)", () => {
    for (const value of ["", "   ", "${credential: }", "secretRef:   "]) {
      expect(() => validateSecretRef(value)).toThrow(ScopeError);
    }
    expect(validateSecretRef("${credential: KEY }")).toBe("${credential:KEY}");
    expect(validateSecretRef(" secretRef:KEY ")).toBe("secretRef:KEY");
  });
});
