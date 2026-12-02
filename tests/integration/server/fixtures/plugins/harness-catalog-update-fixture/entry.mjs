/**
 * v2 fixture that re-registers the panel id owned by `harness-catalog-fixture`.
 * Enabling it after that plugin is active produces a real `updated` catalog
 * event instead of an `added` one.
 */
import { definePlugin } from "@decaf-ts/ui-decorators/plugin";

export const catalogUpdate = definePlugin({
  id: "harness-catalog-update",
  setup(ctx) {
    ctx.effect(
      ctx.registry.registerPanel({
        kind: "panel",
        id: "fixture-panel",
        slot: "sidebar",
        title: "Fixture Sidebar Updated",
        order: 5,
      })
    );
  },
});
