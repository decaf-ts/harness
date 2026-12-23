import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { TokenMeterService } from "../../../src/backend/core/llm/TokenMeterService";
import { BasicCompactionService } from "../../../src/backend/core/session/BasicCompactionService";
import { registerCompactionEventType } from "../../../src/backend/core/session/compaction";
import type { LlmMessage } from "../../../src/shared/session/models";
import { SpillStore } from "../../../src/backend/core/tools/SpillStore";
import { SpillPolicy } from "../../../src/backend/core/tools/SpillPolicy";
import { ToolResultPruner } from "../../../src/backend/core/tools/ToolResultPruner";
import {
  defaultToolRegistryConfig,
  ToolRegistry,
} from "../../../src/backend/core/tools/ToolRegistry";
import {
  TOOL_POST_EXECUTE_EVENT,
  createToolResultPrunerListener,
} from "../../../src/backend/core/tools/pipeline";
import {
  Tool,
  type JsonSchema,
  type ToolCall,
  type ToolOutput,
} from "../../../src/backend/core/tools/Tool";

/**
 * Phase 1.6 (LS-06) long-session parity scenario.
 *
 * The scenario drives the real durable seams (SessionLogService, TokenMeterService,
 * BasicCompactionService, SpillStore/SpillPolicy, ToolResultPruner and ToolRegistry)
 * through a deterministic multi-hundred-turn session with monotonically growing
 * tool output. It is tests-only infrastructure: it wires the services exactly the
 * way the base bundle does and returns a normalized transcript plus recovery
 * counters so callers can assert behavior and hash determinism.
 */

export const DEFAULT_SEED = 20251205;
export const DEFAULT_TURNS = 240;
export const SESSION_MODEL = "mock-model";
export const SESSION_ID = "ls06-long-session";
export const TOOL_NAME = "grow";

/** Compaction fires at this fraction of the resolved context window. */
export const THRESHOLD_OCCUPANCY = 0.5;
export const KEEP_RECENT_MESSAGES = 6;
export const SUMMARY_MAX_CHARS = 4_000;

/** Spill budget in estimated tokens (4 chars/token heuristic). */
export const SPILL_MAX_INLINE_TOKENS = 12_500;

/** Tool-result prune budget in code points. */
export const PRUNE_THRESHOLD_CHARS = 8_192;
export const PRUNE_HEAD_CHARS = 4_096;
export const PRUNE_TAIL_CHARS = 1_024;

/** Tool output grows by this many characters every turn. */
export const OUTPUT_BASE_CHARS = 1_500;
export const OUTPUT_GROWTH_CHARS = 600;
export const OUTPUT_JITTER_CHARS = 120;

export interface LongSessionOptions {
  seed?: number;
  turns?: number;
}

export interface NormalizedMessage {
  role: string;
  content: string;
}

export interface MessageDigest {
  index: number;
  role: string;
  chars: number;
  digest: string;
}

export interface RecoverySample {
  turn: number;
  originalChars: number;
  storedChars: number;
  bytes: number;
}

export interface LongSessionRun {
  seed: number;
  turns: number;
  model: string;
  contextWindow: number;
  thresholdOccupancy: number;
  thresholdTokens: number;
  providerCalls: number;
  providerOverflows: number;
  maxPromptTokens: number;
  maxOccupancy: number;
  finalProjectedTokens: number;
  finalOccupancy: number;
  compactionCount: number;
  compactionTurns: number[];
  compactionRecordCount: number;
  finalHasSummary: boolean;
  spillCount: number;
  pruneCount: number;
  doubleRecoveryCount: number;
  spillRetrievalExact: boolean;
  spillSample?: RecoverySample;
  pruneSample?: RecoverySample;
  noContextOverflow: boolean;
  toolOutputSizes: number[];
  effectiveMessageCount: number;
  durableMessageCount: number;
  eventCount: number;
  transcriptHash: string;
  durableTranscriptHash: string;
  effectiveMessages: NormalizedMessage[];
  messageDigests: MessageDigest[];
}

