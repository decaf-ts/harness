import "reflect-metadata";
import type {
  MemoryAvailableSource,
  MemoryViewRequest,
} from "../../../../plugins/memory/src/contracts";
import { DEFAULT_MEMORY_VIEW_BUDGET } from "../../../../plugins/memory/src/defaults";
import { DEFAULT_THREE_TIER_STRATEGY } from "../../../../plugins/memory/src/strategies/default-three-tier";
import { TEST_ACTION, TEST_ROUTE } from "./support";
import { describe, it, expect } from "vitest";

function available(
  role: string,
  key: string,
  overrides: Partial<MemoryAvailableSource> = {}
): MemoryAvailableSource {
  return {
    sourceInstanceKey: key,
    sourceTypeId: key.split(":").at(-1) ?? "test",
    role,
    availability: "ready",
    revision: `rev-${key}`,
    capabilities: ["status", "project", "search", "write"],
    routeIds: [TEST_ROUTE.id],
    actionIds: [TEST_ACTION.id],
    routes: [TEST_ROUTE],
    actions: [TEST_ACTION],
    ...overrides,
  };
}

function request(maxProjectionCharacters = 100): MemoryViewRequest {
  return {
    scope: { sessionId: "strategy-session" },
    scenario: "agent-turn",
    budget: {
      ...DEFAULT_MEMORY_VIEW_BUDGET,
      maxProjectionCharacters,
    },
  };
}

describe("default-three-tier strategy", () => {
  it("selects one source per role and marks working eager, project/cross routed", () => {
    const sources = [
      available("durable-evidence", "source:three-tier:cross"),
      available("working-context", "source:three-tier:working"),
      available("narrative", "source:three-tier:project"),
    ];

    const spec = DEFAULT_THREE_TIER_STRATEGY.compose(request(), sources);
    expect(spec.strategyTypeId).toBe("default-three-tier");
    expect(spec.sources.map((source) => source.sourceInstanceKey)).toEqual([
      "source:three-tier:working",
      "source:three-tier:project",
      "source:three-tier:cross",
    ]);
    expect(spec.sources[0].projection?.mode).toBe("eager");
    expect(spec.sources[1].projection?.mode).toBe("routed");
    expect(spec.sources[2].projection?.mode).toBe("routed");
    expect(spec.explanation).toContain("Project exact working memory eagerly");
    expect(spec.guidance?.system).toContain("MNEMON LAYERED MEMORY PROTOCOL");
    expect(spec.guidance?.routing).toContain("use mnemon_view_route");
  });

  it("allocates the projection budget deterministically: 90% working, then two even halves", () => {
    const sources = [
      available("working-context", "source:budget:working"),
      available("narrative", "source:budget:project"),
      available("durable-evidence", "source:budget:cross"),
    ];
    const spec = DEFAULT_THREE_TIER_STRATEGY.compose(request(100), sources);
    expect(
      spec.sources.map((source) => source.projection?.maxCharacters)
    ).toEqual([90, 5, 5]);
  });

  it("is deterministic for identical inputs", () => {
    const sources = [
      available("working-context", "source:deterministic:working"),
      available("narrative", "source:deterministic:project"),
      available("durable-evidence", "source:deterministic:cross"),
      available("auxiliary-memory", "source:deterministic:aux"),
    ];
    expect(
      DEFAULT_THREE_TIER_STRATEGY.compose(request(), sources)
    ).toEqual(DEFAULT_THREE_TIER_STRATEGY.compose(request(), sources));
  });

  it("emits a diagnostic for a source role the strategy does not support", () => {
    const sources = [
      available("working-context", "source:diagnostic:working"),
      available("narrative", "source:diagnostic:project"),
      available("durable-evidence", "source:diagnostic:cross"),
      available("auxiliary-memory", "source:diagnostic:aux"),
    ];
    const spec = DEFAULT_THREE_TIER_STRATEGY.compose(request(), sources);
    expect(spec.diagnostics).toHaveLength(1);
    expect(spec.diagnostics?.[0]).toMatchObject({
      code: "unsupported-source-role",
    });
    expect(spec.diagnostics?.[0].message).toContain(
      "source:diagnostic:aux"
    );
    expect(spec.sources.map((source) => source.sourceInstanceKey)).not.toContain(
      "source:diagnostic:aux"
    );
  });

  it("refuses two sources claiming the same role", () => {
    const sources = [
      available("narrative", "source:ambiguous:one"),
      available("narrative", "source:ambiguous:two"),
    ];
    expect(() =>
      DEFAULT_THREE_TIER_STRATEGY.compose(request(), sources)
    ).toThrow(/ambiguous narrative sources/u);
  });

  it("skips unavailable sources without selecting their role", () => {
    const sources = [
      available("working-context", "source:unavailable:working", {
        availability: "unavailable",
      }),
      available("narrative", "source:unavailable:project"),
    ];
    const spec = DEFAULT_THREE_TIER_STRATEGY.compose(request(), sources);
    expect(spec.sources.map((source) => source.sourceInstanceKey)).toEqual([
      "source:unavailable:project",
    ]);
  });
});
