import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { composePrompt, type PromptStudioVersionLike } from "../../src/shared/compose.js";
import { sha256Hex } from "../../src/shared/sha256.js";
import {
  extractTemplateVarSpans,
  substituteTemplate,
  substituteTemplateParts,
  templateVarNames,
} from "../../src/shared/template.js";

function versions(entries: Record<string, string>): Map<string, PromptStudioVersionLike> {
  return new Map(
    Object.entries(entries).map(([id, body]) => [id, { id, number: 1, body }])
  );
}

describe("Prompt Studio template scanner and composition", () => {
  it("[C34] keeps a variable name outside the syntax as literal text", () => {
    const values = { name: "Ada" };
    for (const literal of [
      "{{bad name}}",
      "{{}}",
      "{{1name}}",
      "{{a.b}}",
      "{{a-b}}",
      "{{" + "a".repeat(65) + "}}",
      "{{name\n}}",
      "{name}",
      "{{ name }}",
    ]) {
      expect(substituteTemplate(literal, values), literal).toBe(literal);
      expect(extractTemplateVarSpans(literal), literal).toEqual([]);
    }
    expect(substituteTemplate("Hi {{name}}, keep {{not valid}} and {single}", values)).toBe(
      "Hi Ada, keep {{not valid}} and {single}"
    );
    expect(templateVarNames("Hi {{name}} {{ name }} {{x_2}} {{name}}")).toEqual([
      "name",
      "x_2",
    ]);
    const spans = extractTemplateVarSpans("a {{one}} b {{two}}");
    expect(spans.map((span) => [span.name, span.start, span.end, span.raw])).toEqual([
      ["one", 2, 9, "{{one}}"],
      ["two", 12, 19, "{{two}}"],
    ]);
  });

  it("[C35] treats {{constructor}} as unset and inserts values as written", () => {
    expect(substituteTemplate("{{constructor}}", {})).toBe("");
    expect(substituteTemplate("{{constructor}}", { constructor: "own" })).toBe("own");
    const values = { a: "{{x}}", b: "\\{" };
    expect(substituteTemplate("[{{a}}][{{b}}]", values)).toBe("[{{x}}][\\{]");
    expect(substituteTemplate("{{a}}", { ...values, x: "X" })).toBe("{{x}}");
  });

  it("[C36] unescapes a template \\{{name}} to the literal {{name}} and keeps values untouched", () => {
    expect(substituteTemplate("\\{{name}}", { name: "Ada" })).toBe("{{name}}");
    expect(substituteTemplate("\\{{ name }}", {})).toBe("{{ name }}");
    expect(substituteTemplate("value {{a}}", { a: "\\{" })).toBe("value \\{");
    expect(substituteTemplate("value {{a}}", { a: "\\{{name}}" })).toBe("value \\{{name}}");
    expect(extractTemplateVarSpans("\\{{name}} and {{real}}").map((span) => span.name)).toEqual([
      "real",
    ]);
    expect(templateVarNames("\\{{name}}")).toEqual([]);
  });

  it("[C37] composes an unset variable to empty and lets the prompt value win over the project one", () => {
    expect(substituteTemplate("x{{missing}}y", {})).toBe("xy");
    const composed = composePrompt(
      {
        messages: [
          {
            role: "user",
            blocks: [
              {
                id: "b1",
                kind: "text",
                muted: false,
                activeId: "v1",
                variants: [{ id: "v1" }],
              },
            ],
          },
        ],
        variables: { name: "Prompt", onlyPrompt: "P" },
      },
      versions({ v1: "{{name}} / {{project}} / {{onlyPrompt}} / {{missing}}" }),
      { name: "Project", project: "J" }
    );
    expect(composed.sent).toEqual([
      { role: "system", text: "" },
      { role: "user", text: "Prompt / J / P / " },
    ]);
    expect(composed.variables).toEqual([
      { name: "name", scope: "prompt", value: "Prompt" },
      { name: "onlyPrompt", scope: "prompt", value: "P" },
      { name: "project", scope: "project", value: "J" },
    ]);
  });

  it("[N2] treats an empty prompt value as unset when the project defines the name", () => {
    const composed = composePrompt(
      {
        messages: [
          {
            role: "user",
            blocks: [
              {
                id: "b1",
                kind: "text",
                muted: false,
                activeId: "v1",
                variants: [{ id: "v1" }],
              },
            ],
          },
        ],
        variables: { city9: "", onlyPrompt: "" },
      },
      versions({ v1: "city={{city9}} p={{onlyPrompt}}" }),
      { city9: "LISBON" }
    );
    expect(composed.sent[1].text).toBe("city=LISBON p=");
    expect(composed.variables).toEqual([
      { name: "city9", scope: "project", value: "LISBON" },
      { name: "onlyPrompt", scope: "prompt", value: "" },
    ]);
  });

  it("[C38] joins the blocks of a message by one blank line and leaves out muted blocks and inactive variants", () => {
    const composed = composePrompt(
      {
        messages: [
          {
            role: "user",
            blocks: [
              {
                id: "b1",
                kind: "text",
                muted: false,
                activeId: "v1a",
                variants: [{ id: "v1a" }, { id: "v1b" }],
              },
              {
                id: "b2",
                kind: "text",
                muted: false,
                activeId: "v2",
                variants: [{ id: "v2" }],
              },
              {
                id: "b3",
                kind: "text",
                muted: true,
                activeId: "v3",
                variants: [{ id: "v3" }],
              },
            ],
          },
        ],
        variables: {},
      },
      versions({ v1a: "Active", v1b: "Inactive", v2: "Second", v3: "Muted" }),
      {}
    );
    expect(composed.sent[1].text).toBe("Active\n\nSecond");
    expect(composed.fragments.map((fragment) => fragment.blockId)).toEqual(["b1", "b2"]);
    expect(composed.hash).toBe(sha256Hex(JSON.stringify(composed.sent)));
    expect(composed.hash).toBe(
      createHash("sha256").update(JSON.stringify(composed.sent)).digest("hex")
    );
  });

  it("[C39] substitutes a value once and never expands a variable inside it", () => {
    const composed = composePrompt(
      {
        messages: [
          {
            role: "user",
            blocks: [
              { id: "b1", kind: "text", muted: false, activeId: "v1", variants: [{ id: "v1" }] },
            ],
          },
        ],
        variables: { first: "{{other}}" },
      },
      versions({ v1: "{{first}} and {{other}}" }),
      { other: "project" }
    );
    expect(composed.sent[1].text).toBe("{{other}} and project");
  });

  it("[C7] leaves a muted block out of composition, fragments and variables of the sent text", () => {
    const composed = composePrompt(
      {
        messages: [
          {
            role: "system",
            blocks: [
              {
                id: "b1",
                kind: "text",
                muted: true,
                activeId: "v1",
                variants: [{ id: "v1" }],
              },
            ],
          },
          {
            role: "user",
            blocks: [
              { id: "b2", kind: "text", muted: false, activeId: "v2", variants: [{ id: "v2" }] },
            ],
          },
        ],
        variables: {},
      },
      versions({ v1: "Muted {{hidden}}", v2: "Shown" }),
      {}
    );
    expect(composed.sent).toEqual([
      { role: "system", text: "" },
      { role: "user", text: "Shown" },
    ]);
    expect(composed.fragments).toHaveLength(1);
    expect(composed.usedVersionIds).toEqual(["v2"]);
    expect(composed.refs).not.toContain("v1");
  });

  it("freezes distinct default names for unnamed blocks and variants and keeps the template", () => {
    const composed = composePrompt(
      {
        messages: [
          {
            role: "user",
            blocks: [
              {
                id: "block-abc123xyz",
                kind: "text",
                muted: false,
                activeId: "var-one",
                variants: [{ id: "var-one" }, { id: "var-two" }],
              },
              {
                id: "block-def456uvw",
                kind: "text",
                muted: false,
                activeId: "var-three",
                variants: [{ id: "var-three" }, { id: "var-four" }],
              },
            ],
          },
        ],
        variables: {},
      },
      versions({ "var-one": "First {{x}}", "var-three": "Second" }),
      {}
    );
    expect(composed.fragments.map((fragment) => [fragment.blockName, fragment.refName])).toEqual([
      ["Block#abc123", "Variant 1"],
      ["Block#def456", "Variant 1"],
    ]);
    expect(composed.fragments[0].template).toBe("First {{x}}");
    const second = composePrompt(
      {
        messages: [
          {
            role: "user",
            blocks: [
              {
                id: "block-abc123xyz",
                name: "Named",
                kind: "text",
                muted: false,
                activeId: "var-two",
                variants: [{ id: "var-one" }, { id: "var-two" }],
              },
            ],
          },
        ],
        variables: {},
      },
      versions({ "var-two": "Second variant" }),
      {}
    );
    expect(second.fragments[0]).toMatchObject({
      blockName: "Named",
      refName: "Variant 2",
      template: "Second variant",
    });
  });

  it("composes template parts marking only the variable occurrences", () => {
    const parts = substituteTemplateParts("Rate a {{fruit}} and say a lot", { fruit: "a" });
    expect(parts.map((part) => [part.text, part.variable])).toEqual([
      ["Rate a ", undefined],
      ["a", "fruit"],
      [" and say a lot", undefined],
    ]);
    expect(parts.map((part) => part.text).join("")).toBe("Rate a a and say a lot");
  });

  it("hashes UTF-8 text like node:crypto", () => {
    for (const text of ["", "abc", "ação {{name}}", "x".repeat(1000), JSON.stringify({ a: 1 })]) {
      expect(sha256Hex(text)).toBe(createHash("sha256").update(text).digest("hex"));
    }
  });
});
