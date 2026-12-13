import "reflect-metadata";
import { definePlugin } from "@decaf-ts/ui-decorators/plugin";

const BACKEND_REPLY = "SPLIT FEATURE BACKEND OK";

export const featureBackendPlugin = definePlugin({
  id: "feature.split.backend",
  setup(ctx) {
    ctx.effect(
      ctx.registerRoute({
        method: "get",
        path: "/feature-split/backend",
        handler(_request, response) {
          response.statusCode = 200;
          response.setHeader("content-type", "text/plain; charset=utf-8");
          response.end(BACKEND_REPLY);
        },
      })
    );
  },
});

export default featureBackendPlugin;
