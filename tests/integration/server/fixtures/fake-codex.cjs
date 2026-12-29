/**
 * A `codex` for the tests: no login, no network and no model. `installFakeCodex` copies it beside a
 * small `codex` shell script. It reads what to answer from `fake-state.json` and writes each start
 * in `fake-calls.jsonl`, both in its own folder. `codex --version` prints the version of the state;
 * `codex app-server` speaks the app-server protocol over stdio, one JSON frame a line, and writes
 * every frame it receives in `fake-input.jsonl`.
 *
 * To teach it another request, add an entry to `handle`, by its method.
 */
const { spawn } = require("node:child_process");
const { appendFileSync, readFileSync } = require("node:fs");
const { join } = require("node:path");

const args = process.argv.slice(2);
const state = JSON.parse(readFileSync(join(__dirname, "fake-state.json"), "utf8"));

const call = { pid: process.pid, args, cwd: process.cwd(), env: { ...process.env } };
if (state.hang) {
  // Something the program started, in the same process group.
  call.child = spawn("sleep", ["300"], { stdio: "ignore" }).pid;
}
appendFileSync(join(__dirname, "fake-calls.jsonl"), `${JSON.stringify(call)}\n`);

function write(frame) {
  process.stdout.write(`${JSON.stringify(frame)}\n`);
}

function serve() {
  const pages = Array.isArray(state.modelPages) ? state.modelPages : [state.models ?? []];
  const reply = (id, result) => write({ jsonrpc: "2.0", id, result });
  const fail = (id, code, message) => write({ jsonrpc: "2.0", id, error: { code, message } });
  const handle = (message) => {
    // A notification (no id) asks for no answer.
    if (message.id === undefined || message.id === null) return;
    const { id, method, params } = message;
    switch (method) {
      case "initialize":
        if (state.refuseInitialize) return fail(id, -32000, "initialize refused");
        return reply(id, {
          userAgent: `fake-codex/${state.version}`,
          codexHome: process.env.CODEX_HOME ?? "",
          platformFamily: "unix",
          platformOs: "linux",
        });
      case "account/read":
        if (state.accountError) return fail(id, state.accountError.code, state.accountError.message);
        return reply(id, {
          account: state.account,
          userId: null,
          requiresOpenaiAuth: state.account === null,
        });
      case "model/list": {
        if (state.modelError) return fail(id, state.modelError.code, state.modelError.message);
        const index = params && params.cursor ? Number.parseInt(params.cursor, 10) : 0;
        const data = pages[index] ?? [];
        const nextCursor = index + 1 < pages.length ? String(index + 1) : null;
        return reply(id, { data, nextCursor });
      }
      case "account/rateLimits/read":
        if (state.usageError) return fail(id, state.usageError.code, state.usageError.message);
        return reply(id, state.usage);
      default:
        return fail(id, -32601, `unknown method: ${method}`);
    }
  };
  let buffer = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buffer += chunk;
    let newline;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      appendFileSync(join(__dirname, "fake-input.jsonl"), `${line}\n`);
      handle(JSON.parse(line));
    }
  });
  process.stdin.on("end", () => process.exit(0));
  process.stdin.resume();
}

if (state.hang || state.stall) {
  // Never answers and never ends by itself.
  process.stdin.resume();
  setInterval(() => undefined, 1000);
} else if (args[0] === "--version") {
  console.log(`codex-cli ${state.version}`);
} else if (args[0] === "app-server") {
  serve();
} else {
  console.error(`fake codex: no answer for "${args.join(" ")}"`);
  process.exitCode = 2;
}
