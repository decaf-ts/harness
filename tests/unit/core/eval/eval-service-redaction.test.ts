/**
 * @module harness/tests/unit/core/eval/eval-service-redaction.test
 * @summary Regression coverage for SAA-3590 eval error redaction. A provider
 * failure message can carry a key or bearer token; the eval run persists that
 * message, so both the stored row and the served view must pass it through the
 * redactor.
 *
 * The test drives the real {@link EvalService} over a real RAM adapter and a
 * stub `harness-llm` selector whose stream rejects with secret-shaped text --
 * the invocation failure is the thing under test, not mocked away.
 */

import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, ModelService } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { EvalService } from "../../../../src/backend/core/eval/EvalService";
import { EvalRun } from "../../../../src/backend/core/eval/models";
import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";

const LLM_KEY = Symbol.for("harness-llm");
const RAW_SECRET = "sk-abcdef123456";
const RAW_BEARER = "abc.def.ghi";
const FAILURE_MESSAGE = `provider rejected key ${RAW_SECRET} Authorization: Bearer ${RAW_BEARER}`;

interface RegistryCache {
  cache: Record<symbol, { instance?: unknown }>;
}

function registryCache(): RegistryCache["cache"] {
  return (Injectables.getRegistry() as unknown as RegistryCache).cache;
}

function clearLlmStub(): void {
  delete registryCache()[LLM_KEY];
}

describe("EvalService error redaction (SAA-3590 / SAA-3595)", () => {
  let adapter: RamAdapter;
  let alias: string;
  let service: EvalService;
  let stream: Mock;

  beforeEach(async () => {
    alias = `eval-redaction-${randomUUID()}`;
    adapter = new RamAdapter({ user: "harness" }, alias);
    await adapter.initialize();
    Adapter.setCurrent(alias);

    stream = vi.fn(async () => {
      throw new Error(FAILURE_MESSAGE);
    });
    clearLlmStub();
    // Register a plain object, not the mock function: the registry treats a
    // function as a constructor and would invoke it to build the service.
    Injectables.register({ stream }, LLM_KEY, { singleton: true }, true);
    service = new EvalService();
  });

  afterEach(async () => {
    clearLlmStub();
    await adapter.shutdown();
    Adapter.unregister(alias);
  });

  it("redacts provider secrets from the persisted run and the served run view", async () => {
    const suite = await service.createSuite({
      title: "secret redaction",
      targetKind: "prompt",
      prompt: "Answer the question",
      graders: [{ id: "exact", kind: "exact", weight: 1 }],
    });

    const run = await service.run(suite.id, {
      cases: [{ input: "hi", expected: "secret" }],
    });

    expect(stream).toHaveBeenCalledTimes(1);
    expect(run.status).toBe("error");
    expect(run.failedCases).toBe(1);
    expect(run.error).toBeDefined();
    expect(run.error).not.toContain(RAW_SECRET);
    expect(run.error).not.toContain(RAW_BEARER);
    expect(run.error).toContain("[redacted]");

    const view = await service.getRun(run.id);
    expect(view.error).toBeDefined();
    expect(view.error).not.toContain(RAW_SECRET);
    expect(view.error).not.toContain(RAW_BEARER);
    expect(view.error).toContain("[redacted]");

    const stored = (await ModelService.forModel(EvalRun).read(run.id)) as EvalRun;
    expect(stored.error).toBeDefined();
    expect(stored.error).not.toContain(RAW_SECRET);
    expect(stored.error).not.toContain(RAW_BEARER);
    expect(stored.error).toContain("[redacted]");
  });

  it("redacts a provider secret and rejects with a 502 from the prompt compare path", async () => {
    let rejection: unknown;
    try {
      await service.comparePrompt({
        cases: [{ input: "hi", expected: "secret" }],
        variants: [{ id: "v1", label: "one", prompt: "Answer" }],
      });
    } catch (error: unknown) {
      rejection = error;
    }

    expect(rejection).toBeDefined();
    const message =
      rejection instanceof Error ? rejection.message : String(rejection);
    expect(message).toContain("[redacted]");
    expect(message).not.toContain(RAW_SECRET);
    expect(message).not.toContain(RAW_BEARER);
    expect((rejection as { code?: number }).code).toBe(502);
    expect(stream).toHaveBeenCalledTimes(1);
  });
});
