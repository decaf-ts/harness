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
 * The start of the Agent SDK: one JSON message a line, on both sides. Every message received is
 * written in `fake-input.jsonl`; only control requests are answered.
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
      if (message.type !== "control_request") return;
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
