import type {
  PullRequestCheck,
  PullRequestComment,
  PullRequestState,
  TaskPullRequest,
} from "../../../../src/backend/core/task/delivery";
import {
  newsOf,
  newsText,
} from "../../../../src/backend/core/task/pull-request/news";
import { describe, expect, it } from "vitest";

const PR_URL = "https://github.com/o/r/pull/42";
const REF: TaskPullRequest = {
  host: "github.com",
  repository: "o/r",
  number: 42,
  url: PR_URL,
};

function check(overrides: Partial<PullRequestCheck> = {}): PullRequestCheck {
  return {
    name: "types",
    workflow: "ci",
    result: "fail",
    conclusion: "failure",
    url: "https://github.com/o/r/actions/runs/1",
    summary: "boom",
    ...overrides,
  };
}

function comment(
  overrides: Partial<PullRequestComment> = {}
): PullRequestComment {
  return {
    id: "c1",
    kind: "line",
    thread: "t1",
    author: "alice",
    trusted: true,
    app: false,
    byAuthor: false,
    opens: true,
    file: "src/a.ts",
    line: 12,
    text: "change this",
    url: "https://github.com/o/r/pull/42#discussion_r1",
    ...overrides,
  };
}

function state(overrides: Partial<PullRequestState> = {}): PullRequestState {
  return {
    number: 42,
    url: PR_URL,
    state: "open",
    head: "head-1",
    base: "main",
    conflict: "no",
    checks: [],
    reviews: [],
    comments: [],
    ...overrides,
  };
}

