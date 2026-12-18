const STATE_KEY = "__HARNESS_WP2_PLUGIN_STATE__";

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
    name: "wp2-provider-bundle",
    register(ctx) {
      const current = state();
      current.activations.provider = (current.activations.provider ?? 0) + 1;
      current.order.push("provider-activate");
      ctx.effect(
        () => {
          current.disposeOrder.push("provider-dispose");
        },
        { label: "wp2-provider-dispose" }
      );
      ctx.registerService(
        "wp2-fixture-service",
        { marker: "provider-v1", version: "1.3.0" },
        {
          version: "1.3.0",
          label: "WP2 Fixture Service",
          description: "Service provided by the WP2 fixture",
        }
      );
      const tool = {
        name: "wp2_provider_tool",
        description: "WP2 provider fixture tool",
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
          return "wp2-provider-tool";
        },
      };
      ctx.effect(ctx.tools.register(tool));
      ctx.effect(
        ctx.prompts.section({
          name: "wp2:provider",
          order: -920,
          text: "WP2 PROVIDER SECTION",
        })
      );
    },
  },
];
