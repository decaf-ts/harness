/* global Buffer */
/**
 * Pure-Node PNG decoder + capture validator (SAA-2188 grade).
 *
 * Adapted from the PTP-1009 architecture-handbook validator: a screenshot is
 * evidence only when it is a real, populated surface. This module decodes the
 * PNG Playwright writes (8-bit, non-interlaced: RGBA/RGB/palette/grey) and
 * fails images that are blank, near-blank/all-grey, shaped like a centred
 * loading placeholder, or whose capture-time text contains a loading/error
 * marker.
 *
 * No image dependency: `node:zlib` + PNG chunk parsing only.
 */
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

export const NOT_READY_TEXT =
  /(Waiting on |(?<!\.)\b[Ll]oading\b|Loading\.\.\.|Query timeout|timed out|An error occurred|Error loading|Something went wrong|No results were returned|No data available|Failed to load|Cannot load)/i;

const BLANK_INK_PIXELS = 250;
const NEAR_BLANK_INK_PIXELS = 300;
const NEAR_BLANK_STDDEV = 6;
const LOADING_NEAR_WHITE_FRACTION = 0.9;
const LOADING_MAX_INK_FRACTION = 0.12;
const LOADING_MAX_INK_HEIGHT_FRACTION = 0.32;
const LOADING_MAX_INK_WIDTH_FRACTION = 0.9;
const SPINNER_RING_SCORE = 0.72;
const SPINNER_GREY_RATIO = 0.8;
const SAMPLE_BUDGET = 250_000;

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePng(buffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buffer.length < 8 || !buffer.subarray(0, 8).equals(signature)) {
    throw new Error("not a PNG (bad signature)");
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette;
  const idat = [];
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += length + 12;
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "PLTE") {
      palette = data;
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
  }
  if (!width || !height) throw new Error("PNG has no IHDR dimensions");
  if (bitDepth !== 8) {
    throw new Error(`unsupported PNG bit depth ${bitDepth} (only 8-bit is handled)`);
  }
  if (interlace !== 0) throw new Error("interlaced PNGs are not supported");
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`unsupported PNG colour type ${colorType}`);

  const raw = inflateSync(Buffer.concat(idat));
  const bytesPerPixel = channels;
  const stride = width * bytesPerPixel;
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const row = new Uint8Array(stride);
    for (let i = 0; i < stride; i += 1) {
      const value = raw[rowStart + 1 + i];
      const a = i >= bytesPerPixel ? row[i - bytesPerPixel] : 0;
      const b = previous[i];
      const c = i >= bytesPerPixel ? previous[i - bytesPerPixel] : 0;
      let decoded;
      switch (filter) {
        case 0:
          decoded = value;
          break;
        case 1:
          decoded = value + a;
          break;
        case 2:
          decoded = value + b;
          break;
        case 3:
          decoded = value + ((a + b) >> 1);
          break;
        case 4:
          decoded = value + paeth(a, b, c);
          break;
        default:
          throw new Error(`unknown PNG filter ${filter} on row ${y}`);
      }
      row[i] = decoded & 0xff;
    }
    for (let x = 0; x < width; x += 1) {
      const source = x * bytesPerPixel;
      const target = (y * width + x) * 4;
      if (colorType === 0) {
        const grey = row[source];
        rgba[target] = grey;
        rgba[target + 1] = grey;
        rgba[target + 2] = grey;
        rgba[target + 3] = 255;
      } else if (colorType === 4) {
        const grey = row[source];
        rgba[target] = grey;
        rgba[target + 1] = grey;
        rgba[target + 2] = grey;
        rgba[target + 3] = row[source + 1];
      } else if (colorType === 2) {
        rgba[target] = row[source];
        rgba[target + 1] = row[source + 1];
        rgba[target + 2] = row[source + 2];
        rgba[target + 3] = 255;
      } else if (colorType === 6) {
        rgba[target] = row[source];
        rgba[target + 1] = row[source + 1];
        rgba[target + 2] = row[source + 2];
        rgba[target + 3] = row[source + 3];
      } else if (colorType === 3 && palette) {
        const index = row[source] * 3;
        rgba[target] = palette[index] ?? 0;
        rgba[target + 1] = palette[index + 1] ?? 0;
        rgba[target + 2] = palette[index + 2] ?? 0;
        rgba[target + 3] = 255;
      }
    }
    previous = row;
  }
  return { width, height, rgba };
}

