#!/usr/bin/env node
/**
 * Generate `frontend/src/environments/environment.ts` from the root template.
 *
 * Reads the root `.env.template` defaults, overlays the optional root `.env`
 * and the root `.env.<context>` file (context from `ENV_CONTEXT`, `local` when
 * unset; absent, the template defaults are used with a warning so `npm run
 * build` works on a fresh checkout), substitutes every `${KEY}` placeholder in
 * the source body below, and writes the tracked generated file. Unresolved
 * placeholders are reported and no file is written. Paths resolve from the
 * current working directory, so the npm scripts run from the package root.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CONTEXT_PATTERN = /^[A-Za-z0-9._-]+$/;

const root = process.cwd();
const templatePath = join(root, ".env.template");
const outputPath = join(root, "frontend", "src", "environments", "environment.ts");
const context = process.env.ENV_CONTEXT || "local";

const SOURCE_TEMPLATE = `/**
 * GENERATED FILE — do not edit by hand.
 * Produced by \`bin/patch-env.mjs\` from the root \`.env.template\`, \`.env\` and
 * the \`.env.<context>\` file selected by ENV_CONTEXT (\`npm run
 * patch-env:<context>\`; \`prestart\`, \`prebuild\` and \`prebuild:prod\` already
 * run it). Edit the env files instead.
 */
import { LoggedEnvironment } from "@decaf-ts/logging";
import type { HarnessUiEnv } from "./types";

export const Environment = LoggedEnvironment.accumulate({
  app: '\${APP_NAME}',
  env: '\${CONTEXT}',
  api: {
    host: '\${API_HOST}',
    protocol: 'http',
    baseUrl: '\${HARNESS_API_BASE_URL}',
  },
  client: {
    apiToken: '\${HARNESS_API_TOKEN}',
    pluginUiBase: '\${HARNESS_PLUGIN_UI_BASE}',
    pluginAssetBase: '\${HARNESS_PLUGIN_ASSET_BASE}',
    pluginStylesheetOrigins: '\${HARNESS_PLUGIN_STYLESHEET_ORIGINS}',
    pluginUiDynamic: '\${HARNESS_PLUGIN_UI_DYNAMIC}',
    i18nEnabled: '\${DECAF__I18N__ENABLED}',
  },
} as HarnessUiEnv);
`;

/**
 * Parse the `KEY=VALUE` lines of one env file, ignoring blanks and comments.
 * An optional `export ` prefix and matching single or double quotes are
 * accepted so hand-written shell-style env files load unchanged.
 * @param {string} content - the env file text.
 * @returns {Record<string, string>} the parsed values.
 */
function parseEnvFile(content) {
  const values = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^(?:export\s+)?([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (!match) continue;
    let value = match[2];
    const quote = value[0];
    if (
      (quote === "'" || quote === '"') &&
      value.length > 1 &&
      value.endsWith(quote)
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

/**
 * Substitute `${KEY}` placeholders and coerce quoted numerics and booleans,
 * matching `@decaf-ts/for-angular`'s `bin/patch-env.mjs`.
 * @param {string} source - the source template.
 * @param {Record<string, string>} values - the merged env values.
 * @returns {string} the expanded source.
 */
function expand(source, values) {
  return source
    .replace(/\$\{([A-Z0-9_]+)\}/g, (match, name) =>
      name in values ? values[name] : match,
    )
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

  const values = parseEnvFile(readFileSync(templatePath, "utf8"));
  const envPaths = [join(root, ".env"), join(root, `.env.${context}`)];
  for (const [index, envPath] of envPaths.entries()) {
    if (!existsSync(envPath)) {
      if (index === 0) continue;
      console.warn(
        `Env file not found: ${envPath}; using the template defaults (run \`npm run env:init -- --context ${context}\` to customize)`,
      );
      continue;
    }
    Object.assign(values, parseEnvFile(readFileSync(envPath, "utf8")));
  }

  values.CONTEXT = context;
  values.API_HOST = `${values.HARNESS__HOST}:${values.HARNESS__PORT}`;
  values.HARNESS_API_TOKEN =
    values.HARNESS_API_TOKEN || values.HARNESS__AUTH__TOKEN || "";

  const source = expand(SOURCE_TEMPLATE, values);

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
