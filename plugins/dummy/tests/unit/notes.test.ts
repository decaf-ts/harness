import { beforeAll, describe, expect } from "vitest";
import "reflect-metadata";
import { RamAdapter } from "@decaf-ts/core/ram";
import { DUMMY_NOTE_MAX_LENGTH, DUMMY_NOTES_LIMIT, DummyNotesService } from "../../src/index";

describe("dummy notes", () => {
  const notes = new DummyNotesService();
  const texts = async (): Promise<string[]> => (await notes.list()).map(({ text }) => text);

  beforeAll(() => new RamAdapter({}, "dummy-notes"));

  it("start empty, are kept oldest first and are deleted one by one", async () => {
    expect(await notes.list()).toEqual([]);
    await notes.add({ text: " first " });
    const [first, second] = await notes.add({ text: "second" });
    expect(await texts()).toEqual(["first", "second"]);
    expect(first.id).not.toBe(second.id);
    await notes.remove(first.id);
    expect(await texts()).toEqual(["second"]);
    await expect(notes.remove(first.id)).rejects.toMatchObject({ code: 404 });
    await expect(notes.remove("constructor")).rejects.toMatchObject({ code: 404 });
    await notes.remove(second.id);
  });

  it.each([[null], [[]], [{}], [{ text: " " }], [{ text: 1 }], [{ text: "a".repeat(DUMMY_NOTE_MAX_LENGTH + 1) }], [{ text: "a", id: "mine" }]])(
    "refuse %j",
    async (body) => {
      await expect(notes.add(body)).rejects.toMatchObject({ code: 400 });
      expect(await notes.list()).toEqual([]);
    }
  );

  it("refuse one past the limit, also when they arrive together", async () => {
    const answers = await Promise.allSettled(Array.from({ length: DUMMY_NOTES_LIMIT + 1 }, (_, index) => notes.add({ text: `${index}` })));
    expect(answers.filter(({ status }) => status === "rejected")).toEqual([expect.objectContaining({ reason: expect.objectContaining({ code: 409 }) })]);
    expect(await notes.list()).toHaveLength(DUMMY_NOTES_LIMIT);
  });
});
