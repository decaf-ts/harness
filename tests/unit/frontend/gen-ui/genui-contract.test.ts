import "@angular/compiler";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isKnownNodeType, parseGenuiSpec } from "../../../../plugins/gen-ui/src/ui/helpers/fence";
import { GENUI_NATIVE_TYPES } from "../../../../plugins/gen-ui/src/shared/genui/runtime/schema";
import { repairSchedule } from "../../../../plugins/gen-ui/src/shared/genui/schedule-data";
import type { GenuiNode } from "../../../../plugins/gen-ui/src/ui/helpers/types/node";
import {
  isGenuiFenceLanguage,
  normalizeFenceLanguage,
  splitGenuiFences,
} from "../../../../plugins/gen-ui/src/ui/helpers/fence";
import { genuiSegmentContext } from "../../../../plugins/gen-ui/src/ui/helpers/render-context";
import { describe, it, expect } from "vitest";

const FIXTURE_ROOT = resolve(process.cwd(), "tests/fixtures");

function readRepo(relative: string): string {
  return readFileSync(resolve(FIXTURE_ROOT, relative), "utf8").replace(/\s+/g, " ");
}

const NODE_TEMPLATE = readRepo("for-angular/gen-ui/components/genui-node/genui-node.component.html");
const NODE_CASES = new Set(
  [...NODE_TEMPLATE.matchAll(/@case \("([a-z0-9-]+)"\)/g)].map((match) => match[1] as string),
);

const NEW_KINDS = ["schedule", "gantt", "x-post", "linkedin-post"] as const;

const SPEC_ITEMS: GenuiNode[] = [
  {
    type: "schedule",
    axis: { start: "08:00", end: "12:00" },
    rows: [{ label: "Standup", start: "09:00", end: "09:30" }],
  } as unknown as GenuiNode,
  {
    type: "gantt",
    axis: { start: "2026-11-01", end: "2026-11-08" },
    rows: [{ label: "Build", start: "2026-11-01", end: "2026-11-04", progress: 40 }],
  } as unknown as GenuiNode,
  {
    type: "x-post",
    author: { name: "Ada" },
    posts: [{ text: "Hello world" }],
  } as unknown as GenuiNode,
  {
    type: "linkedin-post",
    author: { name: "Ada" },
    text: "Hello LinkedIn",
  } as unknown as GenuiNode,
];

const FENCE = [
  "Here is the plan:",
  "```decaf-ui",
  JSON.stringify({ items: SPEC_ITEMS }),
  "```",
].join("\n");

