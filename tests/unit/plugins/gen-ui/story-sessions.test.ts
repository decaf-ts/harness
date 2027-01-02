/**
 * @module tests/unit/plugins/gen-ui/story-sessions
 * @summary Every Gen UI block of the story sessions passes the server guard: no errors, no warnings, no repairs, except the one refused on purpose.
 */
import { extractGenuiFences } from "../../../../plugins/gen-ui/src/backend/fences/feedback";
import { processGenuiSpec } from "../../../../plugins/gen-ui/src/shared/genui/guard/process";
import { sessionEvents } from "../../../../src/ui/stories/pages/session-fixture";
import { SESSIONS } from "../../../../src/ui/stories/pages/sessions";
import { describe, expect, it } from "vitest";

/** The fence refused on purpose: the session and the question whose answer carries it. */
const REFUSED = { session: "with-problems", ask: "Draw the pricing tiers as cards." };

describe("story sessions Gen UI blocks", () => {
  it("has unique session ids and no word shared between sessions", () => {
    const ids = SESSIONS.map((session) => session.id);
    expect(new Set(ids).size).toBe(ids.length);
    const owners = new Map<string, string>();
    for (const session of SESSIONS) {
      for (const turn of session.turns) {
        for (const word of turn.words) {
          const key = word.toLowerCase();
          expect({ word: key, session: session.id, owner: owners.get(key) }).toEqual({
            word: key,
            session: session.id,
            owner: undefined,
          });
          owners.set(key, session.id);
        }
      }
    }
  });

  it("passes every answer fence through the guard, except the one refused on purpose", () => {
    let refused = 0;
    for (const session of SESSIONS) {
      for (const turn of session.turns) {
        for (const fence of extractGenuiFences(turn.answer)) {
          expect({ session: session.id, ask: turn.ask, closed: fence.closed }).toEqual({
            session: session.id,
            ask: turn.ask,
            closed: true,
          });
          const processed = processGenuiSpec(JSON.parse(fence.raw));
          if (session.id === REFUSED.session && turn.ask === REFUSED.ask) {
            refused += 1;
            expect(processed.errors.length).toBeGreaterThan(0);
            expect(processed.errors.some((error) => error.includes("unknown type 'sparkline'"))).toBe(true);
            continue;
          }
          expect({ session: session.id, ask: turn.ask, errors: processed.errors, warnings: processed.warnings }).toEqual({
            session: session.id,
            ask: turn.ask,
            errors: [],
            warnings: [],
          });
        }
      }
    }
    expect(refused).toBe(1);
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

  it("gives every session unique durable events", () => {
    for (const session of SESSIONS) {
      const events = sessionEvents(session);
      expect({ session: session.id, unique: new Set(events.map((event) => event.id)).size, count: events.length }).toEqual({
        session: session.id,
        unique: events.length,
        count: events.length,
      });
      expect(events.map((event) => event.seq)).toEqual(events.map((_, index) => index));
    }
  });
});
