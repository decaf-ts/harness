/**
 * Verification tests for SAA-2799 — SAA-2695 Phase 6.10 (UI-10), composer
 * interactions.
 *
 * Scope (exit assertion 2, menu half): the pure menu reducer in
 * `composer-trigger-menu.ts` — pending-over-roster opening, pending blocking the
 * default highlight, generation-gated settlements, cross-group wrap, auto-close
 * on empty, failed-group removal, stale-while-revalidate refine, and exact
 * match/positions lookups. No Angular.
 */
import {
  COMPOSER_TRIGGER_MENU_CLOSED,
  closeComposerTriggerMenu,
  composerTriggerActiveCandidate,
  composerTriggerPositions,
  exactComposerTriggerMatch,
  failComposerTriggerGroup,
  isComposerTriggerMenuOpen,
  moveComposerTriggerHighlight,
  openComposerTriggerMenu,
  refineComposerTriggerMenu,
  setComposerTriggerHighlight,
  settleComposerTriggerGroup,
  type ComposerTriggerMenuState,
} from "../../../../src/client/app/pages/chat/composer/composer-trigger-menu";

const COMMANDS = { name: "commands" } as const;
const FILES = { name: "files", title: "Files" } as const;

function openTwo(): ComposerTriggerMenuState {
  return openComposerTriggerMenu("/", "q", [COMMANDS, FILES]);
}

describe("openComposerTriggerMenu", () => {
  it("opens a pending group per source over the roster", () => {
    const state = openTwo();
    expect(state.open).toBe(true);
    expect(state.trigger).toBe("/");
    expect(state.query).toBe("q");
    expect(state.generation).toBe(1);
    expect(state.highlight).toBeNull();
    expect(state.groups).toEqual([
      { source: "commands", status: "pending", items: [] },
      { source: "files", title: "Files", status: "pending", items: [] },
    ]);
  });
});

describe("settleComposerTriggerGroup", () => {
  it("keeps the highlight null while an earlier group is still pending", () => {
    const settled = settleComposerTriggerGroup(openTwo(), 1, "files", [
      { name: "z" },
    ]);
    expect(settled.groups[0]).toMatchObject({ source: "commands", status: "pending" });
    expect(settled.groups[1]).toMatchObject({ source: "files", status: "ready" });
    expect(settled.highlight).toBeNull();
  });

  it("defaults the highlight to the first row once every earlier group settles", () => {
    const pending = settleComposerTriggerGroup(openTwo(), 1, "files", [
      { name: "z" },
    ]);
    const settled = settleComposerTriggerGroup(pending, 1, "commands", [
      { name: "x" },
    ]);
    expect(settled.highlight).toEqual({ source: "commands", index: 0 });
  });

  it("drops a settlement from a stale generation", () => {
    const state = openTwo();
    expect(settleComposerTriggerGroup(state, 0, "commands", [{ name: "x" }])).toBe(
      state
    );
  });

  it("drops a settlement for an unknown source", () => {
    const state = openTwo();
    expect(settleComposerTriggerGroup(state, 1, "nope", [])).toBe(state);
  });

  it("auto-closes when every ready group is empty", () => {
    const one = openComposerTriggerMenu("@", "q", [COMMANDS]);
    const settled = settleComposerTriggerGroup(one, 1, "commands", []);
    expect(settled.open).toBe(false);
    expect(settled.groups).toEqual([]);
    expect(settled.trigger).toBeNull();
  });

  it("does not close while another group is still pending", () => {
    const settled = settleComposerTriggerGroup(openTwo(), 1, "commands", []);
    expect(settled.open).toBe(true);
    expect(settled.groups).toHaveLength(2);
  });
});

describe("failComposerTriggerGroup", () => {
  it("removes the failed group but keeps the menu open", () => {
    const failed = failComposerTriggerGroup(openTwo(), 1, "commands");
    expect(failed.open).toBe(true);
    expect(failed.groups.map((group) => group.source)).toEqual(["files"]);
  });

  it("auto-closes once no groups remain", () => {
    const first = failComposerTriggerGroup(openTwo(), 1, "commands");
    const closed = failComposerTriggerGroup(first, 1, "files");
    expect(closed.open).toBe(false);
    expect(closed.groups).toEqual([]);
  });

  it("ignores a failure for an unknown source or stale generation", () => {
    const state = openTwo();
    expect(failComposerTriggerGroup(state, 1, "nope")).toBe(state);
    expect(failComposerTriggerGroup(state, 0, "commands")).toBe(state);
  });
});

describe("refineComposerTriggerMenu", () => {
  it("keeps stale items on screen while bumping the generation to pending", () => {
    const ready = settleComposerTriggerGroup(openTwo(), 1, "commands", [
      { name: "x" },
    ]);
    const refined = refineComposerTriggerMenu(ready, {
      trigger: "/",
      query: "ne",
      quoted: false,
      position: "leading",
      start: 0,
      end: 3,
    });
    expect(refined.open).toBe(true);
    expect(refined.query).toBe("ne");
    expect(refined.generation).toBe(2);
    expect(refined.groups[0]).toMatchObject({ status: "pending", items: [{ name: "x" }] });
    expect(refined.highlight).toEqual({ source: "commands", index: 0 });
  });

  it("closes when the hit is null", () => {
    const closed = refineComposerTriggerMenu(openTwo(), null);
    expect(closed.open).toBe(false);
    expect(closed.groups).toEqual([]);
  });

  it("drops a settlement sent for the generation before a refine", () => {
    const ready = settleComposerTriggerGroup(openTwo(), 1, "commands", [
      { name: "x" },
    ]);
    const refined = refineComposerTriggerMenu(ready, {
      trigger: "/",
      query: "ne",
      quoted: false,
      position: "leading",
      start: 0,
      end: 3,
    });
    expect(
      settleComposerTriggerGroup(refined, 1, "commands", [{ name: "old" }])
    ).toBe(refined);
  });
});

