import {
  VISION_RESULT_SCHEMA,
  assertVisionResult,
  missingSchemaFields,
  normalizeVisionResult,
  strictSchema,
  visionResponseFormat,
  visionResultSchemaJson,
  type JsonSchemaNode,
} from "../../../../plugins/modlens/src/schema";
import { ModlensProviderError } from "../../../../plugins/modlens/src/errors";
import { describe, it, expect } from "vitest";

function validResult(overrides: Record<string, any> = {}): Record<string, any> {
  return {
    summary: "A login form with a green submit button.",
    ocr: {
      full_text: "Sign in\nEmail\nPassword",
      lines: [
        { text: "Sign in", language: "en" },
        { text: "Email" },
      ],
    },
    layout: {
      regions: [
        { type: "title", reading_order: 1, text: "Sign in" },
        { type: "form", reading_order: 2, text: "Email Password" },
      ],
    },
    semantics: {
      scene: "A login screen",
      intent: "Authenticate the user",
      entities: [{ name: "Email", type: "field" }],
      relations: [{ subject: "Email", predicate: "belongs to", object: "form" }],
    },
    visual: {
      dominant_colors: ["#ffffff", "#00aa55"],
      style: "flat",
      notes: ["rounded corners"],
    },
    uncertainty: [],
    ...overrides,
  };
}

describe("modlens schema validation", () => {
  it("accepts a result that satisfies every required field and nested item", () => {
    expect(missingSchemaFields(validResult())).toEqual([]);
    expect(() => assertVisionResult(validResult(), "gemini-api")).not.toThrow();
  });

  it("reports required top-level field violations by path", () => {
    const result = validResult();
    delete result.summary;
    delete result.uncertainty;

    expect(missingSchemaFields(result)).toEqual(["summary", "uncertainty"]);
  });

  it("reports wrong nested types instead of silently coercing them", () => {
    const wrongOcr = validResult({
      ocr: { full_text: 42, lines: [] },
    });
    expect(missingSchemaFields(wrongOcr)).toContain("ocr.full_text");

    const wrongLayout = validResult({
      layout: { regions: { type: "title" } },
    });
    expect(missingSchemaFields(wrongLayout)).toContain("layout.regions");

    const wrongSemantics = validResult({
      semantics: { scene: null, entities: [] },
    });
    expect(missingSchemaFields(wrongSemantics)).toContain("semantics.scene");
  });

  it("reports array item violations with their index", () => {
    const missingRegionField = validResult({
      layout: {
        regions: [
          { type: "title", reading_order: 1, text: "ok" },
          { type: "paragraph", text: "missing reading order" },
        ],
      },
    });
    expect(missingSchemaFields(missingRegionField)).toContain(
      "layout.regions[1].reading_order"
    );

    const missingEntityName = validResult({
      semantics: {
        scene: "scene",
        entities: [{ type: "person" }],
      },
    });
    expect(missingSchemaFields(missingEntityName)).toContain(
      "semantics.entities[0].name"
    );

    const wrongRegionText = validResult({
      layout: {
        regions: [{ type: "title", reading_order: 1, text: 7 }],
      },
    });
    expect(missingSchemaFields(wrongRegionText)).toContain(
      "layout.regions[0].text"
    );
  });

  it("drops null optionals during normalization but keeps required nulls invalid", () => {
    const normalized = normalizeVisionResult(
      validResult({
        ocr: {
          full_text: "text",
          lines: [{ text: "text", language: null }],
        },
        semantics: {
          scene: "scene",
          intent: null,
          entities: [{ name: "thing", type: "object", evidence: null }],
          relations: null,
        },
      })
    ) as Record<string, any>;

    expect(normalized.ocr.lines[0].language).toBeUndefined();
    expect(normalized.semantics.intent).toBeUndefined();
    expect(normalized.semantics.relations).toBeUndefined();
    expect(normalized.semantics.entities[0].evidence).toBeUndefined();
    expect(missingSchemaFields(normalized)).toEqual([]);

    const nullRequired = normalizeVisionResult(
      validResult({ summary: null })
    );
    expect(missingSchemaFields(nullRequired)).toContain("summary");

    const topLevelOptional = normalizeVisionResult(validResult({ visual: null })) as Record<
      string,
      any
    >;
    expect(topLevelOptional.visual).toBeNull();
    expect(missingSchemaFields(topLevelOptional)).toContain("visual");
  });

  it("throws a provider error naming the wrong or missing paths", () => {
    const result = validResult({ summary: 12 });
    let error: unknown;
    try {
      assertVisionResult(result, "gemini-api");
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(ModlensProviderError);
    expect((error as Error).message).toContain("gemini-api");
    expect((error as Error).message).toContain("summary");
  });

  it("strictSchema closes every object and marks every property required", () => {
    const strict = strictSchema(VISION_RESULT_SCHEMA as JsonSchemaNode);

    expect(strict.type).toBe("object");
    expect(strict.additionalProperties).toBe(false);
    expect(strict.required).toEqual(Object.keys(strict.properties ?? {}));

    const ocr = strict.properties?.ocr as JsonSchemaNode;
    expect(ocr.additionalProperties).toBe(false);
    expect(ocr.required).toEqual(["full_text", "lines"]);

    const lines = ocr.properties?.lines as JsonSchemaNode;
    expect(lines.type).toBe("array");
    const line = lines.items as JsonSchemaNode;
    expect(line.additionalProperties).toBe(false);
    expect(line.required).toEqual(["text", "language"]);
    expect(line.properties?.language?.anyOf).toEqual([
      { type: "string" },
      { type: "null" },
    ]);

    const visual = strict.properties?.visual as JsonSchemaNode;
    expect(visual.type).toBe("object");
    expect(visual.additionalProperties).toBe(false);
    expect(visual.required).toEqual(["dominant_colors", "style", "notes"]);

    const semantics = strict.properties?.semantics as JsonSchemaNode;
    const intent = semantics.properties?.intent as JsonSchemaNode;
    expect(intent.anyOf).toEqual([{ type: "string" }, { type: "null" }]);
    expect(semantics.required).toEqual(
      Object.keys(semantics.properties ?? {})
    );
  });

  it("builds the strict json_schema response format and a serializable schema json", () => {
    const format = visionResponseFormat() as Record<string, any>;
    expect(format.type).toBe("json_schema");
    expect(format.json_schema.name).toBe("vision_result");
    expect(format.json_schema.strict).toBe(true);
    expect(format.json_schema.schema.additionalProperties).toBe(false);

    const parsed = JSON.parse(visionResultSchemaJson());
    expect(parsed.required).toEqual([
      "summary",
      "ocr",
      "layout",
      "semantics",
      "visual",
      "uncertainty",
    ]);
  });
});
