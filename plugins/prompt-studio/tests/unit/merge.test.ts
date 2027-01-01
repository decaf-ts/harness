import { describe, expect, it } from "vitest";
import type {
  PromptStudioBlock,
  PromptStudioVariant,
} from "../../src/shared/contracts.js";
import {
  mergePromptDocument,
  type PromptStudioDocumentParts,
} from "../../src/ui/components/workspace/merge.js";

function block(
  id: string,
  variants: PromptStudioVariant[],
  extra: Partial<PromptStudioBlock> = {}
): PromptStudioBlock {
  return {
    id,
    kind: "text",
    muted: false,
    activeId: variants[0]?.id ?? "",
    variants,
    ...extra,
  };
}

function doc(
  blocks: PromptStudioBlock[],
  texts: Record<string, string>,
  variables: Record<string, string> = {}
): PromptStudioDocumentParts {
  return {
    messages: [
      { role: "system", blocks: [] },
      { role: "user", blocks },
    ],
    texts,
    variables,
  };
}

function userBlocks(parts: PromptStudioDocumentParts): PromptStudioBlock[] {
  return parts.messages.find((message) => message.role === "user")?.blocks ?? [];
}

describe("Prompt Studio document merge against a delete", () => {
  it("keeps a block the local tab edited when the server deleted it", () => {
    const base = doc([block("b1", [{ id: "v1" }])], { v1: "base" });
    const local = doc([block("b1", [{ id: "v1" }])], { v1: "typed locally" });
    const server = doc([], {});
    const merged = mergePromptDocument(base, local, server);
    expect(userBlocks(merged).map((entry) => entry.id)).toEqual(["b1"]);
    expect(merged.texts).toEqual({ v1: "typed locally" });
  });

  it("keeps a block the server edited when the local tab deleted it", () => {
    const base = doc([block("b1", [{ id: "v1" }])], { v1: "base" });
    const local = doc([], {});
    const server = doc([block("b1", [{ id: "v1" }])], { v1: "edited on server" });
    const merged = mergePromptDocument(base, local, server);
    expect(userBlocks(merged).map((entry) => entry.id)).toEqual(["b1"]);
    expect(merged.texts).toEqual({ v1: "edited on server" });
  });

  it("keeps a block the local tab muted when the server deleted it, and one the server muted when the local tab deleted it", () => {
    const base = doc([block("b1", [{ id: "v1" }])], { v1: "base" });
    const localMuted = doc([block("b1", [{ id: "v1" }], { muted: true })], { v1: "base" });
    const mergedLocal = mergePromptDocument(base, localMuted, doc([], {}));
    expect(userBlocks(mergedLocal)[0].muted).toBe(true);
    expect(mergedLocal.texts).toEqual({ v1: "base" });

    const serverMuted = doc([block("b1", [{ id: "v1" }], { muted: true })], { v1: "base" });
    const mergedServer = mergePromptDocument(base, doc([], {}), serverMuted);
    expect(userBlocks(mergedServer)[0].muted).toBe(true);
    expect(mergedServer.texts).toEqual({ v1: "base" });
  });

  it("still deletes a block (and its text) one side deleted when the other side did not change it", () => {
    const base = doc([block("b1", [{ id: "v1" }])], { v1: "base" });
    const untouched = doc([block("b1", [{ id: "v1" }])], { v1: "base" });
    const merged = mergePromptDocument(base, untouched, doc([], {}));
    expect(userBlocks(merged)).toEqual([]);
    expect(merged.texts).toEqual({});
  });

  it("keeps a variant the local tab edited when the server deleted the variant", () => {
    const base = doc(
      [block("b1", [{ id: "v1" }, { id: "v2" }])],
      { v1: "one", v2: "two" }
    );
    const local = doc(
      [block("b1", [{ id: "v1" }, { id: "v2" }])],
      { v1: "one", v2: "two edited locally" }
    );
    const server = doc([block("b1", [{ id: "v1" }])], { v1: "one" });
    const merged = mergePromptDocument(base, local, server);
    expect(userBlocks(merged)[0].variants.map((variant) => variant.id)).toEqual(["v1", "v2"]);
    expect(merged.texts).toEqual({ v1: "one", v2: "two edited locally" });
  });

  it("keeps a variant the server edited when the local tab deleted the variant", () => {
    const base = doc(
      [block("b1", [{ id: "v1" }, { id: "v2" }])],
      { v1: "one", v2: "two" }
    );
    const local = doc([block("b1", [{ id: "v1" }])], { v1: "one" });
    const server = doc(
      [block("b1", [{ id: "v1" }, { id: "v2" }])],
      { v1: "one", v2: "two edited on server" }
    );
    const merged = mergePromptDocument(base, local, server);
    expect(userBlocks(merged)[0].variants.map((variant) => variant.id)).toEqual(["v1", "v2"]);
    expect(merged.texts).toEqual({ v1: "one", v2: "two edited on server" });
  });

  it("keeps the local edit when both sides edited the same text", () => {
    const base = doc([block("b1", [{ id: "v1" }])], { v1: "base" });
    const local = doc([block("b1", [{ id: "v1" }])], { v1: "local edit" });
    const server = doc([block("b1", [{ id: "v1" }])], { v1: "server edit" });
    const merged = mergePromptDocument(base, local, server);
    expect(merged.texts).toEqual({ v1: "local edit" });
  });
});
