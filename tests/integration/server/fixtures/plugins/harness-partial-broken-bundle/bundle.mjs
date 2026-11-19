/**
 * Fixture bundle that registers real tool and prompt effects through
 * `ctx.effect(...)` and then throws. The loader must unwind the in-flight
 * effects so a failed registration leaves no live footprint.
 */
export const partialLeakTool = {
  name: "partial_leak_tool",
  description: "Tool registered before the fixture bundle throws",
  parameters: {
    type: "object",
    properties: { text: { type: "string" } },
    additionalProperties: false,
  },
  requiresApproval: false,
  definition() {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters,
      requiresApproval: this.requiresApproval,
    };
  },
  async execute(args) {
    return `partial-leak:${String(args?.text ?? "")}`;
  },
};

export const partialBrokenBundle = {
  name: "fixture-partial-broken",
  register(ctx) {
    ctx.effect(ctx.tools.register(partialLeakTool));
    ctx.effect(
      ctx.prompts.section({
        name: "fixture:partial-leak",
        order: -610,
        text: "PARTIAL LEAK PROMPT SECTION: must not survive registration failure.",
      })
    );
    throw new Error(
      "fixture partial bundle exploded after registering its effects"
    );
  },
};

export const bundles = [partialBrokenBundle];
