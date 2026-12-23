import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "../../../..");
const BASE_COMMIT = "11ac144";

const B17_FOLDERS = [
  "src/ui/gen-ui/components/genui-action-provenance",
  "src/ui/gen-ui/components/genui-block",
  "src/ui/gen-ui/components/genui-diagram",
  "src/ui/gen-ui/components/genui-panel-dock",
  "src/ui/gen-ui/components/genui-plot",
  "src/ui/gen-ui/components/genui-visual",
];

const BEM_RE = /(?<![\w-])[A-Za-z][\w-]*(?:__|--)[\w-]+/;
const STATE_RE = /(?<![\w-])(?:is|has)-[\w-]+/;
const PREFIX_RE = /(?<![\w-])(?:ct|pe|dsw|dsl|dcfh)-[\w-]+/;
const NATIVE_RE =
  /<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b/;
const B17_STALE_SELECTOR_RE =
  /(?:dcf-)?genui-(?:provenance|block|diagram|panel|plot|legend|visual)(?:__|--)|\.genui-(?:provenance|block|diagram|panel|plot|legend|visual|empty)\b/;

/**
 * Documented native leftovers: none. Every B17 template uses library controls
 * where one exists or allowed structural markup (`section`, `header`, `aside`,
 * `details`, `summary`, `pre`, `code`, `figure`, `figcaption`, `svg` shapes).
 */
const ALLOWED_NATIVE_LINES: Record<string, RegExp[]> = {};

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });
}

function walk(rel: string, out: string[] = []): string[] {
  const full = path.join(ROOT, rel);
  if (!existsSync(full)) return out;
  for (const name of readdirSync(full)) {
    const childRel = `${rel}/${name}`;
    const stat = statSync(path.join(ROOT, childRel));
    if (stat.isDirectory()) walk(childRel, out);
    else out.push(childRel);
  }
  return out;
}

function scopedFiles(): string[] {
  return B17_FOLDERS.flatMap((folder) => walk(folder));
}

function codeFiles(): string[] {
  return scopedFiles().filter(
    (file) => /\.(ts|html|scss)$/.test(file) && !file.endsWith(".spec.ts")
  );
}

function nativeLines(file: string, source: string): string[] {
  const allowed = ALLOWED_NATIVE_LINES[file] ?? [];
  return source
    .split("\n")
    .filter((line) => NATIVE_RE.test(line))
    .filter((line) => !allowed.some((pattern) => pattern.test(line)));
}

