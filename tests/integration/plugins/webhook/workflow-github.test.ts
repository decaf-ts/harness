/**
 * @module harness/tests/integration/plugins/webhook/workflow-github.test
 * @summary A signed GitHub delivery starts the workflows of that trigger once, and
 * the trigger says when the webhook plugin or its entry is off. Needs the built
 * `lib/esm` and plugin packages.
 */
import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { postJson } from "../../server/server-support";
import { libService } from "../../server/terminal-server-support";
import {
  DEFAULT_TEST_WEBHOOK_CONFIG,
  WEBHOOK_PLUGIN,
  WEBHOOK_SECRET,
  WEBHOOK_SECRET_ENV,
  bootWebhookServer,
  configureWebhook,
  postWebhook,
  waitUntil,
} from "./webhook-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-webhook-wf-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-webhook-wf-home-"));

const ENV_KEYS = [
  "HARNESS__HOME",
  "HARNESS__LLM__PROVIDER",
  "HARNESS__GUARD",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
  "HARNESS__SANDBOX__MODE",
  "HOME",
  WEBHOOK_SECRET_ENV,
] as const;
const ORIGINAL_ENV = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
);
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__SANDBOX__MODE = "danger-full-access";
process.env.HOME = harnessHome;
process.env[WEBHOOK_SECRET_ENV] = WEBHOOK_SECRET;

/**
 * @description Asserts that a condition keeps holding for a bounded window.
 * @summary Polls the probe until the window ends; a false result fails at once
 * with the label. The window bounds how long a late effect can be missed.
 * @param {() => Promise<boolean>} probe - condition expected to stay true.
 * @param {number} ms - window length in milliseconds.
 * @param {string} label - failure message naming the unexpected change.
 * @return {Promise<void>} resolves when the window ends with the condition true.
 */
async function quietFor(
  probe: () => Promise<boolean>,
  ms: number,
  label: string
): Promise<void> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    expect(await probe(), label).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

function pullRequestPayload(options: {
  action?: string;
  repository: string;
  branch: string;
}): Record<string, unknown> {
  const branch = options.branch;
  return {
    action: options.action ?? "opened",
    number: 42,
    repository: { full_name: options.repository },
    sender: { login: "octocat" },
    pull_request: {
      number: 42,
      title: "Fix login",
      body: "Detailed body",
      html_url: `https://github.com/${options.repository}/pull/42`,
      base: { ref: branch },
    },
  };
}

function githubDocument(trigger: Record<string, unknown>) {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" as const, trigger },
      { id: "notify", kind: "notify" as const, message: "ran {{event.text}}" },
    ],
    edges: [{ from: "trigger", to: "notify" }],
    entry: "trigger",
  };
}

