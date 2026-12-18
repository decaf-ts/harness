const STATE_KEY = "__HARNESS_WP2_PLUGIN_STATE__";
const SERVICE_KEY = "wp2-fixture-service";

function state() {
  const holder = globalThis;
  if (!holder[STATE_KEY]) {
    holder[STATE_KEY] = {
      order: [],
      activations: {},
      disposeOrder: [],
      markers: {},
    };
  }
  return holder[STATE_KEY];
}

export const bundles = [
  {
    name: "wp2-dependent-bundle",
    register(ctx) {
      const current = state();
      current.activations.dependent =
        (current.activations.dependent ?? 0) + 1;
      const resolved = ctx.registry.resolveService(SERVICE_KEY);
      current.markers.dependent = resolved.marker;
      current.order.push(`dependent-activate:${resolved.marker}`);
      current.dependentSawProviderActive = ctx.plugins.isEnabled(
        "harness-wp2-provider-fixture"
      );
      ctx.effect(
        () => {
          current.disposeOrder.push("dependent-dispose");
        },
        { label: "wp2-dependent-dispose" }
      );
      const tool = {
        name: "wp2_dependent_tool",
        description: "WP2 dependent fixture tool",
        parameters: {
          type: "object",
          properties: {},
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
        async execute() {
          return ctx.registry.resolveService(SERVICE_KEY).marker;
        },
      };
      ctx.effect(ctx.tools.register(tool));
      ctx.effect(
        ctx.prompts.section({
          name: "wp2:dependent",
          order: -919,
          text: "WP2 DEPENDENT SECTION",
        })
      );
    },
  },
];
