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
    name: "wp2-inject-bundle",
    register(ctx) {
      const current = state();
      current.activations.inject = (current.activations.inject ?? 0) + 1;
      const resolved = ctx.registry.resolveService(SERVICE_KEY);
      current.markers.inject = resolved.marker;
      current.order.push(`inject-activate:${resolved.marker}`);
      ctx.effect(
        () => {
          current.disposeOrder.push("inject-dispose");
        },
        { label: "wp2-inject-dispose" }
      );
      const tool = {
        name: "wp2_inject_tool",
        description: "WP2 reactive inject fixture tool",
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
          name: "wp2:inject",
          order: -918,
          text: "WP2 INJECT SECTION",
        })
      );
    },
  },
];
