# Implementer, slice 0: does the installed program call our tools (spike)

> Delivered. This page is the record of what was asked then, What holds today about the screens, the code to take and the numbers of the slices is in `plan.md` and `SCREENS.md`. It ran on 2026-12-28 with the login of the program expired: A and B have no answer. It runs again, once, with the same script, after the owner signs in; then only the answers change.

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** None: start from the tip of the branch you were given.

**Goal.** One answer in writing, in `workdocs/ai/specs/features/teams/evidence/spike-cli-tools.txt`: an agent that runs in the program `claude` of this computer can call a tool of the harness given in the same process, in both modes of its settings, or it cannot and why. No product code changes.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `plugins/providers/src/cli/backend/claude/live.ts`: `sources()` (the two modes: `config.isolated` and the other), `ClaudeProcess.start`, `canUseTool` and `beforeTool`.
2. `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts`: `createSdkMcpServer` (line 730), `tool` (line 11939), `alwaysLoad` of `McpSdkServerConfig`.
3. `node_modules/zod/v4/classic/from-json-schema.d.ts`: `fromJSONSchema`.

Read them to understand the script below. The script is already written: you do not improve it.

## The question

One tool, `task_probe`, given to the program in the same process. It answers `probe:<word>`.

- A. Isolated mode: does the program list the tool, and call it when it is asked to?
- B. The other mode, with the settings of this computer: the same.
- C. Which literal name reaches `canUseTool`, and which one the `PreToolUse` hook, in each mode?
- D. Is `fromJSONSchema(schema).shape` accepted as the shape that `tool()` takes?

## What it may spend and touch

- **One execution of the script, and no other.** It makes at most four short conversations with the smallest model (`haiku`) at effort `low`, each one stopped at 0.25 dollars, three turns or 90 seconds: one dollar at the very most. When it fails, do not run it again with another model, another limit or another option: write what it printed.
- It uses the login the program finds by itself. Never read, print, copy or change a login, a token or a file of settings of any program.
- It has no tool of files or of commands (`tools: []`), it runs in an empty temporary folder that it removes, and it stores no conversation (`persistSession: false`).
- Mode B reads the settings of this computer, because that is what is asked, and the program starts the MCP servers they name, as at any start. The hooks of those settings are off (`disableAllHooks`), so that none of them runs for this test. Nothing is written in the settings by the script.
- If the command is denied, do not try it in another way: write the file of the answers by hand, with `NOT RUN - the command was denied` for A and B, `C: NOT RUN`, and D by the command of step 3.

## Steps

1. Create `workdocs/ai/specs/features/teams/evidence/spike-cli-tools.mjs` with exactly this content:

```js
/** Asks the installed program, twice at most in each mode, to call one tool given in this process. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createSdkMcpServer, query, tool } from "@anthropic-ai/claude-agent-sdk";
import * as z from "zod";

const SCHEMA = { type: "object", additionalProperties: false, properties: { word: { type: "string" } }, required: ["word"] };
const PROMPT = "Call the tool task_probe with word=kiwi and repeat what it answers";
/** What another program of the same kind left in the environment: account, model, names of the tools. */
const DROPPED = /^(CLAUDECODE|CLAUDE_(?!CONFIG_DIR$).*|ANTHROPIC_.*)$/i;

const names = { A: { can: new Set(), hook: new Set() }, B: { can: new Set(), hook: new Set() } };
let shape;
let answerD;
try {
  shape = z.fromJSONSchema(SCHEMA).shape;
  answerD = "yes - tool(name, description, fromJSONSchema(schema).shape, handler)";
} catch (error) {
  shape = { word: z.string() };
  answerD = `no - ${error.message}`;
}

async function attempt(command, isolated) {
  const reached = names[isolated ? "A" : "B"];
  const cwd = mkdtempSync(join(tmpdir(), "spike-cli-"));
  const abortController = new AbortController();
  const timer = setTimeout(() => abortController.abort(), 90_000);
  const seen = { listed: false, called: false, answered: false, said: "" };
  const server = createSdkMcpServer({
    name: "harness_team",
    version: "1.0.0",
    alwaysLoad: true,
    tools: [
      tool("task_probe", "Answers a word", shape, async ({ word }) => {
        seen.called ||= word === "kiwi";
        return { content: [{ type: "text", text: `probe:${word}` }] };
      }),
    ],
  });
  const options = {
    abortController,
    pathToClaudeCodeExecutable: command,
    cwd,
    env: Object.fromEntries(Object.entries(process.env).filter(([name]) => !DROPPED.test(name))),
    model: "haiku",
    effort: "low",
    maxTurns: 3,
    maxBudgetUsd: 0.25,
    persistSession: false,
    permissionMode: "default",
    systemPrompt: { type: "preset", preset: "claude_code" },
    tools: [],
    ...(isolated
      ? { settingSources: [], strictMcpConfig: true, skills: [], settings: { autoMemoryEnabled: false } }
      : { settingSources: ["user", "project", "local"], strictMcpConfig: false, settings: { disableAllHooks: true } }),
    mcpServers: { harness_team: server },
    canUseTool: async (name, input) => {
      reached.can.add(name);
      return name.endsWith("task_probe")
        ? { behavior: "allow", updatedInput: input }
        : { behavior: "deny", message: "Not in this test" };
    },
    hooks: {
      PreToolUse: [
        {
          hooks: [
            async (input) => {
              reached.hook.add(input.tool_name);
              return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask" } };
            },
          ],
        },
      ],
    },
  };
  let asked;
  try {
    asked = query({ prompt: PROMPT, options });
    for await (const message of asked) {
      if (message.type === "system" && message.subtype === "init") {
        seen.listed = (message.tools ?? []).some((name) => name.endsWith("task_probe"));
      } else if (message.type === "assistant") seen.answered ||= !message.error;
      else if (message.type === "result") seen.said = message.result ?? message.subtype;
    }
  } catch (error) {
    seen.said ||= error.message;
  } finally {
    clearTimeout(timer);
    asked?.close();
    rmSync(cwd, { recursive: true, force: true });
  }
  return seen;
}

async function mode(command, isolated) {
  if (!command) return "NOT RUN - no program claude on the PATH";
  let seen = await attempt(command, isolated);
  // The model may answer without calling: one more try, and no other.
  if (seen.listed && seen.answered && !seen.called) seen = await attempt(command, isolated);
  const shown = `listed=${seen.listed} called=${seen.called} said=${JSON.stringify(seen.said.slice(0, 200))}`;
  if (seen.called) return `yes - ${shown}`;
  return seen.answered ? `no - ${shown}` : `NOT RUN - the model gave no answer: ${shown}`;
}

const list = (set) => [...set].join(",") || "none";
const read = (run) => {
  try {
    return run();
  } catch {
    return "";
  }
};
const command = read(() => execFileSync("which", ["claude"], { encoding: "utf8" }).trim());
const version = command && read(() => execFileSync(command, ["--version"], { encoding: "utf8" }).trim());
const manifest = fileURLToPath(new URL("package.json", import.meta.resolve("@anthropic-ai/claude-agent-sdk")));
const lines = [
  `A: ${await mode(command, true)}`,
  `B: ${await mode(command, false)}`,
  `C: A canUseTool=${list(names.A.can)} PreToolUse=${list(names.A.hook)} ; B canUseTool=${list(names.B.can)} PreToolUse=${list(names.B.hook)}`,
  `D: ${answerD}`,
  `PROGRAM: ${version || "none"} ; SDK: ${JSON.parse(readFileSync(manifest, "utf8")).version}`,
];
writeFileSync(new URL("spike-cli-tools.txt", import.meta.url), `${lines.join("\n")}\n`);
console.log(lines.join("\n"));
process.exit(0);
```

