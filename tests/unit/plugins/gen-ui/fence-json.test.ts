import {
  completeFenceJson,
  repairFenceJson,
  trimToBalancedRoot,
} from "../../../../plugins/gen-ui/src/shared/fence-repair";
import {
  isGenuiFenceLanguage,
  normalizeFenceLanguage,
} from "../../../../plugins/gen-ui/src/shared/fence-language";
import { resolveFence } from "../../../../plugins/gen-ui/src/shared/fence-resolve";
import { parsePartialGenuiSpec } from "../../../../plugins/gen-ui/src/shared/genui/parse-partial";
import { mergePanelSpecs } from "../../../../plugins/gen-ui/src/shared/panel-merge";
import type { GenuiSpec } from "../../../../plugins/gen-ui/src/shared/genui/spec";
import { describe, expect, it } from "vitest";

const text = (content: string) => ({ type: "text", content });

describe("fence JSON repair", () => {
  it("removes a trailing comma before a closer", () => {
    const repaired = repairFenceJson('{"items":[{"type":"text","content":"hi"},]}');
    expect(repaired).not.toBeNull();
    expect(repaired?.repairs).toBeGreaterThanOrEqual(1);
    expect(JSON.parse(repaired!.text)).toEqual({ items: [text("hi")] });
  });

  it("completes an unterminated string and its missing closers", () => {
    const repaired = completeFenceJson('{"items":[{"type":"text","content":"hi');
    expect(repaired).not.toBeNull();
    expect(repaired?.repairs).toBeGreaterThanOrEqual(1);
    expect(JSON.parse(repaired!.text)).toEqual({ items: [text("hi")] });
  });

  it("completes a body with a missing value terminator", () => {
    const repaired = completeFenceJson('{"items":[{"type":"text","content":"hi"}]');
    expect(repaired).not.toBeNull();
    expect(JSON.parse(repaired!.text)).toEqual({ items: [text("hi")] });
  });

  it("reports text outside the adopted JSON root instead of discarding it", () => {
    const raw = '{"items":[]} leaked trailing prose';
    const completed = completeFenceJson(raw);
    expect(completed?.unconsumedText).toBe(" leaked trailing prose");
    expect(completed?.text).toBe('{"items":[]}');
  });

  it("trims a balanced root out of a fenced body", () => {
    expect(trimToBalancedRoot('{"items":[]} trailing')).toBe('{"items":[]}');
    expect(trimToBalancedRoot('{"items":[]}')).toBeNull();
  });

  it("returns null when the body is already valid", () => {
    expect(repairFenceJson('{"items":[]}')).toBeNull();
    expect(completeFenceJson('{"items":[]}')).toBeNull();
  });
});

describe("fence JSON repair: JSON-forbidden escapes", () => {
  it("repairs an invalid single-character escape and keeps the literal backslash", () => {
    const raw = String.raw`{"items":[{"type":"text","content":"before \q after"}]}`;
    expect(() => JSON.parse(raw)).toThrow();

    const repaired = repairFenceJson(raw);
    expect(repaired).not.toBeNull();
    expect(repaired!.repairs).toBeGreaterThanOrEqual(1);
    expect(() => JSON.parse(repaired!.text)).not.toThrow();
    expect(JSON.parse(repaired!.text)).toEqual({
      items: [text(String.raw`before \q after`)],
    });
  });

  it("repairs a malformed \\u escape with fewer than four hex digits", () => {
    const raw = String.raw`{"items":[{"type":"text","content":"bad \u12"}]}`;
    expect(() => JSON.parse(raw)).toThrow();

    const repaired = repairFenceJson(raw);
    expect(repaired).not.toBeNull();
    expect(repaired!.repairs).toBeGreaterThanOrEqual(1);
    expect(JSON.parse(repaired!.text)).toEqual({
      items: [text(String.raw`bad \u12`)],
    });
  });

  it("keeps the literal backslash when completing an unterminated escaped string", () => {
    const raw = String.raw`{"items":[{"type":"text","content":"tail \q`;
    expect(() => JSON.parse(raw)).toThrow();

    const completed = completeFenceJson(raw);
    expect(completed).not.toBeNull();
    expect(completed!.repairs).toBeGreaterThanOrEqual(1);
    expect(JSON.parse(completed!.text)).toEqual({
      items: [text(String.raw`tail \q`)],
    });
  });

  it("leaves a fully valid escape sequence untouched", () => {
    const raw = String.raw`{"items":[{"type":"text","content":"line\nbreak"}]}`;
    expect(() => JSON.parse(raw)).not.toThrow();
    expect(repairFenceJson(raw)).toBeNull();
    expect(completeFenceJson(raw)).toBeNull();
  });
});

