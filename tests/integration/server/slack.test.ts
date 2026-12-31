/**
 * @module harness/tests/integration/server/slack
 * @summary Slack settings on the real server: the key is kept in the vault and
 * answered nowhere, a save Slack refuses stores nothing, and the routes answer
 * each status of their table.
 */
import "reflect-metadata";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { InternalError } from "@decaf-ts/db-decorators";
import {
  withRemoteVisitor,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { removeDir } from "../../unit/core/tools/support";
import { allPluginDirs, serverUrl } from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const TOKEN = "slack-routes-token";
const AUTH = { authorization: `Bearer ${TOKEN}` };
const KEY = "xoxb-integration-key-0001";
const NEW_KEY = "xoxb-refused-key-0002";
const MASTER = "slack-test-master-key";
const root = mkdtempSync(join(tmpdir(), "harness-slack-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__HOME = join(root, "home");
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__SECRETS__KEY_SECRET = MASTER;
process.env.HARNESS__GUARD = "auto";
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

const LIMITED: RemoteVisitor = {
  id: "device-slack",
  label: "Phone",
  terminal: false,
  access: "limited",
};

interface Posted {
  channel: string;
  text: string;
  unfurlLinks?: boolean;
  unfurlMedia?: boolean;
}

interface SlackSettingsServiceLike {
  attachClient(
    factory: (token: string) => {
      postMessage(input: Posted): Promise<unknown>;
    }
  ): void;
  get(): Promise<Record<string, unknown>>;
  resolveKey(row: unknown): Promise<string | undefined>;
}

let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
let baseUrl = "";
let settingsService: SlackSettingsServiceLike;
let mode: "ok" | "refuse" = "ok";
let slackError: unknown = new InternalError("Slack API chat.postMessage failed: invalid_auth");
const posted: Posted[] = [];
let logs = "";

function everyFile(folder: string): string {
  const parts: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) parts.push(readFileSync(path, "utf8"));
    }
  };
  walk(folder);
  return parts.join("\n");
}

async function call<T = Record<string, unknown>>(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = AUTH
) {
  const init: RequestInit = { method, headers };
  if (body !== undefined) {
    (init.headers as Record<string, string>)["content-type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await fetch(`${baseUrl}${path}`, init);
  const text = await response.text();
  let parsed: T | undefined;
  try {
    parsed = text.length ? (JSON.parse(text) as T) : undefined;
  } catch {
    parsed = undefined;
  }
  return { status: response.status, body: parsed as T, text };
}

async function asLimited<T>(run: () => Promise<T>): Promise<T> {
  const inject = (incoming: { headers: Record<string | symbol, unknown> }) =>
    withRemoteVisitor(incoming.headers, LIMITED);
  server.app.getHttpServer().prependListener("request", inject);
  try {
    return await run();
  } finally {
    server.app.getHttpServer().removeListener("request", inject);
  }
}

beforeAll(async () => {
  for (const output of [process.stdout, process.stderr]) {
    const write = output.write.bind(output);
    vi.spyOn(output, "write").mockImplementation((...args: unknown[]) => {
      logs += String(args[0]);
      return (write as (...a: unknown[]) => boolean)(...args);
    });
  }
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logs += `${args.map((arg) => (arg instanceof Error ? arg.stack : String(arg))).join(" ")}\n`;
    });
  }
  server = await bootHarnessFromLib({
    persistence: { adapter: "fs", alias: "slack", root: join(root, "data") },
    port: 0,
    host: "127.0.0.1",
    profile: "web",
    patchPath: false,
    pluginRoots: [join(process.cwd(), "node_modules")],
    pluginDirs: allPluginDirs(),
    enabledPlugins: ["@decaf-ts/harness-slack"],
  });
  baseUrl = serverUrl(server);
  settingsService = await libService<SlackSettingsServiceLike>("harness-slack-settings");
  settingsService.attachClient(async () => ({
    postMessage: async (input: Posted) => {
      posted.push(input);
      if (mode === "refuse") throw slackError;
      return { ok: true };
    },
  }));
});

