/**
 * A `claude` for the tests: no login, no network and no model. `installFakeClaude` copies it beside a
 * small `claude` shell script. It reads what to answer from `fake-state.json` and writes each start in
 * `fake-calls.jsonl`, both in its own folder. A profile (`CLAUDE_CONFIG_DIR`) signs in with
 * `auth login`, which keeps the login of the state in `fake-login.json` of that folder.
 *
 * To teach it another command, add an entry to `answers`, by its first arguments.
 */
const { spawn } = require("node:child_process");
const { appendFileSync, existsSync, readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const args = process.argv.slice(2);
const state = JSON.parse(readFileSync(join(__dirname, "fake-state.json"), "utf8"));
const profile = process.env.CLAUDE_CONFIG_DIR;
const signedIn = profile && join(profile, "fake-login.json");

const call = { pid: process.pid, args, cwd: process.cwd(), env: { ...process.env } };
if (state.hang) {
  // Something the program started, in the same process group.
  call.child = spawn("sleep", ["300"], { stdio: "ignore" }).pid;
}
appendFileSync(join(__dirname, "fake-calls.jsonl"), `${JSON.stringify(call)}\n`);

/** The login of this computer, or the one of the profile. */
function login() {
  if (!profile) return state.login;
  return existsSync(signedIn) ? JSON.parse(readFileSync(signedIn, "utf8")) : undefined;
}

const answers = {
  "--version": () => console.log(`${state.version} (Claude Code)`),
  "auth status": () => {
    const known = login();
    console.log(JSON.stringify(known ? { loggedIn: true, ...known } : { loggedIn: false }));
    // As the real one: signed out, it still answers.
    if (!known) process.exitCode = 1;
  },
  "auth login": () => writeFileSync(signedIn, JSON.stringify(state.login)),
};

/**
 * Answers one message with `state.turn`: its session, its text and its tokens. With `hang`, it
 * starts a child in its group, writes it in `fake-calls.jsonl` and never ends the answer. With
 * `stall`, the program never answers the start of the Agent SDK: it stays starting.
 */
function answer() {
  const { session = "fake-session", text = "one", thinking, hang } = state.turn ?? {};
  const say = (value) => console.log(JSON.stringify({ ...value, session_id: session }));
  say({ type: "system", subtype: "init" });
  const delta = { type: "text_delta", text };
  say({ type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_delta", index: 0, delta } });
  if (thinking) {
    const thinkingDelta = { type: "thinking_delta", thinking };
    say({
      type: "stream_event",
      parent_tool_use_id: null,
      event: { type: "content_block_delta", index: 1, delta: thinkingDelta },
    });
  }
  if (hang) {
    const child = spawn("sleep", ["300"], { stdio: "ignore" }).pid;
    appendFileSync(join(__dirname, "fake-calls.jsonl"), `${JSON.stringify({ ...call, child })}\n`);
    setInterval(() => undefined, 1000);
    return;
  }
  const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 3, cache_creation_input_tokens: 2 };
  say({ type: "result", subtype: "success", is_error: false, result: text, usage });
}

/**
 * Requests of this program that wait for the answer of the Agent SDK.
 */
const waiting = new Map();
let asked = {};

/**
 * Asks the Agent SDK something, as the real program does, and gives its answer.
 */
function ask(request) {
  const request_id = `fake-${waiting.size + 1}`;
  console.log(JSON.stringify({ type: "control_request", request_id, request }));
  return new Promise((done) => waiting.set(request_id, done));
}

/**
 * With `turn.use`, lists the tools of each server given in the same process, and uses one of them or
 * a tool of its own, by the hook and the question of the real program. Written in `fake-tools.jsonl`.
 */
async function use({ name, input = {} }) {
  const mcp = async (server_name, method, params = {}) =>
    (await ask({ subtype: "mcp_message", server_name, message: { jsonrpc: "2.0", id: 1, method, params } })).mcp_response;
  const listed = [];
  for (const server of asked.sdkMcpServers ?? []) {
    await mcp(server, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "fake", version: "1" } });
    const { result } = await mcp(server, "tools/list");
    listed.push(...result.tools.map((tool) => `mcp__${server}__${tool.name}`));
  }
  const tool = { tool_name: name, tool_input: input, tool_use_id: "fake-use" };
  const [callback_id] = (asked.hooks?.PreToolUse ?? []).flatMap(({ hookCallbackIds }) => hookCallbackIds);
  const hook = await ask({ subtype: "hook_callback", callback_id, tool_use_id: "fake-use", input: { hook_event_name: "PreToolUse", ...tool } });
  const decision = hook.hookSpecificOutput?.permissionDecision ?? "none";
  const answer = decision === "ask" ? await ask({ subtype: "can_use_tool", input, tool_name: name, tool_use_id: "fake-use" }) : undefined;
  const ran = decision === "allow" || answer?.behavior === "allow";
  const [, server, own] = /^mcp__(.+?)__(.+)$/.exec(name) ?? [];
  const result = ran && own ? (await mcp(server, "tools/call", { name: own, arguments: input })).result : undefined;
  appendFileSync(join(__dirname, "fake-tools.jsonl"), `${JSON.stringify({ listed, name, decision, answer, ran, result })}\n`);
}

/**
 * The start of the Agent SDK: one JSON message a line, on both sides. Every message received is
 * written in `fake-input.jsonl`; control requests and messages of the user are answered.
 */
function stream() {
  const controls = {
    initialize: {
      commands: [],
      agents: [],
      output_style: "default",
      available_output_styles: ["default"],
      models: state.models,
      account: {},
    },
    get_usage: state.usage,
  };
  require("node:readline")
    .createInterface({ input: process.stdin })
    .on("line", (line) => {
      appendFileSync(join(__dirname, "fake-input.jsonl"), `${line}\n`);
      const message = JSON.parse(line);
      if (state.turn?.stall) return;
      if (message.type === "control_response") {
        return waiting.get(message.response.request_id)?.(message.response.response ?? {});
      }
      if (message.type === "user") return state.turn?.use ? void use(state.turn.use).then(answer) : answer();
      if (message.type !== "control_request") return;
      if (message.request.subtype === "initialize") asked = message.request;
      const response = {
        subtype: "success",
        request_id: message.request_id,
        response: controls[message.request.subtype] ?? {},
      };
      console.log(JSON.stringify({ type: "control_response", response }));
    });
}

if (state.hang) setInterval(() => undefined, 1000);
else {
  const name = Object.keys(answers).find((key) => args.join(" ").startsWith(key));
  if (args.includes("stream-json")) stream();
  else if (name) answers[name]();
  else {
    console.error(`fake claude: no answer for "${args.join(" ")}"`);
    process.exitCode = 2;
  }
}