describe("fence language normalization", () => {
  it("C1 canonical decaf-ui and legacy dsh-ui labels normalize to decaf-ui", () => {
    for (const label of [
      "decaf-ui",
      "  DECAF-UI  ",
      "decaf-ui>",
      "decaf-ui`",
      "decaf-ui.",
      "decaf-ui,",
      "decaf-ui:",
      "decaf-ui;",
      "decaf-ui)",
      "decaf-ui」",
    ]) {
      expect(isGenuiFenceLanguage(label)).toBe(true);
      expect(normalizeFenceLanguage(label)).toBe("decaf-ui");
    }
    for (const label of ["dsh-ui", "  DSH-UI  ", "dsh-ui>", "dsh-ui."]) {
      expect(isGenuiFenceLanguage(label)).toBe(true);
      expect(normalizeFenceLanguage(label)).toBe("decaf-ui");
    }
    expect(normalizeFenceLanguage("typescript")).toBe("typescript");
  });

  it("C2 lookalike and missing fence labels are rejected", () => {
    for (const label of [
      "decaf-ui-something",
      "dsh-ui-something",
      "decafui",
      "dshui",
      "ds-ui",
      "json",
    ]) {
      expect(isGenuiFenceLanguage(label)).toBe(false);
      expect(normalizeFenceLanguage(label)).toBe(label);
    }
    expect(isGenuiFenceLanguage(null)).toBe(false);
    expect(isGenuiFenceLanguage(undefined)).toBe(false);
  });
});

describe("resolveFence", () => {
  it("returns the guarded spec for a renderable body", () => {
    const resolution = resolveFence('{"items":[{"type":"text","content":"ok"}]}', { settled: true });
    expect(resolution.spec).not.toBeNull();
    expect(resolution.value).toEqual({ items: [text("ok")] });
    expect(resolution.unconsumedText).toBeUndefined();
  });

  it("keeps trailing content visible instead of rendering only a prefix", () => {
    const resolution = resolveFence('{"items":[{"type":"text","content":"ok"}]} and then text', {
      settled: true,
    });
    expect(resolution.spec).toBeNull();
    expect(resolution.unconsumedText).toBe(" and then text");
  });

  it("prefers the repaired whole body over a renderable prefix once settled", () => {
    const raw = String.raw`{"items":[{"type":"text","content":"first"},{"type":"text","content":"later \q escape"}]}`;
    expect(parsePartialGenuiSpec(raw)?.items).toHaveLength(1);

    const resolution = resolveFence(raw, { settled: true });

    expect(resolution.unconsumedText).toBeUndefined();
    expect(resolution.spec?.items).toHaveLength(2);
    expect(resolution.value).toEqual({
      items: [text("first"), text(String.raw`later \q escape`)],
    });
  });

  it("returns a null spec for an unreparable body", () => {
    const resolution = resolveFence("{not json", { settled: true });
    expect(resolution.spec).toBeNull();
    expect(resolution.value).toBeNull();
    expect(resolution.processed).toBeNull();
  });
});

describe("panel merge", () => {
  const spec = (items: any[], extra: Record<string, unknown> = {}): GenuiSpec =>
    ({ items, ...extra } as GenuiSpec);

  it("returns the next spec when there is nothing to merge into", () => {
    const next = spec([text("a")]);
    expect(mergePanelSpecs(null, next)).toBe(next);
  });

  it("appends plain item lists and keeps the previous title", () => {
    const merged = mergePanelSpecs(
      spec([text("a")], { title: "Panel" }),
      spec([text("b")], { title: "Ignored" })
    );
    expect(merged.title).toBe("Panel");
    expect(merged.items).toEqual([text("a"), text("b")]);
  });

  it("merges tabs by label and adds new labels", () => {
    const merged = mergePanelSpecs(
      spec([{ type: "tabs", tabs: [{ label: "One", items: [text("a")] }] }]),
      spec([
        {
          type: "tabs",
          tabs: [
            { label: "One", items: [text("b")] },
            { label: "Two", items: [text("c")] },
          ],
        },
      ])
    );
    const tabs = merged.items[0] as { type: string; tabs: Array<{ label: string; items: unknown[] }> };
    expect(tabs.type).toBe("tabs");
    expect(tabs.tabs.map((tab) => tab.label)).toEqual(["One", "Two"]);
    expect(tabs.tabs[0].items).toEqual([text("a"), text("b")]);
    expect(tabs.tabs[1].items).toEqual([text("c")]);
  });

  it("concatenates computed definitions", () => {
    const merged = mergePanelSpecs(
      spec([text("a")], { computed: [{ id: "x", expr: "1" }] }),
      spec([text("b")], { computed: [{ id: "y", expr: "2" }] })
    );
    expect(merged.computed).toEqual([
      { id: "x", expr: "1" },
      { id: "y", expr: "2" },
    ]);
  });
});