afterAll(async () => {
  await server?.close();
  vi.restoreAllMocks();
  await removeDir(root);
  delete process.env.HARNESS__AUTH__TOKEN;
  delete process.env.HARNESS__HOME;
  delete process.env.HARNESS__SECRETS__KEY_SECRET;
  delete process.env.HARNESS__LLM__PROVIDER;
  delete process.env.HARNESS__GUARD;
});

describe("slack settings on the real server", () => {
  it("the key of Slack is answered nowhere", async () => {
    posted.length = 0;
    mode = "ok";
    const saved = await call("PUT", "/slack/settings", {
      channel: "#ops",
      credential: KEY,
    });
    expect(saved.status, saved.text).toBe(200);
    expect(saved.body).toMatchObject({
      id: "slack",
      channel: "#ops",
      credential: "${credential:HARNESS_SLACK_TOKEN}",
      enabled: true,
      waits: true,
      done: false,
      failed: true,
      notify: true,
    });
    expect(String(saved.body.state)).toMatch(/^Sent, \d{2}:\d{2}$/);
    expect(posted.length).toBe(1);
    expect(posted[0]).toMatchObject({
      channel: "#ops",
      text: "This channel hears the harness now.",
      unfurlLinks: false,
      unfurlMedia: false,
    });
    expect(saved.text).not.toContain(KEY);

    const read = await call("GET", "/slack/settings");
    expect(read.status, read.text).toBe(200);
    expect(read.text).not.toContain(KEY);
    expect(read.body.credential).toBe("${credential:HARNESS_SLACK_TOKEN}");
    expect(await settingsService.resolveKey(await settingsService.get())).toBe(KEY);

    expect(everyFile(root)).not.toContain(KEY);
    expect(logs).not.toContain(KEY);
  });

  it("a save that Slack refuses stores nothing", async () => {
    const before = await call("GET", "/slack/settings");
    posted.length = 0;
    mode = "refuse";
    slackError = new InternalError("Slack API chat.postMessage failed: invalid_auth");
    try {
      const refused = await call("PUT", "/slack/settings", {
        channel: "#ops",
        credential: NEW_KEY,
      });
      expect(refused.status, refused.text).toBe(400);
      expect(refused.text).toContain("Slack refused the key");
      expect(posted.length).toBe(1);
      expect(posted[0]!.text).toBe("This channel hears the harness now.");
      const after = await call("GET", "/slack/settings");
      expect(after.text).toBe(before.text);
      expect(await settingsService.resolveKey(await settingsService.get())).toBe(KEY);
      expect(everyFile(root)).not.toContain(NEW_KEY);
      expect(logs).not.toContain(NEW_KEY);
    } finally {
      mode = "ok";
    }
  });

  it("the routes of Slack answer each status", async () => {
    expect((await call("GET", "/slack/settings", undefined, {})).status).toBe(401);
    expect((await call("PUT", "/slack/settings", { waits: false }, {})).status).toBe(401);
    expect((await call("GET", "/slack/settings")).status).toBe(200);
    const invalid = await call("PUT", "/slack/settings", { unknownField: true });
    expect(invalid.status, invalid.text).toBe(400);
    expect(invalid.text).toContain("Unknown field");
    const denied = await asLimited(() => call("PUT", "/slack/settings", { waits: false }));
    expect(denied.status, denied.text).toBe(403);
    const saved = await call("PUT", "/slack/settings", { waits: false });
    expect(saved.status, saved.text).toBe(200);
    expect(saved.body.waits).toBe(false);

    await server.loader.disable("@decaf-ts/harness-slack");
    try {
      const read = await call("GET", "/slack/settings");
      expect(read.status, read.text).toBe(200);
      const savedOff = await call("PUT", "/slack/settings", { waits: true });
      expect(savedOff.status, savedOff.text).toBe(200);
      expect(savedOff.body.waits).toBe(true);
    } finally {
      await server.loader.enable("@decaf-ts/harness-slack");
    }
  });
});
