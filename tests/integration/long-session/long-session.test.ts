import "reflect-metadata";
import { resolve } from "node:path";
import { Logging } from "@decaf-ts/logging";
import {
  DEFAULT_SEED,
  DEFAULT_TURNS,
  runLongSession,
  type LongSessionRun,
} from "./scenario";
import { writeJsonFile } from "./evidence";
import { beforeAll, describe, expect, it, vi } from "vitest";

const EVIDENCE_DIR = resolve(
  __dirname,
  "..",
  "..",
  "..",
  "workdocs",
  "parity",
  "long-session"
);

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });

// Service appends are INFO-loud. The decaf logger resolves its level lazily from
// `LEVEL`, so set it before the run (the ESM `Logging` config alone does not
// reach the CJS logger copy used by the core adapters).
process.env.LEVEL = "error";

beforeAll(() => {
  Logging.setConfig({ level: "error" });
});

function transcriptEvidence(run: LongSessionRun): Record<string, any> {
  return {
    gate: "long-session-parity",
    seed: run.seed,
    turns: run.turns,
    model: run.model,
    contextWindow: run.contextWindow,
    thresholdOccupancy: run.thresholdOccupancy,
    thresholdTokens: run.thresholdTokens,
    transcriptHash: run.transcriptHash,
    durableTranscriptHash: run.durableTranscriptHash,
    effectiveMessageCount: run.effectiveMessageCount,
    durableMessageCount: run.durableMessageCount,
    eventCount: run.eventCount,
    roles: run.effectiveMessages.map((message) => message.role),
    messages: run.messageDigests,
  };
}

function behaviorEvidence(run: LongSessionRun): Record<string, any> {
  return {
    gate: "long-session-parity",
    seed: run.seed,
    turns: run.turns,
    providerCalls: run.providerCalls,
    providerOverflows: run.providerOverflows,
    noContextOverflow: run.noContextOverflow,
    maxPromptTokens: run.maxPromptTokens,
    maxOccupancy: run.maxOccupancy,
    finalProjectedTokens: run.finalProjectedTokens,
    finalOccupancy: run.finalOccupancy,
    compactionCount: run.compactionCount,
    compactionTurns: run.compactionTurns,
    compactionRecordCount: run.compactionRecordCount,
    finalHasSummary: run.finalHasSummary,
    spillCount: run.spillCount,
    pruneCount: run.pruneCount,
    doubleRecoveryCount: run.doubleRecoveryCount,
    spillRetrievalExact: run.spillRetrievalExact,
    spillSample: run.spillSample ?? null,
    pruneSample: run.pruneSample ?? null,
    toolOutputGrowth: {
      first: run.toolOutputSizes[0],
      last: run.toolOutputSizes[run.toolOutputSizes.length - 1],
      min: Math.min(...run.toolOutputSizes),
      max: Math.max(...run.toolOutputSizes),
    },
  };
}

describe("LS-06 long-session parity gate", () => {
  it("runs a 200+ turn transcript with growing output, compaction and spill recovery, and no context overflow", async () => {
    const run = await runLongSession({
      seed: DEFAULT_SEED,
      turns: DEFAULT_TURNS,
    });

    writeJsonFile(`${EVIDENCE_DIR}/transcript.json`, transcriptEvidence(run));
    writeJsonFile(`${EVIDENCE_DIR}/behavior.json`, behaviorEvidence(run));

    expect(run.turns).toBeGreaterThanOrEqual(200);
    expect(run.providerCalls).toBe(run.turns);

    // No context overflow: the simulated provider never exceeded its window and
    // the token meter stayed below the configured occupancy threshold.
    expect(run.providerOverflows).toBe(0);
    expect(run.noContextOverflow).toBe(true);
    expect(run.maxPromptTokens).toBeLessThanOrEqual(run.contextWindow);
    expect(run.maxOccupancy).toBeLessThan(1);

    // Tool outputs genuinely grow over the session.
    expect(run.toolOutputSizes[run.toolOutputSizes.length - 1]).toBeGreaterThan(
      run.toolOutputSizes[0] * 10
    );

    // Compaction recovery actually happened and shaped the projected transcript.
    expect(run.compactionCount).toBeGreaterThan(0);
    expect(run.compactionRecordCount).toBeGreaterThan(0);
    expect(run.finalHasSummary).toBe(true);
    expect(run.effectiveMessageCount).toBeLessThan(run.durableMessageCount);

    // Spill recovery actually happened and the full original stayed retrievable.
    expect(run.spillCount).toBeGreaterThan(0);
    expect(run.spillRetrievalExact).toBe(true);
    expect(run.spillSample?.bytes).toBeGreaterThan(0);

    // The tool-result pruner also fired on over-budget results.
    expect(run.pruneCount).toBeGreaterThan(0);
    expect(run.pruneSample?.storedChars).toBeLessThan(
      run.pruneSample?.originalChars ?? 0
    );
  });

  it("reproduces a byte-identical normalized transcript across two runs with the same seed", async () => {
    const first = await runLongSession({
      seed: DEFAULT_SEED,
      turns: DEFAULT_TURNS,
    });
    const second = await runLongSession({
      seed: DEFAULT_SEED,
      turns: DEFAULT_TURNS,
    });

    const identical =
      first.transcriptHash === second.transcriptHash &&
      first.durableTranscriptHash === second.durableTranscriptHash;

    writeJsonFile(`${EVIDENCE_DIR}/determinism.json`, {
      gate: "long-session-parity",
      seed: DEFAULT_SEED,
      turns: DEFAULT_TURNS,
      identical,
      runs: [
        {
          transcriptHash: first.transcriptHash,
          durableTranscriptHash: first.durableTranscriptHash,
          effectiveMessageCount: first.effectiveMessageCount,
          durableMessageCount: first.durableMessageCount,
          eventCount: first.eventCount,
        },
        {
          transcriptHash: second.transcriptHash,
          durableTranscriptHash: second.durableTranscriptHash,
          effectiveMessageCount: second.effectiveMessageCount,
          durableMessageCount: second.durableMessageCount,
          eventCount: second.eventCount,
        },
      ],
    });

    expect(first.transcriptHash).toMatch(/^[0-9a-f]{64}$/);
    expect(second.transcriptHash).toBe(first.transcriptHash);
    expect(second.durableTranscriptHash).toBe(first.durableTranscriptHash);
    expect(second.effectiveMessageCount).toBe(first.effectiveMessageCount);
    expect(second.eventCount).toBe(first.eventCount);
    expect(identical).toBe(true);
  });
});