describe("workflow triggers by GitHub", () => {
  let harness: Awaited<ReturnType<typeof bootWebhookServer>>;
  let server: any;
  let baseUrl = "";
  let workflows: any;
  let triggers: any;
  let releaseSurface: (() => void) | undefined;

  beforeAll(async () => {
    harness = await bootWebhookServer();
    server = harness.server;
    baseUrl = harness.baseUrl;
    await configureWebhook(server);
    workflows = await libService("harness-workflows");
    triggers = await libService("harness-workflow-triggers");
    releaseSurface = triggers.useSurface();
  });

  afterAll(async () => {
    releaseSurface?.();
    await harness?.close();
    for (const key of ENV_KEYS) {
      const original = ORIGINAL_ENV[key];
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    }
    rmSync(workspaceRoot, { recursive: true, force: true });
    rmSync(harnessHome, { recursive: true, force: true });
  });

  async function publishOn(
    name: string,
    trigger: Record<string, unknown>
  ): Promise<string> {
    const created = await workflows.create({
      name,
      document: githubDocument(trigger),
    });
    await workflows.publish(created.id);
    const view = await triggers.set(created.id, { on: true }, {});
    expect(view.on).toBe(true);
    return created.id;
  }

  it("a delivery starts it once when it fits", async () => {
    const workflowId = await publishOn("GitHub pull request", {
      kind: "github",
      event: "pull_request",
      action: "opened",
      repository: "acme/widgets",
      branch: "main",
    });
    const body = JSON.stringify(
      pullRequestPayload({
        repository: "acme/widgets",
        branch: "main",
      })
    );
    const headers = {
      "x-github-delivery": "delivery-once-1",
      "x-github-event": "pull_request",
    };
    const first = await postWebhook(baseUrl, { body, headers });
    expect(first.status).toBe(202);
    const run = await waitUntil(async () => {
      const runs = await workflows.listRuns(workflowId);
      return runs.length > 0 ? runs[0] : undefined;
    }, 10000, "the run of the delivery");
    expect(run.cause).toMatchObject({
      kind: "github",
      eventId: "github:primary:delivery-once-1",
      text: "GitHub: pull_request opened in acme/widgets",
    });
    const events = await triggers.events(workflowId, {});
    expect(events.total).toBe(1);
    expect(events.rows[0].id).toMatch(/^trg-[0-9a-f]{32}$/);
    expect(events.rows[0].data).toMatchObject({
      event: "pull_request",
      action: "opened",
      repository: "acme/widgets",
      branch: "main",
      github: {
        event: "pull_request",
        action: "opened",
        repository: "acme/widgets",
        branch: "main",
        sender: "octocat",
        title: "Fix login",
        body: "Detailed body",
        url: "https://github.com/acme/widgets/pull/42",
        number: 42,
      },
    });
    expect(events.rows[0].data.github).not.toHaveProperty("pull_request");

    const again = await postWebhook(baseUrl, { body, headers });
    expect(again.status).toBe(202);
    const otherBranch = await postWebhook(baseUrl, {
      body: JSON.stringify(
        pullRequestPayload({
          repository: "acme/widgets",
          branch: "feature/other",
        })
      ),
      headers: {
        "x-github-delivery": "delivery-once-2",
        "x-github-event": "pull_request",
      },
    });
    expect(otherBranch.status).toBe(202);
    await quietFor(
      async () =>
        (await workflows.listRuns(workflowId)).length === 1 &&
        (await triggers.events(workflowId, {})).total === 1,
      300,
      "a repeated or other-branch delivery started another run or event"
    );
    expect(await workflows.listRuns(workflowId)).toHaveLength(1);
    expect((await triggers.events(workflowId, {})).total).toBe(1);
  });

  it("a delivery with a wrong signature starts nothing", async () => {
    const workflowId = await publishOn("GitHub wrong signature", {
      kind: "github",
      event: "pull_request",
      action: "opened",
      repository: "acme/guarded",
      branch: "main",
    });
    const response = await postWebhook(baseUrl, {
      body: JSON.stringify(
        pullRequestPayload({
          repository: "acme/guarded",
          branch: "main",
        })
      ),
      secret: "not-the-configured-secret",
      headers: {
        "x-github-delivery": "delivery-unsigned-1",
        "x-github-event": "pull_request",
      },
    });
    expect(response.status).toBe(401);
    await quietFor(
      async () =>
        (await workflows.listRuns(workflowId)).length === 0 &&
        (await triggers.events(workflowId, {})).total === 0,
      300,
      "a wrongly signed delivery started a run or event"
    );
    expect(await workflows.listRuns(workflowId)).toHaveLength(0);
    expect((await triggers.events(workflowId, {})).total).toBe(0);
  });

  it("says when the entry is off", async () => {
    const workflowId = await publishOn("GitHub notes", {
      kind: "github",
      event: "push",
      repository: "acme/notes",
      branch: "main",
    });
    const settingsUrl = `${baseUrl}/webhooks/settings`;
    const save = (enabled: boolean) =>
      postJson(settingsUrl, { ...DEFAULT_TEST_WEBHOOK_CONFIG, enabled });

    expect((await save(false)).status).toBeLessThan(300);
    const entryOff = await triggers.view(workflowId);
    expect(entryOff.on).toBe(true);
    expect(entryOff.note).toBe("The GitHub entry is turned off");

    expect((await save(true)).status).toBeLessThan(300);
    const entryOn = await triggers.view(workflowId);
    expect(entryOn.on).toBe(true);
    expect(entryOn.note).toBeUndefined();

    await server.loader.disable(WEBHOOK_PLUGIN);
    try {
      const pluginOff = await triggers.view(workflowId);
      expect(pluginOff.on).toBe(true);
      expect(pluginOff.note).toBe("The webhook plugin is turned off");
    } finally {
      await server.loader.enable(WEBHOOK_PLUGIN);
    }
  });
});
