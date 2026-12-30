/**
 * @module harness/tests/integration/server/remote-access-change.test
 * @summary What the owner's change of the access of the devices does to what a device already has:
 * its open event streams, and the turns of the messages the server accepted. On the running server,
 * through the remote entry, with a fake `tailscale`. Needs the built plugins (`npm run build:plugins`).
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { request as httpRequest, type ClientRequest } from "node:http";
import { createServer as createTcpServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { Service } from "@decaf-ts/core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { updateTopic } from "../../../src/shared/updates";
import { removeDir } from "../../unit/core/tools/support";
import { makeFakeTailscale } from "../../unit/plugins/remote/fake-tailscale";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const HOST = "box.tail1234.ts.net";
const root = mkdtempSync(join(tmpdir(), "harness-remote-change-"));
const fake = makeFakeTailscale(join(root, "fake"));
const kept = { ...process.env };
// Remote control starts only with a built page; this one is enough.
mkdirSync(join(root, "client"));
writeFileSync(join(root, "client", "index.html"), "<html><head></head><body></body></html>");

Object.assign(process.env, {
  HARNESS__LLM__PROVIDER: "mock",
  HARNESS__SECRETS__KEY_SECRET: "integration-only-master-key",
  HARNESS__HOME: join(root, "home"),
  HARNESS__REMOTE__CLIENT_ROOT: join(root, "client"),
  HARNESS__TOOLS__WORKSPACE_ROOT: root,
  PATH: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
  FAKE_LOG: fake.log,
  FAKE_STATUS: JSON.stringify({ BackendState: "Running", Self: { DNSName: `${HOST}.` } }),
  FAKE_SERVE_STATUS: "{}",
  FAKE_SERVE: "ready",
});
delete process.env.HARNESS__APPROVAL__TOKEN;
delete process.env.HARNESS__AUTH__TOKEN;

const waitFor = (ready: () => boolean | Promise<boolean>): Promise<void> =>
  vi.waitFor(async () => expect(await ready()).toBe(true), { timeout: 10_000, interval: 20 });
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

let server: Awaited<ReturnType<typeof bootHarness>>;
let base = "";
let entryPort = 0;
let cookie = "";
const open: ClientRequest[] = [];
const undo: Array<() => void> = [];

async function owner(method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> {
  const answer = await request(`${base}${path}`, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: answer.status, body: answer.body };
}

function headersOf(extra: Record<string, string> = {}): Record<string, string> {
  return {
    host: HOST,
    origin: `https://${HOST}`,
    // What the proxy in front of the entry adds to every request.
    "x-forwarded-for": "100.64.50.5",
    "x-forwarded-proto": "https",
    ...(cookie ? { cookie: `__Host-harness-device=${cookie}` } : {}),
    ...extra,
  };
}

function device(method: string, path: string, body?: unknown, extra?: Record<string, string>) {
  return new Promise<{ status: number; body: any; cookie?: string }>((resolve, reject) => {
    const text = body === undefined ? undefined : JSON.stringify(body);
    const ask = httpRequest(
      {
        host: "127.0.0.1",
        port: entryPort,
        method,
        path,
        headers: headersOf({
          connection: "close",
          ...(text === undefined
            ? {}
            : { "content-type": "application/json", "content-length": String(Buffer.byteLength(text)) }),
          ...extra,
        }),
      },
      (response) => {
        let read = "";
        response.on("data", (chunk) => (read += chunk));
        response.on("end", () => {
          let parsed: unknown = read;
          try {
            parsed = JSON.parse(read);
          } catch {
            // an answer that is not JSON stays as text
          }
          resolve({ status: response.statusCode ?? 0, body: parsed, cookie: String(response.headers["set-cookie"] ?? "") });
        });
      }
    );
    ask.on("error", reject);
    ask.end(text);
  });
}

/** Opens one event stream as the device and keeps what comes. */
async function stream(path: string, extra?: Record<string, string>): Promise<{ text: () => string; closed: () => boolean }> {
  let text = "";
  let closed = false;
  await new Promise<void>((resolve, reject) => {
    const ask = httpRequest(
      { host: "127.0.0.1", port: entryPort, path, headers: headersOf({ accept: "text/event-stream", ...extra }) },
      (response) => {
        expect(response.statusCode).toBe(200);
        response.on("data", (chunk) => (text += chunk));
        response.on("error", () => (closed = true));
        response.on("close", () => (closed = true));
        resolve();
      }
    );
    ask.on("error", (error) => {
      closed = true;
      reject(error);
    });
    open.push(ask);
    ask.end();
  });
  return { text: () => text, closed: () => closed };
}

