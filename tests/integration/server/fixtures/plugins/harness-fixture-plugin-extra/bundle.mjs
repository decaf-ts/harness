/**
 * Plain ESM fixture bundle: no decorators, only a reversible prompt section, so
 * it can be toggled by a patch overlay without a TypeScript build step.
 */
export const extraBundle = {
  name: "fixture-extra",
  register(ctx) {
    ctx.effect(
      ctx.prompts.section({
        name: "fixture:extra",
        order: -650,
        text: "FIXTURE EXTRA SECTION: enabled by patch overlay.",
      })
    );
  },
};

export const bundles = [extraBundle];