function detectGreySpinner(rgba, width, height, background) {
  const pixel = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return undefined;
    const index = (y * width + x) * 4;
    return [rgba[index], rgba[index + 1], rgba[index + 2]];
  };
  const isInk = (x, y) => {
    const value = pixel(x, y);
    if (!value) return false;
    return (
      Math.max(
        Math.abs(value[0] - background.r),
        Math.abs(value[1] - background.g),
        Math.abs(value[2] - background.b)
      ) > 26
    );
  };
  const isGrey = (x, y) => {
    const value = pixel(x, y);
    if (!value) return false;
    return Math.max(...value) - Math.min(...value) < 22;
  };
  const x0 = Math.floor(width * 0.38);
  const x1 = Math.ceil(width * 0.62);
  const y0 = Math.floor(height * 0.35);
  const y1 = Math.ceil(height * 0.65);
  for (let cy = y0; cy <= y1; cy += 4) {
    for (let cx = x0; cx <= x1; cx += 4) {
      if (isInk(cx, cy)) continue;
      for (let radius = 7; radius <= 14; radius += 1) {
        let hits = 0;
        let total = 0;
        let grey = 0;
        for (let angle = 0; angle < 32; angle += 1) {
          const theta = (angle / 32) * Math.PI * 2;
          const x = Math.round(cx + radius * Math.cos(theta));
          const y = Math.round(cy + radius * Math.sin(theta));
          if (x < 0 || y < 0 || x >= width || y >= height) continue;
          total += 1;
          if (isInk(x, y)) {
            hits += 1;
            if (isGrey(x, y)) grey += 1;
          }
        }
        if (
          total > 0 &&
          hits / total >= SPINNER_RING_SCORE &&
          hits > 0 &&
          grey / hits >= SPINNER_GREY_RATIO
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

export function measurePng(decoded) {
  const { width, height, rgba } = decoded;
  const step = Math.max(1, Math.round(Math.sqrt((width * height) / SAMPLE_BUDGET)));
  const histogram = new Uint32Array(32 * 32 * 32);
  const pixels = [];
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const index = (y * width + x) * 4;
      const r = rgba[index];
      const g = rgba[index + 1];
      const b = rgba[index + 2];
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      histogram[key] += 1;
      pixels.push({ x, y, r, g, b });
    }
  }
  let backgroundKey = 0;
  let backgroundCount = 0;
  let uniqueColors = 0;
  for (let key = 0; key < histogram.length; key += 1) {
    if (histogram[key]) uniqueColors += 1;
    if (histogram[key] > backgroundCount) {
      backgroundCount = histogram[key];
      backgroundKey = key;
    }
  }
  const background = {
    r: ((backgroundKey >> 10) & 31) * 8,
    g: ((backgroundKey >> 5) & 31) * 8,
    b: (backgroundKey & 31) * 8,
  };
  let ink = 0;
  let nearWhite = 0;
  let luminanceSum = 0;
  let luminanceSquareSum = 0;
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  for (const pixel of pixels) {
    const distance = Math.max(
      Math.abs(pixel.r - background.r),
      Math.abs(pixel.g - background.g),
      Math.abs(pixel.b - background.b)
    );
    const luminance = 0.2126 * pixel.r + 0.7152 * pixel.g + 0.0722 * pixel.b;
    luminanceSum += luminance;
    luminanceSquareSum += luminance * luminance;
    if (pixel.r >= 242 && pixel.g >= 242 && pixel.b >= 242) nearWhite += 1;
    if (distance > 26) {
      ink += 1;
      if (pixel.x < minX) minX = pixel.x;
      if (pixel.x > maxX) maxX = pixel.x;
      if (pixel.y < minY) minY = pixel.y;
      if (pixel.y > maxY) maxY = pixel.y;
    }
  }
  const sampled = pixels.length || 1;
  const mean = luminanceSum / sampled;
  const variance = Math.max(0, luminanceSquareSum / sampled - mean * mean);
  const inkFraction = ink / sampled;
  const nearWhiteFraction = nearWhite / sampled;
  const greySpinner =
    nearWhiteFraction > 0.9 && inkFraction < 0.03
      ? detectGreySpinner(rgba, width, height, background)
      : false;
  return {
    width,
    height,
    sampled,
    inkFraction,
    inkPixels: Math.round(inkFraction * width * height),
    nearWhiteFraction,
    backgroundFraction: backgroundCount / sampled,
    uniqueColors,
    luminanceStdDev: Math.sqrt(variance),
    inkCenterY: ink ? (minY + maxY) / 2 / height : 0,
    inkHeightFraction: ink ? (maxY - minY) / height : 0,
    inkWidthFraction: ink ? (maxX - minX) / width : 0,
    greySpinner,
  };
}

export function validatePng(file, options = {}) {
  const markers = options.markers ?? NOT_READY_TEXT;
  let metrics;
  try {
    metrics = measurePng(decodePng(readFileSync(file)));
  } catch (error) {
    return {
      file,
      status: "unreadable",
      reasons: [`cannot decode PNG: ${String(error?.message ?? error)}`],
    };
  }
  const reasons = [];
  if (metrics.uniqueColors <= 2 || metrics.inkPixels < BLANK_INK_PIXELS) {
    reasons.push(
      `blank: only ~${metrics.inkPixels} non-background pixels in ${metrics.width}x${metrics.height}, ${metrics.uniqueColors} colour buckets`
    );
  } else if (
    metrics.inkPixels < NEAR_BLANK_INK_PIXELS &&
    metrics.luminanceStdDev < NEAR_BLANK_STDDEV &&
    metrics.nearWhiteFraction > 0.9
  ) {
    reasons.push(
      `near-blank/all-grey: ~${metrics.inkPixels} non-background pixels, stddev ${metrics.luminanceStdDev.toFixed(1)}`
    );
  }
  const loadingShape =
    metrics.nearWhiteFraction > LOADING_NEAR_WHITE_FRACTION &&
    metrics.inkFraction > 0 &&
    metrics.inkFraction < LOADING_MAX_INK_FRACTION &&
    metrics.inkCenterY > 0.28 &&
    metrics.inkCenterY < 0.72 &&
    metrics.inkHeightFraction < LOADING_MAX_INK_HEIGHT_FRACTION &&
    metrics.inkWidthFraction < LOADING_MAX_INK_WIDTH_FRACTION &&
    metrics.uniqueColors >= 3;
  const spinnerLoading =
    metrics.greySpinner && metrics.inkFraction < 0.02 && metrics.nearWhiteFraction > 0.95;
  if (!reasons.length && (spinnerLoading || loadingShape)) {
    reasons.push(
      spinnerLoading
        ? "loading spinner: centred neutral grey ring on a near-white panel"
        : `loading-placeholder shape: near-white ${(metrics.nearWhiteFraction * 100).toFixed(1)}%, centred ink band ${(metrics.inkHeightFraction * 100).toFixed(0)}% tall`
    );
  }
  if (options.renderedText && markers.test(options.renderedText)) {
    reasons.push(
      `manifest renderedText contains a loading/error marker: "${options.renderedText.slice(0, 160)}"`
    );
  }
  const status = reasons.length
    ? options.renderedText && markers.test(options.renderedText)
      ? "marker"
      : reasons[0].startsWith("loading")
        ? "loading"
        : "blank"
    : "ok";
  return { file, status, reasons, metrics };
}
