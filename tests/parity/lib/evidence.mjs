/**
 * Shared helpers for the phase-8 parity/demo gates.
 *
 * Every gate writes machine-readable evidence under
 * `workdocs/parity/evidence/<plugin>/` (git-ignored, uploaded by CI) plus one
 * aggregate `workdocs/parity/summary.json`. The helpers keep the layout and the
 * JSON shape identical across the transcript, contract and screenshot gates so
 * a per-plugin artifact is always found at the same path.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../.."
);
export const EVIDENCE_ROOT = join(REPO_ROOT, "workdocs", "parity", "evidence");
export const SUMMARY_FILE = join(REPO_ROOT, "workdocs", "parity", "summary.json");
export const FIXTURE_FILE = join(
  REPO_ROOT,
  "tests",
  "parity",
  "fixtures",
  "plugins.json"
);

/** Load the per-plugin parity fixture, validating the minimum shape. */
export function loadPlugins() {
  const fixture = JSON.parse(readFileSync(FIXTURE_FILE, "utf8"));
  if (!Array.isArray(fixture.plugins) || fixture.plugins.length === 0) {
    throw new Error(`${FIXTURE_FILE}: plugins[] is empty`);
  }
  for (const plugin of fixture.plugins) {
    for (const field of ["id", "package", "panelId", "transcript"]) {
      if (!plugin[field]) {
        throw new Error(`${FIXTURE_FILE}: plugin entry missing "${field}"`);
      }
    }
  }
  return fixture.plugins;
}

export function evidenceDir(pluginId) {
  const dir = join(EVIDENCE_ROOT, pluginId);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  return value;
}

export function readJson(file, fallback = undefined) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    if (fallback !== undefined) return fallback;
    throw error;
  }
}

/** One aggregate record per gate, merged into the summary file. */
export function mergeSummary(gate, record) {
  const summary = readJson(SUMMARY_FILE, {
    generatedAt: new Date().toISOString(),
    gates: {},
    plugins: {},
  });
  summary.generatedAt = new Date().toISOString();
  summary.gates[gate] = record;
  summary.plugins = summary.plugins ?? {};
  const plugins = record.plugins ?? [];
  for (const plugin of plugins) {
    summary.plugins[plugin.id] = {
      ...(summary.plugins[plugin.id] ?? {}),
      [gate]: plugin.status ?? (plugin.ok ? "pass" : "fail"),
    };
  }
  writeJson(SUMMARY_FILE, summary);
  return summary;
}

/** Stable, locale-independent sort used for deterministic evidence JSON. */
export function sortById(rows) {
  return [...rows].sort((a, b) => String(a.id).localeCompare(String(b.id), "en"));
}

/** A tiny result accumulator shared by the CLI gates. */
export function createGate(name) {
  const plugins = [];
  return {
    name,
    plugins,
    add(pluginId, ok, detail = {}) {
      plugins.push({ id: pluginId, ok, status: ok ? "pass" : "fail", ...detail });
      return ok;
    },
    finish() {
      const failures = plugins.filter((plugin) => !plugin.ok);
      return {
        gate: name,
        generatedAt: new Date().toISOString(),
        ok: failures.length === 0,
        plugins,
        failures: failures.map((plugin) => plugin.id),
      };
    },
  };
}
