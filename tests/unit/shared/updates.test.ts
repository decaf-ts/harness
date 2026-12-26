/**
 * @module harness/tests/unit/shared/updates.test
 * @summary How an item is written in a topic of the updates entry.
 */
import { describe, expect, it } from "vitest";
import {
  CONNECTION_TYPE,
  CONNECTION_TYPES,
  decodeUpdateId,
  parseUpdateTopic,
  updateTopic,
} from "../../../src/shared/updates";

describe("updates topics", () => {
  it("C10 an item survives the topic and back, and leaves no dot in its last part", () => {
    for (const id of ["src.d", "a/b c", "ação", ".", "x*y", `d/${"a.".repeat(300)}`]) {
      const topic = updateTopic("Folder", id);
      expect(topic.split(".")).toHaveLength(3);
      // decaf's dispatcher adds the last `.*`.
      for (const sent of [topic, `${topic}.*`]) {
        const item = parseUpdateTopic(sent)!;
        expect(item.name).toBe("Folder");
        expect(decodeUpdateId(item.id)).toBe(id);
      }
    }
  });

  it("reads nothing else as a topic", () => {
    for (const topic of ["Folder.*", "Folder.*.*.*", "Session.x.y", "Folder", "a text", 7, undefined]) {
      expect(parseUpdateTopic(topic)).toBeUndefined();
    }
  });

  it("derives the list of types from the constant", () => {
    expect(CONNECTION_TYPES).toEqual([CONNECTION_TYPE.SSE, CONNECTION_TYPE.WEBSOCKET]);
  });
});
