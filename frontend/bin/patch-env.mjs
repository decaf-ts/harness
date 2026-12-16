#!/usr/bin/env node
/**
 * Generate `frontend/src/environments/environment.ts` from the shared template.
 *
 * Reads `frontend/envs/env.template`, drops the template's `KEY=VALUE` and `#`
 * lines, substitutes every `${KEY}` placeholder from `frontend/envs/.env` and
 * `frontend/envs/.env.<context>`, and writes the tracked generated file. The
 * context comes from `ENV_CONTEXT` (`local` when unset). Paths resolve from the
 * current working directory, so the npm scripts run from the package root.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CONTEXT_PATTERN = /^[A-Za-z0-9._-]+$/;

const root = process.cwd();
const frontendRoot = join(root, "frontend");
const templatePath = join(frontendRoot, "envs", "env.template");
const outputPath = join(frontendRoot, "src", "environments", "environment.ts");
const context = process.env.ENV_CONTEXT || "local";

/**
 * Parse the `KEY=VALUE` lines of one env file, ignoring blanks and comments.
 * @param {string} content - the env file text.
 * @returns {Record<string, string>} the parsed values.
 */
function parseEnvFile(content) {
  const values = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (match) values[match[1]] = match[2];
  }
  return values;
}

/**
 * Keep only the generated-file section of the template. The onboarding block
 * shares the same file, so its `#` comments and `KEY=VALUE` lines never reach
 * the generated TypeScript.
 * @param {string} template - the template text.
 * @returns {string} the template source to expand.
 */
function templateSource(template) {
  return template
    .split(/\r?\n/)
    .filter(
      (line) =>
        !line.startsWith("#") && !/^[A-Z_][A-Z0-9_]*=/.test(line),
    )
    .join("\n")
    .replace(/^\n+/, "");
}

/**
 * Substitute `${KEY}` placeholders and coerce quoted numerics and booleans,
 * matching `@decaf-ts/for-angular`'s `bin/patch-env.mjs`. A value containing
 * `$` is replaced with an empty string, as that script does for secrets.
 * @param {string} source - the template source.
 * @param {Record<string, string>} values - the merged env values.
 * @returns {string} the expanded source.
 */
function expand(source, values) {
  return source
    .replace(/\$\{([A-Z0-9_]+)\}/g, (match, name) => {
      if (!(name in values)) return match;
      const value = values[name];
      return /\$/.test(value) ? "" : value;
    })
    .replace(/'([+-]?(?:\d+\.?\d*|\.\d+))'/g, "$1")
    .replace(/'true'/g, "true")
    .replace(/'false'/g, "false");
}

/** Report the placeholders that no env file defines. */
function unresolvedPlaceholders(source) {
  return [
    ...new Set(
      [...source.matchAll(/\$\{([A-Z0-9_]+)\}/g)].map((match) => match[1]),
    ),
  ];
}

function main() {
  if (!CONTEXT_PATTERN.test(context)) {
    console.error(`Invalid ENV_CONTEXT: ${context}`);
    process.exit(1);
  }
  if (!existsSync(templatePath)) {
    console.error(`Template not found: ${templatePath}`);
    process.exit(1);
  }

  const envPaths = [
    join(frontendRoot, "envs", ".env"),
    join(frontendRoot, "envs", `.env.${context}`),
  ];
  const values = {};
  for (const [index, envPath] of envPaths.entries()) {
    if (!existsSync(envPath)) {
      if (index === 0) continue;
      console.error(
        `Env file not found: ${envPath} (run \`npm run env:init -- --context ${context}\`)`,
      );
      process.exit(1);
    }
    Object.assign(values, parseEnvFile(readFileSync(envPath, "utf8")));
  }

  const source = expand(
    templateSource(readFileSync(templatePath, "utf8")),
    values,
  );

  const unresolved = unresolvedPlaceholders(source);
  if (unresolved.length > 0) {
    console.error(
      `Unresolved environment placeholders: ${unresolved
        .map((key) => `\${${key}}`)
        .join(", ")}`,
    );
    process.exit(1);
  }

  writeFileSync(outputPath, source, "utf8");
  console.log(`Wrote ${outputPath}`);
}

main();
