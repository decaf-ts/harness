import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "../../../..");
const BASE_COMMIT = "11ac144";

const B18_FOLDERS = [
  "src/ui/gen-ui/components/genui-echart",
  "plugins/gen-ui/src/ui/components/fence",
  "src/ui/gen-ui/components/genui-mermaid",
  "src/ui/gen-ui/components/genui-scene3d",
  "src/ui/gen-ui/components/genui-svg",
];

/** Where a folder that moved into the plugin was at {@link BASE_COMMIT}. */
const atBase = (folder: string): string =>
  folder.replace(/^plugins\/gen-ui\/src\/ui\/components\//, "src/ui/gen-ui/components/genui-");

const BEM_RE = /(?<![\w-])[A-Za-z][\w-]*(?:__|--)[\w-]+/;
const STATE_RE = /(?<![\w-])(?:is|has)-[\w-]+/;
const PREFIX_RE = /(?<![\w-])(?:ct|pe|dsw|dsl|dcfh)-[\w-]+/;
const NATIVE_RE =
  /<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b/;
const B18_STALE_SELECTOR_RE =
  /(?:dcf-)?genui-(?:echart|fence|mermaid|scene|svg)(?:__|--)|\.genui-(?:echart|fence|mermaid|scene|svg|empty)\b/;

/**
 * Documented native leftovers: none. Every B18 template uses library controls
 * where one exists or allowed structural markup (`figure`, `figcaption`, `div`,
 * `p`, `pre`, `code`, `iframe` for the sandboxed visual surface).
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
  return B18_FOLDERS.flatMap((folder) => walk(folder));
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

describe("batch B18 standards", () => {
  it("keeps a theme.ts in every B18 component folder", () => {
    for (const folder of B18_FOLDERS) {
      expect(existsSync(path.join(ROOT, `${folder}/theme.ts`))).toBe(true);
    }
  });

  it("uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B18 component", () => {
    const components = scopedFiles().filter(
      (file) =>
        /\.(component|page)\.ts$/.test(file) && !file.endsWith(".spec.ts")
    );
    expect(components.length).toBe(5);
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

  it("has zero BEM, state, legacy-prefix hooks, inline styles or unexpected native elements in B18 files", () => {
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
    for (const folder of B18_FOLDERS) {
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
    for (const folder of B18_FOLDERS) {
      const baseFiles = git([
        "ls-tree",
        "-r",
        "--name-only",
        BASE_COMMIT,
        "--",
        atBase(folder),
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
    for (const folder of B18_FOLDERS) {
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

  it("keeps the reviewed AA colour, geometry and R7 stylesheet decisions on the B18 files", () => {
    const echart = read("src/ui/gen-ui/components/genui-echart/theme.ts");
    expect(echart).toContain("dcf-genui-echart");
    expect(echart).toContain("min-h-[180px]");
    expect(echart).toContain("text-gray-600 dark:text-gray-400");
    const echartHtml = read(
      "src/ui/gen-ui/components/genui-echart/genui-echart.component.html"
    );
    expect(echartHtml).toContain("[ngStyle]=");
    expect(echartHtml).toContain('data-slot="root"');

    const fence = read("plugins/gen-ui/src/ui/components/fence/theme.ts");
    expect(fence).toContain("dcf-genui-fence");
    expect(fence).toContain("whitespace-pre-wrap");
    expect(fence).toContain("terminalClasses.block");

    const mermaid = read("src/ui/gen-ui/components/genui-mermaid/theme.ts");
    expect(mermaid).toContain("dcf-genui-mermaid");
    expect(mermaid).toContain("flex justify-center overflow-auto");
    const mermaidScss = read(
      "src/ui/gen-ui/components/genui-mermaid/genui-mermaid.component.scss"
    );
    expect(mermaidScss).toContain(".dcf-genui-mermaid ::ng-deep svg");
    expect(mermaidScss).toContain("max-width: 100%");
    expect(mermaidScss).toContain("height: auto");
    expect(mermaidScss).not.toMatch(/\.genui-/);

    const scene = read("src/ui/gen-ui/components/genui-scene3d/theme.ts");
    expect(scene).toContain("dcf-genui-scene");
    expect(scene).toContain("h-[280px]");
    expect(scene).toContain("bg-gray-50");
    expect(scene).toContain("dark:bg-white/[0.06]");
    expect(scene).toContain('canvas: "block h-full w-full"');
    const sceneTs = read(
      "src/ui/gen-ui/components/genui-scene3d/genui-scene3d.component.ts"
    );
    expect(sceneTs).toContain(
      "renderer.domElement.className = this.theme.canvas;"
    );

    const svg = read("src/ui/gen-ui/components/genui-svg/theme.ts");
    expect(svg).toContain("dcf-genui-svg");
    expect(svg).toContain('title: "m-0 mb-2');
    expect(svg).toContain("text-gray-900");
    const svgTs = read(
      "src/ui/gen-ui/components/genui-svg/genui-svg.component.ts"
    );
    expect(svgTs).toContain('"--genui-svg-max-height": bound');
    expect(svgTs).toContain('"max-height": bound');
    const svgScss = read(
      "src/ui/gen-ui/components/genui-svg/genui-svg.component.scss"
    );
    expect(svgScss).toContain(".dcf-genui-svg ::ng-deep svg");
    expect(svgScss).toContain("max-height: var(--genui-svg-max-height, none)");
    const svgHtml = read(
      "src/ui/gen-ui/components/genui-svg/genui-svg.component.html"
    );
    expect(svgHtml).toContain('[ngStyle]="figureStyle()"');
  });

  it("keeps tests and component specs free of the removed B18 class hooks", () => {
    const self = "tests/unit/frontend/harness-ui/b18-standards.test.ts";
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
        stale: B18_STALE_SELECTOR_RE.exec(source)?.[0] ?? null,
      }).toEqual({
        file,
        stale: null,
      });
    }
  });
});
