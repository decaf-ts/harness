/**
 * @module harness/tests/integration/server/board-sources
 * @summary Board source settings on the real server: the key lives in the vault
 * and is answered nowhere, the routes answer each status of their table, and
 * the environment token of an older binding still works.
 */
import "reflect-metadata";
import { createHash } from "node:crypto";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import {
  withRemoteVisitor,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import type { BoardSourceRegistry } from "../../../src/backend/core/board/BoardSourceRegistry";
import type { HarnessSecretStore } from "../../../src/backend/core/credentials/secretStore";
import type { CredentialBindingService } from "../../../src/backend/core/scoping/CredentialBindingService";
import type { IntegrationBindingService } from "../../../src/backend/core/scoping/IntegrationBindingService";
import { JiraBoardSourceProvider } from "../../../plugins/board-jira/src/provider";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { removeDir } from "../../unit/core/tools/support";
import {
  bootHarness,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const TOKEN = "board-sources-token";
const AUTH = { authorization: `Bearer ${TOKEN}` };
const root = mkdtempSync(join(tmpdir(), "harness-board-sources-"));
const dataRoot = join(root, "data");
const homeRoot = join(root, "home");
const workspaceRoot = join(root, "workspace");
const KEY = "jira-board-vault-secret-0001";
const MASTER = "board-sources-test-master-key";

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__HOME = homeRoot;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__SECRETS__KEY_SECRET = MASTER;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

const LIMITED: RemoteVisitor = {
  id: "device-1",
  label: "Phone",
  terminal: false,
  access: "limited",
};

let server: HarnessServer;
let baseUrl = "";
let logs = "";
const answers: string[] = [];

function secretName(source: string, bindingId: string): string {
  const digest = createHash("sha256")
    .update(bindingId)
    .digest("hex")
    .slice(0, 8)
    .toUpperCase();
  return `${source.toUpperCase()}_BOARD_${digest}`;
}

function everyFile(folder: string): string {
  const parts: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else parts.push(readFileSync(path, "utf8"));
    }
  };
  walk(folder);
  return parts.join("\n");
}

async function call<T = any>(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = AUTH
) {
  const init: RequestInit = { method, headers };
  if (body !== undefined) {
    (init.headers as Record<string, string>)["content-type"] =
      "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await fetch(`${baseUrl}${path}`, init);
  const text = await response.text();
  answers.push(text);
  let parsed: any;
  try {
    parsed = text.length ? JSON.parse(text) : undefined;
  } catch {
    parsed = undefined;
  }
  return { status: response.status, body: parsed as T, text };
}

async function asLimited<T>(run: () => Promise<T>): Promise<T> {
  const inject = (incoming: {
    headers: Record<string | symbol, unknown>;
  }) => withRemoteVisitor(incoming.headers, LIMITED);
  server.app.getHttpServer().prependListener("request", inject);
  try {
    return await run();
  } finally {
    server.app.getHttpServer().removeListener("request", inject);
  }
}

async function newProject(name: string, key: string): Promise<string> {
  const created = await call("POST", "/projects", { name, key });
  expect(created.status, created.text).toBe(201);
  return created.body.id;
}

beforeAll(async () => {
  for (const output of [process.stdout, process.stderr]) {
    const write = output.write.bind(output);
    vi.spyOn(output, "write").mockImplementation((...args: any[]) => {
      logs += String(args[0]);
      return (write as any)(...args);
    });
  }
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logs += `${args
        .map((arg) => (arg instanceof Error ? arg.stack : String(arg)))
        .join(" ")}\n`;
    });
  }
  server = await bootHarness({
    persistence: { adapter: "fs", alias: "board-sources", root: dataRoot },
    port: 0,
    host: "127.0.0.1",
    profile: "web",
    patchPath: false,
    pluginRoots: [join(process.cwd(), "node_modules")],
    enabledPlugins: [
      "@decaf-ts/harness-board",
      "@decaf-ts/harness-board-jira",
      "@decaf-ts/harness-board-github",
    ],
  });
  baseUrl = serverUrl(server);
});

