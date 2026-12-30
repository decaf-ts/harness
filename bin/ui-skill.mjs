#!/usr/bin/env node
/**
 * @module bin/ui-skill
 * @description Runs the `decaf-angular-ui` generator of `@decaf-ts/for-angular` against the harness
 * configuration (`workdocs/ai/skills/harness-ui/config.json`): `api.json`, `INDEX.md` and the
 * generated API table inside the README of each shared harness component.
 *
 * The generator path comes from `config.generator`; `$VAR` placeholders (such as
 * `$DECAF_FOR_ANGULAR_DIR`) are read from the environment and then from `.env.local`, the same
 * convention as `bin/lib-sync.sh`. Until the package ships the generator under `tools/`, the path
 * points at the library checkout; the fallback is `node_modules/@decaf-ts/for-angular/tools/ui-skill/build-ui-skill.mjs`.
 * @summary `npm run ui-skill [-- --config <path>]`; exits 0 without writing when no generator is available, and refuses a generator without `loadConfig`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_CONFIG = 'workdocs/ai/skills/harness-ui/config.json';
const FALLBACK_GENERATOR = 'node_modules/@decaf-ts/for-angular/tools/ui-skill/build-ui-skill.mjs';

function readEnvKey(key) {
  const file = path.join(ROOT, '.env.local');
  if (!fs.existsSync(file)) return null;
  const line = fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((entry) => new RegExp(`^\\s*(export\\s+)?${key}\\s*=`).test(entry))
    .pop();
  if (!line) return null;
  let value = line.slice(line.indexOf('=') + 1).trim();
  if (/^".*"$/.test(value) || /^'.*'$/.test(value)) value = value.slice(1, -1);
  return value || null;
}

function expandPlaceholders(value, seen = new Set()) {
  return value.replace(/\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?/g, (match, name) => {
    if (seen.has(name)) return match;
    const resolved = process.env[name] || readEnvKey(name);
    if (!resolved) return match;
    seen.add(name);
    return expandPlaceholders(resolved, seen);
  });
}

/**
 * Resolves the generator script: the configured path first (placeholders expanded), the packaged
 * `tools/` fallback second.
 * @param {{generator?: string}} config Parsed skill configuration.
 * @returns {string|null} Absolute path of an existing generator script, or `null` when neither the configured checkout nor the installed package has one.
 */
export function resolveGenerator(config) {
  const candidates = [];
  if (config.generator) {
    const expanded = expandPlaceholders(config.generator);
    if (!expanded.includes('$')) candidates.push(path.resolve(ROOT, expanded));
  }
  candidates.push(path.resolve(ROOT, FALLBACK_GENERATOR));
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * Builds the skill from the configured generator. With no generator it says so and writes
 * nothing; a generator that does not export `loadConfig` (an older library checkout) is refused
 * before anything is written.
 * @param {string[]} argv CLI arguments (`--config <path>`).
 * @returns {Promise<object|null>} Generator summary, or `null` when no generator is available.
 */
async function main(argv) {
  let configPath = DEFAULT_CONFIG;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--config') configPath = argv[++i];
  }
  const absoluteConfig = path.resolve(ROOT, configPath);
  const config = JSON.parse(fs.readFileSync(absoluteConfig, 'utf8'));
  const generator = resolveGenerator(config);
  if (!generator) {
    console.log(
      'ui-skill: generator not found; nothing written (set DECAF_FOR_ANGULAR_DIR to the @decaf-ts/for-angular checkout or run npm run lib:sync)',
    );
    return null;
  }
  const module = await import(pathToFileURL(generator).href);
  if (typeof module.loadConfig !== 'function') {
    throw new Error(
      `ui-skill: generator ${generator} is too old (it exports no loadConfig); nothing written. Update the @decaf-ts/for-angular checkout to a version that ships the configurable generator (branch DECAF-26-ui-skill-generator or a newer lib:sync), then run npm run ui-skill.`,
    );
  }
  return module.buildSkill({ configPath: absoluteConfig });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
