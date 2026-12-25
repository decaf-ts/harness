import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SESSION_TITLE_EVENT } from "../../../../src/backend/core/session/titles";
import { removeDir, tempDir } from "../tools/support";

/** Changes of one stored session row that arrive at the same time, on files as in production. */
describe("the stored session row", () => {
  let sessions: SessionLogService;
  let root: string;

  beforeEach(async () => {
    root = await tempDir("harness-session-row-");
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "fs", root, alias: `session-row-${randomUUID()}` });
  });

  afterEach(() => removeDir(root));

  it("keeps an archive, a model change and a title that arrive together", async () => {
    const lost: string[] = [];
    for (let index = 0; index < 40; index += 1) {
      const { sessionId } = await sessions.createSession({ title: "Before", model: "small" });
      const changes = [
        () => sessions.append(sessionId, SESSION_TITLE_EVENT, { title: "After" }),
        () => sessions.updateSessionStatus(sessionId, "archived"),
        () => sessions.updateSession(sessionId, { model: "large" }),
      ];
      // Each round starts them in another order.
      await Promise.all([0, 1, 2].map((step) => changes[(step + index) % 3]()));
      const { title, status, model } = await sessions.getSession(sessionId);
      if (title !== "After" || status !== "archived" || model !== "large") {
        lost.push(`${index}: ${title} ${status} ${model}`);
      }
    }
    expect(lost).toEqual([]);
  });

  it("ends with the title of the last event, however the copies overlap", async () => {
    const { sessionId } = await sessions.createSession({ title: "Before" });
    await Promise.all(
      ["one", "two", "three"].map((title) => sessions.append(sessionId, SESSION_TITLE_EVENT, { title }))
    );
    const titles = (await sessions.history(sessionId)).map((event) => event.payload["title"]);
    expect((await sessions.getSession(sessionId)).title).toBe(titles.at(-1));
  });
});
