/**
 * WP3 gateway fixture entry. The plugin loader imports this file with raw Node
 * ESM, which has a separate module registry from the Jest-transformed test.
 * The decorated models, repository, and controllers are therefore published by
 * `surface.ts` through `globalThis` and consumed here, keeping decoration
 * metadata in the same registry as the server under test.
 */
import "reflect-metadata";
import { definePlugin } from "@decaf-ts/ui-decorators/plugin";

const SURFACE_GLOBAL = "__HARNESS_WP3_GATEWAY_FIXTURE__";
const PLAIN_REPLY = "WP3 PLAIN OK";

export const wp3GatewayPlugin = definePlugin({
  id: "harness-wp3-gateway-fixture",
  setup(ctx) {
    const surface = globalThis[SURFACE_GLOBAL];
    if (!surface) {
      throw new Error("WP3 fixture surface was not published by the test");
    }
    ctx.effect(ctx.registerModel(surface.Wp3Widget));
    ctx.effect(ctx.registerModel(surface.Wp3SuppressedModel));
    ctx.effect(ctx.registerModel(surface.Wp3GatedModel));
    ctx.effect(ctx.registerModel(surface.Wp3GatedHiddenModel));
    ctx.effect(ctx.registerController(surface.Wp3ProbeController));
    ctx.effect(ctx.registerController(surface.Wp3GateController));
    ctx.effect(ctx.registerController(surface.Wp3DiController));
    ctx.effect(
      ctx.registerRoute({
        method: "get",
        path: "/wp3-plugin/plain",
        handler(_request, response) {
          response.statusCode = 200;
          response.setHeader("content-type", "text/plain; charset=utf-8");
          response.end(PLAIN_REPLY);
        },
      })
    );
  },
});
