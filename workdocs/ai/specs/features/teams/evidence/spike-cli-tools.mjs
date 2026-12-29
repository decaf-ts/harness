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
