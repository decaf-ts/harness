/**
 * Transitive-dependency style fixture: the package is discovered from
 * `pluginRoots` but is only activated when the boot allowlist or an explicit
 * operator action names it. Its decorated model is handed over through the
 * global bridge published by the fixture's `models.ts`.
 */
const MODELS_GLOBAL = "__HARNESS_FIXTURE_UNLISTED_MODELS__";

export const unlistedTool = {
  name: "unlisted_echo",
  description: "Echoes text through the unlisted fixture plugin",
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
    return `unlisted-echo:${String(args?.text ?? "")}`;
  },
};

export const unlistedBundle = {
  name: "fixture-unlisted",
  register(ctx) {
    const models = globalThis[MODELS_GLOBAL];
    if (!models?.UnlistedNote) {
      throw new Error("unlisted fixture models were not published by the test");
    }
    ctx.effect(ctx.registerModel(models.UnlistedNote));
    ctx.effect(ctx.tools.register(unlistedTool));
    ctx.effect(
      ctx.prompts.section({
        name: "fixture:unlisted",
        order: -620,
        text: "UNLISTED PROMPT SECTION: allowlisted plugins only.",
      })
    );
  },
};

export const bundles = [unlistedBundle];
