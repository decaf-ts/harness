import "reflect-metadata";
import { AgentProfileValidationError } from "../../../../src/backend/core/studio/errors";
import {
  bootStudioWorkflowUnit,
  type StudioWorkflowUnit,
} from "../workflow/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("AgentProfileService empty-model create guard over a RAM adapter", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    // This unit boots no `harness-llm`, so there is no server default model to
    // fall back to and a create without a model must be rejected outright.
    unit = await bootStudioWorkflowUnit("agent-profile-model-guard");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("rejects an empty-model create with 422 and never persists the profile", async () => {
    const error = await unit.agents
      .create({ name: "No Model" })
      .catch((caught) => caught);

    expect(error).toBeInstanceOf(AgentProfileValidationError);
    expect((error as AgentProfileValidationError).code).toBe(422);
    expect((error as AgentProfileValidationError).issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "model" })])
    );

    const profiles = await unit.agents.list();
    expect(profiles).toHaveLength(0);
    expect(profiles.some((profile) => profile.name === "No Model")).toBe(false);
  });
});
