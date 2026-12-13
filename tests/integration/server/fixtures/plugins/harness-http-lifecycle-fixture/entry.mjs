/**
 * v2 fixture for the SAA-3565 loader HTTP lifecycle.
 *
 * It exposes two live surfaces owned by one plugin:
 * - a Nest controller mounted at boot through `ctx.registerController`, and
 * - a plain `ctx.registerRoute` descriptor served by the pre-router middleware.
 *
 * Disabling the plugin must make both answer 404 on the next request and
 * enabling it again must restore both, without a process restart.
 *
 * The entry stays plain JavaScript, so the Nest decorators are applied as
 * functions instead of using `@` syntax (which the loader's cache-busted ESM
 * import cannot parse).
 */
import "reflect-metadata";
import { Controller, Get } from "@nestjs/common";
import { definePlugin } from "@decaf-ts/ui-decorators/plugin";

const CONTROLLER_REPLY = "CONTROLLER OK";
const ROUTE_REPLY = "PLAIN ROUTE OK";
const HOST_PROBE_REPLY = "HOST PROBE OK";

class HttpLifecycleController {
  ping() {
    return { reply: CONTROLLER_REPLY };
  }
}

Controller("http-lifecycle")(HttpLifecycleController);
Get("controller")(
  HttpLifecycleController.prototype,
  "ping",
  Object.getOwnPropertyDescriptor(HttpLifecycleController.prototype, "ping")
);

export const httpLifecyclePlugin = definePlugin({
  id: "harness-http-lifecycle-fixture",
  setup(ctx) {
    ctx.effect(ctx.registerController(HttpLifecycleController));
    ctx.effect(
      ctx.registerRoute({
        method: "get",
        path: "/http-lifecycle/plain",
        handler(_request, response) {
          response.statusCode = 200;
          response.setHeader("content-type", "text/plain; charset=utf-8");
          response.end(ROUTE_REPLY);
        },
      })
    );
    // SAA-3590: a plugin route under the reserved `/host` prefix. The plugin
    // HTTP registry must authenticate it itself, because the REST guard
    // deliberately exempts `/host`.
    ctx.effect(
      ctx.registerRoute({
        method: "get",
        path: "/host/plugin-auth-probe",
        handler(_request, response) {
          response.statusCode = 200;
          response.setHeader("content-type", "text/plain; charset=utf-8");
          response.end(HOST_PROBE_REPLY);
        },
      })
    );
  },
});
