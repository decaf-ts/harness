/**
 * The same spec gets the same answer from the server and from the client (criterion 40): every example of the skill
 * and every spec written as a literal in the component specs. The only differences allowed are the closed list
 * {@link REFUSED_AND_SHOWN}.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "typescript";
import { resolveFence, resolveFenceSpec as server } from "../../../../plugins/gen-ui/src/shared/fence-resolve";
import { GENUI_NATIVE_TYPES } from "../../../../plugins/gen-ui/src/shared/genui/runtime/schema";
import { resolveFenceSpec as client } from "../../../../plugins/gen-ui/src/ui/helpers/fence";
import { describe, expect, it } from "vitest";

const PLUGIN = resolve(__dirname, "../../../../plugins/gen-ui");

/** The bodies of the fences of the skill; `decaf-ui-bad` ones show what not to write and count too. */
function skillExamples(): string[] {
  const skill = readFileSync(join(PLUGIN, "skills/genui/SKILL.md"), "utf8");
  return [...skill.matchAll(/^```(?:json )?decaf-ui[\w-]*\n([\s\S]*?)^```/gm)].map((match) => match[1]!);
}

const NOT_LITERAL = Symbol("not literal");

function literal(node: ts.Expression): unknown {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) return -Number(node.operand.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return literal(node.expression);
  if (ts.isArrayLiteralExpression(node)) {
    const values = node.elements.map(literal);
    return values.includes(NOT_LITERAL) ? NOT_LITERAL : values;
  }
  if (!ts.isObjectLiteralExpression(node)) return NOT_LITERAL;
  const entries = node.properties.map((property) => {
    if (!ts.isPropertyAssignment(property)) return NOT_LITERAL;
    const value = literal(property.initializer);
    return value === NOT_LITERAL ? NOT_LITERAL : [(property.name as ts.Identifier).text, value];
  });
  return entries.includes(NOT_LITERAL) ? NOT_LITERAL : Object.fromEntries(entries as [string, unknown][]);
}

/** An argument of `toEqual`: a value a spec expects (an action payload, say), not a fixture it mounts. */
function isExpectedValue(node: ts.Node): boolean {
  return ts.isCallExpression(node.parent) && ts.isPropertyAccessExpression(node.parent.expression) && node.parent.expression.name.text === "toEqual";
}

