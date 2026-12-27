import type { AgentChatModel } from "../../../plugins/chat/src/shared/types";
import { modelOfProvider, startingModel } from "../../../plugins/workspaces/src/ui/helpers/model-choice";
import { describe, it, expect } from "vitest";

const models: AgentChatModel[] = ["a/x", "a/y", "b/x", "b/z"].map((key) => {
  const [providerId, id] = key.split("/");
  return { id, name: id, providerId };
});
const route = (key: string) => {
  const [provider, model] = key.split("/");
  return { provider, model };
};
const keyOf = (model: AgentChatModel | null) =>
  model ? `${model.providerId}/${model.id}` : null;

describe("startingModel", () => {
  it.each([
    ["the one the conversation used", { used: "b/z", workspace: "a/y", saved: "a/x" }, "b/z"],
    ["the last of the workspace", { workspace: "b/x", saved: "a/y" }, "b/x"],
    ["the saved default in a workspace never used", { saved: "a/y" }, "a/y"],
    ["the first of the provider when the used one is gone", { used: "b/gone", saved: "a/y" }, "b/x"],
    ["the default when the provider is gone", { workspace: "c/x", saved: "a/y" }, "a/y"],
    ["the first of all when the default is gone too", { workspace: "c/x", saved: "c/y" }, "a/x"],
    ["the first of all without any memory", {}, "a/x"],
  ])("takes %s", (_name, memory, expected) => {
    const read = Object.fromEntries(
      Object.entries(memory).map(([key, value]) => [key, route(value as string)])
    );
    expect(keyOf(startingModel(models, read))).toBe(expected);
  });

  it("offers nothing without a model", () => {
    expect(startingModel([], { saved: route("a/x") })).toBeNull();
  });
});

describe("modelOfProvider", () => {
  it("goes to the last one used of the provider, else to its first", () => {
    expect(keyOf(modelOfProvider(models, "b", "z"))).toBe("b/z");
    expect(keyOf(modelOfProvider(models, "b", "gone"))).toBe("b/x");
    expect(keyOf(modelOfProvider(models, "a"))).toBe("a/x");
  });
});
