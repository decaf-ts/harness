#!/usr/bin/env node
/* global process */
/**
 * Post-capture validator for the phase-8 parity screenshots.
 *
 * Re-checks every saved PNG on disk (raster blank/near-blank/loading detection),
 * enforces the SAA-2188 lessons (a sub-8KB PNG is a failure, capture manifests
 * must be complete), and verifies the manifest's capture-time text contains no
 * loading/error marker. Writes `capture-validation.json` next to the manifest.
 *
 * Usage: node tests/parity/ui/validate.mjs [--run 1]
 * Exit: 0 = all captures valid, 2 = validation failures, 3 = harness error.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  REPO_ROOT,
  loadPlugins,
  readJson,
  writeJson,
} from "../lib/evidence.mjs";
import { NOT_READY_TEXT, validatePng } from "./png.mjs";
import { expectedCaptureIds } from "./surfaces.mjs";

/** SAA-2188 lesson: a screenshot smaller than 8KB is treated as broken. */
export const MIN_PNG_BYTES = 8192;

function parseArgs(raw) {
  const options = { run: process.env.PARITY_CAPTURE_RUN ?? "1" };
  for (let index = 0; index < raw.length; index += 1) {
    if (raw[index] === "--run") {
      options.run = raw[index + 1];
      index += 1;
    } else throw new Error(`unknown option ${raw[index]}`);
  }
  return options;
}

function expectedIds(plugins) {
  return expectedCaptureIds(plugins);
}

function fileSha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

export function validateRun(run) {
  const dir = join(REPO_ROOT, "workdocs", "parity", "evidence", "ui", `run-${run}`);
  const manifestFile = join(dir, "manifest.json");
  const manifest = readJson(manifestFile);
  const plugins = loadPlugins();
  const failures = [];
  const checked = [];

  const entries = Array.isArray(manifest.entries) ? manifest.entries : [];
  const byId = new Map(entries.map((entry) => [entry.id, entry]));

  for (const id of expectedIds(plugins)) {
    const entry = byId.get(id);
    if (!entry) {
      failures.push({ id, reason: "manifest is missing an expected capture" });
      continue;
    }
    if (!entry.captured) {
      failures.push({ id, reason: "entry is marked not captured" });
      continue;
    }
    const file = join(dir, entry.file);
    if (!existsSync(file)) {
      failures.push({ id, reason: `capture file missing: ${entry.file}` });
      continue;
    }
    const bytes = statSync(file).size;
    if (bytes < MIN_PNG_BYTES) {
      failures.push({ id, reason: `sub-8KB PNG (${bytes} bytes < ${MIN_PNG_BYTES})` });
      continue;
    }
    const sha256 = fileSha256(file);
    if (!entry.sha256) {
      failures.push({ id, reason: "manifest entry has no sha256 hash" });
    } else if (entry.sha256 !== sha256) {
      failures.push({
        id,
        reason: `manifest sha256 does not match the PNG (manifest ${entry.sha256.slice(0, 12)}…, file ${sha256.slice(0, 12)}…)`,
      });
    }
    const validation = validatePng(file, { renderedText: entry.renderedText });
    checked.push({ id, bytes, status: validation.status, sha256 });
    if (validation.status !== "ok") {
      failures.push({
        id,
        reason: `PNG failed validation (${validation.status}): ${validation.reasons.join("; ")}`,
      });
    }
    if (entry.renderedText && NOT_READY_TEXT.test(entry.renderedText)) {
      failures.push({
        id,
        reason: `manifest renderedText contains a loading/error marker: ${entry.renderedText.slice(0, 120)}`,
      });
    }
  }

  const report = {
    gate: "ui-capture-validation",
    generatedAt: new Date().toISOString(),
    run: Number(run),
    ok: failures.length === 0,
    expected: expectedIds(plugins).length,
    checked: checked.length,
    failures,
    captures: checked,
  };
  writeJson(join(dir, "capture-validation.json"), report);
  return report;
}

const isCli =
  process.argv[1] && process.argv[1].endsWith("validate.mjs");
if (isCli) {
  try {
    const options = parseArgs(process.argv.slice(2));
    const report = validateRun(options.run);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = report.ok ? 0 : 2;
  } catch (error) {
    process.stderr.write(`ui validator error: ${error?.stack || error}\n`);
    process.exitCode = 3;
  }
}
