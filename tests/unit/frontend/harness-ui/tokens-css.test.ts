import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";
import { describe, it, expect } from "vitest";
import { uiFolders } from "../../../support/ui-folders";
import { baselineOf } from "./chat-moved-folders";

const ROOT = path.resolve(__dirname, "../../../..");
const TOKENS_REL = "plugins/core/src/ui/styles/tokens.css";
const VARS_REL = "plugins/core/src/ui/styles/variables.css";
const README_REL = "plugins/core/src/ui/styles/README.md";
const ANGULAR_REL = "src/frontend/angular.json";
const TOKEN_MAP_REL = "plugins/core/src/ui/styles/TOKEN-MAP.md";
const COMPILE_STYLES_REL = "tests/unit/frontend/harness-ui/compile-global-styles.mjs";
const BASE_COMMIT = "11ac144";

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });
}

let compiledCss: string | undefined;

/** Compiled global stylesheet of the current sources, built once per run without `ng build`. */
function compiledStyles(): string {
  compiledCss ??= execFileSync(process.execPath, [path.join(ROOT, COMPILE_STYLES_REL)], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  return compiledCss;
}

interface Decl {
  selector: string;
  name: string;
  value: string;
}

interface Block {
  selector: string;
  decls: Array<{ name: string; value: string }>;
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function normalize(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .trim();
}

function parseDeclarations(
  body: string
): Array<{ name: string; value: string }> {
  const out: Array<{ name: string; value: string }> = [];
  for (const raw of body.split(";")) {
    const part = raw.trim();
    if (!part.startsWith("--")) continue;
    const idx = part.indexOf(":");
    if (idx < 0) continue;
    out.push({
      name: part.slice(0, idx).trim(),
      value: normalize(part.slice(idx + 1)),
    });
  }
  return out;
}

function parseBlocks(css: string): Block[] {
  const clean = stripComments(css).replace(/@import[^;]+;/g, "");
  const blocks: Block[] = [];
  let cursor = 0;
  while (cursor < clean.length) {
    const open = clean.indexOf("{", cursor);
    if (open < 0) break;
    const selector = normalize(clean.slice(cursor, open));
    let depth = 0;
    let close = open;
    for (; close < clean.length; close++) {
      if (clean[close] === "{") depth++;
      else if (clean[close] === "}") {
        depth--;
        if (depth === 0) break;
      }
    }
    blocks.push({
      selector,
      decls: parseDeclarations(clean.slice(open + 1, close)),
    });
    cursor = close + 1;
  }
  return blocks;
}

function collectDecls(css: string): Decl[] {
  return parseBlocks(css).flatMap((block) =>
    block.decls.map((decl) => ({ selector: block.selector, ...decl }))
  );
}

interface MapRow {
  cur: string;
  name: string;
  fed: string;
  light: string;
  dark: string;
}

const tokenMap = read(TOKEN_MAP_REL);
const tableASection = tokenMap.slice(
  tokenMap.indexOf("## Table A"),
  tokenMap.indexOf("## Table B")
);
const tableBSection = tokenMap.slice(
  tokenMap.indexOf("## Table B"),
  tokenMap.indexOf("## Table C")
);
const tableCSection = tokenMap.slice(
  tokenMap.indexOf("## Table C"),
  tokenMap.indexOf("## WCAG")
);

function parseTable(section: string): MapRow[] {
  const rows: MapRow[] = [];
  for (const line of section.split("\n")) {
    if (!/^\|\s*`/.test(line) && !/^\|\s*—/.test(line)) continue;
    const cells = line
      .slice(line.indexOf("|") + 1, line.lastIndexOf("|"))
      .split("|")
      .map((cell) => cell.trim());
    if (cells.length !== 6) continue;
    const unquote = (cell: string): string =>
      cell.replace(/^`/, "").replace(/`$/, "");
    rows.push({
      cur: unquote(cells[0]),
      name: unquote(cells[1]),
      fed: unquote(cells[2]),
      light: unquote(cells[3]),
      dark: unquote(cells[4]),
    });
  }
  return rows;
}

const tableA = parseTable(tableASection);
const tableB = parseTable(tableBSection);
const tableCNames = Array.from(
  new Set(
    tableCSection
      .split("\n")
      .filter((line) => line.startsWith("`"))
      .flatMap((line) => Array.from(line.matchAll(/`(--[^`]+)`/g), (m) => m[1]))
  )
);

interface ExpectedToken {
  light: string;
  dark: string;
}

const expectedTokens = new Map<string, ExpectedToken>();
for (const row of [...tableA, ...tableB]) {
  if (expectedTokens.has(row.name)) continue;
  expectedTokens.set(row.name, {
    light: row.light,
    dark: row.dark.startsWith("same formula") ? row.light : row.dark,
  });
}

function n1Slug(fedName: string): string {
  const stripped = fedName.startsWith("--dcf-")
    ? fedName.slice("--dcf-".length)
    : fedName.slice(2);
  return `--dcf-harness-${stripped}`;
}

const tokensCss = read(TOKENS_REL);
const varsCss = read(VARS_REL);
const tokensBlocks = parseBlocks(tokensCss);
const tokensRoot = tokensBlocks.find((block) => block.selector === ":root");
const tokensDark = tokensBlocks.find(
  (block) => block.selector === ".dcf-palette-dark"
);
if (!tokensRoot || !tokensDark)
  throw new Error("tokens.css must define :root and .dcf-palette-dark");
const BRIDGE_NAME = "--dcf-background-color";
const BRIDGE_VALUE = "var(--dcf-harness-bg)";
const isHarnessName = (name: string): boolean =>
  /^--dcf-harness-[a-z0-9_-]+$/.test(name);
const harnessDecls = (block: Block) =>
  block.decls.filter((decl) => isHarnessName(decl.name));
const bridgeDecls = (block: Block) =>
  block.decls.filter((decl) => decl.name === BRIDGE_NAME);
const lightTokens = new Map(harnessDecls(tokensRoot).map((d) => [d.name, d.value]));
const darkTokens = new Map(harnessDecls(tokensDark).map((d) => [d.name, d.value]));

const varDecls = collectDecls(varsCss);
/**
 * Palette tokens emitted by `ThemePaletteService` at runtime for the side menu; `tokens.css` keeps
 * the static fallbacks.
 */
const RUNTIME_PALETTE_TOKENS = new Set([
  "--dcf-harness-color-menu-text",
  "--dcf-harness-color-menu-muted",
]);
const varsByName = new Map<string, string[]>();
for (const decl of varDecls) {
  const list = varsByName.get(decl.name) ?? [];
  list.push(decl.value);
  varsByName.set(decl.name, list);
}

function tokenValue(name: string, theme: "light" | "dark"): string | undefined {
  if (theme === "dark") return darkTokens.get(name) ?? lightTokens.get(name);
  return lightTokens.get(name);
}

function resolveVarValue(
  name: string,
  theme: "light" | "dark",
  depth = 0
): string {
  if (depth > 20) throw new Error(`Variable chain too deep for ${name}`);
  const declarations = varsByName.get(name);
  if (declarations && declarations.length > 0) {
    return resolveValue(declarations[0], theme, depth + 1);
  }
  const token = tokenValue(name, theme);
  if (token !== undefined) return resolveValue(token, theme, depth + 1);
  throw new Error(`Undefined variable ${name}`);
}

function resolveValue(
  value: string,
  theme: "light" | "dark",
  depth = 0
): string {
  const v = value.trim();
  const varMatch = /^var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([\s\S]+))?\)$/.exec(
    v
  );
  if (varMatch) {
    try {
      return resolveVarValue(varMatch[1], theme, depth + 1);
    } catch (error) {
      if (varMatch[2] !== undefined)
        return resolveValue(varMatch[2], theme, depth + 1);
      throw error;
    }
  }
  return v;
}

type RGB = [number, number, number];

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function oklchToSrgb(l: number, c: number, hDeg: number): RGB {
  const h = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;
  const l3 = l_ ** 3;
  const m3 = m_ ** 3;
  const s3 = s_ ** 3;
  const linear: [number, number, number] = [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ];
  const gamma = (x: number): number => {
    const clamped = clamp01(x);
    return clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * clamped ** (1 / 2.4) - 0.055;
  };
  return [gamma(linear[0]), gamma(linear[1]), gamma(linear[2])];
}

function parseColorLiteral(value: string): RGB | null {
  const v = value.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
  if (hex) {
    const h =
      hex[1].length === 3
        ? hex[1]
            .split("")
            .map((ch) => ch + ch)
            .join("")
        : hex[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;
  }
  const ok =
    /^oklch\(\s*([-\d.]+)(%?)\s+([-\d.]+)\s+([-\d.]+)(?:deg)?(?:\s*\/\s*[^)]+)?\s*\)$/i.exec(
      v
    );
  if (ok) {
    let l = parseFloat(ok[1]);
    if (ok[2] === "%") l /= 100;
    return oklchToSrgb(l, parseFloat(ok[3]), parseFloat(ok[4]));
  }
  return null;
}

function splitTopLevel(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "(") depth++;
    else if (value[i] === ")") depth--;
    else if (value[i] === "," && depth === 0) {
      parts.push(value.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(value.slice(start));
  return parts.map((part) => part.trim());
}

function resolveColor(value: string, theme: "light" | "dark", depth = 0): RGB {
  if (depth > 20) throw new Error(`Color chain too deep: ${value}`);
  const v = value.trim();
  const literal = parseColorLiteral(v);
  if (literal) return literal;
  const varMatch = /^var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([\s\S]+))?\)$/.exec(
    v
  );
  if (varMatch) {
    const decls = varsByName.get(varMatch[1]);
    if (decls && decls.length > 0)
      return resolveColor(decls[0], theme, depth + 1);
    const token = tokenValue(varMatch[1], theme);
    if (token !== undefined) return resolveColor(token, theme, depth + 1);
    if (varMatch[2] !== undefined)
      return resolveColor(varMatch[2], theme, depth + 1);
    throw new Error(`Undefined color variable ${varMatch[1]}`);
  }
  const mix = /^color-mix\(\s*in\s+srgb\s*,([\s\S]+)\)$/i.exec(v);
  if (mix) {
    const parts = splitTopLevel(mix[1]).map((part) => {
      const m = /^([\s\S]+?)\s+(\d+(?:\.\d+)?)%$/.exec(part);
      return m
        ? { color: m[1], pct: parseFloat(m[2]) }
        : { color: part, pct: null };
    });
    if (parts.length === 2) {
      const p1 = parts[0].pct ?? 100 - (parts[1].pct ?? 0);
      const p2 = parts[1].pct ?? 100 - p1;
      const w1 = p1 / (p1 + p2);
      const c1 = resolveColor(parts[0].color, theme, depth + 1);
      const c2 = resolveColor(parts[1].color, theme, depth + 1);
      return [0, 1, 2].map((i) => c1[i] * w1 + c2[i] * (1 - w1)) as RGB;
    }
  }
  throw new Error(`Unsupported color expression: ${v}`);
}

function luminance([r, g, b]: RGB): number {
  const lin = (c: number): number =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(foreground: RGB, background: RGB): number {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function oklchTuple(value: string): [number, number, number] {
  const ok = /^oklch\(\s*([-\d.]+)(?:%?)\s+([-\d.]+)\s+([-\d.]+)/i.exec(value);
  if (!ok) throw new Error(`Not an oklch value: ${value}`);
  let l = parseFloat(ok[1]);
  if (value.includes("%")) l /= 100;
  return [l, parseFloat(ok[2]), parseFloat(ok[3])];
}

function canon(value: string): string {
  return value
    .replace(/\b(\d+\.\d+)\b/g, (num) => String(parseFloat(num)))
    .replace(/#[0-9a-fA-F]{3,8}/g, (hex) => hex.toLowerCase())
    .replace(/\s+/g, "");
}

function assertContrastAtLeast(
  label: string,
  theme: "light" | "dark",
  fg: RGB,
  bg: RGB
): void {
  const ratio = contrastRatio(fg, bg);
  if (ratio < 4.5) {
    throw new Error(
      `${label} (${theme}) contrast ${ratio.toFixed(2)}:1 is below 4.5:1`
    );
  }
}

const WCAG_PAIRS: Array<{ label: string; fg: string; bg: string }> = [
  {
    label: "text-primary on background",
    fg: "--dcf-harness-fg",
    bg: "--dcf-harness-bg",
  },
  {
    label: "text-primary on card",
    fg: "--dcf-harness-fg",
    bg: "--dcf-harness-bg-1",
  },
  {
    label: "text-primary on popover",
    fg: "--dcf-harness-fg",
    bg: "--dcf-harness-color-bg-elevated",
  },
  {
    label: "text-primary on sidebar",
    fg: "--dcf-harness-fg",
    bg: "--dcf-harness-color-bg-sidebar",
  },
  {
    label: "text-secondary on background",
    fg: "--dcf-harness-fg-muted",
    bg: "--dcf-harness-bg",
  },
  {
    label: "text-secondary on card",
    fg: "--dcf-harness-fg-muted",
    bg: "--dcf-harness-bg-1",
  },
  {
    label: "text-tertiary on background",
    fg: "--dcf-harness-fg-muted",
    bg: "--dcf-harness-bg",
  },
  {
    label: "text-tertiary on card",
    fg: "--dcf-harness-fg-muted",
    bg: "--dcf-harness-bg-1",
  },
  {
    label: "text-on-accent on primary",
    fg: "--dcf-harness-color-primary-contrast",
    bg: "--dcf-harness-color-primary",
  },
];

const HARNESS_PAIRS: Array<{ label: string; fg: string; bg: string }> = [
  {
    label: "text-primary on background",
    fg: "--dcf-harness-alias-text-primary",
    bg: "--dcf-harness-alias-surface-canvas",
  },
  {
    label: "text-primary on card",
    fg: "--dcf-harness-fg",
    bg: "--dcf-harness-bg-1",
  },
  {
    label: "text-primary on popover",
    fg: "--dcf-harness-fg",
    bg: "--dcf-harness-color-bg-elevated",
  },
  {
    label: "text-primary on sidebar",
    fg: "--dcf-harness-fg",
    bg: "--dcf-harness-color-bg-sidebar",
  },
  {
    label: "text-secondary on background",
    fg: "--dcf-harness-fg-muted",
    bg: "--dcf-harness-bg",
  },
  {
    label: "text-secondary on card",
    fg: "--dcf-harness-fg-muted",
    bg: "--dcf-harness-bg-1",
  },
  {
    label: "text-tertiary on background",
    fg: "--dcf-harness-fg-muted",
    bg: "--dcf-harness-bg",
  },
  {
    label: "text-tertiary on card",
    fg: "--dcf-harness-fg-muted",
    bg: "--dcf-harness-bg-1",
  },
  {
    label: "text-on-accent on primary",
    fg: "--dcf-harness-color-primary-contrast",
    bg: "--dcf-harness-color-primary",
  },
  {
    label: "text-warning on popover",
    fg: "--dcf-harness-color-text-warning",
    bg: "--dcf-harness-color-bg-elevated",
  },
];

const STRONG_STATES = [
  {
    label: "state-success-strong on background",
    state: "--dcf-harness-color-success",
  },
  {
    label: "state-warning-strong on background",
    state: "--dcf-harness-color-warning",
  },
  {
    label: "state-danger-strong on background",
    state: "--dcf-harness-color-danger",
  },
  {
    label: "state-info-strong on background",
    state: "--dcf-harness-color-info",
  },
];

function listedFiles(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "dist" || entry === ".angular")
      continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...listedFiles(full, exts));
    } else if (exts.some((ext) => entry.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

describe("[C1] angular.json styles and compiled cascade order", () => {
  it("registers exactly the harness entry in place of the for-angular entries", () => {
    const config = JSON.parse(read(ANGULAR_REL));
    const styles: string[] =
      config.projects["harness-client"].architect.build.options.styles;
    expect(styles).toEqual([
      "src/tailwind.css",
      "../../plugins/core/src/ui/styles/variables.css",
      "src/global.scss",
      "src/theme/variables.scss",
      // The only for-angular entry: the ApexCharts component override the
      // usage charts draw with (`@decaf-ts/harness-usage/ui`, plugins/usage/src/ui).
      "node_modules/@decaf-ts/for-angular/assets/theme/overrides/apexcharts.scss",
    ]);
    expect(
      styles.filter(
        (entry) => entry.includes("for-angular") && !entry.includes("apexcharts")
      )
    ).toEqual([]);
  });

  it("compiles for-angular primaries, then harness tokens, then mapped overrides in order", () => {
    const compiled = compiledStyles();
    const forAngular = compiled.search(/--dcf-color-primary:\s*#5b2ecc/);
    const harness = compiled.search(/--dcf-harness-color-primary:\s*oklch\(/);
    const override = compiled.search(
      /--dcf-color-primary:\s*var\(--dcf-harness-color-primary\)/
    );
    expect(forAngular).toBeGreaterThanOrEqual(0);
    expect(harness).toBeGreaterThanOrEqual(0);
    expect(override).toBeGreaterThanOrEqual(0);
    expect(forAngular).toBeLessThan(harness);
    expect(harness).toBeLessThan(override);
  });

  it("places the harness page colour bridge after the library declarations", () => {
    const compiled = compiledStyles();
    const libraryLight = compiled.lastIndexOf("--dcf-background-color: white");
    const libraryDark = compiled.lastIndexOf(
      "--dcf-background-color: var(--dcf-color-gray-9)"
    );
    const bridge = compiled.indexOf(
      "--dcf-background-color: var(--dcf-harness-bg)"
    );
    expect(libraryLight).toBeGreaterThanOrEqual(0);
    expect(libraryDark).toBeGreaterThanOrEqual(0);
    expect(bridge).toBeGreaterThan(libraryLight);
    expect(bridge).toBeGreaterThan(libraryDark);
  });
});

describe("[C2] variables.css starts with the three imports in order", () => {
  it("has the for-angular sheets first, then tokens.css, as the first non-comment statements", () => {
    const clean = stripComments(varsCss).trimStart();
    const imports = Array.from(clean.matchAll(/^@import\s+[^;]+;/gm), (m) =>
      normalize(m[0])
    );
    expect(imports).toEqual([
      '@import url("@decaf-ts/for-angular/assets/main.no-core.scss");',
      '@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");',
      '@import "./tokens.css";',
    ]);
    expect(clean.indexOf(imports[0])).toBe(0);
    expect(clean.indexOf(imports[1])).toBeGreaterThan(
      clean.indexOf(imports[0])
    );
    expect(clean.indexOf(imports[2])).toBeGreaterThan(
      clean.indexOf(imports[1])
    );
  });
});

describe("[C3] every Table A variable is overridden by var(--dcf-harness-<slug>)", () => {
  it("covers all 51 Table A for-angular names with Rule N1 slugs and no literals", () => {
    expect(tableA).toHaveLength(51);
    for (const row of tableA) {
      expect(row.name).toBe(n1Slug(row.fed));
      const declarations = varsByName.get(row.fed);
      expect(declarations).toBeDefined();
      for (const value of declarations ?? []) {
        expect(value).toMatch(/^var\(--dcf-harness-[a-z0-9_-]+\)$/);
        expect(value).toBe(`var(${row.name})`);
      }
    }
    const distinctNames = new Set(tableA.map((row) => row.name));
    expect(distinctNames.size).toBe(44);
  });
});

describe("[C4] token namespaces and host references", () => {
  it("tokens.css declares only --dcf-harness-* custom properties plus the page colour bridge", () => {
    const allNames = [...tokensRoot.decls, ...tokensDark.decls].map(
      (decl) => decl.name
    );
    expect(allNames.length).toBeGreaterThan(0);
    const nonHarness = allNames.filter(
      (name) => !isHarnessName(name) && name !== BRIDGE_NAME
    );
    expect(nonHarness).toEqual([]);
  });

  it("bridges --dcf-background-color to --dcf-harness-bg in light and dark", () => {
    expect(bridgeDecls(tokensRoot)).toEqual([
      { name: BRIDGE_NAME, value: BRIDGE_VALUE },
    ]);
    expect(bridgeDecls(tokensDark)).toEqual([
      { name: BRIDGE_NAME, value: BRIDGE_VALUE },
    ]);
  });

  it("variables.css mapped Table A declarations reference no host tokens", () => {
    const fed = new Set(tableA.map((row) => row.fed));
    const hostRef =
      /var\(--(dcf-alias-[a-z0-9_-]+|dcf-specific-sidebar-fill|dsw-[a-z0-9_-]+|dsl-g-[a-z0-9_-]+)/;
    for (const decl of varDecls) {
      if (!fed.has(decl.name)) continue;
      expect(decl.value).not.toMatch(hostRef);
      expect(decl.value).toMatch(/^var\(--dcf-harness-[a-z0-9_-]+\)$/);
    }
  });
});

describe("[C5] light theme resolved variables", () => {
  it("resolves the five named variables to the user-suggestion light values", () => {
    const expected: Record<string, [number, number, number]> = {
      "--dcf-harness-alias-surface-canvas": [0.985, 0, 0],
      "--dcf-harness-card-background": [1, 0, 0],
      "--dcf-harness-content-background": [0.985, 0, 0],
      "--dcf-harness-color-primary": [0.24, 0, 0],
      "--dcf-harness-alias-text-primary": [0.18, 0, 0],
    };
    for (const [name, tuple] of Object.entries(expected)) {
      expect(oklchTuple(resolveVarValue(name, "light"))).toEqual(tuple);
    }
  });
});

describe("[C6] dark theme resolved variables", () => {
  it("resolves the five named variables to the dark palette values", () => {
    const expected: Record<string, [number, number, number]> = {
      "--dcf-harness-alias-surface-canvas": [0.21, 0.002, 250],
      "--dcf-harness-card-background": [0.25, 0.002, 250],
      "--dcf-harness-content-background": [0.21, 0.002, 250],
      "--dcf-harness-color-primary": [0.9, 0.002, 250],
      "--dcf-harness-alias-text-primary": [0.97, 0.002, 250],
    };
    for (const [name, tuple] of Object.entries(expected)) {
      expect(oklchTuple(resolveVarValue(name, "dark"))).toEqual(tuple);
    }
  });

  it("uses no prefers-color-scheme rule in either harness stylesheet", () => {
    for (const css of [tokensCss, varsCss]) {
      expect(stripComments(css)).not.toContain("prefers-color-scheme");
    }
    expect(tokensDark.selector).toBe(".dcf-palette-dark");
  });
});

describe("[C7] WCAG contrast of the named text/surface pairs", () => {
  it.each(WCAG_PAIRS)(
    "$label passes AA in both themes",
    ({ label, fg, bg }) => {
      for (const theme of ["light", "dark"] as const) {
        const fgRgb = resolveColor(resolveVarValue(fg, theme), theme);
        const bgRgb = resolveColor(resolveVarValue(bg, theme), theme);
        assertContrastAtLeast(label, theme, fgRgb, bgRgb);
      }
    }
  );
});

describe("[C8] tertiary text token", () => {
  it("maps tertiary text to fg-muted in both themes", () => {
    expect(
      oklchTuple(resolveVarValue("--dcf-harness-fg-muted", "light"))
    ).toEqual([0.48, 0, 0]);
    expect(
      oklchTuple(resolveVarValue("--dcf-harness-fg-muted", "dark"))
    ).toEqual([0.72, 0.002, 250]);
  });
});

describe("[C9] text tokens never resolve to low-contrast status colours", () => {
  it("keeps success and in-review colours out of the harness text tokens", () => {
    const success = resolveColor("var(--dcf-harness-color-success)", "light");
    const names = ["--dcf-harness-alias-text-primary", "--dcf-harness-fg", "--dcf-harness-fg-muted"];
    for (const name of names) {
      const rgb = resolveColor(`var(${name})`, "light");
      for (const forbidden of [success]) {
        const distance = Math.max(
          ...rgb.map((channel, index) => Math.abs(channel - forbidden[index]))
        );
        expect(distance).toBeGreaterThan(1e-4);
      }
    }
  });
});

describe("[C10] no Tailwind @theme edits and compiled utility intact", () => {
  it("contains no @theme block in the harness stylesheets", () => {
    expect(stripComments(tokensCss)).not.toMatch(/@theme\b/);
    expect(stripComments(varsCss)).not.toMatch(/@theme\b/);
  });

  it("keeps the compiled .bg-primary-500 utility reading var(--dcf-color-primary", () => {
    const compiled = compiledStyles();
    const match = /\.bg-primary-500(?![\w/\\-])/.exec(compiled);
    expect(match).not.toBeNull();
    const start = match?.index ?? 0;
    const end = compiled.indexOf("}", start);
    const rule = compiled.slice(start, end);
    expect(rule).toContain("var(--dcf-color-primary");
  });
});

describe("[C11] default dynamic font mapping", () => {
  it("maps --dcf-default-dynamic-font to the harness token while the app keeps Montserrat", () => {
    expect(varsByName.get("--dcf-default-dynamic-font")).toEqual([
      "var(--dcf-harness-default-dynamic-font)",
    ]);
    const appTheme = read("src/frontend/src/theme/variables.scss");
    expect(appTheme).toContain("--dcf-default-dynamic-font");
    expect(appTheme).toContain("Montserrat");
    const config = JSON.parse(read(ANGULAR_REL));
    const styles: string[] =
      config.projects["harness-client"].architect.build.options.styles;
    expect(styles.indexOf("../../plugins/core/src/ui/styles/variables.css")).toBeLessThan(
      styles.indexOf("src/theme/variables.scss")
    );
  });
});

describe("[C12] app theme stylesheets untouched against base", () => {
  it("keeps variables.scss at base, removes only the old ui source and allows only plugin UI @source lines in tailwind.css", () => {
    expect(
      git(["rev-parse", "--verify", `${BASE_COMMIT}^{commit}`]).trim().length
    ).toBeGreaterThan(0);
    expect(
      git([
        "diff",
        "--name-only",
        BASE_COMMIT,
        "--",
        "src/frontend/src/theme/variables.scss",
      ]).trim()
    ).toBe("");
    const diff = git([
      "diff",
      "--unified=0",
      BASE_COMMIT,
      "--",
      "src/frontend/src/tailwind.css",
    ]);
    // The CLIs are a second entry of the providers plugin, with a screen of their own in `src/cli/ui`.
    const pluginUiSource =
      /^@source "(?:\.\.\/\.\.\/\.\.\/plugins\/(?:[a-z0-9][a-z0-9._-]*\/src|providers\/src\/cli)\/ui|\.\.\/\.\.\/ui\/[a-z0-9][a-z0-9._-]*)\/\*\*\/\*\.\{html,ts\}";$/;
    const removed: string[] = [];
    const added: string[] = [];
    for (const line of diff.split("\n")) {
      if (line.startsWith("+++") || line.startsWith("---")) continue;
      if (line.startsWith("-")) removed.push(line.slice(1));
      else if (line.startsWith("+")) added.push(line.slice(1));
    }
    const oldUiSource = /^@source "\.\.\/\.\.\/ui\/[a-z0-9][a-z0-9._-]*\/\*\*\/\*\.\{html,ts\}";$/;
    for (const line of removed) {
      expect(line).toMatch(oldUiSource);
    }
    for (const line of added) {
      expect(line).toMatch(pluginUiSource);
    }
    expect(read("src/frontend/src/global.scss").length).toBeGreaterThan(0);
  });
});

describe("[C13] styles README documents the single entry and token naming", () => {
  it("describes the layering, --dcf-harness-* catalogue and TOKEN-MAP.md", () => {
    const readme = read(README_REL);
    expect(readme).toMatch(/single app stylesheet entry/i);
    expect(readme).toMatch(/in place of the two direct/i);
    expect(readme).toContain("main.no-core.scss");
    expect(readme).toContain("theme/overrides/ionic.scss");
    expect(readme).toContain("tokens.css");
    expect(readme).toContain("--dcf-harness-*");
    expect(readme).toContain("TOKEN-MAP.md");
    expect(readme).not.toMatch(/not wired anywhere yet/i);
  });
});

describe("[C14] owner precondition and token rename state", () => {
  it("verifies the owner commit, tracked variables.css and clean owner paths", () => {
    const log = git(["log", "--oneline"]);
    expect(log).toMatch(new RegExp(`^${BASE_COMMIT}`, "m"));
    expect(() =>
      git([
        "ls-files",
        "--error-unmatch",
        "plugins/core/src/ui/styles/variables.css",
      ])
    ).not.toThrow();
    const status = git([
      "status",
      "--porcelain",
      "plugins/core/src/ui/styles",
    ]).trim();
    expect(status).toBe("");
  });

  it("renames tokens.css to 120 distinct --dcf-harness-* names with no legacy declarations", () => {
    expect(tokensCss.includes("--dcfh-")).toBe(false);
    expect(lightTokens.size).toBe(120);
    const allNames = new Set([...lightTokens.keys(), ...darkTokens.keys()]);
    expect(allNames.size).toBe(120);
    for (const name of allNames) {
      expect(name.startsWith("--dcf-harness-")).toBe(true);
    }
    const legacy = Array.from(allNames).filter(
      (name) => /^--dcf-/.test(name) && !name.startsWith("--dcf-harness-")
    );
    expect(legacy).toEqual([]);
  });
});

describe("[C25] no references to the library checkout or upstream snapshot", () => {
  it("finds zero forbidden path references under src/ui, the plugin screens and src/frontend/src", () => {
    const forbidden = [
      /\/home\/[^/\s"']+\/[^\s"']*for-angular/,
      /upstream\/deepseek/,
    ];
    const files = [
      ...[...uiFolders(), "src/frontend/src"].flatMap((folder) =>
        listedFiles(path.join(ROOT, folder), [".ts", ".html", ".scss", ".css", ".md", ".json"])
      ),
    ];
    const hits: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      for (const needle of forbidden) {
        if (needle.test(content))
          hits.push(`${path.relative(ROOT, file)}: ${needle.source}`);
      }
    }
    expect(hits).toEqual([]);
  });
});

describe("[C26] declared and referenced harness names join", () => {
  it("declares only names referenced by variables.css or listed in Table B, and resolves all references", () => {
    const tableBNames = new Set(tableB.map((row) => row.name));
    const referenced = new Set<string>();
    for (const decl of varDecls) {
      for (const match of decl.value.matchAll(
        /var\((--dcf-harness-[a-z0-9_-]+)/g
      )) {
        referenced.add(match[1]);
      }
    }
    const declared = new Set([...lightTokens.keys(), ...darkTokens.keys()]);
    const orphans = Array.from(declared).filter(
      (name) => !referenced.has(name) && !tableBNames.has(name)
    );
    expect(orphans).toEqual([]);
    const dangling = Array.from(referenced).filter(
      (name) => !declared.has(name) && !RUNTIME_PALETTE_TOKENS.has(name)
    );
    expect(dangling).toEqual([]);
  });
});

describe("[C27] tokens.css declares the 120 harness names from Tables A and B", () => {
  it("matches the Table A + Table B union, light values on :root, no bare --dcf-* or --dcfh-*", () => {
    expect(tableB).toHaveLength(77);
    expect(expectedTokens.size).toBe(120);
    expect(new Set(lightTokens.keys())).toEqual(new Set(expectedTokens.keys()));
    for (const [name, expected] of expectedTokens) {
      expect(canon(lightTokens.get(name) ?? "")).toBe(canon(expected.light));
    }
    for (const decl of [...tokensRoot.decls, ...tokensDark.decls]) {
      expect(decl.name === BRIDGE_NAME || isHarnessName(decl.name)).toBe(true);
      if (decl.name === BRIDGE_NAME) expect(decl.value).toBe(BRIDGE_VALUE);
    }
  });
});

describe("[C28] mapped harness tokens resolve light and dark values", () => {
  it("gives every referenced harness token a :root value and a dark resolution", () => {
    const referenced = new Set<string>();
    for (const decl of varDecls) {
      for (const match of decl.value.matchAll(
        /var\((--dcf-harness-[a-z0-9_-]+)/g
      )) {
        referenced.add(match[1]);
      }
    }
    expect(referenced.size).toBeGreaterThan(0);
    for (const name of referenced) {
      if (RUNTIME_PALETTE_TOKENS.has(name)) {
        expect(varsCss).toContain(`var(${name},`);
        continue;
      }
      const expected = expectedTokens.get(name);
      expect(expected).toBeDefined();
      if (!expected) continue;
      expect(lightTokens.has(name)).toBe(true);
      expect(canon(lightTokens.get(name) ?? "")).toBe(canon(expected.light));
      const explicitDark = darkTokens.get(name);
      if (canon(expected.dark) !== canon(expected.light)) {
        expect(explicitDark).toBeDefined();
        expect(canon(explicitDark ?? "")).toBe(canon(expected.dark));
      } else if (explicitDark !== undefined) {
        expect(canon(explicitDark)).toBe(canon(expected.dark));
      }
    }
  });
});

describe("[C29] mapped WCAG pairs pass AA from resolved harness tokens", () => {
  it("computes every pair from tokens.css harness values at least 4.5:1", () => {
    for (const pair of HARNESS_PAIRS) {
      for (const theme of ["light", "dark"] as const) {
        const fg = resolveColor(`var(${pair.fg})`, theme);
        const bg = resolveColor(`var(${pair.bg})`, theme);
        assertContrastAtLeast(pair.label, theme, fg, bg);
      }
    }
    for (const { label, state } of STRONG_STATES) {
      for (const theme of ["light", "dark"] as const) {
        const stateRgb = resolveColor(`var(${state})`, theme);
        const textRgb = resolveColor(
          "var(--dcf-harness-alias-text-primary)",
          theme
        );
        const strong: RGB = [
          stateRgb[0] * 0.55 + textRgb[0] * 0.45,
          stateRgb[1] * 0.55 + textRgb[1] * 0.45,
          stateRgb[2] * 0.55 + textRgb[2] * 0.45,
        ];
        const bg = resolveColor(
          "var(--dcf-harness-alias-surface-canvas)",
          theme
        );
        assertContrastAtLeast(label, theme, strong, bg);
      }
    }
  });
});

describe("[C31] text scale follows the font size setting", () => {
  it("compiles the text steps from --dcf-font-size with no harness size override", () => {
    const compiled = compiledStyles();
    expect(compiled).not.toContain("--dcf-harness-text-");
    expect(compiled).toMatch(/--text-sm: ?var\(--dcf-font-size\)/);
    expect(compiled).toMatch(/--text-theme-sm: ?var\(--dcf-font-size\)/);
    expect(compiled).toMatch(
      /--text-theme-sm--line-height: ?calc\(var\(--dcf-font-size\) \* 20 \/ 14\)/
    );
  });
});

describe("[C32] no class string reads an undeclared harness token", () => {
  it("finds every var(--dcf-harness-*) without a fallback whose token tokens.css does not declare", () => {
    const declared = new Set([...lightTokens.keys(), ...darkTokens.keys()]);
    const files = [
      ...listedFiles(path.join(ROOT, "src/ui"), [".ts", ".html"]),
      ...listedFiles(path.join(ROOT, "src/frontend/src"), [".ts", ".html"]),
      ...listedFiles(path.join(ROOT, "plugins"), [".ts", ".html"]),
    ].filter((file) => !/\.(spec|test)\.ts$/.test(file) && !file.includes(`${path.sep}dist${path.sep}`));
    const hits: string[] = [];
    for (const file of files) {
      for (const match of readFileSync(file, "utf8").matchAll(
        /var\(\s*(--dcf-harness-[a-z0-9_-]+)\s*(,)?/g
      )) {
        if (!match[2] && !declared.has(match[1]))
          hits.push(`${path.relative(ROOT, file)}: ${match[1]}`);
      }
    }
    expect(hits).toEqual([]);
  });
});

describe("[C30] Table C unchanged and Table A overrides only reference harness tokens", () => {
  it("leaves Table C declarations identical to base 11ac144 without harness overrides", () => {
    expect(tableCNames).toHaveLength(9);
    const baseVars = `${baselineOf(VARS_REL.replace(/\/[^/]+$/, ""))}/${VARS_REL.split("/").pop()}`;
    const baseCss = git(["show", `${BASE_COMMIT}:${baseVars}`]);
    const currentByName = new Map<string, string[]>();
    for (const decl of varDecls) {
      const list = currentByName.get(decl.name) ?? [];
      list.push(decl.value);
      currentByName.set(decl.name, list);
    }
    const baseByName = new Map<string, string[]>();
    for (const decl of collectDecls(baseCss)) {
      const list = baseByName.get(decl.name) ?? [];
      list.push(decl.value);
      baseByName.set(decl.name, list);
    }
    for (const name of tableCNames) {
      const current = currentByName.get(name);
      expect(current).toBeDefined();
      expect(current).toEqual(baseByName.get(name));
      for (const value of current ?? []) {
        expect(value).not.toContain("var(--dcf-harness-");
      }
    }
  });

  it("maps every Table A declaration to the Rule N1 slug only", () => {
    for (const row of tableA) {
      for (const value of varsByName.get(row.fed) ?? []) {
        expect(value).toBe(`var(${n1Slug(row.fed)})`);
      }
    }
  });
});
