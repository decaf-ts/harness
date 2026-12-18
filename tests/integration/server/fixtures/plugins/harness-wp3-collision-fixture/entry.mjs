/**
 * WP3 collision fixture: registers the same `GET /wp3-plugin/plain` route as
 * `harness-wp3-gateway-fixture` so the gateway must reject a cross-owner
 * collision with an explicit error naming both owners.
 */
import { definePlugin } from "@decaf-ts/ui-decorators/plugin";

export const wp3CollisionPlugin = definePlugin({
  id: "harness-wp3-collision-fixture",
  setup(ctx) {
    ctx.effect(
      ctx.registerRoute({
        method: "get",
        path: "/wp3-plugin/plain",
        handler(_request, response) {
          response.statusCode = 200;
          response.setHeader("content-type", "text/plain; charset=utf-8");
          response.end("COLLISION PLUGIN");
        },
      })
    );
  },
});
