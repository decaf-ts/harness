#!/usr/bin/env node
/**
 * @module workdocs/user-guide/annotate-ui-live-shots
 * @description Stamp each SAA-3871 live guide screenshot with its step number
 * and matrix row id. Several UI rows capture the same live page state, so the
 * raw PNGs can be byte-identical; the numbered banner makes every guide image
 * distinct and matches the guide's "numbered in the screenshot" promise.
 *
 * Always reads the raw capture named by `source`, so it is safe to re-run after
 * `build-ui-live-guide.mts`.
 *
 * @summary Numbered annotation pass over the live UI/flow screenshots.
 */

import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const MAPPING = resolve(ROOT, "workdocs/screenshots/saa-3871/ui-live-guide-mapping.json");
const SHOTS = resolve(ROOT, "workdocs/screenshots");
const LIVE = resolve(ROOT, "workdocs/user-guide/live");

interface Row {
  rowId: string;
  step: number;
  stepTitle: string;
  status: string;
  screenshot: string;
  source: string;
}

const mapping = JSON.parse(await readFile(MAPPING, "utf8")) as { rows: Row[] };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });

for (const row of mapping.rows) {
  const raw = await readFile(resolve(SHOTS, row.source));
  const dataUrl = `data:image/png;base64,${raw.toString("base64")}`;
  const badgeColor =
    row.status === "driven" ? "#1d4ed8" : row.status === "defect" ? "#b91c1c" : "#b45309";
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}
    body{margin:0;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;background:#fff}
    #frame{display:inline-block;background:#fff;border:2px solid #0f172a}
    #banner{display:flex;align-items:center;gap:12px;padding:9px 14px;background:#0f172a;color:#fff;
      font-size:15px;font-weight:600;white-space:nowrap}
    #step{background:${badgeColor};border-radius:999px;padding:4px 11px;font-variant-numeric:tabular-nums}
    #row{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:700}
    #title{opacity:.72;font-weight:500;overflow:hidden;text-overflow:ellipsis}
    #shot{display:block;max-width:none}
  </style></head><body>
    <div id="frame">
      <div id="banner"><span id="step">Step ${row.step}</span><span id="row">${row.rowId}</span><span id="title">${row.stepTitle.replace(new RegExp(`^${row.rowId}\\s*—\\s*`), "").replace(/[<&]/g, (c) => (c === "<" ? "&lt;" : "&amp;"))}</span></div>
      <img id="shot" src="${dataUrl}">
    </div>
  </body></html>`);
  await page.evaluate(async () => {
    const img = document.getElementById("shot") as HTMLImageElement | null;
    const frame = document.getElementById("frame") as HTMLElement | null;
    if (!img || !frame) throw new Error("annotation frame missing");
    if (!img.complete) {
      await new Promise<void>((done) => img.addEventListener("load", () => done(), { once: true }));
    }
    frame.style.width = `${img.naturalWidth}px`;
  });
  await page.locator("#frame").screenshot({ path: resolve(LIVE, row.screenshot) });
}

await browser.close();
console.log(`annotated ${mapping.rows.length} live screenshots with step numbers`);
