import "reflect-metadata";
import {
  BASE_COLUMNS,
  placeOf,
  type BoardColumnDefinition,
} from "../../../../src/backend/core/board/columns";
import { describe, expect, it } from "vitest";

function column(
  overrides: Partial<BoardColumnDefinition> & { id: string }
): BoardColumnDefinition {
  return {
    title: overrides.id,
    status: "todo",
    order: 100,
    origin: "plugin",
    ...overrides,
  };
}

describe("board columns (unit)", () => {
  it("lists the six base columns one for each status", () => {
    expect(BASE_COLUMNS.map((entry) => [entry.id, entry.status, entry.order])).toEqual([
      ["backlog", "backlog", 10],
      ["todo", "todo", 20],
      ["in_progress", "in_progress", 30],
      ["in_review", "in_review", 40],
      ["blocked", "blocked", 50],
      ["done", "done", 60],
    ]);
    expect(BASE_COLUMNS.every((entry) => entry.origin === "core")).toBe(true);
  });

  describe("places a card by the table", () => {
    const columns: BoardColumnDefinition[] = [
      ...BASE_COLUMNS,
      column({ id: "acme:qa", status: "in_review", order: 45 }),
    ];

    it("chosen", () => {
      expect(
        placeOf(
          { status: "in_review", columnId: "acme:qa", source: "local" },
          columns
        )
      ).toBe("acme:qa");
    });

    it("chosen hidden", () => {
      const hidden = columns.map((entry) =>
        entry.id === "acme:qa" ? { ...entry, hidden: true } : entry
      );
      expect(
        placeOf(
          { status: "in_review", columnId: "acme:qa", source: "local" },
          hidden
        )
      ).toBe("in_review");
    });

    it("chosen gone", () => {
      expect(
        placeOf(
          { status: "in_review", columnId: "acme:gone", source: "local" },
          columns
        )
      ).toBe("in_review");
    });

    it("chosen of another status", () => {
      expect(
        placeOf(
          { status: "in_review", columnId: "todo", source: "local" },
          columns
        )
      ).toBe("in_review");
    });

    it("by source", () => {
      const withSource: BoardColumnDefinition[] = [
        ...columns,
        column({ id: "acme:jira-review", status: "in_review", sourceId: "jira", order: 50 }),
      ];
      expect(placeOf({ status: "in_review", source: "jira" }, withSource)).toBe(
        "acme:jira-review"
      );
      expect(placeOf({ status: "in_review", source: "local" }, withSource)).toBe(
        "in_review"
      );
    });

    it("none", () => {
      expect(placeOf({ status: "cancelled", source: "local" }, columns)).toBeUndefined();
    });
  });

  it("a column of a source receives only its cards", () => {
    const columns: BoardColumnDefinition[] = [
      column({ id: "in_progress", status: "in_progress", order: 30, origin: "core" }),
      column({
        id: "acme:jira",
        status: "in_progress",
        sourceId: "jira",
        order: 40,
      }),
    ];
    expect(placeOf({ status: "in_progress", source: "jira" }, columns)).toBe(
      "acme:jira"
    );
    expect(placeOf({ status: "in_progress", source: "local" }, columns)).toBe(
      "in_progress"
    );
    expect(
      placeOf({ status: "in_progress", source: "github" }, columns)
    ).toBe("in_progress");
  });

  it("the first column when every column takes a source", () => {
    const columns: BoardColumnDefinition[] = [
      column({ id: "acme:b", status: "todo", sourceId: "jira", order: 20 }),
      column({ id: "acme:a", status: "todo", sourceId: "jira", order: 20 }),
    ];
    expect(placeOf({ status: "todo", source: "local" }, columns)).toBe("acme:a");
  });
});
