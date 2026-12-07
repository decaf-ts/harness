/**
 * Verification tests for SAA-2799 — SAA-2695 Phase 6.10 (UI-10), composer
 * interactions.
 *
 * Scope (exit assertion 4): the pure context-menu core in
 * `composer-context-menu.ts` — capability-driven enable/disable, separator and
 * disabled skipping with wrap, first-selectable activation, selectable predicate,
 * active item, index parking, and closing. No Angular, no DOM.
 */
import {
  COMPOSER_CONTEXT_MENU_CLOSED,
  buildComposerContextMenu,
  closeComposerContextMenu,
  composerContextMenuActiveItem,
  createComposerContextMenu,
  firstComposerContextMenuIndex,
  isComposerContextMenuItemSelectable,
  lastComposerContextMenuIndex,
  moveComposerContextMenuIndex,
  setComposerContextMenuIndex,
  type ComposerContextMenuItem,
} from "../../../../src/client/app/pages/chat/composer/composer-context-menu";

function byId(
  items: readonly ComposerContextMenuItem[],
  id: string
): ComposerContextMenuItem {
  const found = items.find((item) => item.id === id);
  if (!found) throw new Error(`missing item ${id}`);
  return found;
}

describe("buildComposerContextMenu", () => {
  it("disables cut, copy, and clear for an empty composer while leaving paste enabled", () => {
    const items = buildComposerContextMenu({});
    expect(items.map((item) => item.id)).toEqual([
      "cut",
      "copy",
      "paste",
      "sep-edit",
      "command-palette",
      "insert-reference",
      "sep-insert",
      "clear-draft",
    ]);
    expect(byId(items, "cut").disabled).toBe(true);
    expect(byId(items, "copy").disabled).toBe(true);
    expect(byId(items, "paste").disabled).toBeUndefined();
    expect(byId(items, "command-palette").disabled).toBeUndefined();
    expect(byId(items, "insert-reference").disabled).toBe(false);
    expect(byId(items, "clear-draft").disabled).toBe(true);
    expect(items.some((item) => item.id === "answer-question")).toBe(false);
  });

  it("enables cut, copy, and clear when there is a selection and a draft", () => {
    const items = buildComposerContextMenu({ hasSelection: true, hasDraft: true });
    expect(byId(items, "cut").disabled).toBe(false);
    expect(byId(items, "copy").disabled).toBe(false);
    expect(byId(items, "clear-draft").disabled).toBe(false);
  });

  it("keeps copy but disables cut when the draft is explicitly empty", () => {
    const items = buildComposerContextMenu({
      hasSelection: true,
      hasDraft: false,
    });
    expect(byId(items, "cut").disabled).toBe(true);
    expect(byId(items, "copy").disabled).toBe(false);
    expect(byId(items, "clear-draft").disabled).toBe(true);
  });

  it("treats an unset hasDraft as non-empty for cut", () => {
    const items = buildComposerContextMenu({ hasSelection: true });
    expect(byId(items, "cut").disabled).toBe(false);
  });

  it("inserts the pending-question row after the edit separator", () => {
    const items = buildComposerContextMenu({ hasPendingQuestion: true });
    expect(items.map((item) => item.id)).toEqual([
      "cut",
      "copy",
      "paste",
      "sep-edit",
      "answer-question",
      "command-palette",
      "insert-reference",
      "sep-insert",
      "clear-draft",
    ]);
    expect(byId(items, "answer-question").labelKey).toBe(
      "harness.composer.context.answerQuestion"
    );
  });

  it("disables insert-reference only when references are explicitly unavailable", () => {
    expect(
      byId(buildComposerContextMenu({ canInsertReference: false }), "insert-reference")
        .disabled
    ).toBe(true);
    expect(
      byId(buildComposerContextMenu({ canInsertReference: true }), "insert-reference")
        .disabled
    ).toBe(false);
  });

  it("marks only clear-draft as destructive", () => {
    const items = buildComposerContextMenu({ hasDraft: true });
    expect(byId(items, "clear-draft").danger).toBe(true);
    expect(items.filter((item) => item.danger).map((item) => item.id)).toEqual([
      "clear-draft",
    ]);
  });
});

describe("isComposerContextMenuItemSelectable", () => {
  it("rejects separators and disabled rows, accepts normal rows", () => {
    expect(
      isComposerContextMenuItemSelectable({
        id: "s",
        labelKey: "",
        label: "",
        separator: true,
      })
    ).toBe(false);
    expect(
      isComposerContextMenuItemSelectable({
        id: "d",
        labelKey: "",
        label: "D",
        disabled: true,
      })
    ).toBe(false);
    expect(
      isComposerContextMenuItemSelectable({ id: "n", labelKey: "", label: "N" })
    ).toBe(true);
  });
});

