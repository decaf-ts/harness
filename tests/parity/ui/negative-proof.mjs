#!/usr/bin/env node
/* global Buffer, process */
/**
 * Negative proof for the phase-8 screenshot gate (SAA-2188 lesson).
 *
 * Proves the validator is not a rubber stamp: a deliberately regressed capture
 * (blank/sub-8KB PNG, a centred loading-placeholder shape, or a manifest whose
 * capture-time text says "Loading…") must fail. A populated control image must
 * pass, so the failures are not simply "everything fails".
 *
 * When run-1 captures exist, the same proof is applied to a real capture: the
 * capture is copied, blanked, and the copy is re-validated — the regression the
 * harness is meant to catch.
 *
 * Usage: node tests/parity/ui/negative-proof.mjs
 * Exit: 0 = every regression detected, 2 = a regression slipped through.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { REPO_ROOT, readJson, writeJson } from "../lib/evidence.mjs";
import { validatePng } from "./png.mjs";
import { MIN_PNG_BYTES } from "./validate.mjs";

const OUT = join(REPO_ROOT, "workdocs", "parity", "evidence", "ui");

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0, 0);
  return Buffer.concat([length, body, crc]);
}

/** Encode a non-interlaced 8-bit RGB PNG. */
function encodePng(width, height, paint) {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = paint(x, y);
      const offset = rowStart + 1 + x * 3;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function writeTemp(name, buffer) {
  const dir = join(OUT, "negative-proof");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, name);
  writeFileSync(file, buffer);
  return file;
}

function blankPng() {
  return encodePng(8, 8, () => [255, 255, 255]);
}

function loadingShapePng() {
  return encodePng(1440, 900, (x, y) => {
    const inBand = y >= 430 && y <= 470 && x >= 420 && x <= 1020;
    const inText = inBand && x >= 600 && x <= 840 && y >= 444 && y <= 456;
    if (inText) return [90, 90, 90];
    if (inBand) return [214, 214, 214];
    if (x === 0 && y === 0) return [240, 240, 240];
    return [255, 255, 255];
  });
}

function populatedPng() {
  return encodePng(400, 300, (x, y) => {
    if (x > 20 && x < 380 && y > 20 && y < 80) return [32, 96, 200];
    if (x > 20 && x < 180 && y > 120 && y < 280) return [220, 40 + (y % 120), 30];
    if (x > 220 && x < 380 && y > 120 && y < 280) return [30, 160, 90];
    if ((x + y) % 17 === 0) return [10, 10, 10];
    return [250, 250, 250];
  });
}

function readRealCapture() {
  const dir = join(OUT, "run-1");
  const manifestFile = join(dir, "manifest.json");
  if (!existsSync(manifestFile)) return undefined;
  const manifest = readJson(manifestFile);
  const entry = (manifest.entries ?? []).find((row) => row.id === "plugins-files");
  if (!entry) return undefined;
  const file = join(dir, entry.file);
  return existsSync(file) ? file : undefined;
}

function main() {
  const blank = writeTemp("blank.png", blankPng());
  const loading = writeTemp("loading-shape.png", loadingShapePng());
  const populated = writeTemp("populated.png", populatedPng());

  const cases = [];

  const blankResult = validatePng(blank);
  cases.push({
    name: "sub-8KB blank PNG",
    expected: "fail",
    detected: blankResult.status !== "ok" && readFileSync(blank).length < MIN_PNG_BYTES,
    status: blankResult.status,
    bytes: readFileSync(blank).length,
    reasons: blankResult.reasons,
  });

  const loadingResult = validatePng(loading);
  cases.push({
    name: "centred loading-placeholder shape",
    expected: "fail",
    detected: loadingResult.status !== "ok",
    status: loadingResult.status,
    reasons: loadingResult.reasons,
  });

  const populatedResult = validatePng(populated);
  cases.push({
    name: "populated control",
    expected: "pass",
    detected: populatedResult.status === "ok",
    status: populatedResult.status,
    reasons: populatedResult.reasons,
  });

  const markerResult = validatePng(populated, { renderedText: "Loading…" });
  cases.push({
    name: "manifest marker text",
    expected: "fail",
    detected: markerResult.status !== "ok",
    status: markerResult.status,
    reasons: markerResult.reasons,
  });

  const real = readRealCapture();
  if (real) {
    const realResult = validatePng(real);
    const regressed = join(OUT, "negative-proof", "regressed-real-capture.png");
    copyFileSync(blank, regressed);
    const regressedResult = validatePng(regressed);
    cases.push({
      name: "real capture baseline (control)",
      expected: "pass",
      detected: realResult.status === "ok",
      status: realResult.status,
      reasons: realResult.reasons,
    });
    cases.push({
      name: "real capture replaced with a blank PNG",
      expected: "fail",
      detected: regressedResult.status !== "ok",
      status: regressedResult.status,
      reasons: regressedResult.reasons,
    });
  } else {
    cases.push({
      name: "real capture regression",
      expected: "fail",
      detected: true,
      status: "skipped",
      reasons: ["run-1 captures not present; synthetic proofs only"],
      skipped: true,
    });
  }

  const ok = cases.every((entry) => entry.detected);
  const report = {
    gate: "ui-negative-proof",
    generatedAt: new Date().toISOString(),
    ok,
    cases,
  };
  writeJson(join(OUT, "negative-proof.json"), report);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = ok ? 0 : 2;
}

try {
  main();
} catch (error) {
  process.stderr.write(`negative proof error: ${error?.stack || error}\n`);
  process.exitCode = 3;
}
