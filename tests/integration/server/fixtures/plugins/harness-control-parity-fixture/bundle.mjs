import "reflect-metadata";

const SURFACE_GLOBAL = "__HARNESS_CONTROL_PARITY_FIXTURE__";

export const bundles = [
  {
    name: "harness-control-parity-fixture",
    register(ctx) {
      const surface = globalThis[SURFACE_GLOBAL];
      if (!surface) {
        throw new Error(
          "control parity fixture surface was not published by the test"
        );
      }
      ctx.effect(ctx.registerController(surface.ParityController));
    },
  },
];
