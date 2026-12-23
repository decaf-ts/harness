/**
 * @module harness-chat/ui/helpers/confirm-rewind.spec
 * @summary The question asked before a rewind: what it says in both languages, and that a reply never becomes markup.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { EnvironmentInjector } from "@angular/core";
import { describe, expect, it, vi } from "vitest";
import { confirmRewind, rewindQuestion } from "./confirm-rewind";

const translator = (language: string) => {
  const catalog = JSON.parse(readFileSync(join(process.cwd(), `src/assets/i18n/${language}.json`), "utf8"));
  return (key: string): string => key.split(".").reduce((node, part) => node?.[part], catalog) ?? key;
};

function draw(language: string, reply: string): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = rewindQuestion(translator(language), reply);
  return root;
}

describe("the question before a rewind", () => {
  it.each(["en", "pt"])("names what happens, with no missing text: %s", (language) => {
    const root = draw(language, "done");
    expect(root.querySelectorAll("li")).toHaveLength(4);
    expect(root.textContent).not.toContain("rewind.confirm");
  });

  it("says that the source is archived and its panel tabs end", () => {
    const text = draw("en", "").textContent;
    expect(text).toContain("Everything after it is left out.");
    expect(text).toContain("Opens in the place of this one");
    expect(text).toContain("Archived and still readable. Its side panel tabs close and what they run ends");
    expect(text).toContain("Changes already made to files stay as they are");
  });

  it("promises only what was saved, and quotes the reply as the chosen one", () => {
    const text = draw("en", "done").textContent;
    expect(text).toContain("Kept: Everything saved up to this reply. If the reply was stopped, the part that was not saved is lost");
    expect(text).toContain("Chosen reply:done");
  });

  it("quotes the start of the reply as text", () => {
    const root = draw("en", '<img src=x onerror="a()">\n  & more');
    expect(root.querySelector("img")).toBeNull();
    expect(root.querySelector("blockquote")?.textContent).toBe('<img src=x onerror="a()"> & more');
    expect(draw("en", "a".repeat(300)).querySelector("blockquote")?.textContent).toBe(`${"a".repeat(200)}…`);
    expect(draw("en", " ").querySelector("blockquote")).toBeNull();
  });

  it.each([
    ["confirm", true],
    ["cancel", false],
    ["backdrop", false],
    [undefined, false],
  ])("answers yes only to the confirm button of the library modal: %s", async (role, expected) => {
    const present = vi.fn();
    const open = vi.fn(async () => ({ present, onDidDismiss: async () => ({ role }) }));
    const injector = {} as EnvironmentInjector;
    await expect(confirmRewind(open as never, injector, "title", "message")).resolves.toBe(expected);
    expect(present).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: "title", message: "message", translatable: false }),
      undefined,
      injector
    );
  });
});
