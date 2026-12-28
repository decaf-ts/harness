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
 * @summary `npm run ui-skill [-- --config <path>]`.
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
 * @returns {string} Absolute path of an existing generator script.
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
  throw new Error(
    `ui-skill generator not found. Tried: ${candidates.join(', ')}. Set DECAF_FOR_ANGULAR_DIR or run npm run lib:sync.`,
  );
}

async function main(argv) {
  let configPath = DEFAULT_CONFIG;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--config') configPath = argv[++i];
  }
  const absoluteConfig = path.resolve(ROOT, configPath);
  const config = JSON.parse(fs.readFileSync(absoluteConfig, 'utf8'));
  const generator = resolveGenerator(config);
  const module = await import(pathToFileURL(generator).href);
  const summary = module.buildSkill({ configPath: absoluteConfig });
  return summary;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
