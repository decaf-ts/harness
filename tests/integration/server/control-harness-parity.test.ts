/**
 * @module harness/tests/integration/server/control-harness-parity.test
 * @summary Integration coverage for SAA-6394 harness control parity: real
 * `/control/v1` describe/execute round-trips over representative core domain
 * CRUD, plugin controller routes, policy, host approval, header forwarding,
 * credential redaction, protected settings and live plugin disable/enable.
 */
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DCP_VERSION } from "@decaf-ts/integrations/control";
import { sleep, removeDir } from "../../unit/core/tools/support";
import {
  PLUGIN_FIXTURES_ROOT,
  postJson,
  serverUrl,
} from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import {
  CONTROL_PARITY_FIXTURE_ID,
  installControlParityFixture,
} from "./control-parity-fixture-support";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-control-parity-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-control-parity-home-"));
const APPROVAL_TOKEN = "saa-6404-approval-token";

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__APPROVAL__TOKEN = APPROVAL_TOKEN;
process.env.HARNESS__APPROVAL__ACTOR = "saa-6404-human";
process.env.HARNESS__APPROVAL__BROKER = "true";
process.env.HARNESS__SECRETS__KEY_SECRET = "saa-6404-integration-master-key";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const ALLOW_ALL_POLICY = {
  policyRev: "pv_saa_6404_allow_all",
  defaultProfile: "test",
  profiles: [
    {
      id: "test",
      mode: "allowlist",
      allow: ["*"],
      deny: [],
      channels: {
        tool: { allow: ["*"], deny: [] },
        command: { allow: ["*"], deny: [] },
        voice: { allow: ["*"], deny: [] },
      },
    },
  ],
};

async function eventually<T>(
  check: () => Promise<T | undefined> | T | undefined,
  timeoutMs = 10000
): Promise<T> {
  const started = Date.now();
  let last: T | undefined;
  while (Date.now() - started < timeoutMs) {
    last = await check();
    if (last !== undefined && last !== null && (last as unknown) !== false) {
      return last;
    }
    await sleep(50);
  }
  throw new Error("condition was not met before timeout");
}