2. From the root of the worktree, once: `node workdocs/ai/specs/features/teams/evidence/spike-cli-tools.mjs`. It takes up to six minutes: give the command a limit of ten. It prints the five lines and writes them in `spike-cli-tools.txt` beside it. A warning that begins with `CLAUDE_SDK_SETTINGS_ARGV_DEPRECATED` is expected.
3. Only when step 2 printed nothing or was denied, D alone: `node -e 'const z = require("zod"); console.log(Object.keys(z.fromJSONSchema({ type: "object", properties: { word: { type: "string" } }, required: ["word"] }).shape))'`. It prints `[ 'word' ]` when the answer is yes.
4. Commit the two files: `git add workdocs/ai/specs/features/teams/evidence` and `git commit -m "DECAF-895 docs(spec): teams, answer whether the program calls our tools" -- workdocs/ai/specs/features/teams/evidence`. Slice 19 reads `spike-cli-tools.txt`: the folder of the reports is not in the repository, so the answer must be here.

## What each result means

| Line | Meaning | What follows |
| --- | --- | --- |
| `yes` | the program called the tool and our process answered it | slice 19 is built |
| `no - listed=false ...` | the program answered and never had the tool | slice 19 stops for that mode; the status here is still `DONE` |
| `no - listed=true called=false ...` | it had the tool and did not call it in two tries | the same |
| `NOT RUN - ...` | no program, no login, no network, a limit reached before the first answer, or a denied command | slice 19 is built and says that no real program proved it |
| `C`, `PreToolUse=none` in B only | turning off the hooks of the settings turned off ours too | not a fault: the name is the one of A |

Do not change a line of the answers and do not add an opinion to them: `spike-cli-tools.txt` is what the script printed.

## Checks

- `git diff --stat <base> -- src plugins` prints nothing.
- `cat workdocs/ai/specs/features/teams/evidence/spike-cli-tools.txt` prints five lines, which begin with `A:`, `B:`, `C:`, `D:` and `PROGRAM:`.
- `git status --short workdocs/ai/specs/features/teams/evidence` prints nothing.
- `grep -cE "@|/home/|/Users/" workdocs/ai/specs/features/teams/evidence/spike-cli-tools.txt` prints `0`: no address of a person and no path of this computer. When it does not, replace that word with `<removed>` in the text file, and say so in the report.

## Refused

- Changing any file of `src/` or `plugins/`.
- A second execution of the script, a larger limit, another model, or a real conversation started in another way.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of any reference. Read it to learn the behaviour, then write ours. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- Apart from the script given above: `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes. No type check, lint or test: no file they read changed.
2. An answer `no` or `NOT RUN` is a result, not a failure: the status is `STATUS: DONE`.
3. Write `workdocs/ai/reports/REPORT-teams-0.md`, at most 30 lines: the five lines of the answers; base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
