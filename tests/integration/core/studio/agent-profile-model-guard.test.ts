import "reflect-metadata";
import {
  bootStudioWorkflowUnit,
  type StudioWorkflowUnit,
} from "../workflow/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("AgentProfileService empty model pair over a RAM adapter", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    // This unit boots no `harness-llm`; an empty provider/model pair is now
    // stored empty and becomes the default of the application at run time.
    unit = await bootStudioWorkflowUnit("agent-profile-model-guard");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("stores an empty pair empty and rejects one of the pair alone with 400", async () => {
    const created = await unit.agents.create({ name: "No Model" });

    expect(created.provider).toBe("");
    expect(created.model).toBe("");
    expect(created.state).toBe("draft");
    expect(created.callName).toBe("no-model");

    const fetched = await unit.agents.getStored(created.id);
    expect(fetched.provider).toBe("");
    expect(fetched.model).toBe("");

    const providerError = await unit.agents
      .create({ name: "Only Provider", provider: "mock" } as any)
      .catch((caught) => caught);
    expect((providerError as any)?.code).toBe(400);

    const modelError = await unit.agents
      .create({ name: "Only Model", model: "mock-model" } as any)
      .catch((caught) => caught);
    expect((modelError as any)?.code).toBe(400);

    expect((await unit.agents.list()).map((entry) => entry.name)).toEqual([
      "No Model",
    ]);
  });
});