afterAll(async () => {
  await server?.close();
  vi.restoreAllMocks();
  resetHarnessProcessState();
  delete process.env.HARNESS_JIRA_SERVER_TEST_TOKEN;
  await removeDir(root);
});

describe("board sources on the real server", () => {
  it("the key is saved in the vault and answered nowhere", async () => {
    const saved = await call("PUT", "/board/sources/jira/settings", {
      enabled: true,
      config: {
        baseUrl: "https://jira.example.test",
        username: "bot",
        projectKeys: ["ABC"],
      },
      key: KEY,
    });
    expect(saved.status, saved.text).toBe(200);
    expect(saved.body.binding).toMatchObject({
      enabled: true,
      keySaved: true,
      config: {
        baseUrl: "https://jira.example.test",
        everyMinutes: 0,
        direction: "pull",
        createTasks: true,
      },
    });
    const bindingId = saved.body.binding.id as string;
    const name = secretName("jira", bindingId);
    const vault = Service.get<HarnessSecretStore>("harness-secret-store");
    expect(await vault.exists(name)).toBe(true);
    expect(await vault.retrieve(name)).toBe(KEY);
    expect(saved.text).not.toContain(KEY);

    const registry = Service.get<BoardSourceRegistry>("harness-board-sources");
    const dispose = registry.register({
      id: "jira",
      title: "Jira",
      provider: "jira",
      source: "jira",
      async intake() {
        return [];
      },
      async check() {
        throw new Error(`The connection failed with ${KEY}`);
      },
    });
    try {
      const tested = await call("POST", "/board/sources/jira/test");
      expect(tested.status, tested.text).toBe(201);
      expect(tested.body.ok).toBe(false);
      expect(tested.body.why).toContain("***");
      expect(tested.body.why.length).toBeLessThanOrEqual(300);
      expect(tested.text).not.toContain(KEY);
    } finally {
      dispose();
    }

    const listed = await call("GET", "/board/sources/settings");
    expect(listed.status, listed.text).toBe(200);
    const line = listed.body.find((entry: any) => entry.sourceId === "jira");
    expect(line).toMatchObject({
      sourceId: "jira",
      title: "Jira",
      on: true,
      statuses: [],
      binding: { id: bindingId, enabled: true, keySaved: true },
    });
    expect(line.binding).not.toHaveProperty("key");
    expect(line.binding).not.toHaveProperty("secretRef");
    expect(listed.text).not.toContain(KEY);

    expect(everyFile(dataRoot)).not.toContain(KEY);
    expect(logs).not.toContain(KEY);
    for (const answer of answers) expect(answer).not.toContain(KEY);
  });

  it("the routes of the sources answer each status", async () => {
    const projectId = await newProject("Routes", "BSRC");
    const key = "routes-project-key-0001";

    const listed = await call(
      "GET",
      `/board/sources/settings?projectId=${projectId}`
    );
    expect(listed.status, listed.text).toBe(200);
    expect(listed.body.map((entry: any) => entry.sourceId)).toEqual([
      "jira",
      "linear",
      "zendesk",
      "github",
      "gitlab",
    ]);
    expect(
      (await call("GET", "/board/sources/settings", undefined, {})).status
    ).toBe(401);
    expect(
      (await asLimited(() => call("GET", "/board/sources/settings"))).status
    ).toBe(200);

    expect(
      (await call("PUT", "/board/sources/jira/settings", {
        enabled: true,
        config: {},
      }, {})).status
    ).toBe(401);
    expect(
      (await call("PUT", `/board/sources/ghost/settings`, {
        enabled: false,
        config: {},
      })).status
    ).toBe(404);
    const badConfig = await call(
      "PUT",
      `/board/sources/jira/settings?projectId=${projectId}`,
      { enabled: true, config: { bogus: true }, key }
    );
    expect(badConfig.status, badConfig.text).toBe(400);
    expect(badConfig.text).toContain("bogus");
    const noKey = await call(
      "PUT",
      `/board/sources/jira/settings?projectId=${projectId}`,
      { enabled: true, config: { baseUrl: "https://jira.example.test" } }
    );
    expect(noKey.status, noKey.text).toBe(400);
    expect(noKey.text).toContain("Give the key first");

    const saved = await call(
      "PUT",
      `/board/sources/jira/settings?projectId=${projectId}`,
      {
        enabled: true,
        config: { baseUrl: "https://jira.example.test", projectKeys: ["BSR"] },
        key,
      }
    );
    expect(saved.status, saved.text).toBe(200);
    expect(saved.body.binding).toMatchObject({
      projectId,
      enabled: true,
      keySaved: true,
    });
    expect(
      (
        await asLimited(() =>
          call("PUT", `/board/sources/jira/settings?projectId=${projectId}`, {
            enabled: false,
            config: {},
          })
        )
      ).status
    ).toBe(403);

    expect(
      (await call("POST", `/board/sources/jira/test`, undefined, {})).status
    ).toBe(401);
    expect(
      (await call("POST", `/board/sources/ghost/test`)).status
    ).toBe(404);
    const unbound = await call(
      "POST",
      `/board/sources/github/test?projectId=${projectId}`
    );
    expect(unbound.status, unbound.text).toBe(201);
    expect(unbound.body).toEqual({
      ok: false,
      why: "Give the address and the key first",
    });
    const registry = Service.get<BoardSourceRegistry>("harness-board-sources");
    const dispose = registry.register({
      id: "jira",
      title: "Jira",
      provider: "jira",
      source: "jira",
      async intake() {
        return [];
      },
      async check() {
        return undefined;
      },
    });
    try {
      const tested = await call(
        "POST",
        `/board/sources/jira/test?projectId=${projectId}`
      );
      expect(tested.status, tested.text).toBe(201);
      expect(tested.body).toEqual({ ok: true });
      expect(
        (
          await asLimited(() =>
            call("POST", `/board/sources/jira/test?projectId=${projectId}`)
          )
        ).status
      ).toBe(403);
    } finally {
      dispose();
    }

    expect(
      (await call(
        "DELETE",
        `/board/sources/jira/settings?projectId=${projectId}`,
        undefined,
        {}
      )).status
    ).toBe(401);
    expect(
      (await call("DELETE", `/board/sources/ghost/settings`)).status
    ).toBe(404);
    expect(
      (
        await asLimited(() =>
          call(
            "DELETE",
            `/board/sources/jira/settings?projectId=${projectId}`
          )
        )
      ).status
    ).toBe(403);
    const removed = await call(
      "DELETE",
      `/board/sources/jira/settings?projectId=${projectId}`
    );
    expect(removed.status, removed.text).toBe(200);
    expect(removed.body).toEqual({ removed: true });
    const again = await call(
      "DELETE",
      `/board/sources/jira/settings?projectId=${projectId}`
    );
    expect(again.status, again.text).toBe(200);
    expect(again.body).toEqual({ removed: false });
  });

  it("the reading routes answer each status and search the key again after a failure", async () => {
    const projectId = await newProject("Reading", "READ");
    const key1 = "reading-vault-secret-0001";
    const key2 = "reading-vault-secret-0002";
    const saved = await call(
      "PUT",
      `/board/sources/jira/settings?projectId=${projectId}`,
      {
        enabled: true,
        config: { baseUrl: "https://jira.example.test", projectKeys: ["READ"] },
        key: key1,
      }
    );
    expect(saved.status, saved.text).toBe(200);

    let failing = true;
    const tokens: Array<string | undefined> = [];
    const registry = Service.get<BoardSourceRegistry>("harness-board-sources");
    const dispose = registry.register(
      new JiraBoardSourceProvider(undefined, {
        createClient(config) {
          tokens.push(config?.token);
          return {
            async search(input: { jql: string }) {
              if (failing) {
                throw new Error(`The reading failed with ${config?.token}`);
              }
              if (input.jql.startsWith("key in")) {
                return { issues: [] };
              }
              return {
                issues: [
                  {
                    key: "READ-1",
                    fields: {
                      summary: "Read issue",
                      status: { name: "To Do" },
                    },
                  },
                ],
              };
            },
          };
        },
      })
    );
    try {
      expect(
        (
          await call(
            "POST",
            `/board/intake/jira?projectId=${projectId}`,
            undefined,
            {}
          )
        ).status
      ).toBe(401);
      expect((await call("POST", "/board/intake/ghost")).status).toBe(404);

      const failed = await call(
        "POST",
        `/board/intake/jira?projectId=${projectId}`
      );
      expect(failed.status, failed.text).toBe(502);
      expect(failed.text).toContain("***");
      expect(failed.text).not.toContain(key1);
      expect(tokens[0]).toBe(key1);

      const again = await call(
        "PUT",
        `/board/sources/jira/settings?projectId=${projectId}`,
        {
          enabled: true,
          config: {
            baseUrl: "https://jira.example.test",
            projectKeys: ["READ"],
          },
          key: key2,
        }
      );
      expect(again.status, again.text).toBe(200);
      failing = false;
      const read = await call(
        "POST",
        `/board/intake/jira?projectId=${projectId}`
      );
      expect(read.status, read.text).toBe(201);
      expect(tokens[1]).toBe(key2);
      expect(read.body.imported).toHaveLength(1);
      expect(read.body.imported[0]).toMatchObject({
        source: "jira",
        externalId: "READ-1",
        title: "Read issue",
      });
      expect(read.text).not.toContain(key1);
      expect(read.text).not.toContain(key2);

      const log = await call(
        "GET",
        `/board/sources/jira/log?projectId=${projectId}`
      );
      expect(log.status, log.text).toBe(200);
      expect(log.body.total).toBeGreaterThanOrEqual(2);
      const failedRow = log.body.rows.find(
        (row: any) => row.outcome === "failed"
      );
      expect(failedRow.text).toContain("***");
      expect(log.text).not.toContain(key1);
      expect(log.text).not.toContain(key2);

      expect(
        (
          await asLimited(() =>
            call("GET", `/board/sources/jira/log?projectId=${projectId}`)
          )
        ).status
      ).toBe(200);
      expect(
        (await call("GET", `/board/sources/jira/log?projectId=${projectId}`, undefined, {}))
          .status
      ).toBe(401);
      expect((await call("GET", "/board/sources/ghost/log")).status).toBe(404);
      expect(
        (
          await call(
            "GET",
            `/board/sources/jira/log?projectId=${projectId}&page=0&limit=10`
          )
        ).status
      ).toBe(400);
      expect(
        (
          await call(
            "GET",
            `/board/sources/jira/log?projectId=${projectId}&page=1&limit=500`
          )
        ).status
      ).toBe(400);

      const links = await call("POST", "/board/intake/links", {
        projectId,
        links: ["https://other.example/nothing"],
      });
      expect(links.status, links.text).toBe(201);
      expect(links.body.imported).toEqual([]);
      expect(links.body.refused).toEqual([
        {
          link: "https://other.example/nothing",
          why: "No connected source knows this address",
        },
      ]);
      expect(
        (
          await call(
            "POST",
            "/board/intake/links",
            { projectId, links: [] }
          )
        ).status
      ).toBe(400);
      expect(
        (
          await call(
            "POST",
            "/board/intake/links",
            {
              projectId,
              links: Array.from({ length: 21 }, (_, i) => `l${i}`),
            }
          )
        ).status
      ).toBe(400);
      expect(
        (await call("POST", "/board/intake/links", { links: [] }, {})).status
      ).toBe(401);
      expect(
        (
          await asLimited(() =>
            call("POST", "/board/intake/links", { links: [] })
          )
        ).status
      ).toBe(403);
    } finally {
      dispose();
    }
  });

  it("the environment of today goes on working", async () => {
    const envName = "HARNESS_JIRA_SERVER_TEST_TOKEN";
    const envToken = "env-jira-server-token-value";
    process.env[envName] = envToken;
    try {
      const projectId = await newProject("Environment", "ENVJ");
      const credentials = Service.get<CredentialBindingService>(
        "harness-credential-bindings"
      );
      const integrations = Service.get<IntegrationBindingService>(
        "harness-integration-bindings"
      );
      const credential = await credentials.create("project", projectId, {
        key: "legacy-jira",
        secretRef: `secretRef:${envName}`,
      });
      await integrations.create("project", projectId, {
        provider: "jira",
        config: {
          baseUrl: "https://jira.example.test",
          username: "bot",
          projectKey: "LEG",
        },
        credentialBindingId: credential.id,
      });
      const captured: Array<{ token?: string; baseUrl?: string }> = [];
      const registry = Service.get<BoardSourceRegistry>("harness-board-sources");
      const dispose = registry.register(
        new JiraBoardSourceProvider(undefined, {
          createClient(config) {
            captured.push({
              token: config?.token,
              baseUrl: config?.baseUrl,
            });
            return {
              async search() {
                return {
                  issues: [
                    {
                      key: "LEG-1",
                      fields: {
                        summary: "Environment issue",
                        status: { name: "To Do" },
                      },
                    },
                  ],
                };
              },
            };
          },
        })
      );
      try {
        const intake = await call(
          "POST",
          `/board/intake/jira?projectId=${projectId}`
        );
        expect(intake.status, intake.text).toBe(201);
        expect(captured[0]).toMatchObject({
          token: envToken,
          baseUrl: "https://jira.example.test",
        });
        expect(intake.body.imported).toHaveLength(1);
        expect(intake.body.imported[0]).toMatchObject({
          title: "Environment issue",
          source: "jira",
          externalId: "LEG-1",
        });
        expect(intake.text).not.toContain(envToken);
      } finally {
        dispose();
      }
    } finally {
      delete process.env[envName];
    }
  });

  it("every known source is answered, also with its plugin off", async () => {
    const listed = await call("GET", "/board/sources/settings");
    expect(listed.status, listed.text).toBe(200);
    const byId = new Map(
      (listed.body as Array<Record<string, any>>).map((entry) => [
        entry.sourceId,
        entry,
      ])
    );
    expect([...byId.keys()]).toEqual([
      "jira",
      "linear",
      "zendesk",
      "github",
      "gitlab",
    ]);
    expect(byId.get("jira")).toMatchObject({
      title: "Jira",
      group: "tickets",
      plugin: "@decaf-ts/harness-board-jira",
    });
    expect(byId.get("linear")).toMatchObject({
      title: "Linear",
      group: "tickets",
      plugin: "@decaf-ts/harness-board-linear",
      on: false,
    });
    expect(byId.get("zendesk")).toMatchObject({
      title: "Zendesk",
      group: "tickets",
      plugin: "@decaf-ts/harness-board-zendesk",
      on: false,
    });
    expect(byId.get("github")).toMatchObject({
      title: "GitHub",
      group: "code",
      plugin: "@decaf-ts/harness-board-github",
    });
    expect(byId.get("gitlab")).toMatchObject({
      title: "GitLab",
      group: "code",
      plugin: "@decaf-ts/harness-board-gitlab",
      on: false,
    });
  });

  it("a server inside the network needs the word of the person", async () => {
    const projectId = await newProject("Inside", "NETW");
    const key = "network-project-key-0001";
    const saved = await call(
      "PUT",
      `/board/sources/jira/settings?projectId=${projectId}`,
      {
        enabled: true,
        config: { baseUrl: "https://127.0.0.1:1", username: "bot" },
        key,
      }
    );
    expect(saved.status, saved.text).toBe(200);
    const refused = await call(
      "POST",
      `/board/sources/jira/test?projectId=${projectId}`
    );
    expect(refused.status, refused.text).toBe(201);
    expect(refused.body.ok).toBe(false);
    expect(refused.body.why).toMatch(/must not target/i);

    const allowed = await call(
      "PUT",
      `/board/sources/jira/settings?projectId=${projectId}`,
      {
        enabled: true,
        config: {
          baseUrl: "https://127.0.0.1:1",
          username: "bot",
          network: true,
        },
        key,
      }
    );
    expect(allowed.status, allowed.text).toBe(200);
    expect(allowed.body.binding.config.network).toBe(true);
    const tried = await call(
      "POST",
      `/board/sources/jira/test?projectId=${projectId}`
    );
    expect(tried.status, tried.text).toBe(201);
    expect(tried.body.ok).toBe(false);
    expect(tried.body.why).not.toMatch(/must not target/i);
  });
});
