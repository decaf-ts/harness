import { resolveHarnessControllerExposure } from "../../../src/backend/server/module";
import { describe, it, expect } from "vitest";

describe("resolveHarnessControllerExposure (SAA-4802 WP3)", () => {
  it("keeps the secure baseline suppression map, including creator and attachment models", () => {
    const exposure = resolveHarnessControllerExposure();
    for (const model of [
      "Session",
      "SessionEvent",
      "Settings",
      "CreatorRequest",
      "CreatorAuditEvent",
      "AuditEntry",
      "InboxItem",
      "Attachment",
    ]) {
      expect(exposure[model]).toBe(false);
    }
  });

  it("merges explicit overrides but always pins Attachment off", () => {
    const overrides = {
      CustomModel: true,
      CustomFlavours: ["ram"],
      Attachment: true,
    };
    const exposure = resolveHarnessControllerExposure(overrides);

    expect(exposure.CustomModel).toBe(true);
    expect(exposure.CustomFlavours).toEqual(["ram"]);
    expect(exposure.Attachment).toBe(false);
    expect(exposure.CreatorRequest).toBe(false);
    expect(overrides).toEqual({
      CustomModel: true,
      CustomFlavours: ["ram"],
      Attachment: true,
    });
  });

  it("returns a fresh map on every call", () => {
    const first = resolveHarnessControllerExposure();
    first.Mutated = true;
    const second = resolveHarnessControllerExposure();
    expect(second.Mutated).toBeUndefined();
    expect(second.Attachment).toBe(false);
  });
});
