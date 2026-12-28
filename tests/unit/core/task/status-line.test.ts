import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { readStatusLine } from "../../../../src/backend/core/task/statusLine";

describe("readStatusLine", () => {
  const cases: Array<[string, string, ReturnType<typeof readStatusLine>]> = [
    [
      "done",
      "Did the work.\nSTATUS: DONE",
      { status: "done", report: "Did the work.\nSTATUS: DONE" },
    ],
    [
      "blocked with reason",
      "Report\nSTATUS: BLOCKED - needs the token",
      {
        status: "blocked",
        reason: "needs the token",
        report: "Report\nSTATUS: BLOCKED - needs the token",
      },
    ],
    [
      "question",
      "Report\nSTATUS: QUESTION - which branch?",
      {
        status: "question",
        reason: "which branch?",
        report: "Report\nSTATUS: QUESTION - which branch?",
      },
    ],
    [
      "in bold",
      "**STATUS: DONE**",
      { status: "done", report: "**STATUS: DONE**" },
    ],
    [
      "in bold around the keyword",
      "**STATUS:** DONE",
      { status: "done", report: "**STATUS:** DONE" },
    ],
    [
      "in bold around the keyword and the word",
      "**STATUS: BLOCKED** - needs the token",
      {
        status: "blocked",
        reason: "needs the token",
        report: "**STATUS: BLOCKED** - needs the token",
      },
    ],
    [
      "in bold around the word",
      "STATUS: **DONE**",
      { status: "done", report: "STATUS: **DONE**" },
    ],
    [
      "in backticks",
      "`STATUS: DONE`",
      { status: "done", report: "`STATUS: DONE`" },
    ],
    [
      "backticks around the keyword",
      "`STATUS`: DONE",
      { status: "done", report: "`STATUS`: DONE" },
    ],
    [
      "backticks around the word",
      "STATUS: `DONE`",
      { status: "done", report: "STATUS: `DONE`" },
    ],
    [
      "in a code block",
      "Did the work.\n```\nSTATUS: DONE\n```",
      { status: "done", report: "Did the work.\n```\nSTATUS: DONE\n```" },
    ],
    [
      "in a code block with a language",
      "Did the work.\n```markdown\nSTATUS: BLOCKED - needs the token\n```",
      {
        status: "blocked",
        reason: "needs the token",
        report:
          "Did the work.\n```markdown\nSTATUS: BLOCKED - needs the token\n```",
      },
    ],
    [
      "before a rule",
      "Report\nSTATUS: DONE\n---",
      { status: "done", report: "Report\nSTATUS: DONE\n---" },
    ],
    [
      "before asterisks",
      "Report\nSTATUS: QUESTION - which branch?\n***",
      {
        status: "question",
        reason: "which branch?",
        report: "Report\nSTATUS: QUESTION - which branch?\n***",
      },
    ],
    [
      "in a quote",
      "Report\n> STATUS: DONE\n>",
      { status: "done", report: "Report\n> STATUS: DONE\n>" },
    ],
    [
      "lower case",
      "status: done",
      { status: "done", report: "status: done" },
    ],
    [
      "a line after it",
      "STATUS: DONE\nthanks for reading",
      { status: "missing", report: "STATUS: DONE\nthanks for reading" },
    ],
    [
      "an asterisk inside the reason",
      "Report\nSTATUS: BLOCKED - need access to *.example",
      {
        status: "blocked",
        reason: "need access to *.example",
        report: "Report\nSTATUS: BLOCKED - need access to *.example",
      },
    ],
    [
      "no reason",
      "STATUS: BLOCKED",
      { status: "missing", report: "STATUS: BLOCKED" },
    ],
    ["empty text", "", { status: "missing", report: "" }],
  ];

  it.each(cases)("%s", (_name, text, expected) => {
    expect(readStatusLine(text)).toEqual(expected);
  });

  it("r2-2: a fenced or marked status line is read", () => {
    const forms = [
      "Done.\n```\nSTATUS: DONE\n```",
      "**STATUS:** DONE",
      "**STATUS: BLOCKED** - needs the token",
      "STATUS: `DONE`",
    ];
    for (const text of forms) {
      expect(readStatusLine(text).status, text).not.toBe("missing");
    }
    expect(readStatusLine(forms[2])).toMatchObject({
      status: "blocked",
      reason: "needs the token",
    });
  });
});
