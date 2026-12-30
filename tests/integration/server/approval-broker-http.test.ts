import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-approval-broker-http-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-approval-broker-home-"));

const APPROVAL_TOKEN = "saa-4861-approval-broker-token";
const APPROVAL_ACTOR = "saa-4861-human-reviewer";
const approvalHeaders = { "x-harness-approval-token": APPROVAL_TOKEN };

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__APPROVAL__BROKER = "true";
process.env.HARNESS__APPROVAL__TOKEN = APPROVAL_TOKEN;
process.env.HARNESS__APPROVAL__ACTOR = APPROVAL_ACTOR;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: approval broker endpoints and diagnostics", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let registry: LibToolRegistry;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-4805-approval-broker" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
    registry = await libService<LibToolRegistry>("harness-tools");
    registry.register({
      name: "probe_broker_tool",
      description: "Probe tool requiring broker approval",
      parameters: { type: "object", additionalProperties: true },
      requiresApproval: true,
      definition() {
        return {
          name: "probe_broker_tool",
          description: "Probe tool requiring broker approval",
          parameters: this.parameters,
          requiresApproval: true,
        };
      },
      async execute() {
        return { content: "broker-approved-body" };
      },
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__APPROVAL__BROKER;
    delete process.env.HARNESS__APPROVAL__TOKEN;
    delete process.env.HARNESS__APPROVAL__ACTOR;
  });

  it("reports the approval channel as interactive on plugins and allows human approval via /approvals", async () => {
    const plugins = await request<Array<Record<string, any>>>(
      `${baseUrl}/plugins`
    );
    expect(plugins.status).toBe(200);
    expect(plugins.body.length).toBeGreaterThan(0);
    for (const plugin of plugins.body) {
      expect(plugin.approvalChannel).toBe("interactive");
    }

    const session = await postJson<Record<string, any>>(`${baseUrl}/sessions`, {
      title: "broker approval",
    });
    expect(session.status).toBe(201);
    const sessionId = String(session.body.sessionId);

    const execution = registry.execute(sessionId, [
      { id: "broker-call-1", name: "probe_broker_tool", args: { task: "demo" } },
    ]);
    let pending: Array<Record<string, any>> = [];
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const response = await request<Array<Record<string, any>>>(
        `${baseUrl}/approvals`
      );
      expect(response.status).toBe(200);
      pending = response.body;
      if (pending.length) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(pending).toHaveLength(1);
    const id = String(pending[0].id);
    expect(pending[0].tool).toBe("probe_broker_tool");

    const snapshot = await request<Record<string, any>>(
      `${baseUrl}/approvals/${id}`
    );
    expect(snapshot.status).toBe(200);
    expect(snapshot.body.status).toBe("pending");
    expect(snapshot.body.request.args).toMatchObject({ task: "demo" });

    const unauthenticated = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/${id}`,
      { approved: true, actor: APPROVAL_ACTOR }
    );
    expect(unauthenticated.status).toBe(401);
    expect((await request(`${baseUrl}/approvals/${id}`)).body.status).toBe(
      "pending"
    );

    const wrongToken = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/${id}`,
      { approved: true, actor: APPROVAL_ACTOR },
      { "x-harness-approval-token": "wrong-approval-token" }
    );
    expect(wrongToken.status).toBe(401);
    expect((await request(`${baseUrl}/approvals/${id}`)).body.status).toBe(
      "pending"
    );

    const invalid = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/${id}`,
      { approved: "true" },
      approvalHeaders
    );
    expect(invalid.status).toBe(400);
    expect((await request(`${baseUrl}/approvals/${id}`)).body.status).toBe(
      "pending"
    );

    const approved = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/${id}`,
      { approved: true, actor: "spoofed-attacker" },
      approvalHeaders
    );
    expect(approved.status).toBe(201);
    expect(approved.body.status).toBe("approved");
    expect(approved.body.decision.actor).toBe(APPROVAL_ACTOR);

    const [result] = await execution;
    expect(result.isError).toBe(false);
    expect(result.content).toBe("broker-approved-body");
    expect((await request<Array<Record<string, any>>>(`${baseUrl}/approvals`)).body).toHaveLength(0);

    const missing = await request(`${baseUrl}/approvals/does-not-exist`);
    expect(missing.status).toBe(404);
  });

  it("denies a tool when the human rejects the broker request", async () => {
    const session = await postJson<Record<string, any>>(`${baseUrl}/sessions`, {
      title: "broker rejection",
    });
    const sessionId = String(session.body.sessionId);
    const execution = registry.execute(sessionId, [
      { id: "broker-call-2", name: "probe_broker_tool", args: {} },
    ]);
    let pending: Array<Record<string, any>> = [];
    for (let attempt = 0; attempt < 50; attempt += 1) {
      pending = (
        await request<Array<Record<string, any>>>(`${baseUrl}/approvals`)
      ).body;
      if (pending.length) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(pending).toHaveLength(1);
    const id = String(pending[0].id);
    const rejected = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/${id}`,
      { approved: false, actor: "spoofed-attacker", reason: "not now" },
      approvalHeaders
    );
    expect(rejected.status).toBe(201);
    expect(rejected.body.status).toBe("rejected");
    expect(rejected.body.decision.actor).toBe(APPROVAL_ACTOR);
    const [result] = await execution;
    expect(result.isError).toBe(true);
    expect(result.error?.code).toBe("APPROVAL_REJECTED");
    expect(result.content).toContain("not now");
  });
});
