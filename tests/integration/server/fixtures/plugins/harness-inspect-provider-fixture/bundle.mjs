/**
 * WP7 inspection provider fixture for SAA-4858/SAA-4809.
 *
 * The plugin declares config schema/defaults/volatile metadata and contributes
 * a tool, a route, and a controller so `harness_inspect` can verify real
 * bootstrap wiring for plugin detail, route/model/controller ownership, and
 * config redaction through the live server.
 */
import "reflect-metadata";
import { Controller, Get } from "@nestjs/common";

const CONTROLLER_REPLY = "WP7 CONTROLLER OK";
const ROUTE_REPLY = "WP7 ROUTE OK";

class InspectProviderController {
  ping() {
    return { reply: CONTROLLER_REPLY };
  }
}

Controller("wp7-inspect-provider")(InspectProviderController);
Get("controller")(
  InspectProviderController.prototype,
  "ping",
  Object.getOwnPropertyDescriptor(InspectProviderController.prototype, "ping")
);

export const inspectProviderTool = {
  name: "wp7_inspect_fixture_tool",
  description: "WP7 fixture plugin tool",
  parameters: {
    type: "object",
    properties: {},
    additionalProperties: false,
  },
  requiresApproval: false,
  definition() {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters,
      requiresApproval: this.requiresApproval,
    };
  },
  async execute() {
    return "wp7-fixture-tool-ok";
  },
};

export const inspectProviderBundle = {
  name: "wp7-inspect-provider-bundle",
  register(ctx) {
    ctx.effect(ctx.tools.register(inspectProviderTool));
    ctx.effect(ctx.registerController(InspectProviderController));
    ctx.effect(
      ctx.registerRoute({
        method: "get",
        path: "/wp7-inspect-provider/plain",
        handler(_request, response) {
          response.statusCode = 200;
          response.setHeader("content-type", "text/plain; charset=utf-8");
          response.end(ROUTE_REPLY);
        },
      })
    );
    ctx.effect(() => undefined, {
      label: "fixture-cleanup",
      group: "fixture",
    });
  },
};

export const bundles = [inspectProviderBundle];
