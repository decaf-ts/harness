import "reflect-metadata";
import { definePlugin } from "@decaf-ts/ui-decorators/plugin";

const COMBINED_REPLY = "COMBINED FEATURE BACKEND OK";

export const featureCombinedPlugin = definePlugin({
  id: "feature.combined",
  setup(ctx) {
    ctx.effect(
      ctx.registerContribution({
        kind: "panel",
        id: "feature.combined.panel",
        slot: "sidebar",
        title: "Combined feature panel",
        description: "One plugin contributing both a panel and a backend route.",
        location: "slot:sidebar",
      })
    );
    ctx.effect(
      ctx.registerRoute({
        method: "get",
        path: "/feature-combined/backend",
        handler(_request, response) {
          response.statusCode = 200;
          response.setHeader("content-type", "text/plain; charset=utf-8");
          response.end(COMBINED_REPLY);
        },
      })
    );
  },
});

export default featureCombinedPlugin;
