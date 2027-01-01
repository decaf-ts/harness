import { fork, execFileSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer as createHttps } from "node:https";
import { createServer as createHttp, type IncomingMessage, type ServerResponse } from "node:http";
import type { Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** One request the fake provider received. */
export interface Seen {
  url: string;
  auth: string;
  body: Record<string, any>;
}

/** A local OpenAI-compatible provider: it streams "ok" and lists `models`. */
export interface FakeProvider {
  url: string;
  seen: Seen[];
  models: Array<Record<string, unknown>>;
  /** The certificate a child process trusts through `NODE_EXTRA_CA_CERTS`. */
  certificate?: string;
  close(): void;
}

/** Starts a fake provider, on https with a certificate of its own unless `plain`. */
export async function fakeProvider(plain = false): Promise<FakeProvider> {
  const fake: FakeProvider = { url: "", seen: [], models: [], close: () => server.close() };
  const answer = (req: IncomingMessage, res: ServerResponse): void => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      fake.seen.push({
        url: String(req.url),
        auth: String(req.headers.authorization ?? ""),
        body: JSON.parse(raw || "{}"),
      });
      if (req.url?.endsWith("/models")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ data: fake.models }));
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(
        `data: ${JSON.stringify({
          choices: [{ delta: { content: "ok" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 100, completion_tokens: 1 },
        })}\n\ndata: [DONE]\n\n`
      );
    });
  };
  let server: Server;
  if (plain) server = createHttp(answer);
  else {
    const folder = mkdtempSync(join(tmpdir(), "harness-provider-cert-"));
    const key = join(folder, "key.pem");
    fake.certificate = join(folder, "cert.pem");
    execFileSync("openssl", [
      ..."req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=127.0.0.1".split(" "),
      ..."-addext subjectAltName=IP:127.0.0.1".split(" "),
      ...["-keyout", key, "-out", fake.certificate],
    ], { stdio: "ignore" });
    server = createHttps(
      { key: readFileSync(key), cert: readFileSync(fake.certificate) },
      answer
    );
  }
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  fake.url = `${plain ? "http" : "https"}://127.0.0.1:${port}/v1`;
  return fake;
}

/** A running built server. */
export interface ServerLife {
  url: string;
  ask<T = any>(ask: string, rest?: Record<string, unknown>): Promise<T>;
  close(): Promise<void>;
}

/** The environment of a server process: temporary folders, no provider and no key. */
export function cleanEnvironment(
  root: string,
  overrides: Record<string, string> = {}
): NodeJS.ProcessEnv {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) =>
        !/^(HARNESS__|LLM__|PLUGINS__|PERSISTENCE__)|_API_KEY$|^NODE_OPTIONS$|^(CODEX_HOME|CLAUDE_CONFIG_DIR)$/.test(
          name
        )
    )
  );
  return {
    ...env,
    HOME: join(root, "home"),
    XDG_CONFIG_HOME: join(root, "home", ".config"),
    APPDATA: join(root, "home", "AppData", "Roaming"),
    HARNESS__HOME: join(root, "harness"),
    HARNESS__TOOLS__WORKSPACE_ROOT: root,
    HARNESS__ATTACHMENTS__ROOT: join(root, "attachments"),
    PERSISTENCE__ADAPTER: "fs",
    PERSISTENCE__ROOT: join(root, "data"),
    PERSISTENCE__ALIAS: "providers",
    ...overrides,
  };
}

/** Starts the built server on an ephemeral port with its own data folder. */
export async function startServer(
  root: string,
  overrides: Record<string, string> = {}
): Promise<ServerLife> {
  let output = "";
  const child: ChildProcess = fork(join(__dirname, "providers-driver.mjs"), [], {
    cwd: process.cwd(),
    env: cleanEnvironment(root, overrides),
    execArgv: ["--require", join(__dirname, "fixtures", "hide-host-clis.cjs")],
    silent: true,
  });
  child.stdout?.on("data", (chunk) => (output += chunk));
  child.stderr?.on("data", (chunk) => (output += chunk));
  const waiting = new Map<number, (message: any) => void>();
  let next = 1;
  const url = await new Promise<string>((resolve, reject) => {
    child.on("message", (message: any) => {
      if (message.url) resolve(message.url);
      else waiting.get(message.id)?.(message);
    });
    child.once("exit", (code) =>
      reject(new Error(`the server ended with ${code}: ${output.slice(-3000)}`))
    );
  });
  const ask = <T>(name: string, rest: Record<string, unknown> = {}): Promise<T> =>
    new Promise((resolve, reject) => {
      const id = next++;
      waiting.set(id, (message) =>
        message.error ? reject(new Error(message.error)) : resolve(message.value)
      );
      child.send({ ...rest, id, ask: name });
    });
  return {
    url,
    ask,
    close: async () => {
      const ended = new Promise((resolve) => child.once("exit", resolve));
      child.send({ id: 0, ask: "close" });
      await ended;
    },
  };
}
