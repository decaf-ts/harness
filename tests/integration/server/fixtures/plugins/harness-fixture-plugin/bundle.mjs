/**
 * Fixture plugin bundle. The loader imports this file with raw Node ESM, so the
 * decorated model classes are handed over through the global bridge installed
 * by the fixture package's `models.ts` module (see that file for why).
 */
const MODELS_GLOBAL = "__HARNESS_FIXTURE_PLUGIN_MODELS__";

export const fixtureTool = {
  name: "fixture_echo",
  description: "Echoes the supplied text through the fixture plugin",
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
    return `fixture-echo:${String(args?.text ?? "")}`;
  },
};

export const fixtureBundle = {
  name: "fixture-widgets",
  register(ctx) {
    const models = globalThis[MODELS_GLOBAL];
    if (!models?.FixtureWidget) {
      throw new Error("fixture plugin models were not published by the test");
    }
    ctx.effect(ctx.registerModel(models.FixtureWidget));
    ctx.effect(ctx.tools.register(fixtureTool));
    ctx.effect(
      ctx.prompts.section({
        name: "fixture:widgets",
        order: -700,
        text: "FIXTURE PROMPT SECTION: widgets are available.",
      })
    );
  },
};

export const bundles = [fixtureBundle];
