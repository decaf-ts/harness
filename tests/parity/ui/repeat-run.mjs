#!/usr/bin/env node
/* global process */
/**
 * Repeat-run proof for the phase-8 screenshot gate.
 *
 * "A single lucky run is a defect." Two independent capture runs against the
 * same deterministic fixture host must produce the same parcel of captures,
 * with the same dimensions and stable raster metrics (ink/colour), and both must
 * pass the validator. Writes `repeat-run.json` as the evidence artifact.
 *
 * Usage: node tests/parity/ui/repeat-run.mjs
 * Exit: 0 = runs agree, 2 = drift, 3 = harness error.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT, readJson, writeJson } from "../lib/evidence.mjs";
import { validatePng } from "./png.mjs";

const ROOT = join(REPO_ROOT, "workdocs", "parity", "evidence", "ui");
const INK_TOLERANCE = 0.03;
const COLOR_BUCKET_TOLERANCE = 4;

function loadRun(run) {
  const dir = join(ROOT, `run-${run}`);
  const manifestFile = join(dir, "manifest.json");
  if (!existsSync(manifestFile)) {
    throw new Error(`missing run-${run} manifest: ${manifestFile}`);
  }
  const manifest = readJson(manifestFile);
  const entries = new Map();
  for (const entry of manifest.entries ?? []) {
    const file = join(dir, entry.file);
    if (!entry.captured || !existsSync(file)) {
      entries.set(entry.id, { entry, ok: false, reason: "capture missing" });
      continue;
    }
    const validation = validatePng(file, { renderedText: entry.renderedText });
    entries.set(entry.id, {
      entry,
      file,
      ok: validation.status === "ok",
      status: validation.status,
      metrics: validation.metrics,
    });
  }
  return { run: Number(run), dir, manifest, entries };
}

function main() {
  const first = loadRun("1");
  const second = loadRun("2");

  const failures = [];
  const ids = new Set([...first.entries.keys(), ...second.entries.keys()]);
  const comparisons = [];

  for (const id of ids) {
    const left = first.entries.get(id);
    const right = second.entries.get(id);
    if (!left || !right) {
      failures.push({ id, reason: "capture set differs between runs" });
      continue;
    }
    if (!left.ok || !right.ok) {
      failures.push({
        id,
        reason: `capture invalid: run-1=${left.status} run-2=${right.status}`,
      });
      continue;
    }
    const l = left.metrics;
    const r = right.metrics;
    const sameDimensions = l.width === r.width && l.height === r.height;
    const inkDelta = Math.abs(l.inkFraction - r.inkFraction);
    const colorDelta = Math.abs(l.uniqueColors - r.uniqueColors);
    const stable =
      sameDimensions &&
      inkDelta <= INK_TOLERANCE &&
      colorDelta <= COLOR_BUCKET_TOLERANCE;
    comparisons.push({
      id,
      stable,
      dimensions: `${l.width}x${l.height}`,
      inkFraction: [Number(l.inkFraction.toFixed(4)), Number(r.inkFraction.toFixed(4))],
      inkDelta: Number(inkDelta.toFixed(4)),
      uniqueColors: [l.uniqueColors, r.uniqueColors],
      colorDelta,
    });
    if (!stable) {
      failures.push({
        id,
        reason: `capture drifted between runs (dimensions ${sameDimensions}, inkDelta ${inkDelta.toFixed(3)}, colourDelta ${colorDelta})`,
      });
    }
  }

  const report = {
    gate: "ui-repeat-run",
    generatedAt: new Date().toISOString(),
    ok: failures.length === 0,
    runs: [first.run, second.run],
    captures: comparisons.length,
    failures,
    comparisons,
  };
  writeJson(join(ROOT, "repeat-run.json"), report);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = report.ok ? 0 : 2;
}

try {
  main();
} catch (error) {
  process.stderr.write(`repeat-run proof error: ${error?.stack || error}\n`);
  process.exitCode = 3;
}
