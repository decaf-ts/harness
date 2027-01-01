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

  it("keeps the local edit and the server edit as a new non-active variant when both sides edited the same text", () => {
    const base = doc([block("b1", [{ id: "v1" }])], { v1: "base" });
    const local = doc([block("b1", [{ id: "v1" }])], { v1: "local edit" });
    const server = doc([block("b1", [{ id: "v1" }])], { v1: "server edit" });
    const merged = mergePromptDocument(base, local, server);
    const blocks = userBlocks(merged);
    expect(blocks).toHaveLength(1);
    const variants = blocks[0].variants.map((variant) => variant.id);
    expect(variants).toHaveLength(2);
    expect(variants[0]).toBe("v1");
    const kept = variants[1];
    expect(blocks[0].activeId).toBe("v1");
    expect(merged.texts).toEqual({ v1: "local edit", [kept]: "server edit" });
    expect(merged.notices).toEqual([
      { kind: "variant-conflict", blockId: "b1", variantId: "v1", newVariantId: kept },
    ]);
  });

  it("merges a block moved by one tab and edited by the other by identity across both messages", () => {
    const base = doc([block("b1", [{ id: "v1" }])], { v1: "base" });
    const local: PromptStudioDocumentParts = {
      messages: [
        { role: "system", blocks: [block("b1", [{ id: "v1" }])] },
        { role: "user", blocks: [] },
      ],
      texts: { v1: "base" },
      variables: {},
    };
    const server = doc([block("b1", [{ id: "v1" }], { name: "Edited" })], { v1: "server edit" });
    const merged = mergePromptDocument(base, local, server);
    const allIds = merged.messages.flatMap((message) =>
      (message.blocks ?? []).map((entry) => entry.id)
    );
    expect(allIds).toEqual(["b1"]);
    const system = merged.messages.find((message) => message.role === "system")!;
    const user = merged.messages.find((message) => message.role === "user")!;
    expect(system.blocks.map((entry) => entry.id)).toEqual(["b1"]);
    expect(user.blocks).toEqual([]);
    expect(system.blocks[0].name).toBe("Edited");
    expect(merged.texts).toEqual({ v1: "server edit" });
  });

  it("reports an edit kept against a delete and a delete reverted by an edit", () => {
    const base = doc([block("b1", [{ id: "v1" }])], { v1: "base" });
    const edited = doc([block("b1", [{ id: "v1" }])], { v1: "typed locally" });
    const deleted = doc([], {});
    expect(mergePromptDocument(base, edited, deleted).notices).toEqual([
      { kind: "edit-kept", blockId: "b1" },
    ]);
    expect(mergePromptDocument(base, deleted, edited).notices).toEqual([
      { kind: "delete-reverted", blockId: "b1" },
    ]);
  });

  it("keeps a block moved by the local tab when the server deleted it, with an edit-kept notice", () => {
    const base = doc([block("b1", [{ id: "v1" }])], { v1: "base" });
    const moved: PromptStudioDocumentParts = {
      messages: [
        { role: "system", blocks: [block("b1", [{ id: "v1" }])] },
        { role: "user", blocks: [] },
      ],
      texts: { v1: "base" },
      variables: {},
    };
    const deleted = doc([], {});
    const merged = mergePromptDocument(base, moved, deleted);
    const system = merged.messages.find((message) => message.role === "system")!;
    expect(system.blocks.map((entry) => entry.id)).toEqual(["b1"]);
    expect(userBlocks(merged)).toEqual([]);
    expect(merged.texts).toEqual({ v1: "base" });
    expect(merged.notices).toEqual([{ kind: "edit-kept", blockId: "b1" }]);
  });

  it("keeps a block the server moved when the local tab deleted it, with a delete-reverted notice", () => {
    const base = doc([block("b1", [{ id: "v1" }])], { v1: "base" });
    const deleted = doc([], {});
    const moved: PromptStudioDocumentParts = {
      messages: [
        { role: "system", blocks: [block("b1", [{ id: "v1" }])] },
        { role: "user", blocks: [] },
      ],
      texts: { v1: "base" },
      variables: {},
    };
    const merged = mergePromptDocument(base, deleted, moved);
    const system = merged.messages.find((message) => message.role === "system")!;
    expect(system.blocks.map((entry) => entry.id)).toEqual(["b1"]);
    expect(userBlocks(merged)).toEqual([]);
    expect(merged.texts).toEqual({ v1: "base" });
    expect(merged.notices).toEqual([{ kind: "delete-reverted", blockId: "b1" }]);
  });

  it("does not add a conflict variant whose text already exists among the block's variants", () => {
    const base = doc(
      [block("b1", [{ id: "v1" }, { id: "v2" }])],
      { v1: "base", v2: "older" }
    );
    const local = doc(
      [block("b1", [{ id: "v1" }, { id: "v2" }])],
      { v1: "local edit", v2: "older" }
    );
    const server = doc(
      [block("b1", [{ id: "v1" }, { id: "v2" }])],
      { v1: "older", v2: "older" }
    );
    const merged = mergePromptDocument(base, local, server);
    const variants = userBlocks(merged)[0].variants.map((variant) => variant.id);
    expect(variants).toEqual(["v1", "v2"]);
    expect(merged.texts).toEqual({ v1: "local edit", v2: "older" });
    expect(merged.notices).toEqual([]);
  });

  it("still adds a conflict variant when the server text differs from every variant text", () => {
    const base = doc(
      [block("b1", [{ id: "v1" }, { id: "v2" }])],
      { v1: "base", v2: "older" }
    );
    const local = doc(
      [block("b1", [{ id: "v1" }, { id: "v2" }])],
      { v1: "local edit", v2: "older" }
    );
    const server = doc(
      [block("b1", [{ id: "v1" }, { id: "v2" }])],
      { v1: "server edit", v2: "older" }
    );
    const merged = mergePromptDocument(base, local, server);
    const variants = userBlocks(merged)[0].variants;
    expect(variants).toHaveLength(3);
    const added = variants[2].id;
    expect(merged.texts).toEqual({ v1: "local edit", v2: "older", [added]: "server edit" });
    expect(merged.notices).toEqual([
      { kind: "variant-conflict", blockId: "b1", variantId: "v1", newVariantId: added },
    ]);
  });
});
