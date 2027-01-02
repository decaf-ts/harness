import "reflect-metadata";
import { processGenuiSpec } from "../../../../plugins/gen-ui/src/shared/genui/guard/process";
import { validateGenuiSpec } from "../../../../plugins/gen-ui/src/shared/genui/guard/validate";
import { GENUI_LIMITS } from "../../../../plugins/gen-ui/src/shared/genui/runtime/limits";
import {
  COMPONENT_SCHEMAS,
  GENUI_NATIVE_TYPES,
  GENUI_SPEC_SCHEMA,
  getComponentSchema,
} from "../../../../plugins/gen-ui/src/shared/genui/runtime/schema";
import {
  evaluateComputed,
  resolveComputedSpec,
} from "../../../../plugins/gen-ui/src/shared/genui/computed";
import type { GenuiSpec } from "../../../../plugins/gen-ui/src/shared/genui/spec";
import {
  RenderUiTool,
  ValidateGenuiTool,
} from "../../../../plugins/gen-ui/src/backend/tools/genui.tools";
import { describe, expect, it } from "vitest";

type Node = Record<string, any>;

const HTML = "<p>x</p>";

const visualSpec = (html: unknown = HTML, extra: Node = {}) => ({
  items: [{ type: "visual", html, title: "T", ...extra }],
});

describe("gen-ui visual kind: schema and spec accept", () => {
  it("accepts a valid visual node and keeps it in the repaired spec", () => {
    const raw = {
      items: [
        { type: "visual", html: HTML, title: "T" },
        { type: "text", content: "sibling" },
      ],
    };

    const validation = validateGenuiSpec(raw);
    expect(validation.ok).toBe(true);
    expect(validation.errors).toEqual([]);

    const processed = processGenuiSpec(raw);
    expect(processed.errors).toEqual([]);
    expect(processed.spec?.items).toHaveLength(2);

    const visual = processed.spec!.items[0] as Node;
    expect(visual).toEqual({ type: "visual", html: HTML, title: "T" });
  });

  it("accepts a visual without the optional title", () => {
    const processed = processGenuiSpec({ items: [{ type: "visual", html: HTML }] });
    expect(processed.errors).toEqual([]);
    expect(processed.spec!.items[0]).toEqual({ type: "visual", html: HTML });
  });
});

describe("gen-ui visual kind: reject and repair-drop", () => {
  const cases: Array<[string, unknown]> = [
    ["missing", undefined],
    ["undefined", undefined],
    ["non-string", 42],
    ["empty", ""],
    ["whitespace-only", "   \n\t "],
  ];

  it.each(cases)("rejects %s html at items[0].html and drops the node", (_label, html) => {
    const node = html === undefined ? { type: "visual" } : { type: "visual", html };
    const raw = {
      items: [node, { type: "text", content: "sibling" }],
    };

    const validation = validateGenuiSpec(raw);
    expect(validation.ok).toBe(false);
    expect(
      validation.errors.some((error) => error.includes("items[0].html"))
    ).toBe(true);

    const processed = processGenuiSpec(raw);
    expect(processed.spec?.items).toHaveLength(1);
    expect((processed.spec!.items[0] as Node).type).toBe("text");
    expect(
      processed.errors.some((error) => error.includes("items[0].html"))
    ).toBe(true);
    expect(processed.errors.some((error) => error.startsWith("repair dropped"))).toBe(true);
  });
});

describe("gen-ui visual kind: size limit", () => {
  it("rejects html one character over maxCode and drops the node", () => {
    const oversize = "x".repeat(GENUI_LIMITS.maxCode + 1);
    const raw = { items: [{ type: "visual", html: oversize }] };

    const validation = validateGenuiSpec(raw);
    expect(validation.ok).toBe(false);
    expect(
      validation.errors.some((error) =>
        new RegExp(
          `items\\[0\\]\\.html length ${GENUI_LIMITS.maxCode + 1} exceeds code limit ${GENUI_LIMITS.maxCode}; simplify the visual`
        ).test(error)
      )
    ).toBe(true);

    const processed = processGenuiSpec(raw);
    expect(processed.spec?.items).toHaveLength(0);
  });

  it("accepts html exactly at maxCode and keeps it verbatim (no truncation)", () => {
    const exact = "y".repeat(GENUI_LIMITS.maxCode);
    const raw = { items: [{ type: "visual", html: exact }] };

    expect(validateGenuiSpec(raw).ok).toBe(true);

    const processed = processGenuiSpec(raw);
    expect(processed.errors).toEqual([]);
    const visual = processed.spec!.items[0] as Node;
    expect(visual.html).toBe(exact);
    expect(visual.html).toHaveLength(GENUI_LIMITS.maxCode);
  });
});

