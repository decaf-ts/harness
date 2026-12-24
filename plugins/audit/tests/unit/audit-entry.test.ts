/**
 * @module harness-audit/tests/unit/audit-entry.test
 * @summary Unit coverage for the append-only audit row: public view projection
 * and list-filter matching.
 */

import { describe, expect } from "vitest";
import {
  AuditEntry,
  matchesAuditFilter,
} from "../../src/models/audit-entry.model.js";

function makeEntry(overrides: Partial<AuditEntry> = {}): AuditEntry {
  return new AuditEntry({
    id: "audit-1",
    at: 1_000,
    category: "workflow",
    action: "workflow/run-end",
    summary: "Workflow wf-1 completed",
    actor: "agent:runner",
    sessionId: "session-1",
    refId: "run-1",
    severity: "success",
    details: { status: "completed" },
    ...overrides,
  });
}

describe("AuditEntry", () => {
  it("projects a persisted row to the public view", () => {
    expect(makeEntry().toView()).toEqual({
      id: "audit-1",
      at: 1_000,
      category: "workflow",
      action: "workflow/run-end",
      summary: "Workflow wf-1 completed",
      actor: "agent:runner",
      sessionId: "session-1",
      refId: "run-1",
      severity: "success",
      details: { status: "completed" },
    });
  });

  it("omits optional fields that are not set", () => {
    const view = makeEntry({
      actor: undefined,
      sessionId: undefined,
      refId: undefined,
      severity: undefined,
      details: undefined,
    }).toView();

    expect("actor" in view).toBe(false);
    expect("sessionId" in view).toBe(false);
    expect("refId" in view).toBe(false);
    expect("severity" in view).toBe(false);
    expect("details" in view).toBe(false);
  });
});

describe("matchesAuditFilter", () => {
  const row = makeEntry();

  it("matches when no filter is given", () => {
    expect(matchesAuditFilter(row, {})).toBe(true);
  });

  it("filters by category, action, and sessionId", () => {
    expect(matchesAuditFilter(row, { category: "workflow" })).toBe(true);
    expect(matchesAuditFilter(row, { category: "task" })).toBe(false);
    expect(matchesAuditFilter(row, { action: "workflow/run-end" })).toBe(true);
    expect(matchesAuditFilter(row, { action: "workflow/run-start" })).toBe(false);
    expect(matchesAuditFilter(row, { sessionId: "session-1" })).toBe(true);
    expect(matchesAuditFilter(row, { sessionId: "session-2" })).toBe(false);
  });

  it("filters inclusively by since and until", () => {
    expect(matchesAuditFilter(row, { since: 1_000 })).toBe(true);
    expect(matchesAuditFilter(row, { since: 1_001 })).toBe(false);
    expect(matchesAuditFilter(row, { until: 1_000 })).toBe(true);
    expect(matchesAuditFilter(row, { until: 999 })).toBe(false);
    expect(matchesAuditFilter(row, { since: 500, until: 1_500 })).toBe(true);
  });
});
