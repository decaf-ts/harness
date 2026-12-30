import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import { GoalService } from "../../../../src/backend/core/goal/GoalService";
import { GoalRoundDriverService } from "../../../../src/backend/core/goal/GoalRoundDriverService";
import { registerGoalTools } from "../../../../src/backend/core/goal/tools";
import type { SessionEvent } from "../../../../src/shared/session/models";
import {
  installReporter,
  newReport,
  submitReport,
} from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe } from "vitest";

interface GoalRoundSource {
  goalId: string;
  revision: number;
  round: number;
}

const goalRoundSources = (events: SessionEvent[]): GoalRoundSource[] =>
  events
    .filter(
      (event) =>
        event.type === "user/message" &&
        (event.payload as Record<string, any>).source?.kind === "goal"
    )
    .map((event) => {
      const source = (event.payload as Record<string, any>).source;
      return {
        goalId: source.goalId,
        revision: source.revision,
        round: source.round,
      };
    });

describe("integration: goal rounds execute through the agent loop (WF-05)", () => {
  const reporter = installReporter("integration-goal-rounds");
  const cleanups: Array<() => void> = [];

  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let goals: GoalService;
  let driver: GoalRoundDriverService;
  let mock: MockLlmService;
  let alias: string;
  let sessionId: string;

  const track = <T extends () => void>(dispose: T): T => {
    cleanups.push(dispose);
    return dispose;
  };

  const bootMock = async (responses: Array<Record<string, any>>): Promise<void> => {
    mock = new MockLlmService();
    await mock.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
      responses: responses as any,
    });
  };

  const runDriver = () =>
    driver.run(sessionId, {
      turn: { llm: mock, model: "mock-model" },
    });

  const warmAgent = (): Promise<void> =>
    new Promise<void>((resolve) => {
      const dispose = bus.register("agent/created", "emit", () => {
        dispose();
        resolve();
      });
      loop.createAgent({ sessionId, model: "mock-model" });
    });

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    alias = `harness-goal-it-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias });
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    loop = new AgentLoopService();
    goals = new GoalService();
    track(goals.initialize({ sessions, bus }));
    track(registerGoalTools(tools, { goals }));
    driver = new GoalRoundDriverService();
    track(driver.initialize({ goals, agents: loop }));

    const session = await sessions.createSession({
      title: "goal round run",
      model: "mock-model",
    });
    sessionId = session.sessionId;
    await warmAgent();
  });

  afterEach(() => {
    while (cleanups.length) {
      const dispose = cleanups.pop();
      if (dispose) dispose();
    }
    bus.clear();
    Adapter.unregister(alias);
  });

  void itReportsOnFailure(
    "stops on a scripted completion and disarms the goal after one durable round",
    async () => {
      const report = newReport();
      const goal = await goals.create(sessionId, {
        objective: "Complete the integration objective",
        maxGoalRounds: 4,
      });
      await bootMock([
        {
          toolCalls: [
            { id: "call-get", name: "get_goal", arguments: "{}" },
          ],
          finishReason: "tool-calls",
        },
        {
          toolCalls: [
            {
              id: "call-complete",
              name: "update_goal",
              arguments: JSON.stringify({
                goal_id: goal.id,
                revision: goal.revision,
                action: "complete",
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "Goal complete.", finishReason: "stop" },
      ]);

      const result = await runDriver();
      const history = await sessions.history(sessionId);
      const rounds = goalRoundSources(history);
      const finalGoal = await goals.get(sessionId);

      report.assertToBe(1, result.rounds, "driver executed one round");
      report.assertToBe("complete", result.goal?.phase, "driver result phase");
      report.assertToBe(1, rounds.length, "one durable goal-round message");
      report.assertToEqual(
        [{ goalId: goal.id, revision: goal.revision, round: 1 }],
        rounds,
        "durable goal-round source"
      );
      report.assertToBe("complete", finalGoal?.phase, "goal completed");
      report.assertToBe(1, finalGoal?.roundsStarted, "roundsStarted matches");
      report.assertToBe("disarmed", finalGoal?.activation, "completion disarms");
      report.assertToBe(
        1,
        history.filter((event) => event.type === "turn/start").length,
        "single agent turn executed"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { result, rounds, finalGoal },
      });
    }
  );

  void itReportsOnFailure(
    "runs exactly to the cap, blocks with round-limit, and never continues past it",
    async () => {
      const report = newReport();
      const cap = 2;
      const goal = await goals.create(sessionId, {
        objective: "Run exactly to the cap",
        maxGoalRounds: cap,
      });
      await bootMock([
        { text: "still working", finishReason: "stop" },
        { text: "still working", finishReason: "stop" },
        { text: "must never be consumed", finishReason: "stop" },
      ]);

      const result = await runDriver();
      const history = await sessions.history(sessionId);
      const rounds = goalRoundSources(history);
      const finalGoal = await goals.get(sessionId);

      report.assertToBe(cap, result.rounds, "driver executed exactly the cap");
      report.assertToBe(cap, rounds.length, "durable rounds match the cap");
      report.assertToEqual(
        [1, 2],
        rounds.map((source) => source.round),
        "durable rounds are ordered"
      );
      report.assertToBe(
        goal.id,
        rounds[0]?.goalId,
        "rounds reference the created goal"
      );
      report.assertToBe("blocked", finalGoal?.phase, "goal blocked at the cap");
      report.assertToBe(
        "round-limit",
        finalGoal?.blockedReason?.code,
        "round-limit block reason"
      );
      report.assertToBe("disarmed", finalGoal?.activation, "cap block disarms");
      report.assertToBe(cap, finalGoal?.roundsStarted, "roundsStarted matches cap");
      report.assertToBe(
        1,
        mock.pendingResponses,
        "the third llm response was never consumed"
      );

      const again = await runDriver();
      const afterAgain = await sessions.history(sessionId);
      report.assertToBe(0, again.rounds, "driver refuses a blocked goal");
      report.assertToBe(
        cap,
        goalRoundSources(afterAgain).length,
        "no durable rounds added after the cap"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { result, rounds, finalGoal, again },
      });
    }
  );

  void itReportsOnFailure(
    "executes zero rounds when the goal is not armed",
    async () => {
      const report = newReport();
      const goal = await goals.create(sessionId, {
        objective: "Paused before driving",
        maxGoalRounds: 3,
      });
      await goals.pause(sessionId, {
        id: goal.id,
        revision: goal.revision,
      });
      await bootMock([{ text: "should not run", finishReason: "stop" }]);

      const result = await runDriver();
      const history = await sessions.history(sessionId);
      const finalGoal = await goals.get(sessionId);

      report.assertToBe(0, result.rounds, "disarmed goal yields zero rounds");
      report.assertToBe(0, goalRoundSources(history).length, "no goal rounds logged");
      report.assertToBe(
        1,
        mock.pendingResponses,
        "no llm call for a disarmed goal"
      );
      report.assertToBe("paused", finalGoal?.phase, "goal stays paused");
      report.assertToBe("disarmed", finalGoal?.activation, "goal stays disarmed");

      await submitReport(reporter, report, {
        status: 200,
        data: { result, finalGoal },
      });
    }
  );
});
