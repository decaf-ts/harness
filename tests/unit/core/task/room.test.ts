import { describe, expect, it } from "vitest";
import type { SessionEvent } from "../../../../src/shared/session/models";
import {
  roomCalls,
  roomFeed,
  roomLines,
  type RoomLine,
} from "../../../../src/backend/core/task/room";

const event = (
  seq: number,
  type: string,
  payload: Record<string, any>
): SessionEvent => ({ id: `s:${seq}`, seq, type, payload }) as unknown as SessionEvent;

describe("room", () => {
  describe("what an agent has not read", () => {
    it("gives every line on the first time", () => {
      const lines: RoomLine[] = [
        { seq: 1, author: "Person", text: "hello" },
        { seq: 2, author: "A", text: "hi" },
      ];
      expect(roomFeed(lines, undefined)).toEqual({ lines, last: 2 });
    });

    it("gives only the lines after what was read", () => {
      const lines: RoomLine[] = [
        { seq: 4, author: "Person", text: "one" },
        { seq: 9, author: "Person", text: "two" },
      ];
      expect(roomFeed(lines, 4)).toEqual({
        lines: [{ seq: 9, author: "Person", text: "two" }],
        last: 9,
      });
    });

    it("keeps the last 40 lines", () => {
      const lines: RoomLine[] = Array.from({ length: 1000 }, (_, index) => ({
        seq: index + 1,
        author: "Person",
        text: `line ${index + 1}`,
      }));
      const feed = roomFeed(lines, undefined);
      expect(feed.lines).toHaveLength(40);
      expect(feed.lines[0].seq).toBe(961);
      expect(feed.lines[39].seq).toBe(1000);
      expect(feed.last).toBe(1000);
    });

    it("skips no line when the newest alone is over the character limit", () => {
      const lines: RoomLine[] = [
        { seq: 1, author: "Person", text: "x".repeat(33_000) },
      ];
      expect(roomFeed(lines, undefined)).toEqual({ lines: [], last: 0 });
      expect(roomFeed(lines, 0)).toEqual({ lines: [], last: 0 });
      expect(roomFeed(lines, 3)).toEqual({ lines: [], last: 3 });
    });

    it("keeps at most 32,000 characters, whole lines only, the newest kept", () => {
      const lines: RoomLine[] = Array.from({ length: 6 }, (_, index) => ({
        seq: index + 1,
        author: "Person",
        text: String.fromCharCode(65 + index).repeat(10_000),
      }));
      const feed = roomFeed(lines, undefined);
      expect(feed.lines.map((line) => line.seq)).toEqual([4, 5, 6]);
      expect(feed.lines.reduce((sum, line) => sum + line.text.length, 0)).toBe(
        30_000
      );
      expect(feed.last).toBe(6);
    });
  });

  describe("who a text calls", () => {
    const members = new Map([
      ["a", "alice"],
      ["b", "bob"],
      ["c", "carol"],
    ]);

    it("never calls its own name", () => {
      expect(roomCalls("@agent:alice hi @agent:bob", "a", members)).toEqual(["b"]);
    });

    it("calls a name written twice once", () => {
      expect(
        roomCalls("@agent:bob and again @agent:bob", "a", members)
      ).toEqual(["b"]);
    });

    it("ignores one that is not in the room", () => {
      expect(roomCalls("@agent:dave @agent:carol", "a", members)).toEqual(["c"]);
    });

    it("ignores a name inside a word", () => {
      expect(roomCalls("hello @agent:bobby", "a", members)).toEqual([]);
    });
  });

  it("a notice is no line", () => {
    const lines = roomLines(
      [
        event(1, "user/message", {
          id: "u1",
          role: "user",
          content: "hello",
        }),
        event(2, "user/message", {
          id: "n1",
          role: "user",
          content: "A card ended",
          source: { kind: "task" },
        }),
        event(3, "assistant/message", {
          turnId: "t1",
          message: {
            id: "a1",
            role: "assistant",
            content: [{ type: "text", text: "hi" }],
          },
          source: {
            kind: "agent",
            agentProfileId: "a",
            name: "Alice",
            taskId: "t1",
          },
        }),
        event(4, "turn/end", { turnId: "t1", status: "done" }),
      ],
      new Map([["a", "Alice"]])
    );
    expect(lines).toEqual([
      { seq: 1, author: "Person", text: "hello" },
      { seq: 3, author: "Alice", text: "hi" },
    ]);
  });
});
