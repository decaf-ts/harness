/**
 * v2 fixture that registers a catalog panel and an EventBus listener and then
 * throws. The loader must unwind the in-flight effects so a failed activation
 * leaves no catalog entry and no live subscription.
 */
import { definePlugin } from "@decaf-ts/ui-decorators/plugin";

export const failingPlugin = definePlugin({
  id: "harness-failing-fixture",
  setup(ctx) {
    ctx.effect(
      ctx.registry.registerPanel({
        kind: "panel",
        id: "failing-panel",
        slot: "sidebar",
        title: "Failing Panel",
      })
    );
    ctx.effect(ctx.bus.on("fixture/failing", () => undefined));
    throw new Error("fixture activation failure after registering effects");
  },
});
