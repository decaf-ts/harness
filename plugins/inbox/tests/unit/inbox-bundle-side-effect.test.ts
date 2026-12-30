/**
 * @module harness-inbox/tests/unit/inbox-bundle-side-effect.test
 * @summary Regression coverage for the bundle's side-effect service
 * registration. Importing the bundle alone -- without importing the
 * projection service module directly -- must run the `@service(...)`
 * decorator so `Service.get("harness-inbox-projection")` resolves. If the
 * `import "./services/InboxProjectionService"` side effect in `bundle.ts` is
 * dropped, plugin enablement hard-fails in `bundle.register()`.
 */

import { describe, expect, vi } from "vitest";
vi.mock("@nestjs/common", () => {
  const methodDecorator = () => (
    _target: unknown,
    _property: string,
    descriptor: PropertyDescriptor
  ) => descriptor;
  return {
    Controller: () => (target: unknown) => target,
    Get: () => methodDecorator(),
    Post: () => methodDecorator(),
    Query: () => () => undefined,
    Param: () => () => undefined,
  };
});

vi.mock("@decaf-ts/for-nest", () => ({
  DecafRequestContext: class DecafRequestContext {},
}));

import "reflect-metadata";

const SERVICE_KEY = "harness-inbox-projection";

describe("inbox bundle side-effect registration", () => {
  it("registers the projection service when only the bundle is imported", async () => {
    vi.resetModules();
    await (async () => {
      const { Service } = await import("@decaf-ts/core");

      expect(() => Service.get(SERVICE_KEY)).toThrow(
        /No Service found for harness-inbox-projection/
      );

      const { inboxBundle } = await import("../../src/bundle.js");

      expect(inboxBundle.name).toBe("inbox");
      expect(Service.get(SERVICE_KEY)).toBeDefined();
    })();
  });
});
