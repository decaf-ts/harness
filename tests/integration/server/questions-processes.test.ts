/**
 * @module harness/tests/integration/server/questions-processes.test
 * @summary Questions of the agent across real server processes that share one data folder, and in the
 * runtimes where nobody can answer: `harness run`, the SDK and ACP. Needs the built `lib`.
 */
import "reflect-metadata";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { HarnessAcpClient } from "../../../src/backend/acp/client";
import { HarnessSdkClient } from "../../../src/backend/sdk/client";
import { waitFor } from "../../unit/core/tools/support";
import { postJson, request } from "./server-support";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });

const ROOT = resolve(__dirname, "../../..");
const LAUNCHER = join(ROOT, "bin/harness.cjs");
const BUILT = existsSync(join(ROOT, "lib/esm/backend/cli/bin.js"));
const UNSHARE = ["-Urpf", "--mount-proc", "--kill-child"];
const CAN_UNSHARE = spawnSync("unshare", [...UNSHARE, "true"], { stdio: "ignore" }).status === 0;
/** A stop with no question open takes well under this; the disposer bound is 30 s. */
const QUICK_STOP_MS = 15_000;

interface Row {
  id: string;
  status: string;
  payload: { questions: Array<{ question: string }> };
}

/** A provider that asks what the user wrote, then ends the turn with what the tool answered. */
function askingProvider(): Server {
  return createServer((incoming, response) => {
    let raw = "";
    incoming.on("data", (chunk) => (raw += chunk));
    incoming.on("end", () => {
      const messages = (JSON.parse(raw || "{}").messages ?? []) as Array<{ role: string; content: unknown }>;
      const last = messages.at(-1);
      const text = JSON.stringify(last?.content ?? "");
      const user = messages.filter((message) => message.role === "user").at(-1);
      const asked = JSON.stringify(user?.content ?? "").match(/ask-[\w-]+/)?.[0] ?? "ask-nothing";
      const choice =
        last?.role === "tool"
          ? { delta: { content: `tool said: ${text}` }, finish_reason: "stop" }
          : {
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    id: `call-${Date.now()}`,
                    type: "function",
                    function: {
                      name: "ask_user",
                      arguments: JSON.stringify({ questions: [{ question: asked }] }),
                    },
                  },
                ],
              },
              finish_reason: "tool_calls",
            };
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.end(`data: ${JSON.stringify({ choices: [choice] })}\n\ndata: [DONE]\n\n`);
    });
  });
}

