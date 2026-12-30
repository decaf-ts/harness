import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_PALETTES } from "@decaf-ts/harness/shared";
import {
  PALETTE_ATTRIBUTE,
  PALETTE_STORAGE_KEY,
  ThemePaletteService,
  buildPaletteStylesheet,
} from "./theme-palette.service";

describe("ThemePaletteService", () => {
  const applied = () => document.documentElement.getAttribute(PALETTE_ATTRIBUTE);
  const create = () => TestBed.inject(ThemePaletteService);

  beforeEach(() => {
    TestBed.resetTestingModule();
    localStorage.removeItem(PALETTE_STORAGE_KEY);
    document.documentElement.removeAttribute(PALETTE_ATTRIBUTE);
  });
  afterEach(() => vi.restoreAllMocks());

  it("applies the stored preset on creation and removes it for the default", () => {
    localStorage.setItem(PALETTE_STORAGE_KEY, "nord");
    const service = create();
    expect(applied()).toBe("nord");

    service.setPreset("harness");
    expect(applied()).toBeNull();
    expect(localStorage.getItem(PALETTE_STORAGE_KEY)).toBe("harness");
  });

  it("falls back to the default for an unknown preset", () => {
    localStorage.setItem(PALETTE_STORAGE_KEY, "nope");
    expect(create().preset()).toBe("harness");
    expect(applied()).toBeNull();
  });

  it("still applies a preset when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const service = create();
    service.setPreset("dracula");
    expect(service.preset()).toBe("dracula");
    expect(applied()).toBe("dracula");
  });

  it("gives dark icons and focus outlines a colour with 3:1 on every surface", () => {
    const css = buildPaletteStylesheet();
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((at) => {
        const c = parseInt(hex.slice(at, at + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const { id, dark } of THEME_PALETTES.slice(1)) {
      const block = css.split(`:root[${PALETTE_ATTRIBUTE}="${id}"].dcf-palette-dark`)[1].split("}")[0];
      const tint = /--dcf-harness-color-primary-tint:([^;]+)/.exec(block)![1];
      expect(tint, id).toMatch(/^#[0-9a-f]{6}$/i);
      for (const surface of [dark.bg, dark.panel, dark.element]) {
        const [low, high] = [light(tint), light(surface)].sort((a, b) => a - b);
        expect((high + 0.05) / (low + 0.05), `${id} on ${surface}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("emits light and dark overrides for every preset except the default", () => {
    const css = buildPaletteStylesheet();
    expect(THEME_PALETTES.length).toBe(21);
    expect(css).not.toContain(`[${PALETTE_ATTRIBUTE}="harness"]`);
    for (const { id, light, dark } of THEME_PALETTES.slice(1)) {
      const root = `:root[${PALETTE_ATTRIBUTE}="${id}"]`;
      expect(css).toContain(`${root}{--dcf-harness-bg:${light.bg};`);
      expect(css).toContain(
        `${root}.dcf-palette-dark,${root} .dcf-palette-dark{--dcf-harness-bg:${dark.bg};`
      );
    }
  });

  /** Declarations of the first rule of a selector. */
  const rule = (css: string, selector: string): Record<string, string> => {
    const start = css.indexOf(`${selector}{`) + selector.length + 1;
    return Object.fromEntries(
      css
        .slice(start, css.indexOf("}", start))
        .split(";")
        .filter(Boolean)
        .map((declaration) => {
          const at = declaration.indexOf(":");
          return [declaration.slice(0, at), declaration.slice(at + 1)];
        })
    );
  };
  const modes = THEME_PALETTES.slice(1).flatMap(({ id, light, dark }) => {
    const root = `:root[${PALETTE_ATTRIBUTE}="${id}"]`;
    const item = `[data-dcf-swatch="${id}"]`;
    return [
      { name: `${id} light`, palette: light, page: root, item },
      {
        name: `${id} dark`,
        palette: dark,
        page: `${root}.dcf-palette-dark,${root} .dcf-palette-dark`,
        item: `.dcf-palette-dark ${item}`,
      },
    ];
  });

  it.each(modes)("$name: the swatch shows the tokens the page gets", ({ page, item }) => {
    const css = buildPaletteStylesheet();
    const tokens = rule(css, page);
    expect(tokens["--dcf-background-color"]).toBe("var(--dcf-harness-bg)");
    expect(rule(css, item)).toEqual({
      "--dcf-swatch-bg": tokens["--dcf-harness-bg"],
      "--dcf-swatch-primary": tokens["--dcf-harness-color-primary"],
      "--dcf-swatch-success": tokens["--dcf-harness-color-success"],
      "--dcf-swatch-danger": tokens["--dcf-harness-color-danger"],
    });
  });

  const luminance = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const c = parseInt(hex.slice(at, at + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string): number => {
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };

  it.each(modes)("$name: state and code colours are readable", ({ page, palette }) => {
    const tokens = rule(buildPaletteStylesheet(), page);
    for (const name of ["color-text-danger", "color-text-success", "color-text-warning"])
      for (const surface of [palette.panel, palette.bg])
        expect(contrast(tokens[`--dcf-harness-${name}`], surface), name).toBeGreaterThanOrEqual(4.5);
    for (const name of ["color-danger", "color-success", "color-warning", "color-info"])
      expect(contrast(tokens[`--dcf-harness-${name}`], palette.panel), name).toBeGreaterThanOrEqual(3);
    for (const name of ["comment", "keyword", "number", "string", "title", "type", "variable"])
      expect(contrast(tokens[`--dcf-harness-code-${name}`], palette.element), name).toBeGreaterThanOrEqual(4.5);
  });

  it.each(modes)("$name: the brand colours stay legible", ({ palette, page }) => {
    const tokens = rule(buildPaletteStylesheet(), page);
    const channelsOf = (hex: string): number[] => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
    const rounded = (rgb: number[]): string =>
      `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
    const bubble = (() => {
      const active = /^color-mix\(in srgb, (#[0-9a-f]{6}) ([\d.]+)%, transparent\)$/i.exec(
        tokens["--dcf-harness-interactive-active"]
      );
      expect(active, "interactive-active mix").not.toBeNull();
      const fg = channelsOf(active![1]);
      const alpha = Number(active![2]) / 100;
      const bg = channelsOf(palette.bg);
      return rounded(fg.map((value, index) => value * alpha + bg[index] * (1 - alpha)));
    })();
    const shade = rounded(channelsOf(tokens["--dcf-harness-color-brand-primary-shade"]));
    const surfaces = [palette.panel, palette.bg, palette.element, palette.sidebar];
    for (const brand of ["color-brand-primary", "color-brand-secondary"])
      for (const surface of surfaces)
        expect(
          contrast(tokens[`--dcf-harness-${brand}`], surface),
          `${brand} on ${surface}`
        ).toBeGreaterThanOrEqual(3);
    for (const surface of [palette.panel, palette.bg])
      expect(
        contrast(tokens["--dcf-harness-color-brand-tertiary"], surface),
        `brand-tertiary on ${surface}`
      ).toBeGreaterThanOrEqual(4.5);
    for (const surface of [palette.panel, palette.bg, palette.element, palette.sidebar, bubble])
      expect(
        contrast(shade, rounded(channelsOf(surface))),
        `brand-primary-shade ${shade} on ${surface}${surface === bubble ? " (bubble)" : ""}`
      ).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the default theme's brand colours legible, read from tokens.css", () => {
    const css = readFileSync(
      resolve(process.cwd(), "../../plugins/core/src/ui/styles/tokens.css"),
      "utf8"
    );
    const dark = css.indexOf("\n.dcf-palette-dark");
    const token = (block: string, name: string): string =>
      new RegExp(`\\n  --dcf-harness-${name}:\\s*([^;]+);`).exec(block)?.[1] ?? "";
    const rgbOf = (value: string): [number, number, number] => {
      if (value.startsWith("#"))
        return [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16)) as [number, number, number];
      const ok = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/.exec(value)!;
      let l = parseFloat(ok[1]);
      if (ok[2] === "%") l /= 100;
      const h = (parseFloat(ok[4]) * Math.PI) / 180;
      const a = parseFloat(ok[3]) * Math.cos(h);
      const b = parseFloat(ok[3]) * Math.sin(h);
      const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
      const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
      const s_ = l - 0.0894841775 * a - 1.291485548 * b;
      const lin = [
        4.0767416621 * l_ ** 3 - 3.3077115913 * m_ ** 3 + 0.2309699292 * s_ ** 3,
        -1.2684380046 * l_ ** 3 + 2.6097574011 * m_ ** 3 - 0.3413193965 * s_ ** 3,
        -0.0041960863 * l_ ** 3 - 0.7034186147 * m_ ** 3 + 1.707614701 * s_ ** 3,
      ];
      return lin.map((c) => {
        const cl = Math.min(1, Math.max(0, c));
        return Math.round(
          (cl <= 0.0031308 ? 12.92 * cl : 1.055 * cl ** (1 / 2.4) - 0.055) * 255
        );
      }) as [number, number, number];
    };
    const toHex = (c: [number, number, number]): string =>
      "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
    const lightBlock = css.slice(0, dark);
    const darkBlock = css.slice(dark);
    // Dark declares only what differs; fall back to the light value.
    const either = (block: string, name: string): string => token(block, name) || token(lightBlock, name);
    for (const [block, light] of [
      [lightBlock, true],
      [darkBlock, false],
    ] as const) {
      // The palette service's focus surfaces for the default palette: panel, bg, element, sidebar.
      const surfaces = [
        either(block, "bg-1"),
        either(block, "bg"),
        either(block, "bg-2"),
        either(block, "color-bg-sidebar"),
      ]
        .map(rgbOf)
        .map(toHex);
      for (const brand of ["color-brand-primary", "color-brand-secondary"])
        for (const surface of surfaces)
          expect(contrast(either(block, brand), surface), `${brand} ${light ? "light" : "dark"} on ${surface}`).toBeGreaterThanOrEqual(3);
      for (const surface of surfaces.slice(0, 2))
        expect(contrast(either(block, "color-brand-tertiary"), surface), `brand-tertiary ${light ? "light" : "dark"}`).toBeGreaterThanOrEqual(4.5);
    }
  });


  it("derives the mention-link shade from brand-primary with 4.5:1 on the draft and sent surfaces", () => {
    const css = readFileSync(resolve(process.cwd(), "../../plugins/core/src/ui/styles/tokens.css"), "utf8");
    const darkAt = css.indexOf("\n.dcf-palette-dark");
    const lightBlock = css.slice(0, darkAt);
    const darkBlock = css.slice(darkAt);
    const token = (block: string, name: string): string =>
      new RegExp(`\\n  --dcf-harness-${name}:\\s*([\\s\\S]*?);`).exec(block)?.[1]?.replace(/\s+/g, " ").trim() ?? "";
    const toLin = (c: number): number => {
      const v = c / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const toSrgb = (c: number): number => {
      const cl = Math.min(1, Math.max(0, c));
      return Math.round((cl <= 0.0031308 ? 12.92 * cl : 1.055 * cl ** (1 / 2.4) - 0.055) * 255);
    };
    const rgb = (value: string): [number, number, number] => {
      if (value.startsWith("#"))
        return [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16)) as [number, number, number];
      const ok = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/.exec(value)!;
      let l = parseFloat(ok[1]);
      if (ok[2] === "%") l /= 100;
      const h = (parseFloat(ok[4]) * Math.PI) / 180;
      const a = parseFloat(ok[3]) * Math.cos(h);
      const b = parseFloat(ok[3]) * Math.sin(h);
      const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
      const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
      const s_ = l - 0.0894841775 * a - 1.291485548 * b;
      return [
        toSrgb(4.0767416621 * l_ ** 3 - 3.3077115913 * m_ ** 3 + 0.2309699292 * s_ ** 3),
        toSrgb(-1.2684380046 * l_ ** 3 + 2.6097574011 * m_ ** 3 - 0.3413193965 * s_ ** 3),
        toSrgb(-0.0041960863 * l_ ** 3 - 0.7034186147 * m_ ** 3 + 1.707614701 * s_ ** 3),
      ];
    };
    const oklch = (c: [number, number, number]): [number, number, number] => {
      const [r, g, b] = c.map(toLin);
      const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
      const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
      const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
      const l_ = Math.cbrt(l), m_ = Math.cbrt(m), s_ = Math.cbrt(s);
      const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
      const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
      const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
      return [L, Math.hypot(a, bb), (Math.atan2(bb, a) * 180) / Math.PI];
    };
    const fromOklch = (L: number, C: number, h: number): [number, number, number] => {
      const hr = (h * Math.PI) / 180;
      const a = C * Math.cos(hr), b = C * Math.sin(hr);
      const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
      const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
      const s_ = L - 0.0894841775 * a - 1.291485548 * b;
      return [
        toSrgb(4.0767416621 * l_ ** 3 - 3.3077115913 * m_ ** 3 + 0.2309699292 * s_ ** 3),
        toSrgb(-1.2684380046 * l_ ** 3 + 2.6097574011 * m_ ** 3 - 0.3413193965 * s_ ** 3),
        toSrgb(-0.0041960863 * l_ ** 3 - 0.7034186147 * m_ ** 3 + 1.707614701 * s_ ** 3),
      ];
    };
    const luminanceOf = (c: [number, number, number]): number => {
      const [r, g, b] = c.map(toLin);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: [number, number, number], b: [number, number, number]): number => {
      const [low, high] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => x - y);
      return (high + 0.05) / (low + 0.05);
    };
    const shadeOf = (block: string): [number, number, number] => {
      const value = token(block, "color-brand-primary-shade");
      expect(value).toContain("var(--dcf-harness-color-brand-primary)");
      const mix = /^color-mix\(\s*in oklch,\s*var\(--dcf-harness-color-brand-primary\)\s+([\d.]+)%,?\s*(black|white)\s*\)$/.exec(value);
      expect(mix, value).not.toBeNull();
      const pct = Number(mix![1]) / 100;
      const brand = token(block, "color-brand-primary") || token(lightBlock, "color-brand-primary");
      const [L, C, h] = oklch(rgb(brand));
      if (mix![2] === "black") return fromOklch(L * pct, C * pct, h);
      return fromOklch(L * pct + (1 - pct), C * pct, h);
    };
    const compositedBubble = (block: string): [number, number, number] => {
      const active = token(block, "interactive-active");
      const mix = /^color-mix\(\s*in oklch,\s*(oklch\([^)]+\))\s+([\d.]+)%,\s*transparent\s*\)$/.exec(active);
      expect(mix, active).not.toBeNull();
      const fg = rgb(mix![1]);
      const alpha = Number(mix![2]) / 100;
      const bg = rgb(token(block, "bg"));
      return fg.map((value, index) => Math.round(value * alpha + bg[index] * (1 - alpha))) as [number, number, number];
    };
    const cases = [
      {
        name: "light",
        shade: shadeOf(lightBlock),
        surfaces: [
          token(lightBlock, "color-bg-elevated"),
          token(lightBlock, "bg-2"),
          compositedBubble(lightBlock),
        ],
      },
      {
        name: "dark",
        shade: shadeOf(darkBlock),
        surfaces: [
          token(darkBlock, "color-bg-secondary") || token(lightBlock, "color-bg-secondary"),
          token(darkBlock, "bg-2"),
          compositedBubble(darkBlock),
        ],
      },
    ];
    for (const item of cases)
      for (const surface of item.surfaces) {
        const measured = ratio(item.shade, typeof surface === "string" ? rgb(surface) : surface);
        expect(measured, `${item.name} on ${typeof surface === "string" ? surface : "bubble"}`).toBeGreaterThanOrEqual(4.5);
      }
  });

  it("leaves no old brand name in the sources", () => {
    const old =
      /--dcf-harness-(color-brand-logo-bright|color-brand-logo-foreground|color-brand-logo-text|color-context-ring|color-text-markdown-link(?!-hover)|color-text-markdown-code|sidebar-ring(?!-)|color-brand-logo(?!(-bright|-foreground|-text)))/;
    const walk = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of readdirSync(dir)) {
        if (entry === "node_modules" || entry === "dist" || entry === "lib") continue;
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) out.push(...walk(full));
        else if (/\.(ts|html|css|scss)$/.test(entry) && !full.includes("plugins/providers") && !full.includes("theme-palette.service.spec")) out.push(full);
      }
      return out;
    };
    const root = resolve(process.cwd(), "../..");
    const hits: string[] = [];
    for (const dir of ["src/ui", "src/frontend/src", "src/shared", "src/backend", "plugins"])
      for (const file of walk(join(root, dir))) {
        let text = readFileSync(file, "utf8");
        // tokens.css keeps one sanctioned alias line for plugins/providers.
        if (file.endsWith("styles/tokens.css"))
          text = text.replace(/^ {2}--dcf-harness-color-brand-logo:.*$\n?/gm, "");
        const found = old.exec(text);
        if (found) hits.push(`${file}: ${found[0]}`);
      }
    expect(hits).toEqual([]);
  });

  type Lab = [number, number, number];
  const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const oklab = (hex: string): Lab => {
    const [r, g, b] = [1, 3, 5].map((at) => linear(parseInt(hex.slice(at, at + 2), 16) / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const n = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * n,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * n,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * n,
    ];
  };
  const luminanceOfLab = ([L, a, b]: Lab): number => {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const n = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const clip = (value: number): number => Math.min(1, Math.max(0, value));
    return (
      0.2126 * clip(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * n) +
      0.7152 * clip(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * n) +
      0.0722 * clip(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * n)
    );
  };
  /** The library draws an entry of the side menu at rest with 72% of the menu text over its background, in oklab. */
  const restingContrast = (text: Lab, background: Lab): number => {
    const seen = text.map((value, at) => value * 0.72 + background[at] * 0.28) as Lab;
    const [low, high] = [luminanceOfLab(seen), luminanceOfLab(background)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };

  it.each(modes)("$name: the side menu at rest is readable", ({ page, palette }) => {
    const tokens = rule(buildPaletteStylesheet(), page);
    const text = tokens["--dcf-harness-color-menu-text"] ?? tokens["--dcf-harness-fg"];
    expect(restingContrast(oklab(text), oklab(palette.sidebar))).toBeGreaterThanOrEqual(4.5);
  });

  it("the side menu at rest is readable in the default theme, read from tokens.css", () => {
    const styles = (name: string): string =>
      readFileSync(resolve(process.cwd(), `../../plugins/core/src/ui/styles/${name}.css`), "utf8");
    expect(styles("variables")).toContain("--dcf-menu-text: var(--dcf-harness-color-menu-text, var(--dcf-harness-fg));");
    expect(styles("variables")).toContain("--dcf-menu-muted: var(--dcf-harness-color-menu-muted, var(--dcf-harness-fg-muted));");
    const css = styles("tokens");
    const dark = css.indexOf("\n.dcf-palette-dark");
    for (const block of [css.slice(0, dark), css.slice(dark)]) {
      const fg = /\n {2}--dcf-harness-fg: (#[0-9a-f]{6});/.exec(block)![1];
      const sidebar = /\n {2}--dcf-harness-color-bg-sidebar: oklch\(([\d.]+) ([\d.]+) ([\d.]+)\);/.exec(block)!;
      const [L, chroma, hue] = sidebar.slice(1).map(Number);
      const turn = (hue * Math.PI) / 180;
      expect(restingContrast(oklab(fg), [L, chroma * Math.cos(turn), chroma * Math.sin(turn)])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(modes)("$name: the side menu muted text is readable", ({ page, palette }) => {
    const tokens = rule(buildPaletteStylesheet(), page);
    expect(tokens["--dcf-harness-color-menu-muted"], "--dcf-harness-color-menu-muted").toBeTruthy();
    expect(
      contrast(tokens["--dcf-harness-color-menu-muted"], palette.sidebar),
      "menu muted"
    ).toBeGreaterThanOrEqual(4.6);
  });

  it("the side menu muted text is readable in the default theme, read from tokens.css", () => {
    const css = readFileSync(resolve(process.cwd(), "../../plugins/core/src/ui/styles/tokens.css"), "utf8");
    const dark = css.indexOf("\n.dcf-palette-dark");
    const oklchLab = (value: string): Lab => {
      const match = /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/.exec(value)!;
      const [L, C, hue] = [Number(match[1]), Number(match[2]), Number(match[3])];
      const turn = (hue * Math.PI) / 180;
      return [L, C * Math.cos(turn), C * Math.sin(turn)];
    };
    const ratio = (a: number, b: number): number => {
      const [low, high] = [a, b].sort((x, y) => x - y);
      return (high + 0.05) / (low + 0.05);
    };
    for (const block of [css.slice(0, dark), css.slice(dark)]) {
      const muted = /\n {2}--dcf-harness-fg-muted:\s*([^;]+);/.exec(block)![1].trim();
      const sidebar = /\n {2}--dcf-harness-color-bg-sidebar:\s*([^;]+);/.exec(block)![1].trim();
      expect(ratio(luminanceOfLab(oklchLab(muted)), luminanceOfLab(oklchLab(sidebar)))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("themes the Tailwind gray scale", () => {
    const tokens = rule(buildPaletteStylesheet(), modes.find(({ name }) => name === "nord light")!.page);
    for (const step of [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950])
      expect(tokens[`--color-gray-${step}`], String(step)).toBeTruthy();
  });

  it("leaves the grays of the library to the For Angular preset", () => {
    expect(THEME_PALETTES[1].id).toBe("for-angular");
    for (const { page } of modes.filter(({ name }) => name.startsWith("for-angular"))) {
      const tokens = rule(buildPaletteStylesheet(), page);
      expect(tokens["--dcf-harness-color-primary"]).toBe("#5b2ecc");
      expect(Object.keys(tokens).filter((name) => name.startsWith("--color-gray-"))).toEqual([]);
    }
  });
});