/** Returns the utility tokens of a class string that define a colour (excluding transparent/none). */
function colourTokens(classes: string): string[] {
  return classes
    .split(/\s+/)
    .filter(Boolean)
    .filter((token) =>
      /^(-)?(bg|text|fill|stroke|border|outline|ring|divide|placeholder|caret|from|via|to)-/.test(
        token
      )
    )
    .filter((token) => !/(transparent|current|inherit|none)\b/.test(token))
    .filter((token) => !/^text-\[(0\.|\d+px)/.test(token))
    .filter((token) => !token.startsWith("text-[length:"))
    .filter(
      (token) =>
        !/^(text-xs|text-sm|text-base|text-lg|text-end|text-start|text-left|text-center|text-right)$/.test(
          token
        )
    )
    .filter((token) => !/^(border|outline|ring|divide)-\d/.test(token));
}

describe("batch B17 standards", () => {
  it("keeps a theme.ts in every B17 component folder", () => {
    for (const folder of B17_FOLDERS) {
      expect(existsSync(path.join(ROOT, `${folder}/theme.ts`))).toBe(true);
    }
  });

  it("uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B17 component", () => {
    const components = scopedFiles().filter(
      (file) =>
        /\.(component|page)\.ts$/.test(file) && !file.endsWith(".spec.ts")
    );
    expect(components.length).toBe(6);
    for (const file of components) {
      const source = read(file);
      expect(source).toContain("@Dynamic()");
      expect(source).toMatch(/selector:\s*['"]ngx-decaf-/);
      expect(source).toMatch(/templateUrl:\s*['"]/);
      expect(source).toMatch(/styleUrl:\s*['"]/);
      expect(source).not.toMatch(/\btemplate\s*:/);
      expect(source).not.toMatch(/\bstyles\s*:/);
      expect(source).toMatch(/readonly theme:/);
      expect(source).not.toContain("protected readonly theme");
      const templateUrl = /templateUrl:\s*['"]([^'"]+)['"]/.exec(source)?.[1];
      const styleUrl = /styleUrl:\s*['"]([^'"]+)['"]/.exec(source)?.[1];
      expect(templateUrl).toBeTruthy();
      expect(styleUrl).toBeTruthy();
      expect(
        existsSync(path.join(ROOT, path.dirname(file), templateUrl!))
      ).toBe(true);
      expect(existsSync(path.join(ROOT, path.dirname(file), styleUrl!))).toBe(
        true
      );
    }
  });

  it("has zero BEM, state, legacy-prefix hooks, inline styles or unexpected native elements in B17 files", () => {
    for (const file of codeFiles()) {
      const source = read(file);
      expect({ file, bem: BEM_RE.test(source) }).toEqual({ file, bem: false });
      expect({ file, state: STATE_RE.test(source) }).toEqual({
        file,
        state: false,
      });
      expect({ file, prefix: PREFIX_RE.test(source) }).toEqual({
        file,
        prefix: false,
      });
      if (file.endsWith(".html")) {
        expect(source).not.toMatch(/(^|[^A-Za-z0-9_-])style\s*=/);
        expect(source).not.toContain("[style.");
        expect({ file, native: nativeLines(file, source) }).toEqual({
          file,
          native: [],
        });
      }
      if (file.endsWith("theme.ts")) {
        expect({
          file,
          literal: /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\boklch\(/.test(source),
        }).toEqual({
          file,
          literal: false,
        });
        expect({
          file,
          darkMedia: /prefers-color-scheme/.test(source),
        }).toEqual({
          file,
          darkMedia: false,
        });
        expect({ file, textOpacity: /\bopacity-\d/.test(source) }).toEqual({
          file,
          textOpacity: false,
        });
      }
    }
  });

  it("pairs every colour utility with a dark counterpart and keeps the root hooks non-BEM", () => {
    for (const folder of B17_FOLDERS) {
      const theme = read(`${folder}/theme.ts`)
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      const strings = [...theme.matchAll(/['"]([^'"]+)['"]/g)]
        .map((match) => match[1])
        .filter((value) => /\s/.test(value) || /^dcf-/.test(value));
      expect(strings.length).toBeGreaterThan(0);
      const root = strings.find((value) => value.includes("dcf-genui-"));
      expect(root).toBeDefined();
      expect(root!.split(/\s+/)[0]).toMatch(/^dcf-genui-[a-z0-9-]+$/);
      expect(root!.split(/\s+/)[0]).not.toMatch(/__|--/);
      for (const value of strings) {
        for (const token of colourTokens(value)) {
          const property = token.replace(/^-/, "").split("-")[0];
          const darkPair = new RegExp(`dark:${property}-(?:s-)?[a-z]`);
          expect({
            folder,
            token,
            value,
            paired: darkPair.test(value),
          }).toEqual({
            folder,
            token,
            value,
            paired: true,
          });
        }
      }
    }
  });

  it("keeps every base 11ac144 data-testid hook (count never decreases per folder)", () => {
    for (const folder of B17_FOLDERS) {
      const baseFiles = git([
        "ls-tree",
        "-r",
        "--name-only",
        BASE_COMMIT,
        "--",
        folder,
      ])
        .split("\n")
        .filter(
          (file) =>
            file && /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts")
        );
      const baseCount = baseFiles.reduce((total, file) => {
        return (
          total +
          (git(["show", `${BASE_COMMIT}:${file}`]).match(/data-testid/g)
            ?.length ?? 0)
        );
      }, 0);
      const currentFiles = walk(folder).filter(
        (file) => /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts")
      );
      const currentCount = currentFiles.reduce((total, file) => {
        return total + (read(file).match(/data-testid/g)?.length ?? 0);
      }, 0);
      expect(currentCount).toBeGreaterThanOrEqual(baseCount);
    }
  });

  it("derives no fixed control ids and exposes structure through data-slot hooks", () => {
    for (const folder of B17_FOLDERS) {
      for (const file of walk(folder).filter((candidate) =>
        candidate.endsWith(".html")
      )) {
        const source = read(file);
        expect({ file, hasSlot: source.includes("data-slot=") }).toEqual({
          file,
          hasSlot: true,
        });
        expect(source).not.toMatch(/\bid="(?:dcf-|genui-)/);
        expect(source).not.toMatch(/\bfor="(?:dcf-|genui-)/);
        for (const tag of source.match(/<[a-zA-Z][^>]*>/g) ?? []) {
          const live = tag.match(/\baria-live\s*=/g) ?? [];
          expect({ file, tag, duplicateLive: live.length > 1 }).toEqual({
            file,
            tag,
            duplicateLive: false,
          });
        }
      }
    }
  });

  it("keeps the reviewed AA colour, focus and contrast decisions on the B17 themes", () => {
    const action = read(
      "src/ui/gen-ui/components/genui-action-provenance/theme.ts"
    );
    expect(action).toContain("dcf-genui-action-provenance");
    expect(action).toContain("text-gray-600 dark:text-gray-400");
    expect(action).toContain("dark:bg-white/[0.06]");
    expect(action).toContain("truncate");
    const actionHtml = read(
      "src/ui/gen-ui/components/genui-action-provenance/genui-action-provenance.component.html"
    );
    expect(actionHtml).toContain('aria-live="polite"');
    expect(actionHtml).toContain('role="status"');

    const block = read("src/ui/gen-ui/components/genui-block/theme.ts");
    expect(block).toContain("dcf-genui-block");
    expect(block).toContain("border-s-secondary-light-500/45");
    expect(block).toContain("dark:border-s-secondary-light-400/45");
    expect(block).toContain("text-gray-900");
    expect(block).toContain("dark:text-white");
    const blockHtml = read(
      "src/ui/gen-ui/components/genui-block/genui-block.component.html"
    );
    expect(blockHtml).toContain(
      "[ngStyle]=\"{ gap: (spec().gap ?? 16) + 'px' }\""
    );

    const diagram = read("src/ui/gen-ui/components/genui-diagram/theme.ts");
    expect(diagram).toContain("dcf-genui-diagram");
    expect(diagram).toContain('labelFocal: "fill-white');
    expect(diagram).toContain("dark:fill-gray-950");
    expect(diagram).toContain("stroke-warning-700");
    expect(diagram).toContain("dark:stroke-warning-400");
    const diagramHtml = read(
      "src/ui/gen-ui/components/genui-diagram/genui-diagram.component.html"
    );
    const edgeLabelTag =
      diagramHtml.match(/<text[^>]*data-slot="edge-label"[^>]*>/)?.[0] ?? "";
    expect(edgeLabelTag).toContain('text-anchor="middle"');
    const diagramScss = read(
      "src/ui/gen-ui/components/genui-diagram/genui-diagram.component.scss"
    );
    expect(diagramScss).toContain("@include genui-palette.dark-palette;");
    expect(diagramScss).not.toMatch(/\.genui-/);
    expect(diagramScss).not.toMatch(/\[data-type/);

    const panel = read("src/ui/gen-ui/components/genui-panel-dock/theme.ts");
    expect(panel).toContain("dcf-genui-panel");
    expect(panel).toContain("rounded-[14px]");
    expect(panel).toContain("border-gray-200");
    expect(panel).toContain("dark:border-gray-700");
    const panelHtml = read(
      "src/ui/gen-ui/components/genui-panel-dock/genui-panel-dock.component.html"
    );
    expect(panelHtml).toContain('[ariaLabel]="closeLabel"');
    expect(panelHtml).toContain('aria-hidden="true"');

    const plot = read("src/ui/gen-ui/components/genui-plot/theme.ts");
    expect(plot).toContain("dcf-genui-plot");
    expect(plot).toContain("h-[220px]");
    expect(plot).toContain("text-gray-600 dark:text-gray-400");
    const plotScss = read(
      "src/ui/gen-ui/components/genui-plot/genui-plot.component.scss"
    );
    expect(plotScss).toContain(":host-context(.dcf-palette-dark)");
    expect(plotScss).toContain("--genui-plot-chart-4: color-mix");
    expect(plotScss.indexOf("--genui-plot-chart-4")).toBeLessThan(
      plotScss.indexOf(":host {")
    );
    const plotHtml = read(
      "src/ui/gen-ui/components/genui-plot/genui-plot.component.html"
    );
    expect(plotHtml).toContain("[ngStyle]=");

    const visual = read("src/ui/gen-ui/components/genui-visual/theme.ts");
    expect(visual).toContain("dcf-genui-visual");
    expect(visual).toContain("min-h-[120px]");
    expect(visual).toContain("text-gray-900");
    expect(visual).toContain("dark:text-white");
    const visualHtml = read(
      "src/ui/gen-ui/components/genui-visual/genui-visual.component.html"
    );
    expect(visualHtml).toContain('data-slot="invalid"');
    expect(visualHtml).toContain('[class]="theme.error"');
    expect(visualHtml).toContain("[ngStyle]=");
  });

  it("reads the real stylesheet paths in the B17 specs", () => {
    for (const [spec, scss] of [
      [
        "src/ui/gen-ui/components/genui-diagram/genui-diagram.component.spec.ts",
        "src/ui/gen-ui/components/genui-diagram/genui-diagram.component.scss",
      ],
      [
        "src/ui/gen-ui/components/genui-plot/genui-plot.component.spec.ts",
        "src/ui/gen-ui/components/genui-plot/genui-plot.component.scss",
      ],
    ]) {
      const source = read(spec);
      expect(source).toContain(scss);
      expect(source).not.toMatch(/['"]src\/gen-ui\//);
      expect(existsSync(path.join(ROOT, scss))).toBe(true);
    }
  });

  it("keeps tests and component specs free of the removed B17 class hooks", () => {
    const self = "tests/unit/frontend/harness-ui/b17-standards.test.ts";
    const files = [
      ...walk("tests/e2e").filter((file) => file.endsWith(".ts")),
      ...walk("tests/parity").filter((file) => file.endsWith(".ts")),
      ...walk("tests/unit").filter(
        (file) => file.endsWith(".ts") && file !== self
      ),
      ...walk("src/ui").filter((file) => file.endsWith(".spec.ts")),
    ];
    for (const file of files) {
      const source = read(file);
      expect({
        file,
        stale: B17_STALE_SELECTOR_RE.exec(source)?.[0] ?? null,
      }).toEqual({
        file,
        stale: null,
      });
    }
  });
});
