#!/usr/bin/env node
/**
 * Interactive onboarding for the harness web client environment files.
 *
 * Reads `frontend/envs/env.template` and writes `frontend/envs/.env.<context>`
 * (`local` by default). The template keeps the `with-ai` shape: `KEY=VALUE`
 * lines, the comment line immediately above a key is that key's prompt text
 * and is preserved in the generated file, and `# --- Optional` starts an
 * optional block. Values come from the template defaults when the input is not
 * a TTY (CI) or when the operator accepts the prompt default.
 */
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const templatePath = resolve(root, "envs/env.template");

const CONTEXT_PATTERN = /^[A-Za-z0-9._-]+$/;

/**
 * Parse `KEY=VALUE` lines, attaching the immediately preceding comment block
 * to each entry so prompts and generation can use it as context and the output
 * file preserves the same commentary.
 * @param {string} content - the template text.
 * @returns {Array<{key: string, defaultValue: string, comments: string[], optional: boolean}>} the parsed entries.
 */
function parseTemplate(content) {
  const lines = content.split("\n");
  const entries = [];
  let pendingComments = [];
  let optional = false;

  for (const line of lines) {
    if (line.startsWith("#")) {
      if (/^#\s*---\s*Optional/i.test(line)) optional = true;
      pendingComments.push(line);
      continue;
    }
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (match) {
      entries.push({
        key: match[1],
        defaultValue: match[2],
        comments: pendingComments,
        optional,
      });
      pendingComments = [];
    } else if (line.trim() === "") {
      pendingComments.push("");
    }
  }
  return entries;
}

/**
 * Build the prompt text for one entry. Uses only the comment line immediately
 * above the KEY: joining every accumulated comment line (file headers
 * included) produces garbled, multi-topic prompts.
 * @param {{key: string, comments: string[]}} entry - the parsed template entry.
 * @returns {string} the prompt text.
 */
function questionFor(entry) {
  const keyName = `[${entry.key}]`;
  const lines = entry.comments.filter((c) => c.startsWith("#"));
  const text = (lines[lines.length - 1] || "").replace(/^#\s*/, "");
  return text ? `${text} ${keyName}` : keyName;
}

/**
 * Resolve the value offered as the prompt default. `ENV` follows the target
 * context so `--context dev` defaults to `dev`, not the template's `local`.
 * @param {{key: string, defaultValue: string}} entry - the parsed template entry.
 * @param {string} context - the target env context.
 * @returns {string} the default value.
 */
function defaultFor(entry, context) {
  if (entry.key === "ENV") return context;
  return entry.defaultValue;
}

/**
 * Read the `--context <name>` flag.
 * @param {string[]} argv - the process arguments.
 * @returns {string} the validated context name.
 */
function contextFromArgs(argv) {
  const index = argv.indexOf("--context");
  const value = index >= 0 ? argv[index + 1] : undefined;
  const context = value || "local";
  if (!CONTEXT_PATTERN.test(context)) {
    console.error(`Invalid context name: ${context}`);
    process.exit(1);
  }
  return context;
}

/**
 * Prompt for one line, falling back to the default on an empty answer.
 * @param {import("node:readline/promises").Interface} rl - the readline interface.
 * @param {string} message - the prompt text.
 * @param {string} defaultValue - the value used on an empty answer.
 * @returns {Promise<string>} the chosen value.
 */
async function ask(rl, message, defaultValue) {
  const answer = (await rl.question(`${message} [${defaultValue}]: `)).trim();
  return answer || defaultValue;
}

/**
 * Prompt for a yes/no confirmation.
 * @param {import("node:readline/promises").Interface} rl - the readline interface.
 * @param {string} message - the question text.
 * @returns {Promise<boolean>} true only for an explicit yes.
 */
async function confirm(rl, message) {
  const answer = (await rl.question(`${message} (y/N): `)).trim().toLowerCase();
  return answer === "y" || answer === "yes";
}

/**
 * Write one `KEY=VALUE` file from the template, prompting on a TTY and using
 * the template defaults otherwise.
 * @param {object} options - generation options.
 * @param {string} options.context - the env context being written.
 * @param {import("node:readline/promises").Interface | null} options.rl - the readline interface, or null when not a TTY.
 * @returns {Promise<boolean>} true when the file was written.
 */
async function generateFile({ context, rl }) {
  if (!existsSync(templatePath)) {
    console.error(`Template not found: ${templatePath}`);
    return false;
  }

  const outputPath = resolve(root, `envs/.env.${context}`);
  if (existsSync(outputPath) && rl) {
    const proceed = await confirm(
      rl,
      `${basename(outputPath)} already exists. Do you want to continue and overwrite it?`,
    );
    if (!proceed) {
      console.log(`Aborted. Existing ${basename(outputPath)} left untouched.`);
      return false;
    }
  }

  const entries = parseTemplate(readFileSync(templatePath, "utf8"));
  const values = {};

  let skipOptional = false;
  if (rl && entries.some((entry) => entry.optional)) {
    skipOptional = await confirm(rl, "Skip optional settings?");
    console.log("");
  }

  for (const entry of entries) {
    const defaultValue = defaultFor(entry, context);
    if (entry.optional && skipOptional) {
      values[entry.key] = defaultValue;
      continue;
    }
    const question = questionFor(entry);
    values[entry.key] = rl
      ? await ask(
          rl,
          entry.optional ? `${question} (optional)` : question,
          defaultValue,
        )
      : defaultValue;
  }

  const output = entries
    .map((entry) => {
      const comments = entry.comments.join("\n");
      const line = `${entry.key}=${values[entry.key]}`;
      return comments ? `${comments}\n${line}` : line;
    })
    .join("\n\n");

  writeFileSync(outputPath, `${output}\n`, "utf8");
  chmodSync(outputPath, 0o600);
  console.log(`Wrote ${outputPath}`);
  return true;
}

async function main() {
  const context = contextFromArgs(process.argv);
  const rl = process.stdin.isTTY
    ? createInterface({ input: process.stdin, output: process.stdout })
    : null;

  try {
    await generateFile({ context, rl });
  } finally {
    rl?.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
