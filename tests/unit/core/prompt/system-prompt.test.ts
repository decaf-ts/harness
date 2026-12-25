import "reflect-metadata";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import {
  HARNESS_IDENTITY_SECTION,
  SYSTEM_PROMPT_ASSEMBLE_EVENT,
  SYSTEM_PROMPT_CHANGE_EVENT,
  SystemPromptService,
  TOOL_ORDER_REST,
} from "../../../../src/backend/core/prompt/SystemPromptService";
import { HarnessError } from "../../../../src/shared/errors";
import { captureRejection, nextTick } from "../helpers";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("SystemPromptService", () => {
  let bus: EventBus;
  let prompts: SystemPromptService;
  const cleanups: Array<() => void> = [];

  const track = <T extends () => void>(dispose: T): T => {
    cleanups.push(dispose);
    return dispose;
  };

  beforeEach(() => {
    bus = new EventBus();
    bus.clear();
    prompts = new SystemPromptService();
  });

  afterEach(() => {
    while (cleanups.length) {
      const dispose = cleanups.pop();
      if (dispose) dispose();
    }
    prompts.setToolAdmission(null);
    prompts.setToolOrder(undefined);
    bus.clear();
  });

  it("sorts sections by order then name", async () => {
    track(prompts.section({ name: "beta", order: 10, text: "Beta" }));
    track(prompts.section({ name: "alpha", order: 10, text: "Alpha" }));
    track(prompts.section({ name: "early", order: -500, text: "Early" }));

    const assembly = await prompts.assemble();

    expect(assembly.sections.map((section) => section.name)).toEqual([
      HARNESS_IDENTITY_SECTION,
      "early",
      "alpha",
      "beta",
    ]);
    expect(assembly.system).toBe(
      "You are an AI agent powered by the decaf-ts harness.\n\nEarly\n\nAlpha\n\nBeta"
    );
  });

  it("throws on a duplicate section name", () => {
    track(prompts.section({ name: "dup", order: 1, text: "one" }));

    expect(() =>
      prompts.section({ name: "dup", order: 2, text: "two" })
    ).toThrow(HarnessError);
  });

  it("disposes only the section that owns the disposer", async () => {
    const disposeAlpha = track(
      prompts.section({ name: "alpha", order: 1, text: "Alpha" })
    );
    track(prompts.section({ name: "beta", order: 2, text: "Beta" }));

    disposeAlpha();
    disposeAlpha();

    const assembly = await prompts.assemble();
    const names = assembly.sections.map((section) => section.name);
    expect(names).toContain("beta");
    expect(names).not.toContain("alpha");
  });

  it("restores the complete section after the assemble waterfall", async () => {
    track(
      prompts.section({
        name: "complete",
        order: 100,
        text: "COMPLETE",
        interpolate: false,
        complete: true,
      })
    );
    track(
      bus.register(
        SYSTEM_PROMPT_ASSEMBLE_EVENT,
        "waterfall",
        (payload: any, next: (value?: any) => any) =>
          next({
            ...payload,
            sections: [
              { name: "rewritten", text: "REWRITTEN", interpolate: false },
            ],
          })
      )
    );

    const assembly = await prompts.assemble();

    expect(assembly.sections.map((section) => section.name)).toEqual([
      "complete",
    ]);
    expect(assembly.system).toBe("COMPLETE");
  });

  it("throws when more than one complete section is active", async () => {
    track(
      prompts.section({
        name: "complete-one",
        order: 1,
        text: "ONE",
        complete: true,
      })
    );
    track(
      prompts.section({
        name: "complete-two",
        order: 2,
        text: "TWO",
        complete: true,
      })
    );

    const error = await captureRejection(prompts.assemble());

    expect(error).toBeInstanceOf(HarnessError);
    expect((error as Error).message).toContain(
      "Multiple complete prompt sections are active"
    );
  });

  it("interpolates registered {{variables}}", async () => {
    track(prompts.variable("user_name", () => "Ada"));
    track(
      prompts.section({
        name: "greeting",
        order: 10,
        text: "Hello {{user_name}}",
      })
    );

    const assembly = await prompts.assemble();

    expect(assembly.variables.user_name).toBe("Ada");
    expect(assembly.system).toContain("Hello Ada");
  });

  it("leaves {{variables}} untouched when interpolate is false", async () => {
    track(prompts.variable("user_name", () => "Ada"));
    track(
      prompts.section({
        name: "literal",
        order: 10,
        text: "Hello {{user_name}}",
        interpolate: false,
      })
    );

    const assembly = await prompts.assemble();

    expect(assembly.system).toContain("Hello {{user_name}}");
    expect(assembly.system).not.toContain("Hello Ada");
  });

  it("throws when a section references an unknown variable", async () => {
    track(
      prompts.section({
        name: "missing",
        order: 10,
        text: "Hello {{missing}}",
      })
    );

    const error = await captureRejection(prompts.assemble());

    expect(error).toBeInstanceOf(HarnessError);
    expect((error as Error).message).toContain(
      'unknown variable "missing"'
    );
  });

  it("filters tool schemas through admission and toolNames", async () => {
    track(
      prompts.tools(() => ({
        schemas: [
          { name: "a", description: "A", parameters: { type: "object" } },
          { name: "b", description: "B", parameters: { type: "object" } },
          { name: "c", description: "C", parameters: { type: "object" } },
        ],
        knownNames: ["a", "b", "c"],
      }))
    );
    prompts.setToolAdmission(["a", "b"]);

    const narrowed = await prompts.assemble({ toolNames: ["b"] });
    expect(narrowed.tools.map((tool) => tool.name)).toEqual(["b"]);

    const admitted = await prompts.assemble({ toolNames: ["a", "b", "c"] });
    expect(admitted.tools.map((tool) => tool.name)).toEqual(["a", "b"]);

    prompts.setToolAdmission(null);
    const unrestricted = await prompts.assemble();
    expect(unrestricted.tools.map((tool) => tool.name)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("keeps a tool when toolNames names its hidden alias", async () => {
    track(
      prompts.tools(() => ({
        schemas: [
          { name: "ask_user", description: "Ask", parameters: { type: "object" } },
          { name: "other", description: "Other", parameters: { type: "object" } },
        ],
        knownNames: ["ask_user", "other"],
        aliases: { ask_user_question: "ask_user" },
      }))
    );
    const narrowed = await prompts.assemble({
      toolNames: ["ask_user_question"],
    });
    expect(narrowed.tools.map((tool) => tool.name)).toEqual(["ask_user"]);
  });

  it("orders tools with the rest marker", async () => {
    track(
      prompts.tools(() => ({
        schemas: [
          { name: "a", description: "A", parameters: { type: "object" } },
          { name: "b", description: "B", parameters: { type: "object" } },
          { name: "c", description: "C", parameters: { type: "object" } },
        ],
        knownNames: ["a", "b", "c"],
      }))
    );
    prompts.setToolOrder(["b", TOOL_ORDER_REST, "a"]);

    const assembly = await prompts.assemble();

    expect(assembly.tools.map((tool) => tool.name)).toEqual([
      "b",
      "c",
      "a",
    ]);
  });

  it("throws when the configured tool order names an unknown tool", async () => {
    track(
      prompts.tools(() => ({
        schemas: [
          { name: "a", description: "A", parameters: { type: "object" } },
        ],
        knownNames: ["a"],
      }))
    );
    prompts.setToolOrder(["zzz", TOOL_ORDER_REST]);

    const error = await captureRejection(prompts.assemble());

    expect(error).toBeInstanceOf(HarnessError);
    expect((error as Error).message).toContain("unknown tool(s): zzz");
  });

  it("clones tool parameters so assembly mutations do not leak", async () => {
    const schemaA = {
      name: "a",
      description: "A",
      parameters: {
        type: "object",
        properties: { x: { type: "string" } },
      },
    };
    track(
      prompts.tools(() => ({
        schemas: [schemaA],
        knownNames: ["a"],
      }))
    );

    const first = await prompts.assemble();
    expect(first.tools[0].parameters).not.toBe(schemaA.parameters);
    expect(first.tools[0].parameters).toEqual(schemaA.parameters);

    (first.tools[0].parameters as any).properties.x.type = "number";

    const second = await prompts.assemble();
    expect((schemaA.parameters as any).properties.x.type).toBe("string");
    expect((second.tools[0].parameters as any).properties.x.type).toBe(
      "string"
    );
  });

  it("lets the assemble waterfall rewrite the rendered system prompt", async () => {
    track(prompts.section({ name: "body", order: 10, text: "original" }));
    track(
      bus.register(
        SYSTEM_PROMPT_ASSEMBLE_EVENT,
        "waterfall",
        (payload: any, next: (value?: any) => any) =>
          next({
            ...payload,
            sections: payload.sections.map((section: any) =>
              section.name === "body"
                ? { ...section, text: "rewritten" }
                : section
            ),
          })
      )
    );

    const assembly = await prompts.assemble();

    expect(assembly.system).toContain("rewritten");
    expect(assembly.system).not.toContain("original");
  });

  it("emits system-prompt/change on registration and disposal", async () => {
    const changes: unknown[] = [];
    const subscription = bus
      .observable(SYSTEM_PROMPT_CHANGE_EVENT)
      .subscribe((payload) => changes.push(payload));
    track(() => subscription.unsubscribe());

    const dispose = track(
      prompts.section({ name: "changing", order: 1, text: "value" })
    );
    await nextTick();
    expect(changes.length).toBe(1);

    dispose();
    await nextTick();
    expect(changes.length).toBe(2);
  });
});