describe("first/last selectable index", () => {
  const items = buildComposerContextMenu({});

  it("finds the first and last selectable rows, skipping separators and disabled rows", () => {
    expect(firstComposerContextMenuIndex(items)).toBe(2);
    expect(lastComposerContextMenuIndex(items)).toBe(5);
  });

  it("returns -1 when nothing is selectable", () => {
    const none: ComposerContextMenuItem[] = [
      { id: "a", labelKey: "", label: "A", disabled: true },
      { id: "s", labelKey: "", label: "", separator: true },
    ];
    expect(firstComposerContextMenuIndex(none)).toBe(-1);
    expect(lastComposerContextMenuIndex(none)).toBe(-1);
  });
});

describe("moveComposerContextMenuIndex", () => {
  const items = buildComposerContextMenu({});

  it("moves down, skipping separators, and wraps around", () => {
    expect(moveComposerContextMenuIndex(items, 2, 1)).toBe(4);
    expect(moveComposerContextMenuIndex(items, 4, 1)).toBe(5);
    expect(moveComposerContextMenuIndex(items, 5, 1)).toBe(2);
  });

  it("moves up, skipping separators, and wraps around", () => {
    expect(moveComposerContextMenuIndex(items, 2, -1)).toBe(5);
    expect(moveComposerContextMenuIndex(items, 5, -1)).toBe(4);
  });

  it("starts at the first/last selectable from -1", () => {
    expect(moveComposerContextMenuIndex(items, -1, 1)).toBe(2);
    expect(moveComposerContextMenuIndex(items, -1, -1)).toBe(5);
  });

  it("walks across a pending-question row", () => {
    const withQuestion = buildComposerContextMenu({ hasPendingQuestion: true });
    expect(moveComposerContextMenuIndex(withQuestion, 2, 1)).toBe(4);
  });

  it("returns -1 for an empty or fully unselectable menu", () => {
    expect(moveComposerContextMenuIndex([], 0, 1)).toBe(-1);
    const none: ComposerContextMenuItem[] = [
      { id: "a", labelKey: "", label: "A", disabled: true },
      { id: "s", labelKey: "", label: "", separator: true },
    ];
    expect(moveComposerContextMenuIndex(none, 0, 1)).toBe(-1);
  });
});

describe("createComposerContextMenu", () => {
  it("opens at the point with the first selectable row active", () => {
    const items = buildComposerContextMenu({});
    const model = createComposerContextMenu(items, 12, 34);
    expect(model.open).toBe(true);
    expect(model.x).toBe(12);
    expect(model.y).toBe(34);
    expect(model.activeIndex).toBe(2);
    expect(model.items).toEqual(items);
    expect(model.items).not.toBe(items);
  });
});

describe("setComposerContextMenuIndex", () => {
  const items = buildComposerContextMenu({});
  const model = createComposerContextMenu(items, 0, 0);

  it("parks on a selectable row and is a no-op when already active", () => {
    const moved = setComposerContextMenuIndex(model, 4);
    expect(moved.activeIndex).toBe(4);
    expect(setComposerContextMenuIndex(moved, 4)).toBe(moved);
  });

  it("ignores out-of-range, separator, and disabled targets", () => {
    expect(setComposerContextMenuIndex(model, -1)).toBe(model);
    expect(setComposerContextMenuIndex(model, 99)).toBe(model);
    expect(setComposerContextMenuIndex(model, 3)).toBe(model);
    expect(setComposerContextMenuIndex(model, 0)).toBe(model);
  });
});

describe("composerContextMenuActiveItem", () => {
  const items = buildComposerContextMenu({});
  const model = createComposerContextMenu(items, 0, 0);

  it("returns the active selectable item", () => {
    expect(composerContextMenuActiveItem(model)?.id).toBe("paste");
    expect(
      composerContextMenuActiveItem({ ...model, activeIndex: 4 })?.id
    ).toBe("command-palette");
  });

  it("returns null when the active row is missing, disabled, or a separator", () => {
    expect(composerContextMenuActiveItem({ ...model, activeIndex: -1 })).toBeNull();
    expect(composerContextMenuActiveItem({ ...model, activeIndex: 0 })).toBeNull();
    expect(composerContextMenuActiveItem({ ...model, activeIndex: 3 })).toBeNull();
  });
});

describe("closeComposerContextMenu", () => {
  it("returns the closed rest state", () => {
    expect(closeComposerContextMenu()).toBe(COMPOSER_CONTEXT_MENU_CLOSED);
    expect(COMPOSER_CONTEXT_MENU_CLOSED).toEqual({
      open: false,
      x: 0,
      y: 0,
      items: [],
      activeIndex: -1,
    });
  });
});
