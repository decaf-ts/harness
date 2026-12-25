import "reflect-metadata";
import { Controller, Get } from "@nestjs/common";

const ALWAYS_REPLY = "always-settings-ok";
const REGULAR_REPLY = "regular-work-ok";

class AlwaysSettingsFixtureController {
  read() {
    return { reply: ALWAYS_REPLY };
  }
}

Controller("always-routes-fixture")(AlwaysSettingsFixtureController);
Get("settings")(
  AlwaysSettingsFixtureController.prototype,
  "read",
  Object.getOwnPropertyDescriptor(AlwaysSettingsFixtureController.prototype, "read")
);

export const bundles = [{
  name: "harness-always-routes-fixture",
  registerAlways(ctx) {
    ctx.registerController(AlwaysSettingsFixtureController, { always: true });
  },
  register(ctx) {
    ctx.registerRoute({
      method: "get",
      path: "/always-routes-fixture/regular",
      handler(_request, response) {
        response.statusCode = 200;
        response.setHeader("content-type", "text/plain; charset=utf-8");
        response.end(REGULAR_REPLY);
      },
    });
  },
}];
