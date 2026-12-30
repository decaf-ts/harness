import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { PlanModeService } from "../../../../src/backend/core/plan/PlanModeService";
import { foldPlanState } from "../../../../src/backend/core/plan/state";
import {
  DEFAULT_PLAN_MODE_SECTION,
  PLAN_MODE_EVENT,
  PLAN_POLICY_SECTION,
  PLAN_STATUS_SECTION,
} from "../../../../src/backend/core/plan/types";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

describe("PlanModeService (durable log + prompt sections)", () => {
  const reporter = installReporter("unit-plan-mode");
  const cleanups: Array<() => void> = [];

  let bus: EventBus;
  let sessions: SessionLogService;
  let prompts: SystemPromptService;
  let planMode: PlanModeService;
  let alias: string;
  let sessionId: string;

  const track = <T extends () => void>(dispose: T): T => {
    cleanups.push(dispose);
    return dispose;
  };

  const bootServices = (): void => {
    planMode.initialize({ sessions, prompts, bus });
  };

  const policyText = (assembly: {
    sections: Array<{ name: string; text: string }>;
  }): string | undefined =>
    assembly.sections.find((section) => section.name === PLAN_POLICY_SECTION)
      ?.text;

  const statusText = (assembly: {
    sections: Array<{ name: string; text: string }>;
  }): string | undefined =>
    assembly.sections.find((section) => section.name === PLAN_STATUS_SECTION)
      ?.text;

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    alias = `harness-plan-unit-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias });
    prompts = new SystemPromptService();
    planMode = new PlanModeService();
    track(planMode.initialize({ sessions, prompts, bus }));
    const session = await sessions.createSession({ title: "plan unit" });
    sessionId = session.sessionId;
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
    "logs one plan/mode event on enter and folds the durable state",
    async () => {
      const entered = await planMode.enter(sessionId);
      const history = await sessions.history(sessionId);
      const modeEvents = history.filter(
        (event) => event.type === PLAN_MODE_EVENT
      );
      const folded = foldPlanState(history);
      const read = await planMode.get(sessionId);

      const duplicate = await planMode.enter(sessionId);
      const afterDuplicate = (await sessions.history(sessionId)).filter(
        (event) => event.type === PLAN_MODE_EVENT
      );

      const report = newReport();
      report.assertToBe("entered", entered, "enter transition");
      report.assertToBe(1, modeEvents.length, "one plan/mode event on enter");
      report.assertToEqual(
        { active: true },
        modeEvents[0].payload,
        "plan/mode event payload"
      );
      report.assertToEqual(
        { active: true, entered: true },
        folded,
        "folded history state"
      );
      report.assertToEqual(
        { active: true, entered: true },
        read,
        "get reads committed state"
      );
      report.assertToBe("noop", duplicate, "second enter is a no-op");
      report.assertToBe(
        1,
        afterDuplicate.length,
        "no-op enter appends nothing"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { entered, folded, read },
      });
    }
  );

  void itReportsOnFailure(
    "renders plan:policy and plan:status text as the mode changes",
    async () => {
      const before = await prompts.assemble({ sessionId });

      await planMode.enter(sessionId);
      const active = await prompts.assemble({ sessionId });

      await planMode.exit(sessionId);
      const inactive = await prompts.assemble({ sessionId });
      const stateAfterExit = await planMode.get(sessionId);

      const expectedPolicy = `The following instructions apply only while plan mode is active.\n\n${DEFAULT_PLAN_MODE_SECTION}`;
      const report = newReport();
      report.assertToBe("", policyText(before), "policy empty before entry");
      report.assertToBe("", statusText(before), "status empty before entry");
      report.assertToBe(expectedPolicy, policyText(active), "policy when active");
      report.assertToBe(
        "Plan mode is active. Follow the plan-mode instructions.",
        statusText(active),
        "status when active"
      );
      report.assertToBe("", policyText(inactive), "policy empty after exit");
      report.assertToBe(
        "Plan mode is inactive. The plan-mode instructions no longer apply.",
        statusText(inactive),
        "status after direct exit"
      );
      report.assertToEqual(
        { active: false, entered: true },
        stateAfterExit,
        "entered latches across exit"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          activePolicy: policyText(active),
          inactiveStatus: statusText(inactive),
        },
      });
    }
  );

  void itReportsOnFailure(
    "recovers plan state from the durable log and rewrites a cold pre-step assembly",
    async () => {
      await planMode.enter(sessionId);

      planMode.dispose();
      bootServices();
      const recovered = await planMode.get(sessionId);

      planMode.dispose();
      bootServices();

      const baseAssembly = {
        sections: [
          {
            name: "harness:identity",
            text: "You are an AI agent powered by the decaf-ts harness.",
            interpolate: false,
          },
        ],
        contexts: [],
        variables: {},
        tools: [],
        system: "You are an AI agent powered by the decaf-ts harness.",
      };
      const rewritten = await bus.dispatch<any>("agent/pre-step", {
        sessionId,
        assembly: baseAssembly,
      });
      const names = rewritten.assembly.sections.map(
        (section: { name: string }) => section.name
      );
      const expectedPolicy = `The following instructions apply only while plan mode is active.\n\n${DEFAULT_PLAN_MODE_SECTION}`;

      const report = newReport();
      report.assertToEqual(
        { active: true, entered: true },
        recovered,
        "cold get recovers durable state"
      );
      report.assertToBe(
        1,
        names.filter((name: string) => name === PLAN_POLICY_SECTION).length,
        "pre-step adds one policy section"
      );
      report.assertToBe(
        1,
        names.filter((name: string) => name === PLAN_STATUS_SECTION).length,
        "pre-step adds one status section"
      );
      report.assertToBe(
        expectedPolicy,
        policyText(rewritten.assembly),
        "pre-step policy text"
      );
      report.assertToContain(
        rewritten.assembly.system,
        expectedPolicy,
        "pre-step system includes policy"
      );
      report.assertToContain(
        rewritten.assembly.system,
        "You are an AI agent powered by the decaf-ts harness.",
        "pre-step preserves identity"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { recovered, names, system: rewritten.assembly.system },
      });
    }
  );
});
