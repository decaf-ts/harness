/**
 * Phase 3.9 (DG-09) — delegation and integrations parity gate (QA-run).
 *
 * This is the single scripted scenario exit test: it runs the full
 * subagent spawn/fork + MCP tool + LSP navigation + web search + secret
 * reference scenario through the real harness seams, asserts each capability's
 * real behavior, then runs it a second time to prove the normalized evidence is
 * byte-for-byte deterministic.
 *
 * `run-delegation-parity.mjs` additionally runs this file in two separate
 * processes and diffs the emitted transcripts to prove cross-process
 * determinism (see `harness/workdocs/parity/delegation/`).
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  DELEGATION_PARITY_SCENARIO,
  runDelegationParityScenario,
  type DelegationParityTranscript,
} from "./scenario";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

// Service appends are INFO-loud; keep the parity run quiet and deterministic.
process.env.LEVEL = "error";

const EVIDENCE_DIR = resolve(
  __dirname,
  "..",
  "..",
  "..",
  "workdocs",
  "parity",
  "delegation"
);

const SECRET_VALUE = "sk-parity-secret-value";

function assertScenario(transcript: DelegationParityTranscript): void {
  expect(transcript.scenario).toBe(DELEGATION_PARITY_SCENARIO);

  // ---- delegation: spawn + fork ------------------------------------------
  expect(transcript.steps.subagents.spawn).toEqual({
    toolName: "subagent_spawn",
    finishReason: "stop",
    steps: 2,
    provider: "spawn",
    depth: 1,
    label: "kid",
    cancelled: false,
    childLinked: true,
    childReplyPresent: true,
    childSessionIdScoped: true,
  });
  expect(transcript.steps.subagents.fork).toEqual({
    toolName: "subagent_fork",
    finishReason: "stop",
    steps: 2,
    provider: "fork",
    depth: 1,
    label: "forky",
    cancelled: false,
    childLinked: true,
    childReplyPresent: true,
    childSessionIdScoped: true,
  });

  // ---- an MCP tool through the guard pipeline ----------------------------
  expect(transcript.steps.mcp).toEqual({
    publicNames: ["mcp__echo__echo"],
    serverState: "connected",
    toolCount: 1,
    isError: false,
    content: 'echo:{"text":"parity-hello"}',
  });

  // ---- LSP navigation -----------------------------------------------------
  expect(transcript.steps.lsp.definition).toEqual({
    isError: false,
    content: "subject.ts:3:5",
    operation: "goToDefinition",
    count: 1,
  });
  expect(transcript.steps.lsp.hover.isError).toBe(false);
  expect(transcript.steps.lsp.hover.content).toContain("const subject = 42");
  expect(transcript.steps.lsp.hover).toMatchObject({
    operation: "hover",
    found: true,
  });

  // ---- web search ---------------------------------------------------------
  expect(transcript.steps.webSearch).toEqual({
    isError: false,
    queries: ["delegation parity"],
    sourceCount: 2,
    truncated: false,
    contentHasAnswer: true,
    contentHasFirstSource: true,
    sourceUrls: [
      "https://parity.example/delegation%20parity/a",
      "https://parity.example/delegation%20parity/b",
    ],
  });

  // ---- secret reference end-to-end ---------------------------------------
  const secret = transcript.steps.secretReference;
  expect(secret.reference).toBe("${credential:PARITY_LLM_KEY}");
  expect(secret.resolved).toBe(true);
  expect(secret.source).toBe("store");
  expect(secret.usedAsBearer).toBe(true);
  expect(secret.requestCount).toBe(1);
  expect(secret.resolvedSecretSha256).toMatch(/^[0-9a-f]{64}$/);
  expect(secret.leaked).toBe(false);
  // Determinism also proves the plaintext secret is not in the evidence.
  expect(JSON.stringify(transcript)).not.toContain(SECRET_VALUE);
}

describe("integration: delegation and integrations parity scenario", () => {
  it("exercises spawn/fork + MCP + LSP + web search + secret reference deterministically", async () => {
    const first = await runDelegationParityScenario();
    assertScenario(first);

    const second = await runDelegationParityScenario();
    assertScenario(second);

    // Deterministic evidence: the normalized transcript is byte-for-byte equal
    // across independent runs (no timestamps, temp paths, random ids, pids, or
    // raw secret material).
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));

    await mkdir(EVIDENCE_DIR, { recursive: true });
    await writeFile(
      resolve(EVIDENCE_DIR, "transcript.json"),
      `${JSON.stringify(first, null, 2)}\n`,
      "utf8"
    );

    const evidencePath = process.env.PARITY_DELEGATION_EVIDENCE_PATH;
    if (evidencePath) {
      await mkdir(dirname(evidencePath), { recursive: true });
      await writeFile(
        evidencePath,
        `${JSON.stringify(first, null, 2)}\n`,
        "utf8"
      );
    }
  });
});