/** Small, fast, fully deterministic PRNG (Mulberry32). */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function digest(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return createHash("sha256").update(text).digest("hex");
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Replace run-scoped spill locators (temp root + random artifact filename) with a
 * stable token so the normalized transcript is byte-identical across runs even
 * though the store writes to a fresh temporary directory each time.
 */
export function normalizeContent(
  content: LlmMessage["content"],
  spillRoot: string
): string {
  const raw =
    typeof content === "string" ? content : JSON.stringify(content ?? null);
  const locator = new RegExp(
    `${escapeRegExp(spillRoot)}[^\\s"')\\]]*`,
    "g"
  );
  return raw.replace(locator, "<SPILL_LOCATOR>");
}

function normalizeMessages(
  messages: readonly LlmMessage[],
  spillRoot: string
): NormalizedMessage[] {
  return messages.map((message) => ({
    role: message.role,
    content: normalizeContent(message.content, spillRoot),
  }));
}

/** Deterministic tool output shared by the tool body and the retrieval check. */
export function buildToolOutput(
  turn: number,
  size: number,
  nonce: number
): string {
  const header = `TOOL-RESULT turn=${turn} nonce=${nonce} size=${size}\n`;
  const unit = `row-${turn}-${nonce}: ${"0123456789abcdef".repeat(2)}\n`;
  let body = "";
  while (header.length + body.length < size) {
    body += unit;
  }
  return `${header}${body}`.slice(0, Math.max(size, header.length));
}

class GrowingOutputTool extends Tool {
  readonly name = TOOL_NAME;

  readonly description =
    "Deterministically produce a growing chunk of tool output for the long-session parity gate.";

  readonly parameters: JsonSchema = {
    type: "object",
    additionalProperties: false,
    required: ["turn", "size", "nonce"],
    properties: {
      turn: { type: "number" },
      size: { type: "number" },
      nonce: { type: "number" },
    },
  };

  async execute(args: Record<string, any>): Promise<ToolOutput> {
    return {
      content: buildToolOutput(
        Number(args.turn ?? 0),
        Number(args.size ?? 0),
        Number(args.nonce ?? 0)
      ),
    };
  }
}

/**
 * Run the deterministic long-session scenario and return its normalized outcome.
 *
 * Every service is constructed explicitly and torn down in `finally`; the RAM
 * adapter alias is unregistered and the temporary workspace is removed so the
 * run leaves no test infrastructure behind.
 */
export async function runLongSession(
  options: LongSessionOptions = {}
): Promise<LongSessionRun> {
  const seed = options.seed ?? DEFAULT_SEED;
  const turns = Math.max(1, options.turns ?? DEFAULT_TURNS);
  const rng = mulberry32(seed);

  const tempRoot = await mkdtemp(join(tmpdir(), "harness-ls06-"));
  const spillRoot = join(tempRoot, "spill");
  const alias = `harness-ls06-${randomUUID()}`;

  const bus = new EventBus();
  bus.clear();
  const sessions = new SessionLogService();
  const cleanups: Array<() => void> = [];

  const meter = new TokenMeterService();
  const compaction = new BasicCompactionService();
  const store = new SpillStore();
  const policy = new SpillPolicy();
  const pruner = new ToolResultPruner();
  const registry = new ToolRegistry();

  const compactionTurns: number[] = [];
  const toolOutputSizes: number[] = [];
  let compactionCount = 0;
  let spillCount = 0;
  let pruneCount = 0;
  let doubleRecoveryCount = 0;
  let providerCalls = 0;
  let providerOverflows = 0;
  let maxPromptTokens = 0;
  let maxOccupancy = 0;
  let spillRetrievalExact = false;
  let spillSample: RecoverySample | undefined;
  let pruneSample: RecoverySample | undefined;

  try {
    await sessions.initialize({ adapter: "ram", alias });
    cleanups.push(() => {
      try {
        Adapter.unregister(alias);
      } catch {
        // adapter already released
      }
    });

    cleanups.push(meter.initialize({ bus, sessions }));
    cleanups.push(registerCompactionEventType());
    cleanups.push(
      compaction.initialize(
        { sessions, meter },
        {
          thresholdOccupancy: THRESHOLD_OCCUPANCY,
          keepRecentMessages: KEEP_RECENT_MESSAGES,
          summaryMaxChars: SUMMARY_MAX_CHARS,
          model: SESSION_MODEL,
        }
      )
    );

    cleanups.push(
      store.initialize(
        { startupCleanup: false },
        { root: spillRoot, retentionDays: 0 }
      )
    );
    cleanups.push(
      policy.initialize(
        { bus, store },
        { maxInlineTokens: SPILL_MAX_INLINE_TOKENS }
      )
    );
    cleanups.push(
      bus.register(TOOL_POST_EXECUTE_EVENT, "serial", (payload) =>
        policy.spillOnPostExecute(payload)
      )
    );
    cleanups.push(
      pruner.initialize(
        { bus },
        {
          trigger: "compaction",
          thresholdChars: PRUNE_THRESHOLD_CHARS,
          headChars: PRUNE_HEAD_CHARS,
          tailChars: PRUNE_TAIL_CHARS,
        }
      )
    );
    cleanups.push(
      bus.register(
        TOOL_POST_EXECUTE_EVENT,
        "serial",
        createToolResultPrunerListener(pruner)
      )
    );

    registry.configure({
      ...defaultToolRegistryConfig(),
      guardMode: "auto",
      workspaceRoot: tempRoot,
      maxConcurrent: 1,
    });
    cleanups.push(registry.register(new GrowingOutputTool()));

    const session = await sessions.createSession({
      sessionId: SESSION_ID,
      title: "LS-06 long-session parity",
      model: SESSION_MODEL,
    });
    const sessionId = session.sessionId;

    let contextWindow = 0;
    let thresholdTokens = 0;
    let finalProjectedTokens = 0;
    let finalOccupancy = 0;

    for (let turn = 0; turn < turns; turn += 1) {
      const turnId = `turn-${turn}`;
      const stepId = `${turnId}:0`;

      await sessions.append(sessionId, "turn/start", {
        turnId,
        model: SESSION_MODEL,
      });
      await sessions.append(sessionId, "step/start", {
        turnId,
        step: 0,
        stepId,
        model: SESSION_MODEL,
      });
      await sessions.append(sessionId, "user/message", {
        id: `user-${turn}`,
        role: "user",
        content: `turn ${turn}: process dataset chunk ${
          Math.floor(rng() * 1_000_000)
        }`,
      });

      // Token meter -> compaction path: evaluate the compacted projection (whose
      // context window and threshold come from the injected meter) and fold the
      // older transcript into a durable summary before the next provider request.
      let decision = await compaction.evaluate(sessionId);
      contextWindow = decision.contextWindow;
      thresholdTokens = decision.thresholdTokens;
      if (decision.shouldCompact) {
        const result = await compaction.compact(sessionId, {
          reason: "threshold",
        });
        if (result.compacted) {
          compactionCount += 1;
          compactionTurns.push(turn);
          decision = await compaction.evaluate(sessionId);
        }
      }

      const promptTokens = decision.projectedTokens;
      const occupancy =
        decision.contextWindow > 0
          ? promptTokens / decision.contextWindow
          : 0;
      providerCalls += 1;
      maxPromptTokens = Math.max(maxPromptTokens, promptTokens);
      maxOccupancy = Math.max(maxOccupancy, occupancy);
      if (promptTokens > decision.contextWindow) {
        providerOverflows += 1;
      }

      const outputTokens = 16 + (turn % 11);
      await sessions.append(sessionId, "assistant/message", {
        message: {
          id: `assistant-${turn}`,
          role: "assistant",
          content: [
            {
              type: "text",
              text: `assistant turn ${turn}: accepted ${promptTokens} prompt tokens`,
            },
          ],
        },
        usage: { inputTokens: promptTokens, outputTokens },
        stepId,
      });

      // Growing tool output drives both recovery paths:
      // - results above the spill budget are persisted to the spill store and
      //   replaced with a bounded preview (then pruned once compaction armed it),
      // - results above the prune budget are head/middle/tail pruned.
      const size =
        OUTPUT_BASE_CHARS +
        turn * OUTPUT_GROWTH_CHARS +
        Math.floor(rng() * OUTPUT_JITTER_CHARS);
      const nonce = Math.floor(rng() * 1_000_000_000);
      toolOutputSizes.push(size);

      const call: ToolCall = {
        id: `call-${turn}`,
        name: TOOL_NAME,
        args: { turn, size, nonce },
      };
      await sessions.append(sessionId, "tool/call", { call, sessionId });
      const [result] = await registry.execute(sessionId, [call]);

      const spillRecord = (result.meta as Record<string, any> | undefined)
        ?.spilled as
        | { locator: string; bytes: number; omittedBytes: number }
        | undefined;
      const pruneRecord = (result.meta as Record<string, any> | undefined)
        ?.pruned as
        | { originalChars: number; prunedChars: number }
        | undefined;

      if (spillRecord) {
        spillCount += 1;
        if (!spillSample) {
          spillSample = {
            turn,
            originalChars: size,
            storedChars: result.content.length,
            bytes: spillRecord.bytes,
          };
          const read = await store.read(spillRecord.locator);
          spillRetrievalExact =
            read.content === buildToolOutput(turn, size, nonce);
        }
      }
      if (pruneRecord) {
        pruneCount += 1;
        if (!pruneSample) {
          pruneSample = {
            turn,
            originalChars: pruneRecord.originalChars,
            storedChars: pruneRecord.prunedChars,
            bytes: Buffer.byteLength(result.content, "utf8"),
          };
        }
      }
      if (spillRecord && pruneRecord) doubleRecoveryCount += 1;

      finalProjectedTokens = promptTokens;
      finalOccupancy = occupancy;

      await sessions.append(sessionId, "step/end", {
        turnId,
        step: 0,
        stepId,
      });
      await sessions.append(sessionId, "turn/end", { turnId });
    }

    const projection = await compaction.project(sessionId);
    const effectiveMessages = normalizeMessages(projection.messages, spillRoot);
    const durableMessages = normalizeMessages(
      await sessions.deriveMessages(sessionId),
      spillRoot
    );
    const history = await sessions.history(sessionId);

    return {
      seed,
      turns,
      model: SESSION_MODEL,
      contextWindow,
      thresholdOccupancy: THRESHOLD_OCCUPANCY,
      thresholdTokens,
      providerCalls,
      providerOverflows,
      maxPromptTokens,
      maxOccupancy,
      finalProjectedTokens,
      finalOccupancy,
      compactionCount,
      compactionTurns,
      compactionRecordCount: projection.records.length,
      finalHasSummary:
        effectiveMessages.length > 0 &&
        projection.entries.some((entry) => entry.summary),
      spillCount,
      pruneCount,
      doubleRecoveryCount,
      spillRetrievalExact,
      spillSample,
      pruneSample,
      noContextOverflow:
        providerOverflows === 0 && maxPromptTokens <= contextWindow,
      toolOutputSizes,
      effectiveMessageCount: effectiveMessages.length,
      durableMessageCount: durableMessages.length,
      eventCount: history.length,
      transcriptHash: digest(effectiveMessages),
      durableTranscriptHash: digest(durableMessages),
      effectiveMessages,
      messageDigests: effectiveMessages.map((message, index) => ({
        index,
        role: message.role,
        chars: message.content.length,
        digest: digest(message.content),
      })),
    };
  } finally {
    while (cleanups.length > 0) {
      const dispose = cleanups.pop();
      try {
        dispose?.();
      } catch {
        // teardown is best-effort
      }
    }
    bus.clear();
    await rm(tempRoot, { recursive: true, force: true });
  }
}
