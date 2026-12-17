#!/usr/bin/env node
/**
 * Generate `src/{frontend,frontend2}/src/environments/environment.ts` from the root template.
 *
 * Reads the root `.env.template` defaults, overlays the optional
 * env file passed to `main` (default `.env.local`; absent, the template
 * defaults are used with a warning so `npm run build` works on a fresh
 * checkout), substitutes every `${KEY}` placeholder in the source body below,
 * and writes the tracked generated file. Unresolved placeholders are reported
 * and no file is written. Paths resolve from the current working directory, so
 * the npm scripts run from the package root.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const templatePath = join(root, ".env.template");
// ponytail: both clients get the same file while frontend2 replaces frontend; drop the old entry when it goes.
const outputPaths = ["frontend", "frontend2"].map((app) =>
  join(root, "src", app, "src", "environments", "environment.ts"),
);

const SOURCE_TEMPLATE = `/**
 * GENERATED FILE — do not edit by hand.
 * Produced by \`bin/patch-env.mjs\` from the root \`.env.template\` and
 * env file (\`npm run patch-env\`; \`prebuild\` and \`prebuild:prod\` already
 * run it, and \`npm start\` runs it through \`bin/ng-serve.mjs\`). Edit the env
 * files instead.
 */
import { LoggedEnvironment } from "@decaf-ts/logging";
import type { HarnessUiEnv } from "./types";

export const Environment = LoggedEnvironment.accumulate({
  app: '\${APP_NAME}',
  env: 'harness',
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
export function parseEnvFile(content) {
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

/**
 * Generate the frontend environment from the template plus one env file.
 *
 * Exits with code 1 when the template or a placeholder fails; no file is
 * written in that case.
 * @param {string} [envFile=".env.local"] - env file to overlay, resolved from
 * the current working directory when relative.
 * @param {Record<string, string>} [overrides={}] - values that win over both
 * the template and the env file; `bin/ng-serve.mjs` passes the port actually
 * used at runtime so the client follows a moved API port.
 * @returns {void}
 */
export function main(envFile = ".env.local", overrides = {}) {
  if (!existsSync(templatePath)) {
    console.error(`Template not found: ${templatePath}`);
    process.exit(1);
  }

  const values = parseEnvFile(readFileSync(templatePath, "utf8"));
  const envPath = resolve(root, envFile);
  if (existsSync(envPath)) {
    Object.assign(values, parseEnvFile(readFileSync(envPath, "utf8")));
  } else {
    console.warn(
      `Env file not found: ${envPath}; using the template defaults (run \`npm run onboard\` to customize)`,
    );
  }
  Object.assign(values, overrides);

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

  for (const outputPath of outputPaths) {
    writeFileSync(outputPath, source, "utf8");
    console.log(`Wrote ${outputPath}`);
  }
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  main();
}
