import {
  compileMathExpr,
  compileMathExprProgram,
  parseDecimalNumber,
  sampleExpr,
  SAFE_MATH_LIMITS,
} from "../../../../plugins/gen-ui/src/shared/genui/safe-math";
import {
  evaluateComputed,
  resolveComputedSpec,
} from "../../../../plugins/gen-ui/src/shared/genui/computed";
import type { GenuiSpec } from "../../../../plugins/gen-ui/src/shared/genui/spec";
import { describe, expect, it } from "vitest";

describe("safe math: whitelisted functions and constants", () => {
  it("evaluates only the whitelisted function set", () => {
    expect(compileMathExpr("sin(0)")?.(0)).toBeCloseTo(0);
    expect(compileMathExpr("cos(0)")?.(0)).toBeCloseTo(1);
    expect(compileMathExpr("pow(2, 3)")?.(0)).toBe(8);
    expect(compileMathExpr("sqrt(9)")?.(0)).toBe(3);
    expect(compileMathExpr("min(4, 2, 7)")?.(0)).toBe(2);
    expect(compileMathExpr("max(4, 2, 7)")?.(0)).toBe(7);
    expect(compileMathExpr("2 * pi")?.(0)).toBeCloseTo(Math.PI * 2);
  });

  it("keeps the plot sampling variable and implicit lowercase parameters", () => {
    expect(compileMathExpr("a * x")?.(3)).toBe(3);
    expect(compileMathExpr("x^2")?.(4)).toBe(16);
  });

  it("samples only finite points", () => {
    const points = sampleExpr("1 / x", -1, 1, 3);
    expect(points.some(([, y]) => y === Infinity || Number.isNaN(y))).toBe(false);
  });
});

describe("safe math: expression bounds and rejection", () => {
  it("rejects expressions over the length cap", () => {
    expect(compileMathExprProgram("1".repeat(SAFE_MATH_LIMITS.maxExpressionLength + 1))).toBeNull();
  });

  it("rejects expressions over the nesting cap", () => {
    const deep = `${"(".repeat(SAFE_MATH_LIMITS.maxDepth + 1)}1${")".repeat(SAFE_MATH_LIMITS.maxDepth + 1)}`;
    expect(compileMathExprProgram(deep)).toBeNull();
  });

  it("rejects property access and member lookups", () => {
    expect(compileMathExprProgram("Math.max(1, 2)")).toBeNull();
    expect(compileMathExprProgram("obj.value + 1", { allowImplicitVariables: false })).toBeNull();
    expect(compileMathExprProgram("this.x")).toBeNull();
  });

  it("rejects calls to functions outside the whitelist", () => {
    expect(compileMathExprProgram("eval(1)")).toBeNull();
    expect(compileMathExprProgram("constructor()", { allowImplicitVariables: false })).toBeNull();
    expect(compileMathExprProgram("toString()", { allowImplicitVariables: false })).toBeNull();
    expect(compileMathExprProgram("random()")).toBeNull();
  });

  it("rejects undeclared identifiers in strict mode", () => {
    expect(compileMathExprProgram("missing + 1", { allowImplicitVariables: false })).toBeNull();
    expect(
      compileMathExprProgram("amount + 1", {
        vars: { amount: Number.POSITIVE_INFINITY },
        allowImplicitVariables: false,
      })
    ).toBeNull();
  });

  it("accepts only decimal numeric input", () => {
    expect(parseDecimalNumber("+12")).toBe(12);
    expect(parseDecimalNumber("-.5")).toBe(-0.5);
    expect(parseDecimalNumber("1.25e-2")).toBe(0.0125);
    for (const value of ["0x10", "0b10", "0o10", "Infinity", "1e999", "-", ""]) {
      expect(parseDecimalNumber(value)).toBeUndefined();
    }
  });
});

describe("computed fields", () => {
  const spec: GenuiSpec = {
    computed: [{ id: "total", expr: "qty * price", format: { style: "currency", currency: "USD", locale: "en-US" } }],
    items: [
      { type: "input", id: "qty", value: "2" },
      { type: "input", id: "price", value: "3" },
      { type: "text", content: "Total: {{total}}" },
    ],
  };

  it("evaluates declared formulas from input defaults", () => {
    const result = evaluateComputed(spec, {});
    expect(result.values.total).toBe(6);
    expect(result.formatted.total).toContain("6");
    expect(result.errors).toEqual({});
  });

  it("reports a missing or non-numeric field", () => {
    const result = evaluateComputed(spec, { qty: "not-a-number" });
    expect(result.errors.total).toContain("qty");
  });

  it("resolves template references into the rendered spec", () => {
    const result = evaluateComputed(spec, { qty: "4" });
    const resolved = resolveComputedSpec(spec, result);
    expect((resolved.items[2] as { content: string }).content).toBe("Total: $12.00");
  });

  it("reports an expression that references an undeclared field", () => {
    const broken: GenuiSpec = {
      computed: [{ id: "x", expr: "ghost + 1" }],
      items: [{ type: "text", content: "[[x]]" }],
    };
    const result = evaluateComputed(broken, {});
    expect(Object.keys(result.errors)).toContain("x");
  });
});
