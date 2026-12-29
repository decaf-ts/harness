/**
 * @module harness-core/ui/workspace/workspace-new-session.registry.spec
 * @summary The creator registry: a creator is used while registered, and the one before comes back.
 */
import { describe, expect, it, vi } from "vitest";
import {
  currentNewSessionCreator,
  registerNewSessionCreator,
} from "./workspace-new-session.registry";
import type { NewSessionCreator } from "./workspace-new-session.registry";

describe("the creator registry of a new conversation", () => {
  it("a creator is used while registered, and the one before comes back", async () => {
    expect(currentNewSessionCreator()).toBeNull();
    const first: NewSessionCreator = vi.fn(async (input) => ({ ...input }) as never);
    const second: NewSessionCreator = vi.fn(async (input) => ({ ...input }) as never);
    const disposeFirst = registerNewSessionCreator(first);
    expect(currentNewSessionCreator()).toBe(first);
    await currentNewSessionCreator()!({ sessionId: "s-1", workspaceId: "ws-1" });
    expect(first).toHaveBeenCalledWith({ sessionId: "s-1", workspaceId: "ws-1" });

    const disposeSecond = registerNewSessionCreator(second);
    expect(currentNewSessionCreator()).toBe(second);
    disposeSecond();
    expect(currentNewSessionCreator()).toBe(first);
    disposeFirst();
    expect(currentNewSessionCreator()).toBeNull();
  });
});
