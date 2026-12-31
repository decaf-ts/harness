import "reflect-metadata";
import {
  checkAnswer,
  readForm,
  type AnswerForm,
} from "../../../../src/backend/core/workflow/answerForm";
import { WorkflowRunError } from "../../../../src/backend/core/workflow/errors";
import { describe, expect, it } from "vitest";

function formOf(text: string): AnswerForm {
  return readForm(text);
}

describe("answer form", () => {
  describe("readForm", () => {
    it("reads each held word", () => {
      const form = formOf(
        JSON.stringify({
          type: "object",
          description: "the shape",
          required: ["size", "confidence"],
          properties: {
            size: { type: "string", enum: ["S", "M", "L"], description: "ticket size" },
            confidence: { type: "number", minimum: 0, maximum: 1 },
            count: { type: "integer" },
            ok: { type: "boolean" },
            tags: { type: "array", items: { type: "string" } },
            nested: {
              type: "object",
              properties: { flag: { type: "boolean" } },
            },
          },
        })
      );
      expect(form.type).toBe("object");
      expect(form.description).toBe("the shape");
      expect(form.required).toEqual(["size", "confidence"]);
      expect(form.properties?.size).toEqual({
        type: "string",
        enum: ["S", "M", "L"],
        description: "ticket size",
      });
      expect(form.properties?.confidence).toEqual({
        type: "number",
        minimum: 0,
        maximum: 1,
      });
      expect(form.properties?.count.type).toBe("integer");
      expect(form.properties?.ok.type).toBe("boolean");
      expect(form.properties?.tags).toEqual({
        type: "array",
        items: { type: "string" },
      });
      expect(form.properties?.nested.properties?.flag.type).toBe("boolean");
    });

    it("refuses a word that is not held by its name", () => {
      const attempts = [
        '{"type":"object","properties":{"a":{"type":"null"}}}',
        '{"type":"object","pattern":"x"}',
        '{"type":"object","properties":{"a":{"type":"string","pattern":"x"}}}',
        '{"type":"object","properties":{"a":{"type":"string","minLength":2}}}',
        '{"type":"string"}',
        '{"type":"array"}',
        '{"type":"object","additionalProperties":false}',
      ];
      for (const text of attempts) {
        expect(() => readForm(text), text).toThrow(WorkflowRunError);
      }
      expect(() =>
        readForm('{"type":"object","properties":{"a":{"type":"null"}}}')
      ).toThrow(/null/);
      expect(() => readForm('{"type":"object","pattern":"x"}')).toThrow(/pattern/);
    });

    it("refuses a field name that is not allowed", () => {
      for (const name of [
        "constructor",
        "prototype",
        "__proto__",
        "1abc",
        "with-dash",
        "a".repeat(42),
      ]) {
        const text = JSON.stringify({
          type: "object",
          properties: { [name]: { type: "string" } },
        });
        expect(() => readForm(text), name).toThrow(WorkflowRunError);
      }
    });

    it("refuses more than 5 levels and more than 100 fields", () => {
      const nested = (levels: number): unknown =>
        levels <= 1
          ? { type: "string" }
          : {
              type: "object",
              properties: { child: nested(levels - 1) },
            };
      expect(() =>
        readForm(JSON.stringify(nested(5)))
      ).not.toThrow();
      expect(() =>
        readForm(JSON.stringify(nested(6)))
      ).toThrow(/5 levels/);

      const many: Record<string, unknown> = {};
      for (let index = 0; index < 101; index += 1) {
        many[`field${index}`] = { type: "string" };
      }
      expect(() =>
        readForm(JSON.stringify({ type: "object", properties: many }))
      ).toThrow(/100 fields/);
    });

    it("refuses text longer than 8,000 characters and text that is not JSON", () => {
      expect(() => readForm(`{"type":"object"}${" ".repeat(8000)}`)).toThrow(
        /8000/
      );
      expect(() => readForm("not json")).toThrow(WorkflowRunError);
      expect(() => readForm("   ")).toThrow(WorkflowRunError);
    });

    it("refuses a required field the form does not name", () => {
      expect(() =>
        readForm('{"type":"object","required":["ghost"],"properties":{"a":{"type":"string"}}}')
      ).toThrow(/ghost/);
    });

    it("with no required, every field is required", () => {
      const form = formOf(
        '{"type":"object","properties":{"size":{"type":"string"},"confidence":{"type":"number"}}}'
      );
      const missing = checkAnswer(form, '{"size":"S"}');
      expect("why" in missing && missing.why).toContain("confidence");
      expect(checkAnswer(form, '{"size":"S","confidence":0.5}')).toEqual({
        value: { size: "S", confidence: 0.5 },
      });
    });
  });

  describe("checkAnswer", () => {
    const form = formOf(
      JSON.stringify({
        type: "object",
        required: ["type", "size", "confidence"],
        properties: {
          type: { type: "string", enum: ["bug", "feature", "chore"] },
          size: { type: "string", enum: ["S", "M", "L"] },
          confidence: { type: "number", minimum: 0, maximum: 1 },
          tags: { type: "array", items: { type: "string" } },
          ok: { type: "boolean" },
          count: { type: "integer" },
          nested: {
            type: "object",
            properties: { flag: { type: "boolean" } },
          },
        },
      })
    );

    it("accepts the whole JSON and leaves out fields the form does not name", () => {
      const outcome = checkAnswer(
        form,
        '{"type":"bug","size":"M","confidence":0.8,"extra":1,"nested":{"flag":true,"more":2}}'
      );
      expect(outcome).toEqual({
        value: {
          type: "bug",
          size: "M",
          confidence: 0.8,
          nested: { flag: true },
        },
      });
    });

    it("reads JSON inside a text and between backticks", () => {
      expect(
        checkAnswer(
          form,
          'Here is the answer:\n{"type":"bug","size":"S","confidence":0.9}\nThanks'
        )
      ).toEqual({
        value: { type: "bug", size: "S", confidence: 0.9 },
      });
      expect(
        checkAnswer(
          form,
          '```json\n{"type":"chore","size":"L","confidence":0.5}\n```'
        )
      ).toEqual({
        value: { type: "chore", size: "L", confidence: 0.5 },
      });
    });

    it("reports what is wrong for each word", () => {
      const bad: Array<[string, string]> = [
        ["no json here", "$: expected JSON"],
        ["[]", "$: expected object"],
        ['{"type":"nope","size":"S","confidence":0.5}', "type: expected one of"],
        ['{"type":"bug","size":"XL","confidence":0.5}', "size: expected one of"],
        ['{"type":"bug","size":"S","confidence":"high"}', "confidence: expected number"],
        ['{"type":"bug","size":"S","confidence":2}', "confidence: expected at most 1"],
        ['{"type":"bug","size":"S","confidence":0.5,"tags":["a",2]}', "tags[1]: expected string"],
        ['{"type":"bug","size":"S","confidence":0.5,"ok":"yes"}', "ok: expected boolean"],
        ['{"type":"bug","size":"S","confidence":0.5,"count":1.5}', "count: expected integer"],
        ['{"type":"bug","size":"S","confidence":0.5,"nested":{"flag":1}}', "nested.flag: expected boolean"],
        ['{"type":"bug","size":"S"}', "confidence: is required"],
      ];
      for (const [answer, expected] of bad) {
        const outcome = checkAnswer(form, answer);
        expect("why" in outcome, answer).toBe(true);
        if ("why" in outcome) {
          expect(outcome.why, answer).toContain(expected);
        }
      }
    });
  });
});