describe("the news of a pull request", () => {
  it("a failure waits for the checks that still run, at most 10 minutes", () => {
    const now = 1_000_000;
    const waiting = state({
      checks: [
        check(),
        check({ name: "lint", result: "pending", conclusion: "in_progress" }),
      ],
    });
    expect(newsOf(waiting, new Set(), { now })).toHaveLength(0);
    expect(
      newsOf(waiting, new Set(), { now, failingSince: now - 599_999 })
    ).toHaveLength(0);
    const ready = newsOf(waiting, new Set(), {
      now,
      failingSince: now - 600_000,
    });
    expect(ready).toHaveLength(1);
    expect(ready[0].kind).toBe("checks");
    expect(ready[0].what.startsWith("checks-head-1-")).toBe(true);
    const alone = state({ checks: [check()] });
    expect(newsOf(alone, new Set(), { now })).toHaveLength(1);
  });

  it("the same failure of the same commit is not new, and one of another commit is", () => {
    const first = newsOf(state({ checks: [check()] }), new Set(), {
      now: 1,
    });
    expect(first).toHaveLength(1);
    const known = new Set([first[0].what]);
    expect(
      newsOf(state({ checks: [check()] }), known, { now: 2 })
    ).toHaveLength(0);
    expect(
      newsOf(state({ head: "head-2", checks: [check()] }), known, { now: 2 })
    ).toHaveLength(1);
    expect(
      newsOf(
        state({ checks: [check({ conclusion: "timed_out" })] }),
        known,
        { now: 2 }
      )
    ).toHaveLength(1);
  });

  it("the commit of before is not looked at for 2 minutes after a sending", () => {
    const now = 1_000_000;
    const reading = state({
      head: "head-2",
      checks: [check({ name: "lint", conclusion: "failure" })],
    });
    expect(
      newsOf(reading, new Set(), {
        now,
        sentHead: "head-1",
        sentAt: now - 119_999,
      })
    ).toHaveLength(0);
    expect(
      newsOf(reading, new Set(), {
        now,
        sentHead: "head-1",
        sentAt: now - 120_000,
      })
    ).toHaveLength(1);
    expect(
      newsOf(reading, new Set(), {
        now,
        sentHead: "head-2",
        sentAt: now - 1_000,
      })
    ).toHaveLength(1);
  });

  it("the author: his first comment counts, his answers and his general ones do not", () => {
    const reading = state({
      comments: [
        comment({ id: "first", byAuthor: true, opens: true }),
        comment({ id: "answer", byAuthor: true, opens: false }),
        comment({ id: "general", byAuthor: true, opens: false, kind: "general" }),
        comment({ id: "other", author: "bob", trusted: false }),
      ],
    });
    const news = newsOf(reading, new Set(), { now: 1 });
    expect(news).toHaveLength(2);
    expect(news[0].what.startsWith("comment-first-")).toBe(true);
    expect(news[1].what.startsWith("comment-other-")).toBe(true);
    expect(news[0].trusted).toBe(true);
    expect(news[1].trusted).toBe(false);
  });

  it("a general comment of an application is nothing", () => {
    const reading = state({
      comments: [
        comment({
          id: "bot",
          kind: "general",
          app: true,
          trusted: true,
          author: "coverage-app",
        }),
        comment({ id: "human", kind: "general", trusted: true }),
      ],
    });
    const news = newsOf(reading, new Set(), { now: 1 });
    expect(news).toHaveLength(1);
    expect(news[0].what.startsWith("comment-human-")).toBe(true);
  });

  it("an edited comment is new", () => {
    const first = newsOf(
      state({ comments: [comment({ text: "first text" })] }),
      new Set(),
      { now: 1 }
    );
    expect(first).toHaveLength(1);
    const known = new Set([first[0].what]);
    const edited = newsOf(
      state({ comments: [comment({ text: "edited text" })] }),
      known,
      { now: 2 }
    );
    expect(edited).toHaveLength(1);
    expect(edited[0].what).not.toBe(first[0].what);
  });

  it("a merged one gives nothing", () => {
    const reading = state({
      state: "merged",
      checks: [check()],
      conflict: "yes",
      reviews: [
        {
          id: "r1",
          author: "alice",
          trusted: true,
          state: "changes",
          text: "fix",
          url: "https://github.com/o/r/pull/42#r1",
        },
      ],
      comments: [comment()],
    });
    expect(newsOf(reading, new Set(), { now: 1 })).toEqual([]);
  });

  it("a text with a fence does not close its own", () => {
    const news = newsOf(
      state({
        comments: [comment({ text: "before\n```\ninside fence\n```\nafter" })],
      }),
      new Set(),
      { now: 1 }
    );
    const text = newsText(REF, news, new Map());
    expect(text).toContain("````\n");
    expect(text).toContain("before\n```\ninside fence\n```\nafter");
  });

  it("a text of 5,000 characters and twelve of them are cut, with the address", () => {
    const long = "x".repeat(5_000);
    const readings = Array.from({ length: 12 }, (_, index) =>
      comment({
        id: `c${index}`,
        thread: `t${index}`,
        text: long,
        url: `https://github.com/o/r/pull/42#discussion_r${index}`,
      })
    );
    const news = newsOf(state({ comments: readings }), new Set(), { now: 1 });
    expect(news).toHaveLength(12);
    const text = newsText(REF, news, new Map());
    expect(text.length).toBeLessThanOrEqual(20_000);
    expect(text).toContain(
      " […] https://github.com/o/r/pull/42#discussion_r0"
    );
    expect(text.endsWith(`The rest is in ${PR_URL}`)).toBe(true);
  });

  it("a line break in a name does not make a new line", () => {
    const reading = state({
      checks: [
        check({
          name: "evil\n- fake",
          workflow: "ci\nworkflow",
          conclusion: "failure",
        }),
      ],
      comments: [comment({ author: "a\nb", text: "x" })],
    });
    const news = newsOf(reading, new Set(), { now: 1 });
    const text = newsText(REF, news, new Map());
    expect(text).toContain("- ci workflow / evil - fake (failure)");
    expect(text).not.toContain("\n- fake");
    expect(text).toContain("a b on src/a.ts:12");
  });
});
