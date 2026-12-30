/**
 * @module harness/tests/unit/core/session/closed-session.test
 * @summary A closed conversation takes no write, on RAM and over an initialize, and can still be
 * read; its key is a hash; a conversation being deleted gains no child and no look-alike.
 */
import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { deletedSessionKey } from "../../../../src/backend/core/session/deleted-session";

describe("closed conversation", () => {
  it("refuses every write and keeps answering reads", async () => {
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: "closed-session" });
    await sessions.createSession({ sessionId: "closed:1", title: "Closed" });
    await sessions.append("closed:1", "user/message", { id: "u", role: "user", content: "x" });
    await sessions.closeSession("closed:1");
    await sessions.closeSession("closed:1");

    const refused = { code: 404 };
    await expect(sessions.append("closed:1", "note", {})).rejects.toMatchObject(refused);
    await expect(sessions.runInAppendQueue("closed:1", async () => 1)).rejects.toMatchObject(refused);
    await expect(sessions.updateSession("closed:1", { title: "y" })).rejects.toMatchObject(refused);
    await expect(sessions.assertDeviceMayWrite("closed:1")).rejects.toMatchObject(refused);
    await expect(
      sessions.forkSession({ sourceSessionId: "closed:1", boundarySeq: 0 })
    ).rejects.toMatchObject(refused);
    await expect(
      sessions.createSession({ origin: "subagent", parentSessionId: "closed:1" })
    ).rejects.toMatchObject(refused);
    expect(await sessions.history("closed:1")).toHaveLength(1);
    await expect(sessions.assertDeviceMayWrite("closed_1")).resolves.toBeUndefined();
    expect(deletedSessionKey("closed:1")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("gains no child, fork or folder neighbour while it is being deleted", async () => {
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: "deleting-session" });
    await sessions.createSession({ sessionId: "busy:1", title: "Busy" });
    await sessions.append("busy:1", "user/message", { id: "u", role: "user", content: "x" });
    const release = await sessions.markDeleting("busy:1");
    const refused = { code: 409 };
    await expect(
      sessions.createSession({ origin: "workflow", parentSessionId: "busy:1" })
    ).rejects.toMatchObject(refused);
    await expect(sessions.createSession({ sessionId: "busy_1" })).rejects.toMatchObject(refused);
    await expect(
      sessions.forkSession({ sourceSessionId: "busy:1", boundarySeq: 0 })
    ).rejects.toMatchObject(refused);
    await sessions.createSession({ sessionId: "other" });
    release();
    await sessions.createSession({ sessionId: "busy_1" });
  });
});
