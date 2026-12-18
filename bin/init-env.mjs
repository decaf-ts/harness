#!/usr/bin/env node
/**
 * Onboarding for the harness environment file.
 *
 * Reads the root `.env.template` and writes the gitignored `.env.local` at the
 * repository root, the file `npm start` loads. Template defaults are copied
 * straight into the output and never prompted; only entries inside the
 * `# --- Required` block (up to `# --- Optional`) are prompted on a TTY, and
 * entries whose comment mentions `openssl rand -hex 32` are generated silently.
 * `--defaults`, or running without a TTY, writes every default without asking.
 * An existing `.env.local` is only overwritten with an explicit `--force` or a
 * confirmed TTY answer; otherwise the script exits 2 and leaves it untouched.
 */
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const templatePath = resolve(root, ".env.template");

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
 * Read the `--defaults` and `--force` flags.
 * @param {string[]} argv - the process arguments.
 * @returns {{defaults: boolean, force: boolean}} the parsed options.
 */
function optionsFromArgs(argv) {
  return {
    defaults: argv.includes("--defaults"),
    force: argv.includes("--force"),
  };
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
 * Write the `.env.local` `KEY=VALUE` file from the template. Only required
 * entries are prompted, and only on a TTY; secrets are always generated and
 * every other entry copies its template default.
 *
 * An existing target is overwritten only with `--force` or a confirmed TTY
 * answer; otherwise the script exits 2 without touching it.
 * @param {object} options - generation options.
 * @param {import("node:readline/promises").Interface | null} options.rl - the readline interface, or null to skip prompting.
 * @param {boolean} options.force - overwrite an existing target without asking.
 * @returns {Promise<boolean>} true when the file was written.
 */
async function generateFile({ rl, force }) {
  if (!existsSync(templatePath)) {
    console.error(`Template not found: ${templatePath}`);
    return false;
  }

  const outputPath = resolve(root, ".env.local");
  if (existsSync(outputPath)) {
    let overwrite = force;
    if (!overwrite && rl) {
      overwrite = await confirm(
        rl,
        `${basename(outputPath)} already exists. Do you want to continue and overwrite it?`,
      );
    }
    if (!overwrite) {
      console.error(
        `${basename(outputPath)} already exists and was left untouched; pass --force to overwrite it.`,
      );
      process.exit(2);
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
  const { defaults, force } = optionsFromArgs(process.argv);
  const rl =
    process.stdin.isTTY && !defaults
      ? createInterface({ input: process.stdin, output: process.stdout })
      : null;

  try {
    await generateFile({ rl, force });
  } finally {
    rl?.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