describe("moveComposerTriggerHighlight", () => {
  function readyState(): ComposerTriggerMenuState {
    const a = openComposerTriggerMenu("/", "", [
      { name: "a" },
      { name: "b" },
    ]);
    const withA = settleComposerTriggerGroup(a, 1, "a", [
      { name: "x" },
      { name: "y" },
    ]);
    return settleComposerTriggerGroup(withA, 1, "b", [{ name: "z" }]);
  }

  it("moves down across groups and wraps back to the first candidate", () => {
    let state = readyState();
    expect(state.highlight).toEqual({ source: "a", index: 0 });
    state = moveComposerTriggerHighlight(state, 1);
    expect(state.highlight).toEqual({ source: "a", index: 1 });
    state = moveComposerTriggerHighlight(state, 1);
    expect(state.highlight).toEqual({ source: "b", index: 0 });
    state = moveComposerTriggerHighlight(state, 1);
    expect(state.highlight).toEqual({ source: "a", index: 0 });
  });

  it("moves up across groups and wraps back to the last candidate", () => {
    const state = moveComposerTriggerHighlight(readyState(), -1);
    expect(state.highlight).toEqual({ source: "b", index: 0 });
  });

  it("starts at the first candidate from a null highlight going down", () => {
    const pending = settleComposerTriggerGroup(openTwo(), 1, "files", [
      { name: "z" },
    ]);
    expect(pending.highlight).toBeNull();
    const moved = moveComposerTriggerHighlight(pending, 1);
    expect(moved.highlight).toEqual({ source: "files", index: 0 });
  });

  it("is a no-op when there are no candidates", () => {
    const empty = openComposerTriggerMenu("/", "", [COMMANDS]);
    expect(moveComposerTriggerHighlight(empty, 1)).toBe(empty);
  });
});

describe("setComposerTriggerHighlight", () => {
  function readyState(): ComposerTriggerMenuState {
    const a = openComposerTriggerMenu("/", "", [{ name: "a" }]);
    return settleComposerTriggerGroup(a, 1, "a", [{ name: "x" }, { name: "y" }]);
  }

  it("parks the highlight on a ready candidate", () => {
    const state = setComposerTriggerHighlight(readyState(), "a", 1);
    expect(state.highlight).toEqual({ source: "a", index: 1 });
  });

  it("ignores an invalid target or the already-active candidate", () => {
    const ready = readyState();
    expect(setComposerTriggerHighlight(ready, "a", 9)).toBe(ready);
    expect(setComposerTriggerHighlight(ready, "nope", 0)).toBe(ready);
    expect(setComposerTriggerHighlight(ready, "a", 0)).toBe(ready);
  });
});

describe("lookups and closing", () => {
  function readyState(): ComposerTriggerMenuState {
    const a = openComposerTriggerMenu("/", "", [
      { name: "a" },
      { name: "b" },
    ]);
    return settleComposerTriggerGroup(a, 1, "a", [{ name: "x" }, { name: "y" }]);
  }

  it("flattens ready candidates in group order", () => {
    const state = readyState();
    expect(composerTriggerPositions(state)).toEqual([
      { source: "a", index: 0 },
      { source: "a", index: 1 },
    ]);
  });

  it("returns the active candidate only for a valid highlight", () => {
    const state = readyState();
    expect(composerTriggerActiveCandidate(state)).toEqual({
      source: "a",
      index: 0,
      candidate: { name: "x" },
    });
    expect(composerTriggerActiveCandidate(openTwo())).toBeNull();
  });

  it("matches an exact candidate name only inside a ready group", () => {
    const state = readyState();
    expect(exactComposerTriggerMatch(state, "a", "x")).toEqual({ name: "x" });
    expect(exactComposerTriggerMatch(state, "a", "z")).toBeNull();
    expect(exactComposerTriggerMatch(state, "b", "x")).toBeNull();
    expect(exactComposerTriggerMatch(openTwo(), "commands", "x")).toBeNull();
  });

  it("reports open only when a highlightable candidate exists", () => {
    expect(isComposerTriggerMenuOpen(openTwo())).toBe(false);
    expect(isComposerTriggerMenuOpen(readyState())).toBe(true);
  });

  it("closes idempotently and preserves the closed rest state reference", () => {
    expect(closeComposerTriggerMenu(COMPOSER_TRIGGER_MENU_CLOSED)).toBe(
      COMPOSER_TRIGGER_MENU_CLOSED
    );
    expect(closeComposerTriggerMenu(openTwo()).open).toBe(false);
  });
});
