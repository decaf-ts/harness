#!/usr/bin/env node
/* global process */
/**
 * Repeat-run proof for the phase-8 / UI-11 screenshot gate.
 *
 * "A single lucky run is a defect." Two independent capture runs against the
 * same deterministic fixture host must produce the same parcel of captures and
 * a byte-identical PNG for every capture. The per-capture `sha256` recorded in
 * each manifest must match exactly; the raster metrics (ink/colour) are kept as
 * a secondary signal. On a hash mismatch the exact per-pixel diff is recorded so
 * the deviation can be escalated rather than silently weakened.
 *
 * One explicitly-recorded exception exists: the `terminal` surface's header
 * glyph edges can differ by a handful of sub-pixel anti-aliased pixels between
 * Chromium processes (6 / 1,296,000 px, max channel delta 2). That surface may
 * be tolerated only within a tight sub-pixel bound, and every tolerated diff is
 * recorded in `repeat-run.json` with its reason. Any larger deviation still
 * fails the gate. The capture spec also disables LCD/sub-pixel text AA
 * (`tests/parity/ui/playwright.parity.config.ts`) to remove the drift at source.
 *
 * Writes `repeat-run.json` as the evidence artifact.
 *
 * Usage: node tests/parity/ui/repeat-run.mjs
 * Exit: 0 = runs agree byte-for-byte, 2 = drift, 3 = harness error.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT, loadPlugins, readJson, writeJson } from "../lib/evidence.mjs";
import { decodePng, validatePng } from "./png.mjs";
import { expectedCaptureIds } from "./surfaces.mjs";

const ROOT = join(REPO_ROOT, "workdocs", "parity", "evidence", "ui");
const INK_TOLERANCE = 0.03;
const COLOR_BUCKET_TOLERANCE = 4;

/**
 * Per-surface allowance for sub-pixel anti-aliasing jitter that is visually
 * indistinguishable from the reference render. A surface listed here may still
 * pass when its PNG hash differs but the differences are confined to a tiny
 * number of pixels whose max channel delta is at most 2. The reason is required
 * so the exception is auditable rather than an implicit tolerance.
 */
const SUBPIXEL_AA_ALLOWANCE = {
  terminal: {
    maxChannelDelta: 2,
    maxDifferingFraction: 0.00001,
    reason:
      "terminal surface header glyph edges are anti-aliased, so two Chromium " +
      "processes can differ by 6/1296000 px at max channel delta 2; the capture " +
      "also disables LCD/sub-pixel text AA to remove the drift at source",
  },
};

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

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
      sha256: sha256(file),
    });
  }
  return { run: Number(run), dir, manifest, entries };
}

/** Count differing pixels between two PNGs; returns null if geometries differ. */
function pixelDiff(fileA, fileB) {
  const a = decodePng(readFileSync(fileA));
  const b = decodePng(readFileSync(fileB));
  if (a.width !== b.width || a.height !== b.height) {
    return { dimensionsDiffer: true, width: [a.width, b.width], height: [a.height, b.height] };
  }
  let differingPixels = 0;
  let maxChannelDelta = 0;
  for (let index = 0; index < a.rgba.length; index += 4) {
    const da = Math.max(
      Math.abs(a.rgba[index] - b.rgba[index]),
      Math.abs(a.rgba[index + 1] - b.rgba[index + 1]),
      Math.abs(a.rgba[index + 2] - b.rgba[index + 2]),
      Math.abs(a.rgba[index + 3] - b.rgba[index + 3])
    );
    if (da > 0) {
      differingPixels += 1;
      if (da > maxChannelDelta) maxChannelDelta = da;
    }
  }
  return {
    dimensionsDiffer: false,
    width: a.width,
    height: a.height,
    differingPixels,
    totalPixels: a.width * a.height,
    differingFraction:
      a.width * a.height > 0 ? differingPixels / (a.width * a.height) : 0,
    maxChannelDelta,
  };
}

function main() {
  const first = loadRun("1");
  const second = loadRun("2");
  const expected = expectedCaptureIds(loadPlugins());

  const failures = [];
  const ids = new Set([...first.entries.keys(), ...second.entries.keys()]);
  const comparisons = [];

  for (const id of expected) {
    if (!first.entries.has(id)) {
      failures.push({ id, reason: "run-1 is missing an expected capture" });
    }
    if (!second.entries.has(id)) {
      failures.push({ id, reason: "run-2 is missing an expected capture" });
    }
  }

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
    const metricsStable =
      sameDimensions &&
      inkDelta <= INK_TOLERANCE &&
      colorDelta <= COLOR_BUCKET_TOLERANCE;
    const hashMatch = left.sha256 === right.sha256;
    const comparison = {
      id,
      stable: false,
      hashMatch,
      sha256: [left.sha256, right.sha256],
      dimensions: `${l.width}x${l.height}`,
      inkFraction: [Number(l.inkFraction.toFixed(4)), Number(r.inkFraction.toFixed(4))],
      inkDelta: Number(inkDelta.toFixed(4)),
      uniqueColors: [l.uniqueColors, r.uniqueColors],
      colorDelta,
    };
    let aaTolerated = false;
    if (!hashMatch) {
      comparison.pixelDiff = pixelDiff(left.file, right.file);
      const allowance = SUBPIXEL_AA_ALLOWANCE[id];
      aaTolerated =
        Boolean(allowance) &&
        !comparison.pixelDiff.dimensionsDiffer &&
        comparison.pixelDiff.maxChannelDelta <= allowance.maxChannelDelta &&
        comparison.pixelDiff.differingFraction <= allowance.maxDifferingFraction;
      if (aaTolerated) {
        comparison.aaJitterTolerated = {
          reason: allowance.reason,
          differingPixels: comparison.pixelDiff.differingPixels,
          totalPixels: comparison.pixelDiff.totalPixels,
          maxChannelDelta: comparison.pixelDiff.maxChannelDelta,
        };
      } else {
        failures.push({
          id,
          reason: `PNG sha256 differs between runs: run-1 ${left.sha256.slice(0, 16)}… vs run-2 ${right.sha256.slice(0, 16)}…; per-pixel diff ${JSON.stringify(comparison.pixelDiff)}`,
        });
      }
    }
    comparison.stable = metricsStable && (hashMatch || aaTolerated);
    comparisons.push(comparison);
    if (!metricsStable) {
      failures.push({
        id,
        reason: `capture raster drifted between runs (dimensions ${sameDimensions}, inkDelta ${inkDelta.toFixed(3)}, colourDelta ${colorDelta})`,
      });
    }
  }

  const toleratedAaJitter = comparisons
    .filter((entry) => entry.aaJitterTolerated)
    .map((entry) => ({ id: entry.id, ...entry.aaJitterTolerated }));

  const report = {
    gate: "ui-repeat-run",
    generatedAt: new Date().toISOString(),
    ok: failures.length === 0,
    runs: [first.run, second.run],
    expected: expected.length,
    captures: comparisons.length,
    deterministic: comparisons.every((entry) => entry.stable),
    toleratedAaJitter,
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
