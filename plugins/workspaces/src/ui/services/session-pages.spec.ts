/**
 * @module harness-workspaces/ui/services/session-pages.spec
 * @summary Coverage for {@link SessionPages}: the orchestrations the server gives apart beside the pinned
 * ones, their own list, and that the total, "Show more" and a new row follow them.
 */
import type { DestroyRef } from "@angular/core";
import { of } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import { sessionSummary } from "@harness/testing/harness-fixtures";
import type { SessionSummary } from "@decaf-ts/harness-core/ui/common";
import { SessionPages } from "./session-pages";
import type { SessionPageAnswer } from "./session-pages";

const destroyRef = { onDestroy: () => () => undefined } as unknown as DestroyRef;

const orchestration = (sessionId: string, title = sessionId): SessionSummary =>
  sessionSummary({ sessionId, title, orchestration: { teamId: "team-1", worktrees: false } });

describe("SessionPages orchestrations", () => {
  it("the total and Show more do not count an orchestration", () => {
    const rows = [sessionSummary({ sessionId: "s1" }), sessionSummary({ sessionId: "s2" })];
    const answer: SessionPageAnswer = {
      rows,
      total: 2,
      pinned: [],
      orchestrations: [orchestration("orch-1")],
    };
    const read = vi.fn(() => of(answer));
    const pages = new SessionPages(read, destroyRef);
    pages.more();

    expect(pages.total()).toBe(2);
    expect(pages.rows().map((row) => row.sessionId)).toEqual(["s1", "s2"]);
    expect(pages.orchestrations().map((row) => row.sessionId)).toEqual(["orch-1"]);
    expect(pages.left()).toBe(0);
    pages.showMore();
    expect(read).toHaveBeenCalledTimes(1);
    expect(pages.total()).toBe(2);
    expect(pages.has("orch-1")).toBe(true);
    expect(pages.remove("orch-1")).toBe(true);
    expect(pages.orchestrations()).toEqual([]);
    expect(pages.total()).toBe(2);
  });

  it("a new orchestration goes to its list", () => {
    const answer: SessionPageAnswer = { rows: [sessionSummary({ sessionId: "s1" })], total: 1, pinned: [] };
    const read = vi.fn(() => of(answer));
    const pages = new SessionPages(read, destroyRef);
    pages.more();

    pages.put(orchestration("orch-1", "First"));
    expect(pages.orchestrations().map((row) => [row.sessionId, row.title])).toEqual([["orch-1", "First"]]);
    expect(pages.rows().map((row) => row.sessionId)).toEqual(["s1"]);
    expect(pages.total()).toBe(1);
    expect(pages.has("orch-1")).toBe(true);

    pages.put(orchestration("orch-1", "Renamed"));
    expect(pages.orchestrations().map((row) => [row.sessionId, row.title])).toEqual([["orch-1", "Renamed"]]);
    expect(pages.rows().map((row) => row.sessionId)).toEqual(["s1"]);
    expect(pages.total()).toBe(1);
  });

  it("a new room goes to the agents list", () => {
    const answer: SessionPageAnswer = { rows: [sessionSummary({ sessionId: "s1" })], total: 1, pinned: [] };
    const read = vi.fn(() => of(answer));
    const pages = new SessionPages(read, destroyRef);
    pages.more();

    const room = sessionSummary({ sessionId: "room-1", title: "New room", room: { members: [] } });
    pages.put(room);
    expect(pages.agents().map((row) => [row.sessionId, row.room])).toEqual([["room-1", { members: [] }]]);
    expect(pages.rows().map((row) => row.sessionId)).toEqual(["s1"]);
    expect(pages.total()).toBe(1);
    expect(pages.has("room-1")).toBe(true);
  });
});
