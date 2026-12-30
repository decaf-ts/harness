/**
 * @module harness-chat/ui/services/turn-trigger.controller.spec
 * @summary Presentation state and labels of the turn-trigger notices.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentChatMessageView } from "@decaf-ts/harness-chat/shared";
import {
  DcfHarnessChatTurnTriggerController,
  triggerBodyId,
  triggerIcon,
  triggerTitleKey,
} from "./turn-trigger.controller";

function message(over: Partial<AgentChatMessageView> = {}): AgentChatMessageView {
  return { id: "m1", role: "user", content: "text", ...over } as AgentChatMessageView;
}

describe("DcfHarnessChatTurnTriggerController", () => {
  it("maps producer kinds to notice titles and icons", () => {
    expect(triggerTitleKey("goal")).toBe("message.trigger.goal");
    expect(triggerTitleKey("schedule")).toBe("message.trigger.schedule");
    expect(triggerTitleKey("other")).toBe("message.trigger.request");
    expect(triggerIcon("goal")).toBe("target");
    expect(triggerIcon("schedule")).toBe("clock");
    expect(triggerIcon("other")).toBe("info");
    expect(triggerBodyId(message({ id: "goal round:1" }))).toBe("turn-trigger-goal-round-1");
  });

  it("toggles each notice independently", () => {
    const controller = new DcfHarnessChatTurnTriggerController();
    expect(controller.isOpen("a")).toBe(false);
    controller.toggle("a");
    expect(controller.isOpen("a")).toBe(true);
    expect(controller.isOpen("b")).toBe(false);
    controller.toggle("b");
    controller.toggle("a");
    expect(controller.isOpen("a")).toBe(false);
    expect(controller.isOpen("b")).toBe(true);
    expect(controller.titleKey("goal")).toBe("message.trigger.goal");
    expect(controller.icon("schedule")).toBe("clock");
    expect(controller.bodyId(message({ id: "m1" }))).toBe("turn-trigger-m1");
  });

  it("counts only human user rows as retry openers", () => {
    const controller = new DcfHarnessChatTurnTriggerController();
    const human = message({ id: "u1" });
    const trigger = message({ id: "t1", trigger: { kind: "goal" } });
    const assistant = message({ id: "a1", role: "assistant" });
    expect(controller.humanUsers([human, trigger, assistant]).map((entry) => entry.id)).toEqual(["u1"]);
    expect(controller.canRetry([human, trigger], message({ inputId: "u1" }))).toBe(true);
    expect(controller.canRetry([human, trigger], message({ inputId: "t1" }))).toBe(false);
    expect(controller.canRetry([human, trigger], message({}))).toBe(false);
  });

  it("names the report of the team", () => {
    expect(triggerTitleKey("task")).toBe("message.trigger.task");
    expect(triggerIcon("task")).toBe("sitemap");
    const controller = new DcfHarnessChatTurnTriggerController();
    expect(controller.titleKey("task")).toBe("message.trigger.task");
    expect(controller.icon("task")).toBe("sitemap");
    for (const [language, expected] of [
      ["en", "Report of the team"],
      ["pt", "Relatório da equipe"],
    ] as const) {
      const dictionary = JSON.parse(
        readFileSync(
          resolve(process.cwd(), `src/assets/i18n/${language}.json`),
          "utf8"
        )
      ) as { message: { trigger: Record<string, string> } };
      expect(dictionary.message.trigger["task"]).toBe(expected);
    }
  });

  it("names the answer of an agent", () => {
    expect(triggerTitleKey("consult")).toBe("message.trigger.consult");
    expect(triggerIcon("consult")).toBe("sitemap");
    const controller = new DcfHarnessChatTurnTriggerController();
    expect(controller.titleKey("consult")).toBe("message.trigger.consult");
    expect(controller.icon("consult")).toBe("sitemap");
    for (const [language, expected] of [
      ["en", "Answer of an agent"],
      ["pt", "Resposta de um agente"],
    ] as const) {
      const dictionary = JSON.parse(
        readFileSync(
          resolve(process.cwd(), `src/assets/i18n/${language}.json`),
          "utf8"
        )
      ) as { message: { trigger: Record<string, string> } };
      expect(dictionary.message.trigger["consult"]).toBe(expected);
    }
  });
});
