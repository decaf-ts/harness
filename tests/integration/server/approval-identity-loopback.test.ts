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

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-approval-identity-ws-")
);
const harnessHome = mkdtempSync(
  join(tmpdir(), "harness-approval-identity-home-")
);

const AUTH_ENV_KEYS = [
  "HARNESS__APPROVAL__TOKEN",
  "HARNESS__APPROVAL__ACTOR",
  "HARNESS__APPROVAL__NONCE_TTL_MS",
  "HARNESS__AUTH__TOKEN",
  "HARNESS__HOST__TOKEN",
  "HARNESS__HOST__DESKTOP_SECRET",
  "HARNESS__HOST__DESKTOP__SECRET",
];
const previousAuthEnv = new Map(
  AUTH_ENV_KEYS.map((name) => [name, process.env[name]])
);
for (const name of AUTH_ENV_KEYS) delete process.env[name];

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__APPROVAL__BROKER = "true";

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: human-only approval identity (SAA-4861)", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let registry: LibToolRegistry;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-4861-approval-identity" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
    registry = await libService<LibToolRegistry>("harness-tools");
    registry.register({
      name: "probe_human_only_tool",
      description: "Probe tool requiring broker approval",
      parameters: { type: "object", additionalProperties: true },
      requiresApproval: true,
      definition() {
        return {
          name: "probe_human_only_tool",
          description: "Probe tool requiring broker approval",
          parameters: this.parameters,
          requiresApproval: true,
        };
      },
      async execute() {
        return { content: "human-approved-body" };
      },
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    for (const name of AUTH_ENV_KEYS) {
      const value = previousAuthEnv.get(name);
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    delete process.env.HARNESS__APPROVAL__BROKER;
  });

  async function pendingApproval(
    title: string,
    callId: string
  ): Promise<{
    sessionId: string;
    id: string;
    execution: Promise<any[]>;
  }> {
    const session = await postJson<Record<string, any>>(`${baseUrl}/sessions`, {
      title,
    });
    expect(session.status).toBe(201);
    const sessionId = String(session.body.sessionId);
    const execution = registry.execute(sessionId, [
      { id: callId, name: "probe_human_only_tool", args: {} },
    ]);
    let pending: Array<Record<string, any>> = [];
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const response = await request<Array<Record<string, any>>>(
        `${baseUrl}/approvals`
      );
      expect(response.status).toBe(200);
      pending = response.body;
      if (pending.length) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(pending).toHaveLength(1);
    return { sessionId, id: String(pending[0].id), execution };
  }

  it("denies anonymous approval once a credential is configured, then accepts a single-use nonce", async () => {
    const approvalToken = "saa-4861-loopback-approval-token";
    const approvalActor = "saa-4861-human";
    process.env.HARNESS__APPROVAL__TOKEN = approvalToken;
    process.env.HARNESS__APPROVAL__ACTOR = approvalActor;
    const first = await pendingApproval("human-only allow", "human-allow-1");

    const snapshot = await request<Record<string, any>>(
      `${baseUrl}/approvals/${first.id}`
    );
    expect(snapshot.status).toBe(200);
    expect(snapshot.body.status).toBe("pending");

    const unauthenticated = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/${first.id}`,
      { approved: true, actor: "web-human", human: true }
    );
    expect(unauthenticated.status).toBe(401);
    expect((await request(`${baseUrl}/approvals/${first.id}`)).body.status).toBe(
      "pending"
    );

    const unauthSession = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/session`,
      {}
    );
    expect(unauthSession.status).toBe(401);

    const wrongTokenSession = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/session`,
      {},
      { "x-harness-approval-token": "wrong-approval-token" }
    );
    expect(wrongTokenSession.status).toBe(401);

    const staticHeaders = { "x-harness-approval-token": approvalToken };

    const issued = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/session`,
      {},
      staticHeaders
    );
    expect(issued.status).toBe(201);
    expect(issued.body.actor).toBe(approvalActor);
    expect(issued.body.header).toBe("x-harness-approval-token");
    expect(issued.body.singleUse).toBe(true);
    expect(typeof issued.body.token).toBe("string");
    expect(issued.body.token).not.toBe(approvalToken);
    expect(issued.body.expiresAt).toBeGreaterThan(Date.now());

    const nonceHeaders = {
      "x-harness-approval-token": String(issued.body.token),
    };
    const approved = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/${first.id}`,
      { approved: true, actor: "spoofed-attacker" },
      nonceHeaders
    );
    expect(approved.status).toBe(201);
    expect(approved.body.status).toBe("approved");
    expect(approved.body.decision.actor).toBe(approvalActor);

    const [result] = await first.execution;
    expect(result.isError).toBe(false);
    expect(result.content).toBe("human-approved-body");

    const second = await pendingApproval("human-only replay", "human-replay-1");
    const replay = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/${second.id}`,
      { approved: false, actor: approvalActor },
      nonceHeaders
    );
    expect(replay.status).toBe(401);
    expect((await request(`${baseUrl}/approvals/${second.id}`)).body.status).toBe(
      "pending"
    );

    const secondIssued = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/session`,
      {},
      staticHeaders
    );
    expect(secondIssued.status).toBe(201);
    const rejected = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/${second.id}`,
      { approved: false, actor: approvalActor, reason: "denied by human" },
      { "x-harness-approval-token": String(secondIssued.body.token) }
    );
    expect(rejected.status).toBe(201);
    expect(rejected.body.status).toBe("rejected");
    expect(rejected.body.decision.actor).toBe(approvalActor);

    const [deniedResult] = await second.execution;
    expect(deniedResult.isError).toBe(true);
    expect(deniedResult.error?.code).toBe("APPROVAL_REJECTED");
  });
});
