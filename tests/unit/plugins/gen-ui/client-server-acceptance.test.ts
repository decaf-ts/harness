/**
 * The same spec gets the same answer from the server and from the client (criterion 40): every example of the skill
 * and every spec written as a literal in the component specs.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "typescript";
import { resolveFenceSpec as server } from "../../../../plugins/gen-ui/src/shared/fence-resolve";
import { GENUI_NATIVE_TYPES } from "../../../../plugins/gen-ui/src/shared/genui/runtime/schema";
import { resolveFenceSpec as client } from "../../../../plugins/gen-ui/src/ui/helpers/fence";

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

/** The outermost object literals of a component spec that are a node or a spec envelope. */
function fixtures(): string[] {
  const root = join(PLUGIN, "src/ui/components");
  const found: string[] = [];
  for (const file of readdirSync(root, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".spec.ts"))) {
    const visit = (node: ts.Node): void => {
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

describe("the spec accepted by the server and by the client", () => {
  it("GU40: every skill example and every fixture spec gets the same answer on both sides", () => {
    const corpus = [...skillExamples(), ...fixtures()];
    expect(corpus.length).toBeGreaterThan(100);
    const differ = corpus.filter(
      (raw) => (server(raw, { settled: true }) !== null) !== (client(raw, { settled: true }) !== null)
    );
    expect(differ).toEqual([]);
  });
});
