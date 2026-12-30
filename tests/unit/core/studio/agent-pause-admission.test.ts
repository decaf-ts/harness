import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import { PROVIDER_CALL_CHANNEL } from "../../../../src/backend/core/agent/AgentLoopService";
import { registerAgentPauseAdmission } from "../../../../src/backend/core/studio/agentPauseAdmission";
import { AgentPausedError } from "../../../../src/backend/core/studio/errors";

function setup(sourceKind: string) {
  let handler: ((payload: { sessionId: string; turnId: string }) => Promise<void>) | undefined;
  const bus = {
    register: (channel: string, mode: string, fn: typeof handler) => {
      expect(channel).toBe(PROVIDER_CALL_CHANNEL);
      expect(mode).toBe("parallel");
      handler = fn;
      return () => undefined;
    },
  };
  const history = vi.fn(async () => {
    throw new Error("history must not be read");
  });
  const lastUserMessage = vi.fn(async () => ({
    id: "s:0",
    sessionId: "s",
    seq: 0,
    type: "user/message",
    payload: { source: { kind: sourceKind } },
    ts: 1,
  }));
  const sessions = {
    getSession: vi.fn(async () => ({
      sessionId: "s",
      agentProfileId: "agent-1",
      agentMain: true,
    })),
    history,
    lastUserMessage,
  };
  const profiles = {
    getStored: vi.fn(async () => ({
      id: "agent-1",
      name: "Worker One",
      paused: { reason: "rest", since: 1 },
    })),
  };
  registerAgentPauseAdmission(bus as any, { profiles, sessions } as any);
  return { handler: handler!, history, lastUserMessage };
}

describe("agent pause admission", () => {
  it("refuses a goal turn of a paused agent reading only its last user message", async () => {
    const { handler, history, lastUserMessage } = setup("goal");
    const error = await handler({ sessionId: "s", turnId: "t1" }).catch(
      (caught: unknown) => caught
    );
    expect(error).toBeInstanceOf(AgentPausedError);
    expect((error as AgentPausedError).message).toContain("Worker One is paused: rest");
    expect(lastUserMessage).toHaveBeenCalledTimes(1);
    expect(history).not.toHaveBeenCalled();
  });

  it("lets a person's message reach a paused agent", async () => {
    const { handler, history, lastUserMessage } = setup("user");
    await handler({ sessionId: "s", turnId: "t2" });
    expect(lastUserMessage).toHaveBeenCalledTimes(1);
    expect(history).not.toHaveBeenCalled();
  });
});
