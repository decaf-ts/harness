import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bootHarness,
  request,
  serverUrl,
  type JsonResponse,
} from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "saa-3637-scoping-bearer-token";
const secretRoot = mkdtempSync(join(tmpdir(), "harness-scoping-routes-"));
const workspaceRoots = [
  mkdtempSync(join(tmpdir(), "harness-scoping-ws-a-")),
  mkdtempSync(join(tmpdir(), "harness-scoping-ws-b-")),
  mkdtempSync(join(tmpdir(), "harness-scoping-ws-c-")),
];

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoots.join(",");
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

interface WorkspaceView {
  workspaceId: string;
  path: string;
  title: string;
}

interface ProjectView {
  id: string;
  name: string;
  key: string;
  workspaceId?: string;
}

const bearer = { authorization: `Bearer ${TOKEN}` };
const jsonHeaders = { "content-type": "application/json", ...bearer };

async function send<T = any>(
  method: string,
  url: string,
  body?: unknown,
  headers: Record<string, string> = jsonHeaders
): Promise<JsonResponse<T>> {
  return request<T>(url, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("SAA-3637 scoping HTTP surface over a RAM adapter (Nest e2e)", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl: string;
  const workspaces: string[] = [];
  let projectA: ProjectView;
  let projectB: ProjectView;

  beforeAll(async () => {
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: `saa-3637-scoping-${randomUUID()}`,
      },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);

    for (const [index, root] of workspaceRoots.entries()) {
      const created = await send<{ workspace: WorkspaceView }>(
        "POST",
        `${baseUrl}/workspaces`,
        { path: root, title: `Scoping ${index + 1}` }
      );
      expect(created.status).toBe(201);
      workspaces.push(created.body.workspace.workspaceId);
    }

    const first = await send<ProjectView>("POST", `${baseUrl}/projects`, {
      name: "Scoping A",
      key: "SCA",
    });
    const second = await send<ProjectView>("POST", `${baseUrl}/projects`, {
      name: "Scoping B",
      key: "SCB",
    });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    projectA = first.body;
    projectB = second.body;
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(secretRoot);
    for (const root of workspaceRoots) await removeDir(root);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__WORKSPACES__ROOTS;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
  });

  it("requires the configured bearer token on scoping routes", async () => {
    const without = await request(`${baseUrl}/projects`);
    expect(without.status).toBe(401);

    const wrong = await request(`${baseUrl}/credentials`, {
      headers: { authorization: "Bearer not-the-token" },
    });
    expect(wrong.status).toBe(401);

    const withBearer = await request(`${baseUrl}/projects`, {
      headers: bearer,
    });
    expect(withBearer.status).toBe(200);
  });

  it("assigns, reverse-looks-up, rejects a blind reassign, moves with reassign, and validates ids", async () => {
    const [first, second] = workspaces;

    const assigned = await send<ProjectView>(
      "PUT",
      `${baseUrl}/projects/${projectA.id}/workspaces`,
      { workspaceId: first }
    );
    expect(assigned.status).toBe(200);
    expect(assigned.body.workspaceId).toBe(first);

    const reverse = await request<ProjectView[]>(
      `${baseUrl}/workspaces/${first}/projects`,
      { headers: bearer }
    );
    expect(reverse.status).toBe(200);
    expect(reverse.body).toEqual([
      expect.objectContaining({ id: projectA.id, workspaceId: first }),
    ]);

    const conflict = await send(
      "POST",
      `${baseUrl}/workspaces/${second}/projects`,
      { projectId: projectA.id }
    );
    expect(conflict.status).toBe(409);

    const moved = await send<ProjectView>(
      "POST",
      `${baseUrl}/workspaces/${second}/projects`,
      { projectId: projectA.id, reassign: true }
    );
    expect(moved.status).toBe(201);
    expect(moved.body.workspaceId).toBe(second);

    const oldReverse = await request<ProjectView[]>(
      `${baseUrl}/workspaces/${first}/projects`,
      { headers: bearer }
    );
    const newReverse = await request<ProjectView[]>(
      `${baseUrl}/workspaces/${second}/projects`,
      { headers: bearer }
    );
    expect(oldReverse.body).toEqual([]);
    expect(newReverse.body).toEqual([
      expect.objectContaining({ id: projectA.id, workspaceId: second }),
    ]);

    const unknownWorkspace = await send(
      "PUT",
      `${baseUrl}/projects/${projectB.id}/workspaces`,
      { workspaceId: "workspace-missing" }
    );
    expect(unknownWorkspace.status).toBe(404);

    const unknownProject = await send(
      "PUT",
      `${baseUrl}/projects/project-missing/workspaces`,
      { workspaceId: second }
    );
    expect(unknownProject.status).toBe(404);
  });

  it("supports organization credential CRUD, conflicts, and raw-secret rejection", async () => {
    const created = await send(
      "POST",
      `${baseUrl}/credentials`,
      { key: "ORG_KEY", secretRef: "${credential:ORG_SECRET}" }
    );
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      scopeType: "organization",
      scopeId: "organization",
      key: "ORG_KEY",
      secretRef: "${credential:ORG_SECRET}",
    });
    expect(JSON.stringify(created.body)).not.toContain("ORG_SECRET_VALUE");

    const duplicate = await send("POST", `${baseUrl}/credentials`, {
      key: "org_key",
      secretRef: "secretRef:OTHER",
    });
    expect(duplicate.status).toBe(409);

    const raw = await send("POST", `${baseUrl}/credentials`, {
      key: "RAW_KEY",
      secretRef: "sk-live-raw-secret",
    });
    expect(raw.status).toBe(400);
    expect(raw.text).not.toContain("sk-live-raw-secret");

    const listed = await request<Record<string, any>[]>(
      `${baseUrl}/credentials`,
      { headers: bearer }
    );
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual([
      expect.objectContaining({ id: created.body.id }),
    ]);

    const fetched = await request<Record<string, any>>(
      `${baseUrl}/credentials/${created.body.id}`,
      { headers: bearer }
    );
    expect(fetched.status).toBe(200);
    expect(fetched.body.secretRef).toBe("${credential:ORG_SECRET}");

    const patched = await send(
      "PATCH",
      `${baseUrl}/credentials/${created.body.id}`,
      { description: "patched" }
    );
    expect(patched.status).toBe(200);
    expect(patched.body.description).toBe("patched");

    const removed = await send(
      "DELETE",
      `${baseUrl}/credentials/${created.body.id}`
    );
    expect(removed.status).toBe(200);
    expect(removed.body).toEqual({ deleted: true });

    const missing = await request(
      `${baseUrl}/credentials/${created.body.id}`,
      { headers: bearer }
    );
    expect(missing.status).toBe(404);
  });

  it("supports project and workspace credential scopes and effective routes", async () => {
    const [first] = workspaces;
    await send("PUT", `${baseUrl}/projects/${projectA.id}/workspaces`, {
      workspaceId: first,
      reassign: true,
    });

    const projectBinding = await send(
      "POST",
      `${baseUrl}/projects/${projectA.id}/credentials`,
      { key: "PROJECT_KEY", secretRef: "secretRef:PROJECT_SECRET" }
    );
    expect(projectBinding.status).toBe(201);
    expect(projectBinding.body).toMatchObject({
      scopeType: "project",
      scopeId: projectA.id,
    });

    const workspaceBinding = await send(
      "POST",
      `${baseUrl}/workspaces/${first}/credentials`,
      { key: "PROJECT_KEY", secretRef: "secretRef:WORKSPACE_SECRET" }
    );
    expect(workspaceBinding.status).toBe(201);
    expect(workspaceBinding.body).toMatchObject({
      scopeType: "workspace",
      scopeId: first,
    });

    const projectList = await request<Record<string, any>[]>(
      `${baseUrl}/projects/${projectA.id}/credentials`,
      { headers: bearer }
    );
    expect(projectList.status).toBe(200);
    expect(projectList.body).toEqual([
      expect.objectContaining({ id: projectBinding.body.id }),
    ]);

    const organizationEffective = await request<Record<string, any>>(
      `${baseUrl}/credentials/PROJECT_KEY/effective`,
      { headers: bearer }
    );
    expect(organizationEffective.status).toBe(404);

    const projectEffective = await request<Record<string, any>>(
      `${baseUrl}/projects/${projectA.id}/credentials/PROJECT_KEY/effective`,
      { headers: bearer }
    );
    expect(projectEffective.status).toBe(200);
    expect(projectEffective.body).toMatchObject({
      effectiveScope: "project",
      sourceId: projectA.id,
    });
    expect(projectEffective.body.binding.id).toBe(projectBinding.body.id);

    await send(
      "DELETE",
      `${baseUrl}/credentials/${projectBinding.body.id}`
    );
    const workspaceEffective = await request<Record<string, any>>(
      `${baseUrl}/projects/${projectA.id}/credentials/PROJECT_KEY/effective`,
      { headers: bearer }
    );
    expect(workspaceEffective.status).toBe(200);
    expect(workspaceEffective.body).toMatchObject({
      effectiveScope: "workspace",
      sourceId: first,
    });
    expect(workspaceEffective.body.binding.id).toBe(workspaceBinding.body.id);

    const scoped = await request<Record<string, any>>(
      `${baseUrl}/scoping/effective/credential/PROJECT_KEY?projectId=${projectA.id}`,
      { headers: bearer }
    );
    expect(scoped.status).toBe(200);
    expect(scoped.body.sourceId).toBe(first);

    const workspaceDirect = await request<Record<string, any>>(
      `${baseUrl}/workspaces/${first}/credentials/PROJECT_KEY/effective`,
      { headers: bearer }
    );
    expect(workspaceDirect.status).toBe(200);
    expect(workspaceDirect.body.binding.id).toBe(workspaceBinding.body.id);
  });

  it("supports integration CRUD, validation, effective routes, and board source resolution", async () => {
    const [, second, third] = workspaces;
    const assignedCredential = await send(
      "POST",
      `${baseUrl}/workspaces/${second}/credentials`,
      { key: "ASSIGNED", secretRef: "secretRef:ASSIGNED_SECRET" }
    );
    expect(assignedCredential.status).toBe(201);
    await send("PUT", `${baseUrl}/projects/${projectB.id}/workspaces`, {
      workspaceId: second,
      reassign: true,
    });

    const orgIntegration = await send(
      "POST",
      `${baseUrl}/integrations`,
      { provider: "jira", config: { baseUrl: "https://jira.example" } }
    );
    expect(orgIntegration.status).toBe(201);
    expect(orgIntegration.body).toMatchObject({
      scopeType: "organization",
      provider: "jira",
      enabled: true,
    });

    const duplicate = await send("POST", `${baseUrl}/integrations`, {
      provider: "JIRA",
    });
    expect(duplicate.status).toBe(409);

    const missingCredential = await send(
      "POST",
      `${baseUrl}/projects/${projectA.id}/integrations`,
      { provider: "github", credentialBindingId: "missing-credential" }
    );
    expect(missingCredential.status).toBe(404);

    const foreignCredential = await send(
      "POST",
      `${baseUrl}/credentials`,
      {
        key: "FOREIGN",
        secretRef: "secretRef:FOREIGN",
        organizationId: "acme",
      }
    );
    expect(foreignCredential.status).toBe(201);
    const crossOrganization = await send(
      "POST",
      `${baseUrl}/projects/${projectA.id}/integrations`,
      {
        provider: "github",
        credentialBindingId: foreignCredential.body.id,
      }
    );
    expect(crossOrganization.status).toBe(404);

    const unrelatedCredential = await send(
      "POST",
      `${baseUrl}/workspaces/${third}/credentials`,
      { key: "UNRELATED", secretRef: "secretRef:UNRELATED" }
    );
    expect(unrelatedCredential.status).toBe(201);
    const unrelated = await send(
      "POST",
      `${baseUrl}/projects/${projectA.id}/integrations`,
      {
        provider: "github",
        credentialBindingId: unrelatedCredential.body.id,
      }
    );
    expect(unrelated.status).toBe(403);

    const projectIntegration = await send(
      "POST",
      `${baseUrl}/projects/${projectB.id}/integrations`,
      {
        provider: "jira",
        config: { projectKey: "SCB" },
        credentialBindingId: assignedCredential.body.id,
      }
    );
    expect(projectIntegration.status).toBe(201);
    expect(projectIntegration.body.credentialBindingId).toBe(
      assignedCredential.body.id
    );

    const projectEffective = await request<Record<string, any>>(
      `${baseUrl}/projects/${projectB.id}/integrations/jira/effective`,
      { headers: bearer }
    );
    expect(projectEffective.status).toBe(200);
    expect(projectEffective.body).toMatchObject({
      effectiveScope: "project",
      sourceId: projectB.id,
    });
    expect(projectEffective.body.credential).toMatchObject({
      id: assignedCredential.body.id,
      secretRef: "secretRef:ASSIGNED_SECRET",
    });

    const scopingEffective = await request<Record<string, any>>(
      `${baseUrl}/scoping/effective/integration/jira?projectId=${projectB.id}`,
      { headers: bearer }
    );
    expect(scopingEffective.status).toBe(200);
    expect(scopingEffective.body.binding.provider).toBe("jira");

    const boardEffective = await request<Record<string, any>>(
      `${baseUrl}/board/sources/jira/effective?projectId=${projectB.id}`,
      { headers: bearer }
    );
    expect(boardEffective.status).toBe(200);
    expect(boardEffective.body.binding.provider).toBe("jira");

    const missingIntegration = await request(
      `${baseUrl}/integrations/github/effective`,
      { headers: bearer }
    );
    expect(missingIntegration.status).toBe(404);

    const updated = await send(
      "PATCH",
      `${baseUrl}/integrations/${projectIntegration.body.id}`,
      { enabled: false, config: { projectKey: "SAA" } }
    );
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      enabled: false,
      config: { projectKey: "SAA" },
    });

    const listed = await request<Record<string, any>[]>(
      `${baseUrl}/projects/${projectB.id}/integrations`,
      { headers: bearer }
    );
    expect(listed.body).toEqual([
      expect.objectContaining({ id: projectIntegration.body.id }),
    ]);

    const removed = await send(
      "DELETE",
      `${baseUrl}/integrations/${projectIntegration.body.id}`
    );
    expect(removed.status).toBe(200);
  });

  it("isolates bindings by namespace query parameter", async () => {
    const acme = await send("POST", `${baseUrl}/credentials`, {
      key: "SHARED",
      secretRef: "secretRef:ACME",
      organizationId: "acme",
    });
    const other = await send("POST", `${baseUrl}/credentials`, {
      key: "SHARED",
      secretRef: "secretRef:OTHER",
      organizationId: "other",
    });
    expect(acme.status).toBe(201);
    expect(other.status).toBe(201);

    const acmeList = await request<Record<string, any>[]>(
      `${baseUrl}/credentials?organizationId=acme`,
      { headers: bearer }
    );
    const otherList = await request<Record<string, any>[]>(
      `${baseUrl}/credentials?organizationId=other`,
      { headers: bearer }
    );
    expect(acmeList.body).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: acme.body.id })])
    );
    expect(otherList.body).toEqual([
      expect.objectContaining({ id: other.body.id }),
    ]);
    expect(otherList.body).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: acme.body.id })])
    );

    const acmeResolved = await request<Record<string, any>>(
      `${baseUrl}/credentials/SHARED/effective?organizationId=acme`,
      { headers: bearer }
    );
    const otherResolved = await request<Record<string, any>>(
      `${baseUrl}/credentials/SHARED/effective?organizationId=other`,
      { headers: bearer }
    );
    expect(acmeResolved.body.binding.id).toBe(acme.body.id);
    expect(otherResolved.body.binding.id).toBe(other.body.id);

    const projectOnly = await send(
      "POST",
      `${baseUrl}/projects/${projectA.id}/credentials`,
      {
        key: "PROJECT_ONLY",
        secretRef: "secretRef:PROJECT_ONLY",
        organizationId: "acme",
      }
    );
    expect(projectOnly.status).toBe(201);
    const leaked = await request(
      `${baseUrl}/projects/${projectA.id}/credentials/PROJECT_ONLY/effective?organizationId=other`,
      { headers: bearer }
    );
    expect(leaked.status).toBe(404);
  });

  it("returns 404 for cross-org binding GET/PATCH/DELETE by id and leaves the row intact", async () => {
    const credential = await send("POST", `${baseUrl}/credentials`, {
      key: "CROSS_ORG_HTTP",
      secretRef: "secretRef:CROSS_ORG_HTTP",
      description: "acme-owned",
      organizationId: "acme",
    });
    expect(credential.status).toBe(201);

    const wrongGet = await request(
      `${baseUrl}/credentials/${credential.body.id}?organizationId=organization`,
      { headers: bearer }
    );
    expect(wrongGet.status).toBe(404);

    const wrongPatch = await send(
      "PATCH",
      `${baseUrl}/credentials/${credential.body.id}?organizationId=organization`,
      { description: "hijacked" }
    );
    expect(wrongPatch.status).toBe(404);

    const wrongDelete = await send(
      "DELETE",
      `${baseUrl}/credentials/${credential.body.id}?organizationId=organization`
    );
    expect(wrongDelete.status).toBe(404);

    const intactCredential = await request<Record<string, any>>(
      `${baseUrl}/credentials/${credential.body.id}?organizationId=acme`,
      { headers: bearer }
    );
    expect(intactCredential.status).toBe(200);
    expect(intactCredential.body).toMatchObject({
      organizationId: "acme",
      description: "acme-owned",
    });

    const integration = await send("POST", `${baseUrl}/integrations`, {
      provider: "linear",
      config: { team: "acme" },
      description: "acme-owned",
      organizationId: "acme",
    });
    expect(integration.status).toBe(201);

    const wrongIntegrationGet = await request(
      `${baseUrl}/integrations/${integration.body.id}?organizationId=organization`,
      { headers: bearer }
    );
    expect(wrongIntegrationGet.status).toBe(404);

    const wrongIntegrationPatch = await send(
      "PATCH",
      `${baseUrl}/integrations/${integration.body.id}?organizationId=organization`,
      { description: "hijacked" }
    );
    expect(wrongIntegrationPatch.status).toBe(404);

    const wrongIntegrationDelete = await send(
      "DELETE",
      `${baseUrl}/integrations/${integration.body.id}?organizationId=organization`
    );
    expect(wrongIntegrationDelete.status).toBe(404);

    const intactIntegration = await request<Record<string, any>>(
      `${baseUrl}/integrations/${integration.body.id}?organizationId=acme`,
      { headers: bearer }
    );
    expect(intactIntegration.status).toBe(200);
    expect(intactIntegration.body).toMatchObject({
      organizationId: "acme",
      description: "acme-owned",
    });
  });

  it("skips a disabled integration on the effective route and falls through to an enabled ancestor", async () => {
    const org = await send("POST", `${baseUrl}/integrations`, {
      provider: "slack",
      config: { team: "org" },
    });
    expect(org.status).toBe(201);

    const disabled = await send(
      "POST",
      `${baseUrl}/projects/${projectB.id}/integrations`,
      { provider: "slack", config: { channel: "disabled" }, enabled: false }
    );
    expect(disabled.status).toBe(201);
    expect(disabled.body.enabled).toBe(false);

    const effective = await request<Record<string, any>>(
      `${baseUrl}/projects/${projectB.id}/integrations/slack/effective`,
      { headers: bearer }
    );
    expect(effective.status).toBe(200);
    expect(effective.body).toMatchObject({
      effectiveScope: "organization",
      sourceId: "organization",
    });
    expect(effective.body.binding.id).toBe(org.body.id);

    const scoping = await request<Record<string, any>>(
      `${baseUrl}/scoping/effective/integration/slack?projectId=${projectB.id}`,
      { headers: bearer }
    );
    expect(scoping.status).toBe(200);
    expect(scoping.body.binding.id).toBe(org.body.id);
  });

  it("clears a project workspace via DELETE /projects/:id/workspaces (finding: the old id is kept)", async () => {
    const [, second] = workspaces;
    await send("PUT", `${baseUrl}/projects/${projectA.id}/workspaces`, {
      workspaceId: second,
      reassign: true,
    });

    const clearedProject = await send<ProjectView>(
      "DELETE",
      `${baseUrl}/projects/${projectA.id}/workspaces`
    );
    expect(clearedProject.status).toBe(200);
    expect(clearedProject.body.workspaceId).toBeUndefined();
  });

  it("clears a project workspace via DELETE /workspaces/:id/projects/:projectId (finding: the old id is kept)", async () => {
    const [, second] = workspaces;
    await send("PUT", `${baseUrl}/projects/${projectB.id}/workspaces`, {
      workspaceId: second,
      reassign: true,
    });

    const clearedWorkspace = await send<ProjectView>(
      "DELETE",
      `${baseUrl}/workspaces/${second}/projects/${projectB.id}`
    );
    expect(clearedWorkspace.status).toBe(200);
    expect(clearedWorkspace.body.workspaceId).toBeUndefined();

    const reverse = await request<ProjectView[]>(
      `${baseUrl}/workspaces/${second}/projects`,
      { headers: bearer }
    );
    expect(reverse.body).toEqual([]);
  });
});
