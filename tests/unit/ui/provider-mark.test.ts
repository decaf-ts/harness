import { resolveProviderMark } from "../../../plugins/chat/src/shared/providerMark";
import { describe, it, expect } from "vitest";

describe("resolveProviderMark", () => {
  it("gives the mock provider the decaf brand mark", () => {
    expect(resolveProviderMark("mock", "https://api.openai.com")).toEqual({
      kind: "image",
      label: "mock",
      src: "assets/harness/icons/decaf.svg",
    });
  });
});