describe("harness server integration: SAA-6394 harness control parity", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let control: any;
  let approvalSeq = 0;

  beforeAll(async () => {
    installControlParityFixture();
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-6404-control-parity" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT, join(process.cwd(), "node_modules")],
      enabledPlugins: [
        CONTROL_PARITY_FIXTURE_ID,
        "@decaf-ts/harness-control",
        "@decaf-ts/harness-providers",
      ],
    });
    baseUrl = serverUrl(server);
    control = await libService<any>("harness-control");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__APPROVAL__TOKEN;
    delete process.env.HARNESS__APPROVAL__ACTOR;
    delete process.env.HARNESS__APPROVAL__BROKER;
    delete process.env.HARNESS__SECRETS__KEY_SECRET;
  });

  async function describeControl(body: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
    const response = await postJson(
      `${baseUrl}/control/v1/describe`,
      body,
      headers
    );
    expect(response.status).toBe(200);
    return response.body as Record<string, any>;
  }

  async function controlEnvelope(
    kind: "execute" | "query",
    body: Record<string, unknown>,
    headers: Record<string, string> = {}
  ) {
    return postJson(
      `${baseUrl}/control/v1/${kind}`,
      { v: DCP_VERSION, kind, ...body },
      headers
    );
  }

  async function executeControl(
    body: Record<string, unknown>,
    headers: Record<string, string> = {},
    expectedStatus = 200
  ) {
    const response = await controlEnvelope("execute", body, headers);
    expect(
      response.status,
      `execute ${String(body.op)} -> ${response.status} ${response.text}`
    ).toBe(expectedStatus);
    return response.body as Record<string, any>;
  }

  async function queryControl(
    body: Record<string, unknown>,
    headers: Record<string, string> = {}
  ) {
    const response = await controlEnvelope("query", body, headers);
    expect(
      response.status,
      `query ${String(body.query)} -> ${response.status} ${response.text}`
    ).toBe(200);
    return response.body as Record<string, any>;
  }

  async function approveControlOp(
    surface: string,
    op: string,
    args: Record<string, unknown>,
    binding: {
      target?: string | null;
      channel?: string;
      principal?: string;
    } = {}
  ): Promise<string> {
    const broker = await libService<any>("harness-approval-broker");
    const before = new Set<string>(broker.pending().map((entry: any) => entry.id));
    const pendingPromise = broker.request({
      tool: {
        name: "control_execute",
        description: "control execute",
        parameters: { type: "object", additionalProperties: true },
      },
      call: {
        id: `saa-6404-approval-${++approvalSeq}`,
        name: "control_execute",
        args: { surface, op, args },
      },
      binding: {
        surface,
        op,
        args,
        target: binding.target ?? null,
        channel: binding.channel ?? "tool",
        principal: binding.principal ?? "local",
      },
    });
    const record = await eventually(() =>
      broker
        .pending()
        .find(
          (entry: any) =>
            !before.has(entry.id) && entry.tool === "control_execute"
        )
    );
    const approved = await postJson(
      `${baseUrl}/approvals/${record.id}`,
      { approved: true },
      { "x-harness-approval-token": APPROVAL_TOKEN }
    );
    expect(
      [200, 201],
      `approve ${op} -> ${approved.status} ${approved.text}`
    ).toContain(approved.status);
    expect(approved.body.status).toBe("approved");
    await pendingPromise;
    return record.id;
  }

  async function executeApproved(
    surface: string,
    op: string,
    args: Record<string, unknown>,
    headers: Record<string, string> = {}
  ) {
    const approvalId = await approveControlOp(surface, op, args);
    return executeControl({ surface, op, args, approvalId }, headers);
  }

  function surfaceFrom(described: Record<string, any>, id: string) {
    return described.result.surfaces.find((entry: any) => entry.id === id);
  }

  async function surfaceIds(): Promise<string[]> {
    const described = await describeControl({ detail: "compact" });
    return described.result.surfaces.map((entry: any) => entry.id);
  }

  it("describes the derived core and plugin surfaces, allows reads and denies mutations by default", async () => {
    const described = await describeControl({ detail: "full" });
    const ids = described.result.surfaces.map((entry: any) => entry.id);
    for (const id of [
      "project",
      "workspace",
      "session",
      "credential",
      "settings",
      "inbox",
      "agent",
      "skill",
      "plugin",
      "ai",
      "budget",
      "integration",
      "attachment",
      "files",
      "harness-control-parity-fixture",
    ]) {
      expect(ids, `surface ${id}`).toContain(id);
    }

    const project = surfaceFrom(described, "project");
    for (const op of ["project.list", "project.get"]) {
      expect(project.ops[op], op).toBeDefined();
    }
    expect(project.ops["project.list"].risk).toBe("read");
    // Default policy hides guarded mutations from the manifest.
    expect(project.ops["project.create"]).toBeUndefined();

    const fixture = surfaceFrom(described, CONTROL_PARITY_FIXTURE_ID);
    for (const op of [
      `${CONTROL_PARITY_FIXTURE_ID}.ping`,
      `${CONTROL_PARITY_FIXTURE_ID}.headers`,
      `${CONTROL_PARITY_FIXTURE_ID}.secure`,
      `${CONTROL_PARITY_FIXTURE_ID}.credential-get`,
    ]) {
      expect(fixture.ops[op], op).toBeDefined();
    }
    expect(fixture.ops[`${CONTROL_PARITY_FIXTURE_ID}.echo`]).toBeUndefined();

    // Merged shared surfaces carry both built-in and derived route ops.
    const inbox = surfaceFrom(described, "inbox");
    expect(inbox.ops["inbox.list"]).toBeDefined();
    expect(inbox.ops["inbox.pending"]).toBeDefined();
    expect(inbox.ops["inbox.answer"]).toBeUndefined();
    const approval = surfaceFrom(described, "approval");
    expect(approval.ops["approval.list"]).toBeDefined();
    expect(approval.ops["approval.respond"]).toBeUndefined();
    expect(approval.ops["approval.create-session"]).toBeUndefined();
    const usage = surfaceFrom(described, "usage");
    expect(usage.ops["usage.cost.summary"]).toBeDefined();
    expect(usage.ops["usage.rows"]).toBeDefined();

    // Default policy allows reads.
    for (const [surface, op, args] of [
      ["project", "project.list", {}],
      ["workspace", "workspace.list", {}],
      ["session", "session.list", {}],
      ["settings", "settings.get", {}],
      ["plugin", "plugin.list", {}],
    ] as const) {
      const result = await executeControl({ surface, op, args });
      expect(result.ok, op).toBe(true);
    }
    const queried = await queryControl({
      surface: "project",
      query: "project.list",
      args: {},
    });
    expect(queried.ok).toBe(true);
    expect(Array.isArray(queried.result)).toBe(true);

    // Default policy denies mutations before any controller invocation.
    const denied = await executeControl(
      {
        surface: "project",
        op: "project.create",
        args: { body: { name: "Denied", key: "DENY", visibility: "private" } },
      },
      {},
      403
    );
    expect(denied.error.code).toBe("POLICY_DENIED");

    // Under allow-all the manifest exposes the guarded mutations and their
    // guarded/admin/approval defaults.
    control.replacePolicy(ALLOW_ALL_POLICY);
    const full = await describeControl({ detail: "full" });
    const fullProject = surfaceFrom(full, "project");
    for (const op of [
      "project.list",
      "project.get",
      "project.create",
      "project.update",
      "project.delete",
      "project.assign-workspace",
      "project.clear-workspace",
    ]) {
      expect(fullProject.ops[op], op).toBeDefined();
    }
    expect(fullProject.ops["project.create"]).toMatchObject({
      risk: "guarded",
      tier: "admin",
      requiresApproval: true,
    });
    const fullFixture = surfaceFrom(full, CONTROL_PARITY_FIXTURE_ID);
    for (const op of [
      `${CONTROL_PARITY_FIXTURE_ID}.ping`,
      `${CONTROL_PARITY_FIXTURE_ID}.headers`,
      `${CONTROL_PARITY_FIXTURE_ID}.secure`,
      `${CONTROL_PARITY_FIXTURE_ID}.echo`,
      `${CONTROL_PARITY_FIXTURE_ID}.credential-get`,
      `${CONTROL_PARITY_FIXTURE_ID}.save-settings`,
    ]) {
      expect(fullFixture.ops[op], op).toBeDefined();
    }
    expect(fullFixture.ops[`${CONTROL_PARITY_FIXTURE_ID}.echo`]).toMatchObject({
      risk: "guarded",
      tier: "admin",
      requiresApproval: true,
    });
    const fullCredential = surfaceFrom(full, "credential");
    for (const op of [
      "credential.list-organization",
      "credential.get",
      "credential.create-organization",
      "credential.update",
      "credential.delete",
      "credential.effective-organization",
    ]) {
      expect(fullCredential.ops[op], op).toBeDefined();
    }
    const fullSession = surfaceFrom(full, "session");
    expect(fullSession.ops["session.approvals"]).toBeDefined();
    const fullApproval = surfaceFrom(full, "approval");
    expect(fullApproval.ops["approval.list"]).toBeDefined();
    expect(fullApproval.ops["approval.respond"]).toBeUndefined();
    expect(fullApproval.ops["approval.create-session"]).toBeUndefined();
  });

  it("enforces allow-all policy, host approval and core CRUD round-trips with redaction", async () => {
    control.replacePolicy(ALLOW_ALL_POLICY);

    // Guarded op still requires host approval under allow-all.
    const approvalRequired = await executeControl(
      {
        surface: "project",
        op: "project.create",
        args: { body: { name: "Needs Approval", key: "NA", visibility: "private" } },
      },
      {},
      403
    );
    expect(approvalRequired.error.code).toBe("APPROVAL_REQUIRED");
    expect(approvalRequired.error.details).toMatchObject({
      approvalRequired: true,
      surface: "project",
      op: "project.create",
      risk: "guarded",
      tier: "admin",
      approvalSurface: "host",
    });

    const projectBody = {
      name: "Parity Project",
      key: "PARITY",
      description: "control parity",
      visibility: "private",
    };
    const createdProject = await executeApproved("project", "project.create", {
      body: projectBody,
    });
    expect(createdProject.ok).toBe(true);
    const projectId = String(createdProject.result.id);
    expect(createdProject.result).toMatchObject({
      name: "Parity Project",
      key: "PARITY",
    });

    const projectList = await queryControl({
      surface: "project",
      query: "project.list",
      args: {},
    });
    expect(projectList.result.map((entry: any) => entry.id)).toContain(projectId);
    const projectGet = await queryControl({
      surface: "project",
      query: "project.get",
      args: { id: projectId },
    });
    expect(projectGet.result.id).toBe(projectId);

    const updatedProject = await executeApproved("project", "project.update", {
      id: projectId,
      body: { name: "Parity Project Renamed" },
    });
    expect(updatedProject.result.name).toBe("Parity Project Renamed");

    const workspaceCreated = await executeApproved("workspace", "workspace.create", {
      body: { path: workspaceRoot, title: "Parity Workspace" },
    });
    expect(workspaceCreated.ok).toBe(true);
    const workspaceId = String(
      workspaceCreated.result.workspace?.workspaceId ??
        workspaceCreated.result.workspaceId
    );
    expect(workspaceId).toContain("workspace-");

    const assigned = await executeApproved("project", "project.assign-workspace", {
      id: projectId,
      body: { workspaceId },
    });
    expect(assigned.result.workspaceId).toBe(workspaceId);
    const cleared = await executeApproved("project", "project.clear-workspace", {
      id: projectId,
    });
    expect(cleared.result.workspaceId).toBeUndefined();

    const sessionCreated = await executeApproved("session", "session.create", {
      title: "Parity Session",
    });
    expect(sessionCreated.ok).toBe(true);
    const sessionId = String(
      sessionCreated.result.sessionId ?? sessionCreated.result.id
    );
    expect(sessionId.length).toBeGreaterThan(0);
    const sessionDetail = await queryControl({
      surface: "session",
      query: "session.detail",
      args: { id: sessionId },
    });
    expect(String(sessionDetail.result.sessionId ?? sessionDetail.result.id)).toBe(
      sessionId
    );
    const renamed = await executeApproved("session", "session.patch", {
      id: sessionId,
      body: { title: "Parity Session Renamed" },
    });
    expect(renamed.ok).toBe(true);

    const credentialCreated = await executeApproved(
      "credential",
      "credential.create-organization",
      {
        body: {
          key: "PARITY_KEY",
          secretRef: "secretRef:PARITY_KEY",
          description: "parity credential",
        },
      }
    );
    expect(credentialCreated.ok).toBe(true);
    expect(credentialCreated.result).toMatchObject({
      key: "PARITY_KEY",
      secretRef: "secretRef:PARITY_KEY",
    });
    expect(JSON.stringify(credentialCreated.result)).not.toMatch(
      /"(value|secretValue|secret|plaintext|password|apiKey)"/
    );
    const credentialId = String(credentialCreated.result.id);
    const credentialEffective = await queryControl({
      surface: "credential",
      query: "credential.effective-organization",
      args: { key: "PARITY_KEY" },
    });
    expect(credentialEffective.result.binding.secretRef).toBe("secretRef:PARITY_KEY");
    expect(JSON.stringify(credentialEffective.result)).not.toMatch(
      /"(value|secretValue|secret|plaintext|password|apiKey)"/
    );
    const credentialUpdated = await executeApproved(
      "credential",
      "credential.update",
      {
        id: credentialId,
        body: { description: "updated parity credential" },
      }
    );
    expect(credentialUpdated.result.description).toBe(
      "updated parity credential"
    );
    const credentialDeleted = await executeApproved("credential", "credential.delete", {
      id: credentialId,
    });
    expect(credentialDeleted.result).toEqual({ deleted: true });

    const deletedProject = await executeApproved("project", "project.delete", {
      id: projectId,
    });
    expect(deletedProject.result).toEqual({ id: projectId, deleted: true });
    const afterDelete = await queryControl({
      surface: "project",
      query: "project.list",
      args: {},
    });
    expect(afterDelete.result.map((entry: any) => entry.id)).not.toContain(projectId);

    // Audited decisions include denials and allows, without caller headers/tokens.
    const auditJson = JSON.stringify(control.audit.all());
    expect(auditJson).toContain("project.create");
    expect(auditJson).toContain('"decision":"deny"');
    expect(auditJson).not.toContain(APPROVAL_TOKEN);
  });

  it("forwards HTTP caller headers to controller routes, fails closed without them, and redacts credential results", async () => {
    control.replacePolicy(ALLOW_ALL_POLICY);
    const surface = CONTROL_PARITY_FIXTURE_ID;
    const headers = {
      authorization: "Bearer parity-host-token",
      "x-harness-approval-token": "parity-approval-header",
      "x-harness-approval-pin": "4321",
    };

    const echoed = await executeControl(
      { surface, op: `${surface}.headers`, args: {} },
      headers
    );
    expect(echoed.result).toEqual({
      authorization: "Bearer parity-host-token",
      approvalToken: "parity-approval-header",
      approvalPin: "4321",
    });

    const toolHeaders = await executeControl({
      surface,
      op: `${surface}.headers`,
      args: {},
    });
    expect(toolHeaders.result).toEqual({
      authorization: null,
      approvalToken: null,
      approvalPin: null,
    });

    const closed = await executeControl(
      { surface, op: `${surface}.secure`, args: {} },
      {},
      403
    );
    expect(closed.error.code).toBe("POLICY_DENIED");

    const authorized = await executeControl(
      { surface, op: `${surface}.secure`, args: {} },
      { authorization: "Bearer parity-host-token" }
    );
    expect(authorized.result).toEqual({
      authorized: true,
      authorization: "Bearer parity-host-token",
    });

    const redacted = await executeControl({
      surface,
      op: `${surface}.credential-get`,
      args: { id: "cred-1" },
    });
    expect(redacted.result).toEqual({
      id: "cred-1",
      key: "PARITY_CREDENTIAL",
      secretRef: "secretRef:PARITY_CREDENTIAL",
      nested: { label: "kept" },
    });
    expect(redacted.text ?? "").not.toContain("sk-live-parity-secret");

    const fixtureMutation = await executeApproved(surface, `${surface}.echo`, {
      body: { message: "hello parity" },
    });
    expect(fixtureMutation.result).toEqual({
      echoed: { message: "hello parity" },
      version: 1,
    });

    // Protected settings keys are refused even under allow-all and approval.
    const protectedArgs = {
      body: { values: { apiKey: "sk-live", security: { mode: "open" } } },
    };
    const approvalId = await approveControlOp(
      surface,
      `${surface}.save-settings`,
      protectedArgs
    );
    const protectedDenied = await executeControl(
      {
        surface,
        op: `${surface}.save-settings`,
        args: protectedArgs,
        approvalId,
      },
      {},
      403
    );
    expect(protectedDenied.error.code).toBe("POLICY_DENIED");

    const benign = await executeApproved(surface, `${surface}.save-settings`, {
      body: { values: { apiKey: "sk-live", model: "m1" } },
    });
    expect(benign.ok).toBe(true);

    // The control plugin cannot enable/disable/configure itself through control.
    for (const op of ["plugin.disable", "plugin.enable"]) {
      const args = { id: "control" };
      const id = await approveControlOp("plugin", op, args);
      const denied = await executeControl(
        { surface: "plugin", op, args, approvalId: id },
        {},
        403
      );
      expect(denied.error.code).toBe("POLICY_DENIED");
    }
  });

  it("removes and restores plugin controller route ops on disable/enable without restart", async () => {
    control.replacePolicy(ALLOW_ALL_POLICY);
    const surface = CONTROL_PARITY_FIXTURE_ID;
    expect(await surfaceIds()).toContain(surface);

    const disabled = await postJson(
      `${baseUrl}/plugins/${encodeURIComponent(surface)}/disable`
    );
    expect(disabled.status).toBe(201);
    await eventually(async () => !(await surfaceIds()).includes(surface));
    expect(control.hasSurface(surface)).toBe(false);
    expect(await surfaceIds()).toContain("project");

    const enabled = await postJson(
      `${baseUrl}/plugins/${encodeURIComponent(surface)}/enable`
    );
    expect(enabled.status).toBe(201);
    await eventually(async () => (await surfaceIds()).includes(surface));
    const described = await describeControl({
      surface,
      detail: "full",
    });
    const restored = surfaceFrom(described, surface);
    expect(restored.ops[`${surface}.ping`]).toBeDefined();
    expect(restored.ops[`${surface}.echo`]).toBeDefined();
    const ping = await executeControl({
      surface,
      op: `${surface}.ping`,
      args: {},
    });
    expect(ping.result).toEqual({ ok: true, version: 1 });
  });

  it("enforces bound real-broker approvals: replay, mismatch and self-approval deny", async () => {
    control.replacePolicy(ALLOW_ALL_POLICY);
    const surface = CONTROL_PARITY_FIXTURE_ID;
    const echoOp = `${surface}.echo`;
    const broker = await libService<any>("harness-approval-broker");

    const replayArgs = { body: { message: "bound once" } };
    const replayId = await approveControlOp(surface, echoOp, replayArgs);
    const first = await executeControl({
      surface,
      op: echoOp,
      args: replayArgs,
      approvalId: replayId,
    });
    expect(first.ok).toBe(true);
    expect(broker.get(replayId)).toMatchObject({ status: "consumed" });
    const replay = await executeControl(
      { surface, op: echoOp, args: replayArgs, approvalId: replayId },
      {},
      403
    );
    expect(replay.error.code).toBe("APPROVAL_DENIED");
    expect(replay.error.details?.singleUse).toBe(true);

    const mismatchArgsId = await approveControlOp(surface, echoOp, {
      body: { message: "bound args" },
    });
    const mismatchArgs = await executeControl(
      {
        surface,
        op: echoOp,
        args: { body: { message: "different args" } },
        approvalId: mismatchArgsId,
      },
      {},
      403
    );
    expect(mismatchArgs.error.code).toBe("APPROVAL_DENIED");

    const targetBoundId = await approveControlOp(
      surface,
      echoOp,
      { body: { message: "target bound" } },
      { target: "t-1" }
    );
    const missingTarget = await executeControl(
      {
        surface,
        op: echoOp,
        args: { body: { message: "target bound" } },
        approvalId: targetBoundId,
      },
      {},
      403
    );
    expect(missingTarget.error.code).toBe("APPROVAL_DENIED");

    const nullTargetId = await approveControlOp(surface, echoOp, {
      body: { message: "no target" },
    });
    const unexpectedTarget = await executeControl(
      {
        surface,
        op: echoOp,
        args: { body: { message: "no target" } },
        target: "t-1",
        approvalId: nullTargetId,
      },
      {},
      403
    );
    expect(unexpectedTarget.error.code).toBe("APPROVAL_DENIED");

    const channelId = await approveControlOp(
      surface,
      echoOp,
      { body: { message: "channel bound" } },
      { channel: "voice" }
    );
    const channelMismatch = await executeControl(
      {
        surface,
        op: echoOp,
        args: { body: { message: "channel bound" } },
        approvalId: channelId,
      },
      {},
      403
    );
    expect(channelMismatch.error.code).toBe("APPROVAL_DENIED");

    const principalId = await approveControlOp(
      surface,
      echoOp,
      { body: { message: "principal bound" } },
      { principal: "other-user" }
    );
    const principalMismatch = await executeControl(
      {
        surface,
        op: echoOp,
        args: { body: { message: "principal bound" } },
        approvalId: principalId,
      },
      {},
      403
    );
    expect(principalMismatch.error.code).toBe("APPROVAL_DENIED");

    const selfArgs = { body: { message: "self approved" } };
    const selfId = await approveControlOp(surface, echoOp, selfArgs, {
      principal: "saa-6404-human",
    });
    const selfError = await control
      .execute(
        {
          v: DCP_VERSION,
          kind: "execute",
          surface,
          op: echoOp,
          args: selfArgs,
          approvalId: selfId,
        },
        { principal: "saa-6404-human", channel: "tool" }
      )
      .then(() => undefined)
      .catch((error: any) => error);
    expect(selfError?.controlCode ?? selfError?.code).toBe("APPROVAL_DENIED");
  });

  it("accepts provider settings apiKey writes under approval without returning the key", async () => {
    control.replacePolicy(ALLOW_ALL_POLICY);
    const described = await describeControl({ detail: "full" });
    const providers = surfaceFrom(described, "providers");
    expect(providers, "providers plugin surface").toBeDefined();
    expect(providers.ops["providers.providers.create"]).toBeDefined();

    const createBody = {
      id: "parity-provider",
      label: "Parity Provider",
      baseUrl: "https://api.example.com/v1",
      models: ["parity-model-a"],
      defaultModel: "parity-model-a",
      enabled: false,
      apiKey: "sk-live-parity-provider-secret",
    };
    const created = await executeApproved(
      "providers",
      "providers.providers.create",
      { body: createBody }
    );
    expect(created.ok).toBe(true);
    expect(created.result).toMatchObject({
      id: "parity-provider",
      hasCredential: true,
    });
    expect(JSON.stringify(created.result)).not.toContain(
      "sk-live-parity-provider-secret"
    );
    expect(created.result.apiKey).toBeUndefined();

    const saved = await executeApproved("providers", "providers.save-settings", {
      id: "parity-provider",
      body: {
        values: {
          label: "Parity Provider Settings",
          apiKey: "sk-live-parity-provider-secret-2",
        },
      },
    });
    expect(saved.ok).toBe(true);
    expect(JSON.stringify(saved.result)).not.toContain(
      "sk-live-parity-provider-secret"
    );
    expect(saved.result.apiKey).toBeUndefined();
    expect(saved.result.hasCredential).toBe(true);

    const listed = await queryControl({
      surface: "providers",
      query: "providers.providers.list",
      args: {},
    });
    expect(JSON.stringify(listed.result)).not.toContain(
      "sk-live-parity-provider-secret"
    );
    expect(
      listed.result.some((entry: any) => entry.id === "parity-provider")
    ).toBe(true);
  });
});
