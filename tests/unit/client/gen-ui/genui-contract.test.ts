import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  isKnownNodeType,
  parseGenuiSpec,
  splitGenuiFences,
} from "../../../../../for-angular/src/gen-ui/fence";
import { GENUI_NATIVE_TYPES } from "../../../../../for-angular/src/gen-ui/schema";
import { repairSchedule } from "../../../../../for-angular/src/gen-ui/schedule-data";
import type { GenuiNode } from "../../../../../for-angular/src/gen-ui/types";

const REPO_ROOT = resolve(__dirname, "../../../../../");

function readRepo(relative: string): string {
  return readFileSync(resolve(REPO_ROOT, relative), "utf8").replace(/\s+/g, " ");
}

const NODE_TEMPLATE = readRepo("for-angular/src/gen-ui/components/genui-node/genui-node.component.html");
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
  "```dsh-ui",
  JSON.stringify({ items: SPEC_ITEMS }),
  "```",
].join("\n");

describe("dsh-ui fence contract for the new kinds", () => {
  it("parses a valid dsh-ui fence into a spec that preserves the new node types", () => {
    const segments = splitGenuiFences(FENCE);
    const genui = segments.find((segment) => segment.kind === "genui");
    expect(genui).toBeDefined();
    if (genui?.kind !== "genui") throw new Error("expected a genui segment");
    expect(genui.spec).not.toBeNull();
    expect(genui.spec?.items.map((item) => item.type)).toEqual([...NEW_KINDS]);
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
      '@case ("schedule") { <ngx-decaf-genui-schedule [node]="node()" [state]="state()" /> }',
    );
    expect(NODE_TEMPLATE).toContain(
      '@case ("gantt") { <ngx-decaf-genui-gantt [node]="node()" [state]="state()" /> }',
    );
    expect(NODE_TEMPLATE).toContain(
      '@case ("x-post") { <ngx-decaf-genui-social-post [node]="node()" [state]="state()" /> }',
    );
    expect(NODE_TEMPLATE).toContain(
      '@case ("linkedin-post") { <ngx-decaf-genui-social-post [node]="node()" [state]="state()" /> }',
    );
  });

  it("declares the renderer components with their expected selectors", () => {
    expect(readRepo("for-angular/src/gen-ui/components/renderers/genui-schedule.component.ts")).toContain(
      'selector: "ngx-decaf-genui-schedule"',
    );
    expect(readRepo("for-angular/src/gen-ui/components/renderers/genui-gantt.component.ts")).toContain(
      'selector: "ngx-decaf-genui-gantt"',
    );
    expect(readRepo("for-angular/src/gen-ui/components/renderers/genui-social-post.component.ts")).toContain(
      'selector: "ngx-decaf-genui-social-post"',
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
