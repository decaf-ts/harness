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
      "in backticks",
      "`STATUS: DONE`",
      { status: "done", report: "`STATUS: DONE`" },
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
});
