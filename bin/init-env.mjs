#!/usr/bin/env node
/**
 * Onboarding for the harness environment files.
 *
 * Reads the root `.env.template` and writes the gitignored `.env.<context>` at
 * the repository root (`local` by default). Template defaults are copied
 * straight into the output and never prompted; only entries inside the
 * `# --- Required` block (up to `# --- Optional`) are prompted on a TTY, and
 * entries whose comment mentions `openssl rand -hex 32` are generated silently.
 * `--defaults`, or running without a TTY, writes every default without asking.
 */
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const templatePath = resolve(root, ".env.template");

const CONTEXT_PATTERN = /^[A-Za-z0-9._-]+$/;
const SECRET_MARKER = /openssl rand -hex 32/i;

/**
 * Parse `KEY=VALUE` lines, attaching the immediately preceding comment block
 * to each entry so prompts and generation can use it as context and the output
 * file preserves the same commentary. `# --- Required` opens the prompted
 * block and `# --- Optional` closes it.
 * @param {string} content - the template text.
 * @returns {Array<{key: string, defaultValue: string, comments: string[], required: boolean}>} the parsed entries.
 */
function parseTemplate(content) {
  const lines = content.split("\n");
  const entries = [];
  let pendingComments = [];
  let required = false;

  for (const line of lines) {
    if (line.startsWith("#")) {
      if (/^#\s*---\s*Required/i.test(line)) required = true;
      else if (/^#\s*---\s*Optional/i.test(line)) required = false;
      pendingComments.push(line);
      continue;
    }
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (match) {
      entries.push({
        key: match[1],
        defaultValue: match[2],
        comments: pendingComments,
        required,
      });
      pendingComments = [];
    } else if (line.trim() === "") {
      pendingComments.push("");
    }
  }
  return entries;
}

/**
 * Return the comment block immediately above an entry: the comments after the
 * last blank line. File headers and unrelated sections never leak into the
 * prompt text or the secret detection.
 * @param {{comments: string[]}} entry - the parsed template entry.
 * @returns {string[]} the comment lines of the immediate block.
 */
function blockComments(entry) {
  let start = 0;
  for (let index = entry.comments.length - 1; index >= 0; index--) {
    if (entry.comments[index].trim() === "") {
      start = index + 1;
      break;
    }
  }
  return entry.comments.slice(start).filter((c) => c.startsWith("#"));
}

/**
 * Build the prompt text for one entry from the comment line immediately above
 * the key. Joining every accumulated comment line (file headers and section
 * markers included) produces garbled, multi-topic prompts.
 * @param {{key: string, comments: string[]}} entry - the parsed template entry.
 * @returns {string} the prompt text.
 */
function questionFor(entry) {
  const keyName = `[${entry.key}]`;
  const lines = blockComments(entry);
  const text = (lines[lines.length - 1] || "").replace(/^#\s*/, "");
  return text ? `${text} ${keyName}` : keyName;
}

/**
 * Read the `--context <name>` and `--defaults` flags.
 * @param {string[]} argv - the process arguments.
 * @returns {{context: string, defaults: boolean}} the validated options.
 */
function optionsFromArgs(argv) {
  const index = argv.indexOf("--context");
  const value = index >= 0 ? argv[index + 1] : undefined;
  const context = value || "local";
  if (!CONTEXT_PATTERN.test(context)) {
    console.error(`Invalid context name: ${context}`);
    process.exit(1);
  }
  return { context, defaults: argv.includes("--defaults") };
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
 * Generate a 64-character hex secret for an entry whose comment carries the
 * `openssl rand -hex 32` marker.
 * @returns {string} the generated secret.
 */
function generateSecret() {
  return randomBytes(32).toString("hex");
}

/**
 * Write one `KEY=VALUE` file from the template. Only required entries are
 * prompted, and only on a TTY; secrets are always generated and every other
 * entry copies its template default.
 * @param {object} options - generation options.
 * @param {string} options.context - the env context being written.
 * @param {import("node:readline/promises").Interface | null} options.rl - the readline interface, or null to skip prompting.
 * @returns {Promise<boolean>} true when the file was written.
 */
async function generateFile({ context, rl }) {
  if (!existsSync(templatePath)) {
    console.error(`Template not found: ${templatePath}`);
    return false;
  }

  const outputPath = resolve(root, `.env.${context}`);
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

  for (const entry of entries) {
    const secret = SECRET_MARKER.test(blockComments(entry).join(" "));
    if (secret) {
      values[entry.key] = generateSecret();
      console.log(`Generated ${entry.key}.`);
      continue;
    }
    values[entry.key] =
      rl && entry.required
        ? await ask(rl, questionFor(entry), entry.defaultValue)
        : entry.defaultValue;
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
  const { context, defaults } = optionsFromArgs(process.argv);
  const rl =
    process.stdin.isTTY && !defaults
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