describe("gen-ui visual kind: guard repair of optional fields", () => {
  it("truncates an over-long title instead of throwing or dropping the node", () => {
    const longTitle = "T".repeat(GENUI_LIMITS.maxString + 25);
    const processed = processGenuiSpec({
      items: [{ type: "visual", html: HTML, title: longTitle }],
    });

    expect(processed.errors).toEqual([]);
    const visual = processed.spec!.items[0] as Node;
    expect(visual.type).toBe("visual");
    expect(visual.html).toBe(HTML);
    expect(visual.title).toHaveLength(GENUI_LIMITS.maxString);
  });

  it("warns about unknown visual fields without crashing or dropping the node", () => {
    const processed = processGenuiSpec({
      items: [{ type: "visual", html: HTML, bogus: "leak" }],
    });

    expect(processed.errors).toEqual([]);
    expect(
      processed.warnings.some(
        (warning) => warning.kind === "unknown-field" && warning.path === "items[0].bogus"
      )
    ).toBe(true);

    const visual = processed.spec!.items[0] as Node;
    expect(visual.type).toBe("visual");
    expect(visual.html).toBe(HTML);
    expect(visual).not.toHaveProperty("bogus");
  });

  it("interpolates {{computed}} references into the visual title", () => {
    const spec: GenuiSpec = {
      computed: [{ id: "total", expr: "qty * 2" }],
      items: [
        { type: "input", id: "qty", value: "3" },
        { type: "visual", html: HTML, title: "Chart {{total}}" },
      ],
    };

    const resolved = resolveComputedSpec(spec, evaluateComputed(spec, {}));
    const visual = resolved.items[1] as Node;
    expect(visual.type).toBe("visual");
    expect(visual.title).toBe("Chart 6");
    expect(visual.html).toBe(HTML);
  });
});

describe("gen-ui visual kind: render_ui contract", () => {
  it("renders a valid visual through render_ui", async () => {
    const output = await new RenderUiTool().execute({ spec: visualSpec() });

    expect(output.content).toContain("[genui-render]");
    expect(output.content).toContain("status=rendered");
    expect(output.isError).toBeUndefined();

    const meta = output.meta?.presentationMeta as { items: Node[] };
    expect(meta.items[0]).toMatchObject({ type: "visual", html: HTML, title: "T" });
  });

  it.each([
    ["empty", ""],
    ["oversized", "z".repeat(GENUI_LIMITS.maxCode + 1)],
  ])("returns status=invalid with diagnostics for %s html without throwing", async (_label, html) => {
    const output = await new RenderUiTool().execute({ spec: visualSpec(html) });

    expect(output.content).toContain("status=invalid");
    expect(output.content).toContain("diagnostic=");
    expect(output.isError).toBe(false);
  });
});

describe("gen-ui visual kind: validate_decaf_ui contract", () => {
  it("emits a valid visual fence and echoes validated_json", async () => {
    const output = await new ValidateGenuiTool().execute({
      spec: JSON.stringify(visualSpec()),
    });

    expect(output.content).toContain("[genui-validation]");
    expect(output.content).toContain("status=valid");
    expect(output.content).toContain("next=emit_fence");
    expect(output.content).toContain("validated_json:");
    expect(output.content).toContain(HTML);
  });

  it("rejects an oversized visual and asks the model to revalidate", async () => {
    const output = await new ValidateGenuiTool().execute({
      spec: JSON.stringify(visualSpec("z".repeat(GENUI_LIMITS.maxCode + 1))),
    });

    expect(output.content).toContain("status=invalid");
    expect(output.content).toContain("next=fix_and_revalidate");
    expect(output.content).toMatch(/diagnostic=.*exceeds code limit/);
  });
});

describe("gen-ui visual kind: registration scope", () => {
  it("registers visual only as a node type in the gen-ui component schema", () => {
    const definition = getComponentSchema("visual");
    expect(definition).toBeDefined();
    expect(definition).toBe(COMPONENT_SCHEMAS.visual);
    expect(definition!.required).toContain("html");
    expect(definition!.fields.html).toBe("string");
    expect(definition!.fields.title).toBe("string");
    expect(GENUI_NATIVE_TYPES.has("visual")).toBe(true);
  });

  it("keeps the native type set derived from the component registry", () => {
    expect(new Set(Object.keys(COMPONENT_SCHEMAS))).toEqual(new Set(GENUI_NATIVE_TYPES));
  });

  it("does not leak a spec-level visual registration", () => {
    expect("visual" in GENUI_SPEC_SCHEMA.fields).toBe(false);

    const processed = processGenuiSpec({
      visual: { html: HTML },
      items: [{ type: "text", content: "sibling" }],
    });
    expect(
      processed.warnings.some(
        (warning) => warning.kind === "unknown-field" && warning.path === "spec.visual"
      )
    ).toBe(true);
  });
});