describe("decaf-ui fence contract for the new kinds", () => {
  it("parses a valid decaf-ui fence into a spec that preserves the new node types", () => {
    const segments = splitGenuiFences(FENCE);
    const genui = segments.find((segment) => segment.kind === "genui");
    expect(genui).toBeDefined();
    if (genui?.kind !== "genui") throw new Error("expected a genui segment");
    expect(genui.spec).not.toBeNull();
    expect(genui.spec?.items.map((item) => item.type)).toEqual([...NEW_KINDS]);
  });

  it("C4 frontend splitGenuiFences parses decaf-ui and legacy dsh-ui fences", () => {
    const body = JSON.stringify({ items: [{ type: "text", content: "hello" }] });
    const canonical = splitGenuiFences(`before\n\`\`\`decaf-ui\n${body}\n\`\`\`\nafter`);
    const legacy = splitGenuiFences(`before\n\`\`\`dsh-ui\n${body}\n\`\`\`\nafter`);
    for (const segments of [canonical, legacy]) {
      const genui = segments.find((segment) => segment.kind === "genui");
      expect(genui).toBeDefined();
      if (genui?.kind !== "genui") throw new Error("expected a genui segment");
      expect(genui.spec?.items).toEqual([{ type: "text", content: "hello" }]);
    }
    expect(isGenuiFenceLanguage("decaf-ui")).toBe(true);
    expect(isGenuiFenceLanguage("dsh-ui")).toBe(true);
    expect(normalizeFenceLanguage("DSH-UI>")).toBe("decaf-ui");
  });

  it("C26 genui fence segments give each block a distinct context", () => {
    const base = { sessionId: "session-1", blockId: "text:6", specId: "text:6:inline" };
    const first = genuiSegmentContext(base, 0, 2);
    const second = genuiSegmentContext(base, 1, 2);

    expect(first).not.toEqual(second);
    expect(first).toEqual({ sessionId: "session-1", blockId: "text:6", specId: "text:6:inline:0" });
    expect(second).toEqual({ sessionId: "session-1", blockId: "text:6", specId: "text:6:inline:1" });
  });

  it("C27 a single GenUI fence keeps its existing block and spec identity", () => {
    const base = { sessionId: "session-1", blockId: "part-7", specId: "part-7:inline" };

    expect(genuiSegmentContext(base, 0, 1)).toEqual({
      sessionId: "session-1",
      blockId: "part-7",
      specId: "part-7:inline",
    });
    expect(genuiSegmentContext(base, 0, 1)).toBe(base);
  });

  it("parses each new kind as a standalone component root", () => {
    for (const item of SPEC_ITEMS) {
      const spec = parseGenuiSpec(JSON.stringify(item));
      expect(spec?.items[0]?.type).toBe(item.type);
    }
  });

  it("repairs schedule and gantt nodes from parsed fence items deterministically", () => {
    const segments = splitGenuiFences(FENCE);
    const genui = segments.find((segment) => segment.kind === "genui");
    if (genui?.kind !== "genui" || genui.spec === null) throw new Error("expected a parsed spec");

    const [schedule, gantt] = genui.spec.items as unknown[];
    expect(repairSchedule(schedule)).toMatchObject({ type: "schedule" });
    expect(repairSchedule(gantt)).toMatchObject({ type: "gantt" });
  });

  it("treats the new kinds as whitelisted node types", () => {
    for (const kind of NEW_KINDS) {
      expect(isKnownNodeType(kind)).toBe(true);
      expect(GENUI_NATIVE_TYPES.has(kind)).toBe(true);
    }
  });

  it("rejects an unknown kind and keeps the fallback branch for it", () => {
    expect(isKnownNodeType("definitely-not-a-genui-kind")).toBe(false);
    expect(NODE_TEMPLATE).toContain("@default");
    expect(NODE_TEMPLATE).toContain('class="genui-fallback"');
  });
});

describe("genui-node renderer mapping", () => {
  it("maps each new kind to its dedicated renderer selector", () => {
    expect(NODE_TEMPLATE).toContain(
      '@case ("schedule") { <ngx-decaf-harness-gen-ui-schedule [node]="node()" [state]="state()" /> }',
    );
    expect(NODE_TEMPLATE).toContain(
      '@case ("gantt") { <ngx-decaf-genui-gantt [node]="node()" [state]="state()" /> }',
    );
    expect(NODE_TEMPLATE).toContain(
      '@case ("x-post") { <ngx-decaf-harness-gen-ui-social-post [node]="node()" [state]="state()" /> }',
    );
    expect(NODE_TEMPLATE).toContain(
      '@case ("linkedin-post") { <ngx-decaf-harness-gen-ui-social-post [node]="node()" [state]="state()" /> }',
    );
  });

  it("declares the renderer components with their expected selectors", () => {
    expect(readRepo("for-angular/gen-ui/components/renderers/genui-schedule.component.ts")).toContain(
      'selector: "ngx-decaf-harness-gen-ui-schedule"',
    );
    expect(readRepo("for-angular/gen-ui/components/renderers/genui-gantt.component.ts")).toContain(
      'selector: "ngx-decaf-genui-gantt"',
    );
    expect(readRepo("for-angular/gen-ui/components/renderers/genui-social-post.component.ts")).toContain(
      'selector: "ngx-decaf-harness-gen-ui-social-post"',
    );
  });

  it("keeps schema and renderer vocabulary in sync (every native type has a case)", () => {
    const missing = [...GENUI_NATIVE_TYPES].filter((type) => !NODE_CASES.has(type));
    expect(missing).toEqual([]);
    for (const kind of NEW_KINDS) {
      expect(NODE_CASES.has(kind)).toBe(true);
    }
  });
});
