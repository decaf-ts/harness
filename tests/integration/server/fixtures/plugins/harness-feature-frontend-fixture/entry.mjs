import "reflect-metadata";
import { definePlugin } from "@decaf-ts/ui-decorators/plugin";

export const featureFrontendPlugin = definePlugin({
  id: "feature.split.frontend",
  setup(ctx) {
    ctx.effect(
      ctx.registerContribution({
        kind: "panel",
        id: "feature.split.panel",
        slot: "sidebar",
        title: "Split feature panel",
        description: "Frontend-only half of the split feature.",
        location: "slot:sidebar",
      })
    );
    ctx.effect(
      ctx.registerContribution({
        kind: "page",
        id: "feature.split",
        path: "/feature-split",
        title: "Split feature page",
        description: "Frontend-only page of the split feature.",
        location: "/feature-split",
      })
    );
  },
});

export default featureFrontendPlugin;
