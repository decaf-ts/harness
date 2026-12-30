import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { EvalsController } from "../../../../src/backend/server/controllers/evals.controller";
import { describe, it, expect, beforeEach, afterEach, vi, type MockInstance } from "vitest";

type HarnessEvalService = ReturnType<typeof createService>;

function createService() {
  return {
    listSuites: vi.fn((...args: any[]) => ({ call: "listSuites", args })),
    createSuite: vi.fn((...args: any[]) => ({ call: "createSuite", args })),
    comparePrompt: vi.fn((...args: any[]) => ({ call: "comparePrompt", args })),
    run: vi.fn((...args: any[]) => ({ call: "run", args })),
    listRuns: vi.fn((...args: any[]) => ({ call: "listRuns", args })),
    listCases: vi.fn((...args: any[]) => ({ call: "listCases", args })),
    freezeDataset: vi.fn((...args: any[]) => ({ call: "freezeDataset", args })),
    getRun: vi.fn((...args: any[]) => ({ call: "getRun", args })),
    listResults: vi.fn((...args: any[]) => ({ call: "listResults", args })),
    getSuite: vi.fn((...args: any[]) => ({ call: "getSuite", args })),
    updateSuite: vi.fn((...args: any[]) => ({ call: "updateSuite", args })),
    removeSuite: vi.fn((...args: any[]) => ({ call: "removeSuite", args })),
  };
}

describe("EvalsController", () => {
  let service: HarnessEvalService;
  let getSpy: MockInstance;
  const context = { id: "request-context" } as any;
  const controller = new EvalsController(context);

  beforeEach(() => {
    service = createService();
    getSpy = vi.spyOn(Service, "get").mockReturnValue(service as any);
  });

  afterEach(() => {
    getSpy.mockRestore();
  });

  it("lists suites for an optional project", () => {
    const result = controller.list("proj-1");
    expect(Service.get).toHaveBeenCalledWith("harness-evals");
    expect(result).toEqual({
      call: "listSuites",
      args: [{ projectId: "proj-1" }, context],
    });
    controller.list();
    expect(service.listSuites).toHaveBeenLastCalledWith(
      { projectId: undefined },
      context
    );
  });

  it("creates a suite", () => {
    const body = { name: "Suite" } as any;
    expect(controller.create(body)).toEqual({
      call: "createSuite",
      args: [body, context],
    });
  });

  it("compares prompt variants and defaults the variant list", () => {
    const cases = [{ input: "a" }] as any;
    const variants = [{ id: "v1" }] as any;
    expect(
      controller.compare({ suiteId: "s1", cases, variants, modelIds: ["m"] })
    ).toEqual({
      call: "comparePrompt",
      args: [
        { suiteId: "s1", cases, variants, modelIds: ["m"] },
        context,
      ],
    });
    expect(controller.compare({})).toEqual({
      call: "comparePrompt",
      args: [
        { suiteId: undefined, cases: undefined, variants: [], modelIds: undefined },
        context,
      ],
    });
  });

  it("runs a suite with a defaulted body", () => {
    expect(controller.run("suite-1", undefined as any)).toEqual({
      call: "run",
      args: ["suite-1", {}, context],
    });
  });

  it("lists runs and cases for a suite", () => {
    expect(controller.runs("suite-1")).toEqual({
      call: "listRuns",
      args: ["suite-1", context],
    });
    expect(controller.cases("suite-1")).toEqual({
      call: "listCases",
      args: ["suite-1", context],
    });
  });

  it("freezes a dataset with defaults", () => {
    expect(controller.freeze("suite-1", undefined as any)).toEqual({
      call: "freezeDataset",
      args: ["suite-1", [], undefined, context],
    });
  });

  it("reads a run and its results", () => {
    expect(controller.runDetail("run-1")).toEqual({
      call: "getRun",
      args: ["run-1", context],
    });
    expect(controller.results("run-1")).toEqual({
      call: "listResults",
      args: ["run-1", context],
    });
  });

  it("reads, updates, and removes a suite", () => {
    expect(controller.get("suite-1")).toEqual({
      call: "getSuite",
      args: ["suite-1", context],
    });
    expect(controller.update("suite-1", undefined as any)).toEqual({
      call: "updateSuite",
      args: ["suite-1", {}, context],
    });
    expect(controller.remove("suite-1")).toEqual({
      call: "removeSuite",
      args: ["suite-1", context],
    });
  });
});
