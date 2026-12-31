import "reflect-metadata";
import {
  BLOCK_CLASSES,
  BLOCK_KINDS,
  BLOCK_PALETTE,
  blockClass,
  isBlockKind,
  isLlmBlock,
} from "../../../../src/backend/core/workflow/types";
import type {
  WorkflowBlock,
  WorkflowDocument,
  WorkflowEdge,
} from "../../../../src/backend/core/workflow/types";
import {
  blockKindList,
  contentSignature,
  deriveBlockMix,
  validateWorkflowDocument,
} from "../../../../src/backend/core/workflow/validation";
import { describe, it, expect } from "vitest";

const block = (
  id: string,
  kind: WorkflowBlock["kind"],
  extra: Partial<WorkflowBlock> = {}
): WorkflowBlock => ({ id, kind, ...extra });

const edge = (
  from: string,
  to: string,
  extra: Partial<WorkflowEdge> = {}
): WorkflowEdge => ({ from, to, ...extra });

function codes(document: WorkflowDocument): string[] {
  return validateWorkflowDocument(document).issues.map((issue) => issue.code);
}

describe("workflow validation (unit)", () => {
  describe("document shape", () => {
    it("rejects a non-object document", () => {
      const result = validateWorkflowDocument(
        undefined as unknown as WorkflowDocument
      );
      expect(result.valid).toBe(false);
      expect(result.issues.map((issue) => issue.code)).toEqual(["document"]);
    });

    it("requires at least one block", () => {
      const result = validateWorkflowDocument({ nodes: [], edges: [] });
      expect(result.valid).toBe(false);
      expect(result.issues.map((issue) => issue.code)).toContain("nodes.empty");
    });

    it("rejects duplicate and empty block ids", () => {
      const document: WorkflowDocument = {
        nodes: [
          block("t", "trigger"),
          block("", "command"),
          block("t", "command"),
        ],
        edges: [edge("t", "t")],
      };
      expect(codes(document)).toEqual(
        expect.arrayContaining(["node.id", "node.duplicate"])
      );
    });

    it("rejects an unknown block kind", () => {
      const document: WorkflowDocument = {
        nodes: [
          block("t", "trigger"),
          { id: "x", kind: "magic" as WorkflowBlock["kind"] },
        ],
        edges: [edge("t", "x")],
      };
      expect(codes(document)).toContain("node.kind");
    });
  });

  describe("cycles and edges", () => {
    it("rejects a directed cycle", () => {
      const document: WorkflowDocument = {
        nodes: [block("t", "trigger"), block("a", "command"), block("b", "command")],
        edges: [edge("t", "a"), edge("a", "b"), edge("b", "t")],
      };
      const result = validateWorkflowDocument(document);
      expect(result.valid).toBe(false);
      expect(result.issues.map((issue) => issue.code)).toContain("graph.cycle");
    });

    it("rejects an edge whose source or target does not exist", () => {
      const document: WorkflowDocument = {
        nodes: [block("t", "trigger"), block("n", "notify")],
        edges: [edge("ghost", "t"), edge("t", "missing")],
      };
      const result = codes(document);
      expect(result).toEqual(
        expect.arrayContaining(["edge.from", "edge.to"])
      );
    });

    it("rejects an edge with no from/to", () => {
      const document: WorkflowDocument = {
        nodes: [block("t", "trigger")],
        edges: [{ from: undefined as unknown as string, to: undefined as unknown as string }],
      };
      expect(codes(document)).toContain("edge.shape");
    });

    it("rejects duplicate edges", () => {
      const document: WorkflowDocument = {
        nodes: [block("t", "trigger"), block("n", "notify")],
        edges: [edge("t", "n"), edge("t", "n")],
      };
      expect(codes(document)).toContain("edge.duplicate");
    });
  });

  describe("trigger rules", () => {
    it("requires exactly one trigger block (missing)", () => {
      const document: WorkflowDocument = {
        nodes: [block("c", "command"), block("n", "notify")],
        edges: [edge("c", "n")],
      };
      expect(codes(document)).toContain("trigger.missing");
    });

    it("requires exactly one trigger block (duplicate)", () => {
      const document: WorkflowDocument = {
        nodes: [block("t1", "trigger"), block("t2", "trigger"), block("n", "notify")],
        edges: [edge("t1", "t2"), edge("t2", "n")],
      };
      expect(codes(document)).toContain("trigger.multiple");
    });

    it("rejects an unknown entry id and a non-trigger entry", () => {
      const unknownEntry: WorkflowDocument = {
        nodes: [block("t", "trigger"), block("n", "notify")],
        edges: [edge("t", "n")],
        entry: "nope",
      };
      expect(codes(unknownEntry)).toContain("entry.unknown");

      const badKind: WorkflowDocument = {
        nodes: [block("t", "trigger"), block("n", "notify")],
        edges: [edge("t", "n")],
        entry: "n",
      };
      expect(codes(badKind)).toContain("entry.kind");
    });

    it("accepts a document whose entry is the single trigger", () => {
      const document: WorkflowDocument = {
        nodes: [block("t", "trigger"), block("n", "notify")],
        edges: [edge("t", "n")],
        entry: "t",
      };
      const result = validateWorkflowDocument(document);
      expect(result.valid).toBe(true);
      expect(result.entry).toBe("t");
      expect(result.order).toEqual(["t", "n"]);
    });
  });

  describe("control blocks", () => {
    it("rejects a branch without true and false edges", () => {
      const document: WorkflowDocument = {
        nodes: [block("t", "trigger"), block("b", "branch"), block("n", "notify")],
        edges: [edge("t", "b"), edge("b", "n")],
      };
      expect(codes(document)).toContain("branch.edges");
    });

    it("accepts a branch with true and false edges", () => {
      const document: WorkflowDocument = {
        nodes: [
          block("t", "trigger"),
          block("b", "branch", { condition: "input" }),
          block("yes", "notify"),
          block("no", "notify"),
        ],
        edges: [
          edge("t", "b"),
          edge("b", "yes", { branch: "true" }),
          edge("b", "no", { branch: "false" }),
        ],
      };
      expect(validateWorkflowDocument(document).valid).toBe(true);
    });

    it("rejects a merge with fewer than two incoming edges", () => {
      const document: WorkflowDocument = {
        nodes: [block("t", "trigger"), block("m", "merge"), block("n", "notify")],
        edges: [edge("t", "m"), edge("m", "n")],
      };
      expect(codes(document)).toContain("merge.incoming");
    });

    it("rejects an unreachable block and a non-notify terminal block", () => {
      const document: WorkflowDocument = {
        nodes: [
          block("t", "trigger"),
          block("n", "notify"),
          block("orphan", "command"),
        ],
        edges: [edge("t", "n")],
      };
      const result = codes(document);
      expect(result).toEqual(
        expect.arrayContaining(["node.unreachable", "node.terminal"])
      );
    });
  });

  describe("llm and agent blocks", () => {
    it("rejects an llm block with neither prompt nor canned response", () => {
      const document: WorkflowDocument = {
        nodes: [block("t", "trigger"), block("l", "llm"), block("n", "notify")],
        edges: [edge("t", "l"), edge("l", "n")],
      };
      expect(codes(document)).toContain("llm.prompt");
    });

    it("rejects an agent block without an agent profile id", () => {
      const document: WorkflowDocument = {
        nodes: [
          block("t", "trigger"),
          block("a", "agent", { prompt: "hi" }),
          block("n", "notify"),
        ],
        edges: [edge("t", "a"), edge("a", "n")],
      };
      expect(codes(document)).toContain("agent.profile");
    });

    it("refuses a block that makes cards unless it is an agent block", () => {
      const document: WorkflowDocument = {
        nodes: [
          block("t", "trigger"),
          block("l", "llm", { prompt: "hi", config: { makesCards: true } }),
          block("n", "notify"),
        ],
        edges: [edge("t", "l"), edge("l", "n")],
      };
      expect(codes(document)).toContain("cards.place");
    });

    it("refuses an agent block that makes cards and has a model of its own", () => {
      const document: WorkflowDocument = {
        nodes: [
          block("t", "trigger"),
          block("a", "agent", {
            agentId: "agent-1",
            prompt: "hi",
            model: "model-1",
            config: { makesCards: true },
          }),
          block("n", "notify"),
        ],
        edges: [edge("t", "a"), edge("a", "n")],
      };
      const result = validateWorkflowDocument(document);
      expect(result.issues.map((issue) => issue.code)).toContain("cards.model");
      expect(
        result.issues.find((issue) => issue.code === "cards.model")?.message
      ).toBe(
        "A block with a model of its own has no tools: take the model away to make cards"
      );
    });

    it("accepts an agent block that makes cards without a model", () => {
      const document: WorkflowDocument = {
        nodes: [
          block("t", "trigger"),
          block("a", "agent", {
            agentId: "agent-1",
            prompt: "hi",
            config: { makesCards: true },
          }),
          block("n", "notify"),
        ],
        edges: [edge("t", "a"), edge("a", "n")],
      };
      expect(validateWorkflowDocument(document).valid).toBe(true);
    });

    it("accepts canned responses without a prompt", () => {
      const document: WorkflowDocument = {
        nodes: [
          block("t", "trigger"),
          block("l", "llm", { response: "static" }),
          block("n", "notify"),
        ],
        edges: [edge("t", "l"), edge("l", "n")],
      };
      expect(validateWorkflowDocument(document).valid).toBe(true);
    });
  });

  describe("mix derivation and palette classification", () => {
    it("derives a deterministic badge when only deterministic/control blocks exist", () => {
      const mix = deriveBlockMix({
        nodes: [
          block("t", "trigger"),
          block("c", "command"),
          block("n", "notify"),
        ],
        edges: [],
      });
      expect(mix.badge).toBe("deterministic");
      expect(mix.deterministic).toBe(3);
      expect(mix.llm).toBe(0);
      expect(mix.control).toBe(1);
      expect(mix.total).toBe(3);
    });

    it("derives an llm badge when no deterministic/control blocks exist", () => {
      const mix = deriveBlockMix({
        nodes: [block("l", "llm"), block("a", "agent")],
        edges: [],
      });
      expect(mix.badge).toBe("llm");
      expect(mix.llm).toBe(2);
      expect(mix.deterministic).toBe(0);
    });

    it("derives a mixed badge when llm and deterministic blocks coexist", () => {
      const mix = deriveBlockMix({
        nodes: [
          block("t", "trigger"),
          block("l", "llm"),
          block("c", "command"),
        ],
        edges: [],
      });
      expect(mix.badge).toBe("mixed");
      expect(mix.llm).toBe(1);
      expect(mix.deterministic).toBe(2);
      expect(mix.counts).toMatchObject({ trigger: 1, llm: 1, command: 1 });
    });

    it("counts every block kind into its palette class", () => {
      const nodes = BLOCK_KINDS.map((kind, index) => block(`b${index}`, kind));
      const result = validateWorkflowDocument({ nodes, edges: [] });
      for (const kind of BLOCK_KINDS) {
        expect(result.mix.counts[kind]).toBe(1);
      }
      const expectedLlm = 2;
      const expectedControl = 4;
      expect(result.mix.llm).toBe(expectedLlm);
      expect(result.mix.control).toBe(expectedControl);
      expect(result.badge).toBe("mixed");
    });

    it("exposes the palette classes and stable ordering", () => {
      const orders = BLOCK_PALETTE.map((entry) => entry.order);
      expect(orders).toEqual([...orders].sort((a, b) => a - b));
      expect(BLOCK_PALETTE).toHaveLength(BLOCK_KINDS.length);
      for (const entry of BLOCK_PALETTE) {
        expect(isBlockKind(entry.kind)).toBe(true);
        expect(entry.class).toBe(BLOCK_CLASSES[entry.kind]);
        expect(entry.class).toBe(blockClass(entry.kind));
        expect(entry.label).toBe(`workflow.palette.${entry.kind}.label`);
        expect(entry.description).toBe(
          `workflow.palette.${entry.kind}.description`
        );
      }
      expect(
        BLOCK_PALETTE.filter((entry) => entry.class === "llm").map((e) => e.kind)
      ).toEqual(["llm", "agent"]);
      expect(isLlmBlock("agent")).toBe(true);
      expect(isLlmBlock("human")).toBe(false);
      expect([...blockKindList()]).toEqual([...BLOCK_KINDS]);
    });

    it("ignores junk nodes in the mix and mismatch between node and signature", () => {
      const mix = deriveBlockMix({
        nodes: [
          block("t", "trigger"),
          { id: "junk", kind: "nope" as WorkflowBlock["kind"] },
        ],
        edges: [],
      });
      expect(mix.total).toBe(2);
      expect(mix.counts.trigger).toBe(1);
      expect(contentSignature(block("x", "command"))).toBe("x:command");
    });
  });

  // F-1 (SAA-3329): ids that collide with Object.prototype members must be
  // rejected outright. `results`/`costByBlock` are indexed by node id, so an id
  // like "constructor" otherwise resolves to an inherited function and the
  // executor treats the block as already processed (silent skip).
  describe("reserved block ids (F-1)", () => {
    const reservedHumanIds = [
      "constructor",
      "__proto__",
      "toString",
      "hasOwnProperty",
      "valueOf",
      "propertyIsEnumerable",
    ];

    it.each(reservedHumanIds)(
      "rejects a human block whose id is the reserved name %s",
      (id) => {
        const document: WorkflowDocument = {
          nodes: [
            block("trigger", "trigger"),
            block(id, "human", { options: ["approve", "reject"] }),
            block("notify", "notify", { message: "done" }),
          ],
          edges: [edge("trigger", id), edge(id, "notify")],
          entry: "trigger",
        };

        const result = validateWorkflowDocument(document);
        expect(result.valid).toBe(false);
        expect(result.issues).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ code: "node.id.reserved", nodeId: id }),
          ])
        );
      }
    );

    it("rejects a reserved id used as an edge target instead of resolving it", () => {
      const document: WorkflowDocument = {
        nodes: [block("trigger", "trigger"), block("notify", "notify")],
        edges: [edge("trigger", "constructor")],
        entry: "trigger",
      };

      const result = validateWorkflowDocument(document);
      expect(result.valid).toBe(false);
      expect(result.issues.map((entry) => entry.code)).toEqual(
        expect.arrayContaining(["edge.to"])
      );
      // The reserved name must never be promoted into the execution order.
      expect(result.order).not.toContain("constructor");
    });

    it("rejects a reserved id used as an edge source instead of resolving it", () => {
      const document: WorkflowDocument = {
        nodes: [block("trigger", "trigger"), block("notify", "notify")],
        edges: [edge("__proto__", "notify")],
        entry: "trigger",
      };

      const result = validateWorkflowDocument(document);
      expect(result.valid).toBe(false);
      expect(result.issues.map((entry) => entry.code)).toEqual(
        expect.arrayContaining(["edge.from"])
      );
      expect(result.order).not.toContain("__proto__");
    });
  });

  describe("the edge failed", () => {
    it("accepts one failed edge from an llm, agent or command block", () => {
      for (const kind of ["llm", "agent", "command"] as const) {
        const document: WorkflowDocument = {
          nodes: [
            block("trigger", "trigger"),
            block("work", kind, kind === "command" ? { command: "true" } : kind === "agent" ? { agentId: "a1", prompt: "go" } : { prompt: "go" }),
            block("ok", "notify", { message: "{{last}}" }),
            block("bad", "notify", { message: "{{last}}" }),
          ],
          edges: [
            edge("trigger", "work"),
            edge("work", "ok"),
            edge("work", "bad", { branch: "failed" }),
          ],
          entry: "trigger",
        };
        const result = validateWorkflowDocument(document);
        expect(result.issues.map((entry) => entry.code), kind).not.toContain("edge.failed");
        expect(result.valid, kind).toBe(true);
      }
    });

    it("refuses a failed edge from another kind and a second one from one block", () => {
      const fromOther: WorkflowDocument = {
        nodes: [
          block("trigger", "trigger"),
          block("branch", "branch", { condition: "true" }),
          block("ok", "notify", { message: "{{last}}" }),
          block("bad", "notify", { message: "{{last}}" }),
        ],
        edges: [
          edge("trigger", "branch"),
          edge("branch", "ok", { branch: "true" }),
          edge("branch", "bad", { branch: "failed" }),
        ],
        entry: "trigger",
      };
      expect(codes(fromOther)).toContain("edge.failed");

      const twice: WorkflowDocument = {
        nodes: [
          block("trigger", "trigger"),
          block("work", "llm", { prompt: "go" }),
          block("ok", "notify", { message: "{{last}}" }),
          block("bad", "notify", { message: "{{last}}" }),
        ],
        edges: [
          edge("trigger", "work"),
          edge("work", "ok"),
          edge("work", "bad", { branch: "failed" }),
          edge("work", "trigger", { branch: "failed" }),
        ],
        entry: "trigger",
      };
      expect(codes(twice).filter((code) => code === "edge.failed").length).toBeGreaterThan(0);
    });

    it("does not count as the way out of a block, but reaches its target", () => {
      const onlyFailed: WorkflowDocument = {
        nodes: [
          block("trigger", "trigger"),
          block("work", "llm", { prompt: "go" }),
          block("bad", "notify", { message: "{{last}}" }),
        ],
        edges: [edge("trigger", "work"), edge("work", "bad", { branch: "failed" })],
        entry: "trigger",
      };
      expect(codes(onlyFailed)).toContain("node.terminal");

      const reached: WorkflowDocument = {
        nodes: [
          block("trigger", "trigger"),
          block("work", "llm", { prompt: "go" }),
          block("ok", "notify", { message: "ok" }),
          block("bad", "notify", { message: "{{last}}" }),
        ],
        edges: [
          edge("trigger", "work"),
          edge("work", "ok"),
          edge("work", "bad", { branch: "failed" }),
        ],
        entry: "trigger",
      };
      expect(codes(reached)).not.toContain("node.unreachable");
    });
  });

  describe("warnings of a command with no gate", () => {
    const command = (extra: Partial<WorkflowBlock> = {}) =>
      block("cmd", "command", { command: "echo hi", label: "Run it", ...extra });
    const warn = (document: WorkflowDocument) =>
      validateWorkflowDocument(document).warnings.map((issue) => issue.code);

    it("warns of a command with no gate before it", () => {
      const table: Array<{
        name: string;
        nodes: WorkflowBlock[];
        edges: WorkflowEdge[];
        warned: boolean;
      }> = [
        {
          name: "direct",
          nodes: [block("trigger", "trigger"), command(), block("done", "notify", { message: "ok" })],
          edges: [edge("trigger", "cmd"), edge("cmd", "done")],
          warned: true,
        },
        {
          name: "after a gate",
          nodes: [
            block("trigger", "trigger"),
            block("gate", "human", { options: ["approve", "reject"] }),
            command(),
            block("done", "notify", { message: "ok" }),
          ],
          edges: [
            edge("trigger", "gate"),
            edge("gate", "cmd"),
            edge("cmd", "done"),
          ],
          warned: false,
        },
        {
          name: "two ways and only one with a gate",
          nodes: [
            block("trigger", "trigger"),
            block("gate", "human", { options: ["approve", "reject"] }),
            command(),
            block("done", "notify", { message: "ok" }),
          ],
          edges: [
            edge("trigger", "gate"),
            edge("gate", "cmd"),
            edge("trigger", "cmd"),
            edge("cmd", "done"),
          ],
          warned: true,
        },
      ];
      for (const row of table) {
        const document: WorkflowDocument = {
          nodes: row.nodes,
          edges: row.edges,
          entry: "trigger",
        };
        const result = validateWorkflowDocument(document);
        expect(result.valid, row.name).toBe(true);
        expect(warn(document), row.name).toEqual(row.warned ? ["command.gate"] : []);
        if (row.warned) {
          expect(result.warnings[0]).toEqual({
            code: "command.gate",
            message: '"Run it" runs with nobody to approve it',
            nodeId: "cmd",
          });
        }
      }
    });

    it("warns once for each command block, in the order of the document", () => {
      const result = validateWorkflowDocument({
        nodes: [
          block("trigger", "trigger"),
          block("second", "command", { command: "two", label: "Second" }),
          block("first", "command", { command: "one", label: "First" }),
          block("done", "notify", { message: "ok" }),
        ],
        edges: [
          edge("trigger", "second"),
          edge("second", "first"),
          edge("first", "done"),
        ],
        entry: "trigger",
      });
      expect(result.valid).toBe(true);
      expect(result.warnings.map((issue) => issue.nodeId)).toEqual(["second", "first"]);
      expect(result.warnings.map((issue) => issue.message)).toEqual([
        '"Second" runs with nobody to approve it',
        '"First" runs with nobody to approve it',
      ]);
    });
  });

  describe("answer form and onCap", () => {
    function llmWith(config: Record<string, unknown>): WorkflowDocument {
      return {
        nodes: [
          block("trigger", "trigger"),
          block("llm-1", "llm", { prompt: "go", config }),
          block("done", "notify", { message: "{{last}}" }),
        ],
        edges: [edge("trigger", "llm-1"), edge("llm-1", "done")],
        entry: "trigger",
      };
    }

    it("accepts a form that readForm holds", () => {
      const result = validateWorkflowDocument(
        llmWith({
          schema: JSON.stringify({
            type: "object",
            properties: { size: { type: "string", enum: ["S", "M"] } },
          }),
        })
      );
      expect(result.valid).toBe(true);
    });

    it("refuses a form that readForm refuses, with the block id and the reason", () => {
      const result = validateWorkflowDocument(
        llmWith({ schema: '{"type":"object","properties":{"a":{"type":"bogus"}}}' })
      );
      expect(result.valid).toBe(false);
      const problem = result.issues.find((issue) => issue.code === "answer.form");
      expect(problem).toBeTruthy();
      expect(problem?.nodeId).toBe("llm-1");
      expect(problem?.message).toContain("bogus");
    });

    it("refuses a form that is not text", () => {
      const result = validateWorkflowDocument(
        llmWith({ schema: { type: "object" } })
      );
      expect(result.issues.map((issue) => issue.code)).toContain("answer.form");
    });

    it("refuses an onCap value other than stop or main", () => {
      const result = validateWorkflowDocument(
        llmWith({ onCap: "escalate" })
      );
      expect(result.valid).toBe(false);
      const problem = result.issues.find((issue) => issue.code === "limits.onCap");
      expect(problem?.nodeId).toBe("llm-1");
    });

    it("accepts onCap stop and main", () => {
      expect(validateWorkflowDocument(llmWith({ onCap: "stop" })).valid).toBe(true);
      expect(validateWorkflowDocument(llmWith({ onCap: "main" })).valid).toBe(true);
    });
  });

  describe("gate time and approvals", () => {
    const gateWith = (config: Record<string, unknown>): WorkflowDocument => ({
      nodes: [
        block("trigger", "trigger"),
        block("gate", "human", { config }),
        block("next", "notify", { message: "{{last}}" }),
      ],
      edges: [edge("trigger", "gate"), edge("gate", "next")],
      entry: "trigger",
    });

    it("reports the gate limits outside their ranges", () => {
      const result = validateWorkflowDocument(
        gateWith({
          deadlineHours: 0,
          onDeadline: "approve",
          approvals: 6,
        })
      );
      expect(result.valid).toBe(false);
      expect(result.issues.map((issue) => issue.code)).toEqual(
        expect.arrayContaining([
          "limits.deadlineHours",
          "limits.onDeadline",
          "limits.approvals",
        ])
      );
    });

    it("reports a deadline above the range and a fractional approval count", () => {
      const over = validateWorkflowDocument(gateWith({ deadlineHours: 721 }));
      expect(over.issues.map((issue) => issue.code)).toContain(
        "limits.deadlineHours"
      );
      const fractional = validateWorkflowDocument(gateWith({ approvals: 1.5 }));
      expect(fractional.issues.map((issue) => issue.code)).toContain(
        "limits.approvals"
      );
      const low = validateWorkflowDocument(gateWith({ approvals: 0 }));
      expect(low.issues.map((issue) => issue.code)).toContain("limits.approvals");
    });

    it("accepts a gate with its edges, ranges and two approvals", () => {
      expect(
        validateWorkflowDocument(
          gateWith({ deadlineHours: 4, onDeadline: "reject", approvals: 2 })
        ).valid
      ).toBe(true);
      expect(validateWorkflowDocument(gateWith({ deadlineHours: 0.1 })).valid).toBe(
        true
      );
      expect(validateWorkflowDocument(gateWith({ deadlineHours: 720 })).valid).toBe(
        true
      );
      expect(validateWorkflowDocument(gateWith({ approvals: 5 })).valid).toBe(true);
    });

    it("accepts a failed edge from a human gate", () => {
      const document: WorkflowDocument = {
        nodes: [
          block("trigger", "trigger"),
          block("gate", "human", {
            config: { deadlineHours: 1, onDeadline: "reject" },
          }),
          block("ok", "notify", { message: "{{last}}" }),
          block("late", "notify", { message: "{{last}}" }),
        ],
        edges: [
          edge("trigger", "gate"),
          edge("gate", "ok"),
          edge("gate", "late", { branch: "failed" }),
        ],
        entry: "trigger",
      };
      const result = validateWorkflowDocument(document);
      expect(result.issues.map((entry) => entry.code)).not.toContain(
        "edge.failed"
      );
      expect(result.valid).toBe(true);
    });
  });
});
