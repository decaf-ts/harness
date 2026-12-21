const STATE_KEY = "__HARNESS_WP5_SEAM_STATE__";

function state() {
  const holder = globalThis;
  if (!holder[STATE_KEY]) {
    holder[STATE_KEY] = {
      activations: {},
      disposeOrder: [],
      consumerActivations: 0,
      consumerMarkers: [],
    };
  }
  return holder[STATE_KEY];
}

function markerOf(value) {
  return value?.wp5Replacement ?? "base";
}

export const bundles = [
  {
    name: "wp5-seam-consumer-bundle",
    register(ctx) {
      const current = state();
      current.consumerActivations = (current.consumerActivations ?? 0) + 1;
      current.consumerMarkers = current.consumerMarkers ?? [];
      current.consumerMarkers.push({
        tools: markerOf(ctx.tools),
        prompts: markerOf(ctx.prompts),
        llm: markerOf(ctx.llm),
        resolvedTools: markerOf(ctx.resolve("tools")),
        resolvedPrompts: markerOf(ctx.resolve("prompts")),
        resolvedLlm: markerOf(ctx.resolve("llm")),
        registryTools: markerOf(ctx.registry.resolveService("tools")),
        registryHarnessTools: markerOf(
          ctx.registry.resolveService("harness-tools")
        ),
      });
      ctx.effect(
        () => {
          current.disposeOrder.push("consumer");
        },
        { label: "wp5-consumer-dispose" }
      );
    },
  },
];
