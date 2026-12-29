/**
 * A `codex` for the tests: no login, no network and no model. `installFakeCodex` copies it beside a
 * small `codex` shell script. It reads what to answer from `fake-state.json` and writes each start
 * in `fake-calls.jsonl`, both in its own folder. `codex --version` prints the version of the state;
 * `codex app-server` speaks the app-server protocol over stdio, one JSON frame a line, and writes
 * every frame it receives in `fake-input.jsonl`.
 *
 * A turn is scripted by `fake-state.json`: `turns` has one script for each turn in order (the count
 * is kept in the folder, across processes), or `turnScript` is used for every turn. A script is a
 * list of steps: `{ notify: [method, params] }`, `{ request: { id, method, params }, wait }`,
 * `{ complete: "completed" | "failed" | "interrupted", error }`, `{ exit: code }`, `{ hang: true }`
 * and `{ sleep: milliseconds }`. Strings may use `{{threadId}}` and `{{turnId}}`.
 */
const { spawn } = require("node:child_process");
const { appendFileSync, existsSync, readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const args = process.argv.slice(2);
const state = JSON.parse(readFileSync(join(__dirname, "fake-state.json"), "utf8"));

const call = { pid: process.pid, args, cwd: process.cwd(), env: { ...process.env } };
if (state.hang || state.spawnChild) {
  // Something the program started, in the same process group.
  call.child = spawn("sleep", ["300"], { stdio: "ignore" }).pid;
}
appendFileSync(join(__dirname, "fake-calls.jsonl"), `${JSON.stringify(call)}\n`);

const currentState = () => JSON.parse(readFileSync(join(__dirname, "fake-state.json"), "utf8"));

/** A counter of the folder, shared by every process of the program, so ids never repeat. */
const next = (name) => {
  const file = join(__dirname, `fake-${name}-counter`);
  const value = existsSync(file) ? Number.parseInt(readFileSync(file, "utf8"), 10) || 0 : 0;
  writeFileSync(file, String(value + 1));
  return value + 1;
};

function write(frame) {
  process.stdout.write(`${JSON.stringify(frame)}\n`);
}

const DEFAULT_SCRIPT = [
  { notify: ["item/agentMessage/delta", { threadId: "{{threadId}}", delta: "one" }] },
  { complete: "completed" },
];

function fill(value, turn) {
  if (typeof value === "string") {
    return value
      .replaceAll("{{threadId}}", turn.threadId || "")
      .replaceAll("{{turnId}}", turn.id || "");
  }
  if (Array.isArray(value)) return value.map((entry) => fill(entry, turn));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, fill(entry, turn)]));
  }
  return value;
}

let currentThreadId = "";
let activeTurn = undefined;
const waiting = new Map();

function interruptTurn() {
  const turn = activeTurn;
  if (!turn) return;
  turn.cancelled = true;
  for (const resolve of waiting.values()) resolve();
  waiting.clear();
  write({
    jsonrpc: "2.0",
    method: "turn/completed",
    params: {
      threadId: turn.threadId,
      turn: { id: turn.id, status: "interrupted", error: null },
    },
  });
}

async function runScript(turn, script) {
  for (const step of script) {
    if (turn.cancelled) return;
    if (step.notify) {
      write({ jsonrpc: "2.0", method: step.notify[0], params: fill(step.notify[1], turn) });
      continue;
    }
    if (step.request) {
      const { id, method, params } = step.request;
      const answer =
        step.wait === false
          ? Promise.resolve()
          : new Promise((resolve) => waiting.set(id, resolve));
      write({ jsonrpc: "2.0", id, method, params: fill(params, turn) });
      if (step.wait !== false) await answer;
      continue;
    }
    if (step.complete) {
      if (turn.cancelled) return;
      turn.done = true;
      write({
        jsonrpc: "2.0",
        method: "turn/completed",
        params: {
          threadId: turn.threadId,
          turn: {
            id: turn.id,
            status: step.complete,
            error: step.error ? { message: step.error.message } : null,
          },
        },
      });
      return;
    }
    if (step.exit !== undefined) {
      const code = step.exit;
      process.stdout.write("", () => process.exit(code));
      return;
    }
    if (step.hang) return;
    if (step.sleep !== undefined) {
      await new Promise((resolve) => setTimeout(resolve, step.sleep));
    }
  }
}

