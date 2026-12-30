/**
 * @module harness/tests/integration/server/creator-plugin-runtime-apply.test
 * @summary Regression coverage for SAA-3773 (parent SAA-3766, criteria 2/3):
 * driving the real creator console `create -> plan -> build -> approve -> apply`
 * against the real harness server installs a scaffolded plugin, and a runtime
 * `POST /plugins/:id/enable` makes that scaffolded backend route answer live
 * without a restart. Creator rollback then removes the route again.
 *
 * The scaffolded package declares `panels` + `controllers`, registers the
 * derived backend route `/<slug>/ping` and a dock panel, so this proves the
 * creator apply path delivers a live route and contribution, not just files on
 * disk. The harness loader prefers the built local `plugins/creator` package
 * over the stale `node_modules` copy, so the current scaffold source is what
 * runs.
 *
 * Booting from `lib/esm` mirrors production: the real pre-router
 * `PluginHttpRegistry` middleware, the real `PluginLoaderService`, and the live
 * `isEnabled` gate are used, not a stand-in.
 */

import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const CREATOR_PLUGIN = "@decaf-ts/harness-creator";
const CREATOR_PACKAGE_ROOT = join(process.cwd(), "plugins", "creator");
const TARGET_PLUGIN = "harness-saa3780-localdemo";
const TARGET_SLUG = "harness-saa3780-localdemo";
const PING_PATH = `/${TARGET_SLUG}/ping`;

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-creator-runtime-apply-ws-")
);
// Inside the repository, so that the packages of the harness resolve from above the install folder: the test runner does not
// follow the link a scaffold installed elsewhere gets (that case: creator-scaffold.test.ts).
const harnessHome = mkdtempSync(
  join(process.cwd(), ".harness-creator-runtime-apply-home-")
);

const APPROVAL_TOKEN = "saa-4861-creator-runtime-approval-token";
const APPROVAL_ACTOR = "saa-4861-human";
const approvalHeaders = { "x-harness-approval-token": APPROVAL_TOKEN };

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__APPROVAL__TOKEN = APPROVAL_TOKEN;
process.env.HARNESS__APPROVAL__ACTOR = APPROVAL_ACTOR;

// An ambient ENCRYPTION_KEY unlocks the gated decaf subset at boot; this test
// only exercises the console/apply path, so drop it for determinism.
const AMBIENT_KEY_ENVS = ["ENCRYPTION_KEY", "CRYPTO__ENCRYPTION_KEY"];
const previousAmbientKeys = new Map(
  AMBIENT_KEY_ENVS.map((name) => [name, process.env[name]])
);
for (const name of AMBIENT_KEY_ENVS) delete process.env[name];

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

