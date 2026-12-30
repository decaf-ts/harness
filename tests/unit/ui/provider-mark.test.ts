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

  it.each([
    ["claude-cli", "claude"],
    ["codex-cli", "openai"],
    ["gemini-cli", "gemini"],
    ["copilot-cli", "copilot"],
    ["grok-cli", "grok"],
    ["claude", "claude"],
    ["anthropic", "claude"],
    ["claude-code", "claude"],
    ["codex", "openai"],
    ["openai", "openai"],
    ["chatgpt", "openai"],
    ["gemini", "gemini"],
    ["google", "gemini"],
    ["copilot", "copilot"],
    ["github-copilot", "copilot"],
    ["grok", "grok"],
    ["xai", "grok"],
    ["deepseek", "deepseek"],
    ["mock", "mock"],
  ])("looks the id %s up as %s", (id, label) => {
    expect(resolveProviderMark(id)).toMatchObject({ kind: "image", label });
  });

  it("lets the host win over the id", () => {
    expect(resolveProviderMark("claude", "https://api.openai.com")).toMatchObject({ label: "openai" });
  });

  it.each(["my-claude-proxy", "claude-proxy-cli", "constructor", undefined])("keeps the cloud for %s", (id) => {
    expect(resolveProviderMark(id, "https://proxy.example.com")).toMatchObject({ kind: "icon", name: "cloud-code" });
  });
});