describe.skipIf(!BUILT)("questions across real processes", () => {
  const folders: string[] = [];
  const children: ChildProcess[] = [];
  let provider: Server;
  let env: NodeJS.ProcessEnv;

  const folder = (name: string): string => {
    const path = mkdtempSync(join(tmpdir(), `harness-questions-${name}-`));
    folders.push(path);
    return path;
  };

  beforeAll(async () => {
    provider = askingProvider();
    await new Promise<void>((done) => provider.listen(0, "127.0.0.1", done));
    const { port } = provider.address() as { port: number };
    const home = folder("home");
    env = {
      ...process.env,
      NODE_OPTIONS: "",
      HOME: home,
      HARNESS__HOME: join(home, "harness"),
      HARNESS__TOOLS__WORKSPACE_ROOT: folder("workspace"),
      HARNESS__GUARD: "auto",
      HARNESS__LLM__PROVIDER: "fake",
      HARNESS__LLM__BASE_URL: `http://127.0.0.1:${port}/v1`,
      HARNESS__LLM__MODEL: "fake-model",
      HARNESS__LLM__API_KEY: "fake-key",
    };
    for (const name of Object.keys(env)) if (name.startsWith("VITEST")) delete env[name];
  });

  afterEach(async () => {
    for (const child of children.splice(0)) await kill(child);
  });

  afterAll(() => {
    provider.close();
    for (const path of folders) rmSync(path, { recursive: true, force: true });
  });

  const exited = (child: ChildProcess): Promise<number | null> =>
    child.exitCode !== null || child.signalCode !== null
      ? Promise.resolve(child.exitCode)
      : new Promise((done) => child.once("exit", (code) => done(code)));

  async function kill(child: ChildProcess): Promise<void> {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    await exited(child);
  }

  function run(args: string[], isolated = false): { child: ChildProcess; output: () => string } {
    const command = [...(isolated ? ["unshare", ...UNSHARE] : []), process.execPath, LAUNCHER, ...args];
    const child = spawn(command[0], command.slice(1), { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    children.push(child);
    let output = "";
    child.stdout?.on("data", (chunk) => (output += String(chunk)));
    child.stderr?.on("data", (chunk) => (output += String(chunk)));
    return { child, output: () => output };
  }

  async function serve(data: string, isolated = false, command = "web") {
    // Port 0 is not printed back, so ask the system for a free one.
    const probe = createServer();
    await new Promise<void>((done) => probe.listen(0, "127.0.0.1", done));
    const { port } = probe.address() as { port: number };
    await new Promise((done) => probe.close(done));
    const args = ["--port", String(port), "--persistence", "fs", "--data-dir", data, "--no-patch"];
    const { child, output } = run([command, ...args], isolated);
    await waitFor(
      async () => {
        if (child.exitCode !== null) throw new Error(`server ended: ${output().slice(-3000)}`);
        return output();
      },
      (text) => text.includes("listening on"),
      90_000
    );
    const url = `http://127.0.0.1:${port}`;
    return {
      child,
      output,
      createSession: async () =>
        (await postJson(`${url}/sessions`, { title: "questions" })).body.sessionId as string,
      send: (sessionId: string, content: string) =>
        postJson(`${url}/sessions/${sessionId}/messages`, { content }),
      list: async (sessionId: string) =>
        (await request<Row[]>(`${url}/interactions?sessionId=${sessionId}`)).body,
      asked: async (sessionId: string, question: string) => {
        const rows = await waitFor(
          async () => (await request<Row[]>(`${url}/interactions?sessionId=${sessionId}`)).body,
          (found) => found.some((row) => row.payload.questions[0].question === question),
          30_000
        );
        // The page draws the oldest one only.
        expect(rows[0].payload.questions[0].question).toBe(question);
        return rows[0];
      },
      read: async (id: string) => (await request<Record<string, any>>(`${url}/interactions/${id}`)).body,
      answer: (id: string) =>
        postJson(`${url}/interactions/${id}/answer`, { answer: { answers: [{ selected: [], custom: "yes" }] } }),
      ended: (sessionId: string) =>
        waitFor(
          async () =>
            (await request<Array<{ type: string }>>(`${url}/sessions/${sessionId}/events`)).body,
          (events) => events.some((event) => event.type === "turn/end"),
          30_000
        ),
    };
  }

  it("a question answered in one server leaves the other, which never offered nor settled it", async () => {
    const data = folder("answered");
    const first = await serve(data);
    const sessionId = await first.createSession();
    const second = await serve(data);
    await first.send(sessionId, "ask-in-first");
    const row = await first.asked(sessionId, "ask-in-first");

    expect(await second.list(sessionId)).toEqual([]);
    expect((await second.answer(row.id)).status).toBe(409);
    expect((await second.read(row.id)).status).toBe("pending");
    expect((await first.list(sessionId)).map((entry) => entry.id)).toEqual([row.id]);

    expect((await first.answer(row.id)).status).toBe(201);
    await first.ended(sessionId);
    expect(await second.list(sessionId)).toEqual([]);
    expect((await second.read(row.id)).status).toBe("answered");
  });

  it("the question of a killed server is settled by the other, and hides no new question of that session", async () => {
    const data = folder("killed");
    const first = await serve(data);
    const sessionId = await first.createSession();
    const second = await serve(data);
    await first.send(sessionId, "ask-before-kill");
    const row = await first.asked(sessionId, "ask-before-kill");
    await kill(first.child);

    expect(await second.list(sessionId)).toEqual([]);
    expect(await second.read(row.id)).toMatchObject({ status: "cancelled", reason: "server stopped" });

    await second.send(sessionId, "ask-after-kill");
    const fresh = await second.asked(sessionId, "ask-after-kill");
    expect((await second.answer(fresh.id)).status).toBe(201);
    await second.ended(sessionId);

    const back = await serve(data);
    expect(await back.list(sessionId)).toEqual([]);
    expect((await back.read(row.id)).status).toBe("cancelled");
  });

  it.skipIf(!CAN_UNSHARE)(
    "two containers with one host name and one process id never judge each other dead",
    async () => {
      const data = folder("containers");
      const first = await serve(data, true);
      const sessionId = await first.createSession();
      await first.send(sessionId, "ask-in-container");
      const row = await first.asked(sessionId, "ask-in-container");
      const second = await serve(data, true);
      expect(await second.list(sessionId)).toEqual([]);
      expect((await second.read(row.id)).status).toBe("pending");
      expect((await first.answer(row.id)).status).toBe(201);
      await first.ended(sessionId);
      expect((await second.read(row.id)).status).toBe("answered");
    }
  );

  it.each(["web", "serve"])("`harness %s` stops at once while a turn waits for an answer", async (command) => {
    const server = await serve(folder("stop"), false, command);
    const sessionId = await server.createSession();
    await server.send(sessionId, "ask-while-stopping");
    await server.asked(sessionId, "ask-while-stopping");
    const started = Date.now();
    server.child.kill("SIGTERM");
    expect(await exited(server.child)).toBe(0);
    expect(Date.now() - started).toBeLessThan(QUICK_STOP_MS);
    expect(server.output()).toContain("harness: stopped");
  });

  it.each(["headless", "web"])("`harness run --profile %s` with a question ends by itself", async (profile) => {
    const { child, output } = run([
      ...["run", "ask-nobody", "--profile", profile, "--json"],
      ...["--persistence", "fs", "--data-dir", folder("run")],
    ]);
    const code = await Promise.race([
      exited(child),
      new Promise((done) => setTimeout(() => done("still running"), 60_000).unref()),
    ]);
    expect(code, output().slice(-3000)).toBe(0);
    expect(output()).toContain("Nobody can answer questions in this run");
  });

  const stdio = (kind: "sdk" | "acp") => ({
    command: process.execPath,
    args: [
      "-e",
      `require(${JSON.stringify(join(ROOT, `lib/cjs/backend/${kind}/server.cjs`))}).serve${
        kind === "sdk" ? "Sdk" : "Acp"
      }Stdio({ boot: { persistence: { adapter: "ram", alias: "questions-${kind}" } }, provider: "fake", model: "fake-model" });`,
    ],
    cwd: ROOT,
    env,
    initializeTimeoutMs: 60_000,
    requestTimeoutMs: 30_000,
  });

  it("the SDK gets the end of a turn that asked", async () => {
    const client = new HarnessSdkClient(stdio("sdk"));
    try {
      await client.initialize({ provider: "fake", model: "fake-model" });
      const result = await client.prompt("sdk-question", "ask-the-sdk");
      expect(result.finishReason).toBe("stop");
      expect(result.text).toContain("Nobody can answer questions in this run");
    } finally {
      await client.close();
    }
  });

  it("ACP gets the end of a turn that asked", async () => {
    const client = new HarnessAcpClient(stdio("acp"));
    try {
      await client.initialize({ protocolVersion: 1 });
      const { sessionId } = await client.newSession({ cwd: ROOT, mcpServers: [] });
      const result = await client.prompt({ sessionId, prompt: [{ type: "text", text: "ask-over-acp" }] });
      expect(result.stopReason).toBe("end_turn");
    } finally {
      await client.close();
    }
  });
});
