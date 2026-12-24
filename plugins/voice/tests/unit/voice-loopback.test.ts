import { describe, expect } from "vitest";
import { decideVoiceAccess } from "../../src/backend/loopback.js";

describe("the local-only recording decision", () => {
  it.each(["127.0.0.1", "127.9.9.9", "::1", "0:0:0:0:0:0:0:1", "::ffff:127.0.0.1"])(
    "allows the loopback address %s",
    (address) => {
      expect(decideVoiceAccess(address)).toEqual({ allowed: true });
    }
  );

  it.each(["192.168.0.10", "10.0.0.2", "::2", "::ffff:192.168.0.10", "", "  ", undefined, null])(
    "refuses %s with the machine-only reason",
    (address) => {
      const decision = decideVoiceAccess(address);
      expect(decision.allowed).toBe(false);
      expect(decision.reason).toMatch(/local machine/);
    }
  );
});
