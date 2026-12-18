const STATE_KEY = "__HARNESS_WP2_PLUGIN_STATE__";
const SERVICE_KEY = "wp2-direct-service";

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
    name: "wp2-direct-inject-bundle",
    register(ctx) {
      const current = state();
      current.activations.direct = (current.activations.direct ?? 0) + 1;
      const resolved = ctx.registry.resolveService(SERVICE_KEY);
      current.markers.direct = resolved.marker;
      current.order.push(`direct-activate:${resolved.marker}`);
      ctx.effect(
        () => {
          current.disposeOrder.push("direct-dispose");
        },
        { label: "wp2-direct-dispose" }
      );
      const tool = {
        name: "wp2_direct_tool",
        description: "WP2 direct-provide fixture tool",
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
          name: "wp2:direct",
          order: -917,
          text: "WP2 DIRECT SECTION",
        })
      );
    },
  },
];
