import { describe, expect, it, vi } from "vitest";
import { createFileEditor } from "./editor-setup";

// jsdom has no layout; CodeMirror measures text ranges.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

describe("editor setup", () => {
  it("C63 the editor reports edits and Mod-s and replaces its text", async () => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    const events = { change: vi.fn(), save: vi.fn() };
    const editor = await createFileEditor({
      parent,
      path: "a.ts",
      text: "const a = 1;",
      readOnly: false,
      dark: false,
      events,
    });
    expect(parent.querySelector(".cm-content")?.textContent).toContain("const a");
    editor.setText("two");
    expect(events.change).toHaveBeenLastCalledWith("two");
    parent.querySelector(".cm-content")!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true })
    );
    expect(events.save).toHaveBeenCalledTimes(1);
    editor.destroy();
    parent.remove();
  });
});
