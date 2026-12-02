/**
 * v2 fixture whose setup registers three reversible effects through
 * `ctx.effect(...)`: a catalog panel, an EventBus listener, and a live timer.
 * Disabling the plugin must unwind all three; enabling it again restores them.
 */
import { definePlugin } from "@decaf-ts/ui-decorators/plugin";

const STATE_KEY = "__harnessEffectFixture";

function fixtureState() {
  const holder = globalThis;
  if (!holder[STATE_KEY]) {
    holder[STATE_KEY] = { ticks: 0, pings: 0 };
  }
  return holder[STATE_KEY];
}

export const effectPlugin = definePlugin({
  id: "harness-effect-fixture",
  setup(ctx) {
    const state = fixtureState();
    ctx.effect(
      ctx.registry.registerPanel({
        kind: "panel",
        id: "effect-panel",
        slot: "sidebar",
        title: "Effect Panel",
        order: 15,
      })
    );
    ctx.effect(
      ctx.bus.on("fixture/ping", () => {
        state.pings += 1;
      })
    );
    const timer = setInterval(() => {
      state.ticks += 1;
    }, 20);
    ctx.effect(() => clearInterval(timer));
  },
});