async function access(choice: "full" | "limited"): Promise<void> {
  expect((await owner("PUT", "/remote/settings", { access: choice })).body.access).toBe(choice);
}

async function conversation(): Promise<string> {
  const { body } = await owner("POST", "/sessions", {});
  return body.sessionId ?? body.id;
}

const typesOf = async (sessionId: string): Promise<string[]> =>
  (await Service.get<any>("harness-sessions").history(sessionId)).map((event: any) => event.type);

const saidIn = async (sessionId: string): Promise<string[]> =>
  (await Service.get<any>("harness-sessions").history(sessionId))
    .filter((event: any) => event.type === "user/message")
    .map((event: any) => event.payload.content);

/** Holds the turns of the server at one point until the test lets them go on. */
function hold(point: "before the turn" | "after the message"): { reached: Promise<void>; release: () => void } {
  let release!: () => void;
  let arrive!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const reached = new Promise<void>((resolve) => (arrive = resolve));
  const stop = (): Promise<void> => {
    arrive();
    return gate;
  };
  if (point === "before the turn") {
    const { runTurn } = AgentLoopService.prototype;
    const spy = vi.spyOn(AgentLoopService.prototype, "runTurn").mockImplementation(async function (this: any, ...args) {
      await stop();
      return runTurn.apply(this, args);
    });
    undo.push(() => spy.mockRestore());
  } else {
    const { append } = SessionLogService.prototype;
    const spy = vi.spyOn(SessionLogService.prototype, "append").mockImplementation(async function (this: any, ...args) {
      const event = await append.apply(this, args);
      if (args[1] === "user/message") await stop();
      return event;
    });
    undo.push(() => spy.mockRestore());
  }
  undo.push(release);
  return { reached, release };
}

beforeAll(async () => {
  server = await bootHarness({
    persistence: { adapter: "fs", alias: "remote-access-change", root: join(root, "data") } as any,
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    pluginRoots: [join(process.cwd(), "node_modules")],
    enabledPlugins: ["@decaf-ts/harness-core", "@decaf-ts/harness-workspaces", "@decaf-ts/harness-remote"],
  });
  base = serverUrl(server);
  const probe = createTcpServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const port = (probe.address() as AddressInfo).port;
  await new Promise((resolve) => probe.close(resolve));
  expect((await owner("PUT", "/remote/settings", { port })).status).toBe(200);
  expect((await owner("POST", "/remote/start", { accepted: true })).status).toBe(200);
  await waitFor(async () => {
    const { body } = await owner("GET", "/remote/state");
    if (body.status === "on") entryPort = body.port;
    return entryPort > 0;
  });
  const asked = await device("POST", "/sign-in/ask", { label: "Phone" });
  expect((await owner("POST", `/remote/requests/${asked.body.id}`, { admit: true })).status).toBe(200);
  const answer = await device("GET", `/sign-in/ask/${asked.body.id}`);
  cookie = /^__Host-harness-device=([A-Za-z0-9_-]{43});/.exec(answer.cookie ?? "")?.[1] ?? "";
  expect(cookie).not.toBe("");
});

beforeEach(() => access("full"));

afterEach(() => {
  for (const request of open.splice(0)) request.destroy();
  for (const back of undo.splice(0).reverse()) back();
});

