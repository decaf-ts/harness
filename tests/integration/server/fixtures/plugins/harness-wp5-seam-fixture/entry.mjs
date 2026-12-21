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

function proxyBase(base, overrides) {
  return new Proxy(base, {
    get(target, property) {
      if (Object.prototype.hasOwnProperty.call(overrides, property)) {
        const override = overrides[property];
        return typeof override === "function"
          ? override.bind(target)
          : override;
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
    set(target, property, value) {
      return Reflect.set(target, property, value, target);
    },
  });
}

export const bundles = [
  {
    name: "wp5-seam-bundle",
    register(ctx) {
      const current = state();
      current.activations.replacer =
        (current.activations.replacer ?? 0) + 1;
      const toolsSeam = ctx.registry.getSeam("tools");
      const promptsSeam = ctx.registry.getSeam("prompts");
      const llmSeam = ctx.registry.getSeam("llm");
      const replacementTools = proxyBase(toolsSeam.base, {
        wp5Replacement: "tools",
        list: () => [{ name: "wp5_replaced_tool" }],
        has: (name) => name === "wp5_replaced_tool",
        get: (name) =>
          name === "wp5_replaced_tool" ? { name } : undefined,
      });
      const replacementPrompts = proxyBase(promptsSeam.base, {
        wp5Replacement: "prompts",
        listSections: () => [{ name: "wp5:replaced", order: 1 }],
      });
      const replacementLlm = proxyBase(llmSeam.base, {
        wp5Replacement: "llm",
        models: () => ["wp5-replaced-model"],
      });
      ctx.services.replace("tools", replacementTools);
      ctx.services.replace("prompts", replacementPrompts);
      ctx.services.replace("llm", replacementLlm);
      current.markersAfterReplace = {
        tools: ctx.tools.wp5Replacement,
        prompts: ctx.prompts.wp5Replacement,
        llm: ctx.llm.wp5Replacement,
      };
      ctx.effect(
        () => {
          current.disposeOrder.push("replacer");
        },
        { label: "wp5-seam-dispose" }
      );
    },
  },
];
