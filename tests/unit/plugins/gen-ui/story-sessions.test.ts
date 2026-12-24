/**
 * @module tests/unit/plugins/gen-ui/story-sessions
 * @summary Every Gen UI block of the story sessions passes the server guard: no errors, no warnings, no repairs.
 */
import { extractGenuiFences } from "../../../../plugins/gen-ui/src/backend/fences/feedback";
import { processGenuiSpec } from "../../../../plugins/gen-ui/src/shared/genui/guard";
import { sessionEvents } from "../../../../src/ui/stories/pages/session-fixture";
import { SESSIONS } from "../../../../src/ui/stories/pages/sessions";
import { describe, expect, it } from "vitest";

describe("story sessions Gen UI blocks", () => {
  it("has unique session ids", () => {
    const ids = SESSIONS.map((session) => session.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("passes every answer fence through the guard with no errors and no warnings", () => {
    for (const session of SESSIONS) {
      for (const turn of session.turns) {
        for (const fence of extractGenuiFences(turn.answer)) {
          expect({ session: session.id, ask: turn.ask, closed: fence.closed }).toEqual({
            session: session.id,
            ask: turn.ask,
            closed: true,
          });
          const processed = processGenuiSpec(JSON.parse(fence.raw));
          expect({ session: session.id, ask: turn.ask, errors: processed.errors, warnings: processed.warnings }).toEqual({
            session: session.id,
            ask: turn.ask,
            errors: [],
            warnings: [],
          });
        }
      }
    }
  });

  it("gives the sales report four fences and unique event ids", () => {
    const sales = SESSIONS.find((session) => session.id === "sales-report");
    expect(sales).toBeDefined();
    const fences = (sales?.turns ?? []).flatMap((turn) => extractGenuiFences(turn.answer));
    expect(fences).toHaveLength(4);
    const events = sessionEvents(sales!);
    expect(events).toHaveLength(sales!.turns.length * 6);
    expect(new Set(events.map((event) => event.id)).size).toBe(events.length);
    expect(events.map((event) => event.seq)).toEqual(events.map((_, index) => index));
  });
});
