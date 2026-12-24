// The published `@decaf-ts/for-angular/agent` bundle pulls the full Angular +
// Ionic runtime (and two decaf metadata registries) into a plain unit test run,
// so the pure module is pinned from the committed fixture instead.
import type { AgentChatToolPartStatus } from "../../../fixtures/for-angular/agent/types";
import {
  firstLine,
  resolveSkillInstructions,
  resolveSkillName,
  resolveSkillRowView,
  resolveSkillState,
} from "../../../fixtures/for-angular/agent/components/chat-skill-row/skill-row.model";
import { describe, it, expect } from "vitest";

const SKILL = "skill";

describe("firstLine", () => {
  it("returns everything before the first newline", () => {
    expect(firstLine("one line")).toBe("one line");
    expect(firstLine("first\nsecond")).toBe("first");
    expect(firstLine("first\nsecond\nthird")).toBe("first");
    expect(firstLine("")).toBe("");
  });
});

describe("resolveSkillState", () => {
  it.each<[AgentChatToolPartStatus, string]>([
    ["queued", "running"],
    ["running", "running"],
    ["succeeded", "ok"],
    ["failed", "error"],
  ])("maps %s to %s", (status, expected) => {
    expect(resolveSkillState(status)).toBe(expected);
  });
});

describe("resolveSkillName", () => {
  it("prefers the name member of the parsed arguments", () => {
    expect(resolveSkillName({ name: "summarize" }, SKILL)).toBe("summarize");
  });

  it("falls back to the raw call name when the arguments carry no name", () => {
    expect(resolveSkillName({}, "custom")).toBe("custom");
    expect(resolveSkillName(undefined, "custom")).toBe("custom");
    expect(resolveSkillName(null, "custom")).toBe("custom");
    expect(resolveSkillName({ name: "" }, "custom")).toBe("custom");
    expect(resolveSkillName(42, "custom")).toBe("custom");
  });

  it("parses a JSON string input and keeps only the first line", () => {
    expect(resolveSkillName('{"name":"summarize"}', SKILL)).toBe("summarize");
    expect(resolveSkillName('{"name":"first\\nsecond"}', SKILL)).toBe("first");
  });

  it("uses the first line of a truncated (unparseable) JSON string", () => {
    expect(resolveSkillName('{"name":"par', SKILL)).toBe('{"name":"par');
  });
});

describe("resolveSkillInstructions", () => {
  it("returns null when there is nothing to show", () => {
    expect(resolveSkillInstructions(undefined)).toBeNull();
    expect(resolveSkillInstructions(null)).toBeNull();
    expect(resolveSkillInstructions("")).toBeNull();
  });

  it("keeps string output verbatim and serializes object output as JSON", () => {
    expect(resolveSkillInstructions("do the thing")).toBe("do the thing");
    expect(resolveSkillInstructions({ steps: ["a", "b"] })).toBe(
      JSON.stringify({ steps: ["a", "b"] }, null, 2),
    );
    expect(resolveSkillInstructions(["x"])).toBe(JSON.stringify(["x"], null, 2));
  });

  it("falls back to String for cyclic values instead of throwing", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic["self"] = cyclic;
    expect(() => resolveSkillInstructions(cyclic)).not.toThrow();
    expect(resolveSkillInstructions(cyclic)).toBe(String(cyclic));
  });
});

describe("resolveSkillRowView", () => {
  it("collapses queued and running calls to the running state with no summary", () => {
    for (const status of ["queued", "running"] as AgentChatToolPartStatus[]) {
      const view = resolveSkillRowView({ name: SKILL, status });
      expect(view.state).toBe("running");
      expect(view.errorSummary).toBeNull();
      expect(view.instructions).toBeNull();
      expect(view.expandable).toBe(false);
    }
  });

  it("collapses succeeded calls to the ok state", () => {
    const view = resolveSkillRowView({
      name: SKILL,
      status: "succeeded",
      output: "instructions body",
    });
    expect(view.state).toBe("ok");
    expect(view.errorSummary).toBeNull();
    expect(view.instructions).toBe("instructions body");
    expect(view.expandable).toBe(true);
  });

  it("exposes a single-line error as the failed summary", () => {
    const view = resolveSkillRowView({
      name: SKILL,
      status: "failed",
      error: "permission denied",
      output: "partial output",
    });
    expect(view.state).toBe("error");
    expect(view.errorSummary).toBe("permission denied");
    expect(view.instructions).toBe("partial output");
    expect(view.expandable).toBe(true);
  });

  it("falls back to the first line of the output when a failure carries no error", () => {
    const view = resolveSkillRowView({
      name: SKILL,
      status: "failed",
      output: "first line\nsecond line",
    });
    expect(view.errorSummary).toBe("first line");
  });

  it("is expandable only when instructions are present", () => {
    expect(resolveSkillRowView({ name: SKILL, status: "succeeded" }).expandable).toBe(false);
    expect(
      resolveSkillRowView({ name: SKILL, status: "succeeded", output: "" }).expandable,
    ).toBe(false);
    expect(
      resolveSkillRowView({ name: SKILL, status: "succeeded", output: "x" }).expandable,
    ).toBe(true);
  });

  it("recovers the display name from a { name } argument object", () => {
    const view = resolveSkillRowView({
      name: SKILL,
      status: "succeeded",
      input: { name: "release-notes" },
    });
    expect(view.title).toBe("release-notes");
  });

  it("summarizes a multi-line error to its first line (documented contract)", () => {
    const view = resolveSkillRowView({
      name: SKILL,
      status: "failed",
      error: "boom\n  at frame.ts:1:1",
    });
    expect(view.errorSummary).toBe("boom");
  });
});
