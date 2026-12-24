/**
 * @module harness-inbox/tests/unit/inbox-item.test
 * @summary Unit coverage for the persisted inbox row: public view projection
 * and list-filter matching.
 */

import { describe, expect } from "vitest";
import {
  InboxItem,
  matchesInboxFilter,
} from "../../src/models/inbox-item.model.js";

function makeItem(overrides: Partial<InboxItem> = {}): InboxItem {
  return new InboxItem({
    id: "inbox-1",
    kind: "interaction/approval",
    title: "Approval requested",
    body: "Ship it?",
    severity: "warning",
    status: "unread",
    category: "interaction",
    sessionId: "session-1",
    refId: "interaction-1",
    occurredAt: 1_000,
    ...overrides,
  });
}

describe("InboxItem", () => {
  it("projects a persisted row to the public view", () => {
    const item = makeItem({ readAt: 2_000 });

    expect(item.toView()).toEqual({
      id: "inbox-1",
      kind: "interaction/approval",
      title: "Approval requested",
      body: "Ship it?",
      severity: "warning",
      status: "unread",
      category: "interaction",
      sessionId: "session-1",
      refId: "interaction-1",
      occurredAt: 1_000,
      readAt: 2_000,
    });
  });

  it("omits optional fields that are not set", () => {
    const item = makeItem({ body: undefined, sessionId: undefined, refId: undefined, readAt: undefined });

    const view = item.toView();

    expect("body" in view).toBe(false);
    expect("sessionId" in view).toBe(false);
    expect("refId" in view).toBe(false);
    expect("readAt" in view).toBe(false);
  });
});

describe("matchesInboxFilter", () => {
  const row = makeItem();

  it("matches when no filter is given", () => {
    expect(matchesInboxFilter(row, {})).toBe(true);
  });

  it("filters by status, category, kind, and sessionId", () => {
    expect(matchesInboxFilter(row, { status: "unread" })).toBe(true);
    expect(matchesInboxFilter(row, { status: "read" })).toBe(false);
    expect(matchesInboxFilter(row, { category: "interaction" })).toBe(true);
    expect(matchesInboxFilter(row, { category: "task" })).toBe(false);
    expect(matchesInboxFilter(row, { kind: "interaction/approval" })).toBe(true);
    expect(matchesInboxFilter(row, { kind: "interaction/question" })).toBe(false);
    expect(matchesInboxFilter(row, { sessionId: "session-1" })).toBe(true);
    expect(matchesInboxFilter(row, { sessionId: "session-2" })).toBe(false);
  });
});