describe("harness server integration: creator runtime apply (SAA-3773)", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let requestId = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3773-creator-runtime" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [CREATOR_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__APPROVAL__TOKEN;
    delete process.env.HARNESS__APPROVAL__ACTOR;
    for (const [name, value] of previousAmbientKeys) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  it("boots the creator from the local built workspace package", async () => {
    const list = await request<
      Array<{ name: string; directory?: string; enabled?: boolean }>
    >(`${baseUrl}/plugins`);
    expect(list.status).toBe(200);
    const creator = list.body.find((plugin) => plugin.name === CREATOR_PLUGIN);
    expect(creator).toBeDefined();
    expect(creator?.enabled).toBe(true);
    // The loader prefers a built local workspace plugin over node_modules.
    expect(creator?.directory).toBe(CREATOR_PACKAGE_ROOT);
  });

  it("create -> plan -> build -> approve -> apply produces an installed (not yet enabled) plugin", async () => {
    const created = await postJson<Record<string, any>>(
      `${baseUrl}/creator/requests`,
      {
        prompt: `install the ${TARGET_PLUGIN} plugin`,
        action: "install",
        target: TARGET_PLUGIN,
      }
    );
    expect(created.status).toBe(201);
    expect(created.body.status).toBe("draft");
    requestId = String(created.body.id);
    expect(requestId.length).toBeGreaterThan(0);

    const planned = await postJson<Record<string, any>>(
      `${baseUrl}/creator/requests/${requestId}/plan`,
      {}
    );
    expect(planned.status).toBe(201);
    expect(planned.body.status).toBe("planned");
    expect(planned.body.plan?.pluginName).toBe(TARGET_PLUGIN);
    expect(planned.body.plan?.sourceKind).toBe("scaffold");

    const built = await postJson<Record<string, any>>(
      `${baseUrl}/creator/requests/${requestId}/build`,
      {}
    );
    expect(built.status).toBe(201);
    expect(built.body.status).toBe("preview");
    expect(built.body.preview?.fileCount).toBeGreaterThan(0);

    const unauthenticatedApprove = await postJson<Record<string, any>>(
      `${baseUrl}/creator/requests/${requestId}/approve`,
      { approved: true, actor: "tester" }
    );
    expect(unauthenticatedApprove.status).toBe(401);
    expect(
      (
        await request<Record<string, any>>(
          `${baseUrl}/creator/requests/${requestId}`
        )
      ).body.status
    ).toBe("preview");

    const wrongTokenApprove = await postJson<Record<string, any>>(
      `${baseUrl}/creator/requests/${requestId}/approve`,
      { approved: true, actor: "tester" },
      { "x-harness-approval-token": "wrong-approval-token" }
    );
    expect(wrongTokenApprove.status).toBe(401);

    const approveSession = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/session`,
      {},
      approvalHeaders
    );
    expect(approveSession.status).toBe(201);
    const approved = await postJson<Record<string, any>>(
      `${baseUrl}/creator/requests/${requestId}/approve`,
      { approved: true, actor: "spoofed-attacker" },
      { "x-harness-approval-token": String(approveSession.body.token) }
    );
    expect(approved.status).toBe(201);
    expect(approved.body.status).toBe("approved");
    expect(approved.body.approval?.actor).toBe(APPROVAL_ACTOR);

    const unauthenticatedApply = await postJson<Record<string, any>>(
      `${baseUrl}/creator/requests/${requestId}/apply`,
      {}
    );
    expect(unauthenticatedApply.status).toBe(401);

    const replayApply = await postJson<Record<string, any>>(
      `${baseUrl}/creator/requests/${requestId}/apply`,
      {},
      { "x-harness-approval-token": String(approveSession.body.token) }
    );
    expect(replayApply.status).toBe(401);
    expect(
      (
        await request<Record<string, any>>(
          `${baseUrl}/creator/requests/${requestId}`
        )
      ).body.status
    ).toBe("approved");

    const applySession = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/session`,
      {},
      approvalHeaders
    );
    expect(applySession.status).toBe(201);
    const applied = await postJson<Record<string, any>>(
      `${baseUrl}/creator/requests/${requestId}/apply`,
      {},
      { "x-harness-approval-token": String(applySession.body.token) }
    );
    expect(applied.status).toBe(201);
    expect(applied.body.status).toBe("applied");
    expect(applied.body.apply?.pluginName).toBe(TARGET_PLUGIN);
    // Apply installs but never activates; the allowlist/explicit enable is the
    // only activation path, so the route must not answer yet.
    expect(applied.body.apply?.plugin?.enabled).toBe(false);
    const beforeEnable = await request(`${baseUrl}${PING_PATH}`);
    expect(beforeEnable.status).toBe(404);
  });

  it("runtime enable mounts the scaffolded route and reports live contributions, and rollback removes it", async () => {
    const enabled = await postJson<Record<string, any>>(
      `${baseUrl}/plugins/${encodeURIComponent(TARGET_PLUGIN)}/enable`,
      {}
    );
    expect(enabled.status).toBe(201);
    expect(enabled.body.enabled).toBe(true);

    // The detail view is the live-state surface: enabled with real contributions.
    const detail = await request<Record<string, any>>(
      `${baseUrl}/plugins/${encodeURIComponent(TARGET_PLUGIN)}/detail`
    );
    expect(detail.status).toBe(200);
    expect(detail.body.enabled).toBe(true);
    expect(Array.isArray(detail.body.contributions)).toBe(true);
    expect(detail.body.contributions.length).toBeGreaterThan(0);
    expect(Array.isArray(detail.body.catalogue)).toBe(true);
    expect(detail.body.catalogue.length).toBeGreaterThan(0);

    // The scaffolded backend route answers live, without a restart.
    const ping = await request(`${baseUrl}${PING_PATH}`);
    expect(ping.status).toBe(200);
    expect(ping.text.trim()).toBe("DUMMY PLUGIN OK");

    // Creator rollback removes the installed plugin and its route.
    const unauthenticatedRollback = await postJson<Record<string, any>>(
      `${baseUrl}/creator/requests/${requestId}/rollback`,
      {}
    );
    expect(unauthenticatedRollback.status).toBe(401);

    const rollbackSession = await postJson<Record<string, any>>(
      `${baseUrl}/approvals/session`,
      {},
      approvalHeaders
    );
    expect(rollbackSession.status).toBe(201);
    const rolledBack = await postJson<Record<string, any>>(
      `${baseUrl}/creator/requests/${requestId}/rollback`,
      {},
      { "x-harness-approval-token": String(rollbackSession.body.token) }
    );
    expect(rolledBack.status).toBe(201);
    expect(rolledBack.body.status).toBe("rolled_back");
    expect(rolledBack.body.rollback?.actor).toBe(APPROVAL_ACTOR);

    const pingAfterRollback = await request(`${baseUrl}${PING_PATH}`);
    expect(pingAfterRollback.status).toBe(404);
  });
});
