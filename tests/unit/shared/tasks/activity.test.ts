import { describe, expect, it } from "vitest";
import { activityState } from "../../../../src/shared/tasks/activity";

const NOW = 1_000_000;
const FIVE = 5 * 60_000;

describe("activityState", () => {
  it("is active before the limit, and the limit is silent", () => {
    expect(
      activityState({
        now: NOW,
        lastActivityAt: NOW - (FIVE - 1000),
        silentAfterMs: FIVE,
        tools: [],
      })
    ).toEqual({ state: "active", since: NOW - (FIVE - 1000) });
    expect(
      activityState({
        now: NOW,
        lastActivityAt: NOW - 4 * 60_000 - 59_000,
        silentAfterMs: FIVE,
        tools: [],
      })
    ).toEqual({ state: "active", since: NOW - 4 * 60_000 - 59_000 });
    expect(
      activityState({
        now: NOW,
        lastActivityAt: NOW - FIVE,
        silentAfterMs: FIVE,
        tools: [],
      })
    ).toEqual({ state: "silent", since: NOW - FIVE });
  });

  it("a tool at work wins over silent and is the oldest one", () => {
    const tools = [
      { name: "shell", since: NOW - 3 * 60_000 },
      { name: "fs_read", since: NOW - 10 * 60_000 },
    ];
    expect(
      activityState({
        now: NOW,
        lastActivityAt: NOW - 60 * 60_000,
        silentAfterMs: FIVE,
        tools,
      })
    ).toEqual({ state: "tool", since: NOW - 10 * 60_000, tool: "fs_read" });
    expect(
      activityState({
        now: NOW,
        lastActivityAt: NOW,
        silentAfterMs: FIVE,
        tools: [{ name: "Bash", since: NOW - 2000 }],
      })
    ).toEqual({ state: "tool", since: NOW - 2000, tool: "Bash" });
  });
});
