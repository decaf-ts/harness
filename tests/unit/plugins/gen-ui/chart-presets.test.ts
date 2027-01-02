/**
 * What the model is offered for `echart`, and the ECharts engine staying out of the harness.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { GENUI_FENCE_TEXT } from "../../../../plugins/gen-ui/src/backend/prompts";
import { validateCanonicalGenuiSpec } from "../../../../plugins/gen-ui/src/shared/genui/guard/validate";
import { chartView } from "../../../../plugins/gen-ui/src/ui/helpers/chart-view";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../../..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");

const OFFERED = ["bar", "line", "area", "bigline", "pie", "radar", "gauge"];
const GONE = ["scatter", "funnel", "sankey", "graph", "heatmap", "treemap", "wordCloud"];
const DATA = [{ label: "a", value: 1 }];

describe("echart presets offered to the model", () => {
  it("GU31: the prompt and the skill name the offered presets only and send flows to diagram or mermaid", () => {
    const skill = read("plugins/gen-ui/skills/genui/SKILL.md");
    const line = skill.split("\n").find((l) => l.startsWith("- echart:")) ?? "";
    const prompt = GENUI_FENCE_TEXT.split("\n").find((l) => l.includes("echart")) ?? "";

    for (const text of [line, prompt]) {
      for (const preset of OFFERED) expect(text).toContain(preset);
      expect(text).toMatch(/diagram.*mermaid/);
    }
    for (const preset of GONE) {
      expect(line).not.toContain(`\`${preset}\``);
      expect(prompt).not.toMatch(new RegExp(`\\b${preset}\\b`));
    }
  });

  it("GU31: the diagnostics accept the offered presets and refuse the others and a raw option", () => {
    const check = (node: object) => validateCanonicalGenuiSpec({ items: [{ type: "echart", ...node }] });

    for (const preset of OFFERED) expect(check({ preset, data: DATA }).errors).toEqual([]);
    for (const preset of GONE) {
      const errors = check({ preset, data: DATA }).errors.join("\n");
      expect(errors).toContain(`must be one of ${OFFERED.join(", ")}`);
    }
    expect(check({ option: {} }).errors.join("\n")).toContain("no longer drawn");
  });
});

/** A quoted specifier, a subpath or an engine file of the package; the node type `echart` is not one. */
const NAMES_ENGINE = /["'`]echarts["'`/]|echarts(\.min)?\.js|echarts-wordcloud|^\s*echarts\s*:/m;

function sources(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    if (["node_modules", "dist", "lib", ".angular"].includes(entry.name)) return [];
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sources(file);
    return /\.(ts|mjs|cjs|js|json|html|scss|css|md)$/.test(entry.name) && !entry.isSymbolicLink() ? [file] : [];
  });
}

describe("the ECharts engine", () => {
  it("GU32: no source, plugin manifest or copied asset names it", () => {
    const files = [...sources("src"), ...sources("plugins")];
    expect(files).toContain("plugins/gen-ui/src/shared/engines.ts");
    expect(files.filter((file) => NAMES_ENGINE.test(read(file)))).toEqual([]);
  });

  it("GU32: the root keeps only the development line, while the library bundle still imports it", () => {
    const manifest = JSON.parse(read("package.json"));
    for (const section of ["dependencies", "peerDependencies", "optionalDependencies"]) {
      expect(Object.keys(manifest[section] ?? {}).filter((name) => name.startsWith("echarts"))).toEqual([]);
    }
    expect(Object.keys(manifest.devDependencies).filter((name) => name.startsWith("echarts"))).toEqual(["echarts"]);

    const bundle = read("node_modules/@decaf-ts/for-angular/fesm2022/decaf-ts-for-angular-charts.mjs");
    expect(bundle).toMatch(/import\('echarts'\)/);
  });
});

describe("echart datum without a label", () => {
  const data = [{ value: 1 }] as never;

  it.each(["bar", "line", "pie", "sankey"])("shows an empty label in a %s", (preset) => {
    for (const node of [{ preset, data }, { preset, series: [{ label: "s", data }] }]) {
      const view = chartView(node, Number);
      expect(view.kind === "chart" || view.kind === "table").toBe(true);
      expect(JSON.stringify(view)).not.toContain("undefined");
      expect("rows" in view && view.rows).toHaveLength(1);
      expect(JSON.stringify("rows" in view && view.rows)).toContain('""');
    }
  });
});
