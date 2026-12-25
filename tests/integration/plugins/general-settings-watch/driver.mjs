/**
 * One real server of the two-server general settings watch proof.
 * Boots the built `lib/esm` server on a temporary data root (from the
 * environment), then answers one JSON line per stdin command with a `REPLY`
 * line. Run with `PERSISTENCE__ROOT`, `HOME`, `HARNESS__HOME` and optionally
 * `PERSISTENCE__WATCH=true`.
 */
import "reflect-metadata";
import { join } from "node:path";
import process from "node:process";
import readline from "node:readline";
import { bootstrapHarnessServer } from "../../../../lib/esm/backend/server/bootstrap.js";

const server = await bootstrapHarnessServer({
  persistence: { adapter: "fs", alias: "watch" },
  port: 0,
  host: "127.0.0.1",
  patchPath: false,
  pluginRoots: [],
});
await server.listen();
const address = server.app.getHttpServer().address();
const base = `http://127.0.0.1:${address.port}`;

async function call(path, method = "GET", body) {
  const response = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: response.status, body: json };
}

const delay = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

const ENV_SCRIPT = `console.log(JSON.stringify({FAKE_API_KEY:process.env.FAKE_API_KEY??null,FAKE_TOKEN:process.env.FAKE_TOKEN??null,DOCKER_HOST:process.env.DOCKER_HOST??null,HARNESS__X:process.env.HARNESS__X??null,PATH:Boolean(process.env.PATH)}))`;

function seenIn(text) {
  for (const line of String(text ?? "").split("\n")) {
    const start = line.indexOf("{");
    const end = line.lastIndexOf("}");
    if (start === -1 || end <= start) continue;
    try {
      const parsed = JSON.parse(line.slice(start, end + 1));
      if (parsed && typeof parsed === "object" && "FAKE_API_KEY" in parsed) return parsed;
    } catch {
      // Partial output; read again.
    }
  }
  return undefined;
}

async function runJob() {
  const created = await call("/jobs", "POST", {
    argv: ["node", "-e", ENV_SCRIPT],
    label: "watch-env",
  });
  const id = created.body?.id;
  if (!id) return { created };
  const deadline = Date.now() + 10_000;
  for (;;) {
    const output = await call(`/jobs/${id}/output`);
    const seen = seenIn((output.body?.chunks ?? []).map((chunk) => chunk.text).join(""));
    if (seen) return { created, seen, job: output.body?.job };
    if (Date.now() >= deadline) return { created, output: output.body };
    await delay(30);
  }
}

async function runTool() {
  const { Service } = await import("@decaf-ts/core");
  const sessions = Service.get("harness-sessions");
  const session = await sessions.createSession({ title: "watch-tool" });
  const sessionId = session.sessionId ?? session.id;
  const tools = Service.get("harness-tools");
  const results = await tools.execute(sessionId, [
    { id: "watch-env", name: "shell", args: { argv: ["node", "-e", ENV_SCRIPT] } },
  ]);
  const result = results?.[0];
  return { result, seen: seenIn(result?.content) };
}

async function handle(line) {
  const match = /^(\S+)(?:\s(.*))?$/.exec(line.trim());
  if (!match) return undefined;
  const [, command, rest = ""] = match;
  if (command === "GET") return call("/general-settings");
  if (command === "PUT") return call("/general-settings", "PUT", JSON.parse(rest));
  if (command === "JOB") return runJob();
  if (command === "TOOL") return runTool();
  return { error: `unknown command: ${command}` };
}

process.stdout.write(`READY ${address.port}\n`);
const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
lines.on("line", async (line) => {
  if (line.trim() === "QUIT") {
    await server.close();
    process.stdout.write("REPLY {\"closed\":true}\n");
    process.exit(0);
  }
  try {
    const result = await handle(line);
    if (result !== undefined) process.stdout.write(`REPLY ${JSON.stringify(result)}\n`);
  } catch (error) {
    process.stdout.write(`REPLY ${JSON.stringify({ error: String(error?.stack ?? error) })}\n`);
  }
});