afterAll(async () => {
  await server?.close();
  resetHarnessProcessState();
  for (const key of Object.keys(process.env)) if (!(key in kept)) delete process.env[key];
  Object.assign(process.env, kept);
  await removeDir(root);
});

describe("a change of the access of the devices", () => {
  it("C62 reaches an open event stream of the updates entry at once, in both directions", async () => {
    // An item a limited device may follow, and one only the choice full opens.
    const changed = new Map<string, (data?: unknown) => Promise<void>>();
    const sources = Service.get<any>("harness-update-sources");
    for (const name of ["ChangeTest", "FilesExtra"]) {
      undo.push(
        sources.register({
          name,
          check: async () => undefined,
          open: async (_id: string, tell: (data?: unknown) => Promise<void>) => {
            changed.set(name, tell);
            return () => undefined;
          },
        })
      );
    }
    const page = { "x-correlation-id": "change-page" };
    const topics = ["ChangeTest", "FilesExtra"].map((name) => updateTopic(name, "one"));
    const subscribed = await device("POST", "/api/updates/subscribe", { topics }, page);
    expect(subscribed.body.topics).toEqual(topics);
    const updates = await stream("/api/updates", page);
    await waitFor(() => changed.size === 2);

    await changed.get("ChangeTest")!("open-1");
    await waitFor(() => updates.text().includes("open-1"));

    await access("limited");
    await changed.get("ChangeTest")!("closed-2");
    await changed.get("FilesExtra")!("open-2");
    await waitFor(() => updates.text().includes("open-2"));
    await wait(100);
    expect(updates.text()).not.toContain("closed-2");

    await access("full");
    await changed.get("ChangeTest")!("open-3");
    await waitFor(() => updates.text().includes("open-3"));
    expect(updates.closed()).toBe(false);
  });

  it("C63 ends an open stream whose route the new choice closes, and sends nothing more on it", async () => {
    const jobs = Service.get<any>("harness-jobs");
    const { body: before } = await owner("GET", "/remote/settings");
    expect(before.terminal).toBe(false);
    const events = await stream("/api/sse/jobs/stream");
    const spawn = (word: string) => jobs.createCommandJob({ argv: ["true"], cwd: root, label: word });
    await spawn("first-job");
    await waitFor(() => events.text().includes("first-job"));

    await access("limited");
    await spawn("second-job");
    await waitFor(() => events.closed());
    expect(events.text()).not.toContain("second-job");
    expect((await device("GET", "/api/sse/jobs/stream")).status).toBe(403);
  });

  it.each([
    ["before the turn", "the conversation goes to full"],
    ["after the message", "the conversation goes to full"],
    ["before the turn", "the choice goes to limited"],
    ["after the message", "the choice goes to limited"],
  ] as const)("C64 an accepted message keeps its turn to the end: held %s, %s", async (point, change) => {
    const sessionId = await conversation();
    const toFull = () => owner("POST", `/sessions/${sessionId}/permission`, { mode: "full" });
    if (change === "the conversation goes to full") await access("limited");
    else expect((await toFull()).status).toBe(200);

    const turn = hold(point);
    expect((await device("POST", `/api/sessions/${sessionId}/messages`, { content: "from the phone" })).status).toBe(201);
    await turn.reached;
    if (change === "the conversation goes to full") expect((await toFull()).status).toBe(200);
    else await access("limited");
    turn.release();
    await Service.get<any>("harness-session-api").whenIdle(sessionId);

    expect(await saidIn(sessionId)).toEqual(["from the phone"]);
    const types = await typesOf(sessionId);
    expect(types).toContain("assistant/message");
    expect(types.filter((type) => type === "turn/start")).toHaveLength(1);
    expect(types.filter((type) => type === "turn/end")).toHaveLength(1);

    // The next message is a new decision: the conversation is in full and the device is limited.
    const next = await device("POST", `/api/sessions/${sessionId}/messages`, { content: "again" });
    expect(next.status).toBe(403);
    expect(await saidIn(sessionId)).toEqual(["from the phone"]);
  });
});
