import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import {
  bootHarness,
  postJson,
  request,
  serverUrl,
} from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-generated-routes-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-generated-routes-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

const GENERATED_ROUTES = [
  "/harness-workflows",
  "/harness-workflow-versions",
  "/harness-workflow-runs",
  "/harness-agent-profiles",
  "/harness-agent-profile-versions",
];

const validDocument = {
  nodes: [
    { id: "trigger", kind: "trigger" as const },
    { id: "notify", kind: "notify" as const, message: "{{input}}" },
  ],
  edges: [{ from: "trigger", to: "notify" }],
  entry: "trigger",
};

describe("generated CRUD exposure and validate endpoint (M-3, O-1)", () => {
  let server: HarnessServer;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-3330-generated-routes" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    rmSync(workspaceRoot, { recursive: true, force: true });
    rmSync(harnessHome, { recursive: true, force: true });
  });

  it("no longer exposes generated for-nest CRUD routes for the Studio/workflow models", async () => {
    for (const route of GENERATED_ROUTES) {
      const response = await request(`${baseUrl}${route}`);
      expect(response.status).toBe(404);
    }
  });

  it("still serves the hand-written /workflows and /agents controllers", async () => {
    const workflows = await request(`${baseUrl}/workflows`);
    expect(workflows.status).toBe(200);
    expect(Array.isArray(workflows.body)).toBe(true);

    const agents = await request(`${baseUrl}/agents`);
    expect(agents.status).toBe(200);
    expect(Array.isArray(agents.body)).toBe(true);
  });

  it("POST /workflows/:id/validate returns a validation result, not a WorkflowView", async () => {
    const created = await postJson<{ id: string }>(`${baseUrl}/workflows`, {
      name: "Validate me",
      document: validDocument,
    });
    expect(created.status).toBe(201);
    const workflowId = created.body.id;

    const validated = await postJson<Record<string, any>>(
      `${baseUrl}/workflows/${workflowId}/validate`,
      {}
    );
    expect(validated.status).toBe(201);

    const body = validated.body;
    expect(typeof body.valid).toBe("boolean");
    expect(body.valid).toBe(true);
    expect(Array.isArray(body.issues)).toBe(true);
    expect(body.issues).toHaveLength(0);
    expect(body.order).toEqual(["trigger", "notify"]);
    expect(body.badge).toBe("deterministic");
    expect(body.mix).toMatchObject({ badge: "deterministic", total: 2 });

    // A WorkflowView would carry the persisted document and metadata; a
    // validation result must not.
    expect("document" in body).toBe(false);
    expect("name" in body).toBe(false);
    expect("createdAt" in body).toBe(false);
  });

  it("POST /workflows/:id/validate reports issues for an invalid document", async () => {
    const created = await postJson<{ id: string }>(`${baseUrl}/workflows`, {
      name: "Invalid workflow",
      document: { nodes: [], edges: [] },
    });
    expect(created.status).toBe(201);

    const validated = await postJson<Record<string, any>>(
      `${baseUrl}/workflows/${created.body.id}/validate`,
      {}
    );
    expect(validated.status).toBe(201);
    expect(validated.body.valid).toBe(false);
    expect(Array.isArray(validated.body.issues)).toBe(true);
    expect(validated.body.issues.length).toBeGreaterThan(0);
    expect("document" in validated.body).toBe(false);
  });
});