function serve() {
  const handle = (message) => {
    // A reply of the client to a request of this program.
    if (message.id !== undefined && message.id !== null && message.method === undefined) {
      const resolve = waiting.get(message.id);
      if (resolve) {
        waiting.delete(message.id);
        resolve();
      }
      return;
    }
    // A notification (no id) asks for no answer.
    if (message.id === undefined || message.id === null) return;
    const { id, method, params } = message;
    const state = currentState();
    const fail = (code, text) => write({ jsonrpc: "2.0", id, error: { code, message: text } });
    const reply = (result) => write({ jsonrpc: "2.0", id, result });
    switch (method) {
      case "initialize":
        if (state.refuseInitialize) return fail(-32000, "initialize refused");
        return reply({
          userAgent: `fake-codex/${state.version}`,
          codexHome: process.env.CODEX_HOME ?? "",
          platformFamily: "unix",
          platformOs: "linux",
        });
      case "account/read":
        if (state.accountError) return fail(state.accountError.code, state.accountError.message);
        return reply({
          account: state.account,
          userId: null,
          requiresOpenaiAuth: state.account === null,
        });
      case "model/list": {
        if (state.modelError) return fail(state.modelError.code, state.modelError.message);
        const pages = Array.isArray(state.modelPages) ? state.modelPages : [state.models ?? []];
        const index = params && params.cursor ? Number.parseInt(params.cursor, 10) : 0;
        const data = pages[index] ?? [];
        const nextCursor = index + 1 < pages.length ? String(index + 1) : null;
        return reply({ data, nextCursor });
      }
      case "account/rateLimits/read":
        if (state.usageError) return fail(state.usageError.code, state.usageError.message);
        return reply(state.usage);
      case "thread/start": {
        if (state.threadStartError) {
          return fail(state.threadStartError.code, state.threadStartError.message);
        }
        currentThreadId = `thread-${next("thread")}`;
        return reply({
          thread: { id: currentThreadId, cwd: params && params.cwd },
          model: (params && params.model) || "gpt-6",
          modelProvider: "openai",
        });
      }
      case "thread/resume": {
        if (state.resumeError) {
          const error = state.resumeError;
          return fail(
            typeof error === "string" ? -32602 : error.code,
            typeof error === "string" ? error : error.message
          );
        }
        currentThreadId = (params && params.threadId) || currentThreadId;
        return reply({
          thread: { id: currentThreadId, cwd: params && params.cwd },
          model: (params && params.model) || "gpt-6",
          modelProvider: "openai",
        });
      }
      case "turn/start": {
        if (state.turnStartError) return fail(state.turnStartError.code, state.turnStartError.message);
        const number = next("turn");
        const turnId = `turn-${number}`;
        const threadId = (params && params.threadId) || currentThreadId;
        const script = Array.isArray(state.turns)
          ? state.turns[number - 1]
          : state.turnScript;
        reply({ turn: { id: turnId, status: "inProgress" } });
        const turn = { id: turnId, threadId, cancelled: false, done: false };
        activeTurn = turn;
        void runScript(turn, Array.isArray(script) ? script : DEFAULT_SCRIPT);
        return;
      }
      case "turn/interrupt": {
        if (state.ignoreInterrupt) return;
        reply({});
        if (state.interruptDelay) setTimeout(interruptTurn, state.interruptDelay);
        else interruptTurn();
        return;
      }
      case "turn/steer": {
        if (
          state.turnSteerError &&
          (!state.turnSteerError.turnId ||
            state.turnSteerError.turnId === (params && params.expectedTurnId))
        ) {
          return fail(state.turnSteerError.code, state.turnSteerError.message);
        }
        const turnId = activeTurn ? activeTurn.id : "";
        return reply({ turnId });
      }
      default:
        return fail(-32601, `unknown method: ${method}`);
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