/** The outermost object literals of a component spec that are a node or a spec envelope, expected values left out. */
function fixtures(): string[] {
  const root = join(PLUGIN, "src/ui/components");
  const found: string[] = [];
  for (const file of readdirSync(root, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".spec.ts"))) {
    const visit = (node: ts.Node): void => {
      if (node.parent !== undefined && isExpectedValue(node)) return;
      if (ts.isObjectLiteralExpression(node)) {
        const value = literal(node) as { type?: unknown; items?: unknown };
        if (value !== (NOT_LITERAL as unknown) && (GENUI_NATIVE_TYPES.has(value.type as string) || Array.isArray(value.items))) {
          found.push(JSON.stringify(value));
          return;
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(ts.createSourceFile(file, readFileSync(join(root, file), "utf8"), ts.ScriptTarget.Latest, true));
  }
  return found;
}

/**
 * Specs the agent may not send, each refused by the server and still shown degraded by the screen, with the criterion or
 * guard it proves. The list is exact: a new difference fails the test, and so does an entry that no longer differs.
 */
const REFUSED_AND_SHOWN: { proves: string; spec: unknown }[] = [
  {
    proves: "SKILL.md counter-example `decaf-ui-bad`: `series` on a donut chart",
    spec: { items: [{ type: "chart", kind: "donut", data: [{ label: "A", value: 1 }], series: [{ label: "B", data: [{ label: "B", value: 2 }] }] }] },
  },
  {
    proves: "criterion 21: an unknown type shows the fallback",
    spec: { items: [{ type: "mystery-widget", payload: "x" }] },
  },
  {
    proves: "criterion 30: a raw ECharts `option` is no longer drawn",
    spec: { type: "echart", title: "Old chart", option: { series: [] } },
  },
  {
    proves: "guard of `choices` (non-empty `items`): an empty list has no group",
    spec: { type: "choices", items: [] },
  },
  {
    proves: "guard of `visual` (non-empty `html`): a blank fragment is rejected on screen, without a frame",
    spec: { items: [{ type: "visual", html: "   " }] },
  },
  {
    proves: "criterion 22: a `gantt` `progress` over 100 is drawn full",
    spec: { type: "gantt", rows: [{ label: "a", start: "2026-11-01", end: "2026-11-02", progress: 150 }] },
  },
  {
    proves: "criterion 27: a `gantt` with no valid date shows the empty state",
    spec: { type: "gantt", rows: [{ label: "a", start: "soon", end: "later" }] },
  },
  {
    proves: "a `gantt` spanning more than 100 years shows a message instead of the chart",
    spec: { type: "gantt", rows: [{ label: "a", start: "0226-01-01", end: "2026-01-05" }] },
  },
  {
    proves: "a `gantt` with a date the library misreads shows a message instead of the chart",
    spec: { type: "gantt", rows: [{ label: "a", start: "2000-01-01", end: "2000-01-05" }] },
  },
  {
    proves: "unsafe input: a `schedule` colour that is not a literal is not applied",
    spec: { type: "schedule", axis: { start: "08:00", end: "12:00" }, rows: [{ label: "Unsafe", start: "09:00", end: "10:00", color: "expression(alert(1))" }] },
  },
  {
    proves: "unsafe input: `x-post` avatar and image addresses are dropped",
    spec: {
      type: "x-post",
      author: { name: "Unsafe User", avatar: "javascript:alert(1)" },
      posts: [{ text: "media", images: ["javascript:alert(1)", "https://cdn.example/ok.png", "https://cdn.example/bad\u0001.png"] }],
    },
  },
  {
    proves: "unsafe input: `linkedin-post` avatar and image addresses are dropped",
    spec: {
      type: "linkedin-post",
      author: { name: "Unsafe User", avatar: "data:image/png;base64,AAAA" },
      text: "Short post.",
      images: ["vbscript:msgbox(1)", "https://cdn.example/ok.png"],
    },
  },
];

describe("the spec accepted by the server and by the client", () => {
  it.each([
    [150, 100],
    [-5, 0],
  ])("accepts `progress` %s on both sides, drawn at %s by the server, and still tells the agent", (value, limit) => {
    const raw = JSON.stringify({ items: [{ type: "progress", value }] });
    const answer = resolveFence(raw, { settled: true });
    expect(answer.spec?.items[0]).toMatchObject({ value: limit });
    expect(answer.processed?.errors).toEqual(["items[0]: type 'progress' requires value (number 0..100)"]);
    expect(client(raw, { settled: true })).not.toBeNull();
  });

  it("still drops a `progress` that has no number", () => {
    expect(server(JSON.stringify({ items: [{ type: "progress", value: "x" }] }), { settled: true })).toBeNull();
  });

  it("GU40: every skill example and every fixture spec gets the same answer on both sides", () => {
    const corpus = [...skillExamples(), ...fixtures()];
    expect(corpus.length).toBeGreaterThan(100);
    const answers = corpus.map((raw) => ({
      raw,
      server: server(raw, { settled: true }) !== null,
      client: client(raw, { settled: true }) !== null,
    }));
    const shownOnly = answers.filter((answer) => !answer.server && answer.client).map((answer) => JSON.stringify(JSON.parse(answer.raw)));
    expect(shownOnly.sort()).toEqual(REFUSED_AND_SHOWN.map((entry) => JSON.stringify(entry.spec)).sort());
    expect(answers.filter((answer) => answer.server && !answer.client)).toEqual([]);
  });
});
