import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import { createDefaultPolicy } from "@decaf-ts/integrations/control";
import { UnknownCommandError } from "../../../../src/backend/plugins/commands/errors.js";
import {
  captureRejection,
  createCommandHarness,
  createControl,
  createHostSettings,
  stubHostServices,
} from "./support.js";

const CURATED_IDS = [
  "control.command.costs",
  "control.command.generic",
  "control.command.new",
  "control.command.pending",
  "control.command.setting",
];

function commandIds(harness: ReturnType<typeof createCommandHarness>): string[] {
  return harness.contributions
    .contributionsOfKind("command")
    .map((entry) => entry.id)
    .sort();
}

function handlerIds(harness: ReturnType<typeof createCommandHarness>): string[] {
  return harness.commands.ids("control").sort();
}

describe("control slash commands", () => {
  it("registers /control, /costs, /pending, /new and /setting through contributions and CommandRegistry when allowed", async () => {
    const host = stubHostServices(createHostSettings().values);
    const controlHarness = createControl();
    const commands = createCommandHarness(controlHarness.control);
    try {
      expect(commandIds(commands)).toEqual(CURATED_IDS);
      expect(handlerIds(commands)).toEqual(CURATED_IDS);
      for (const id of CURATED_IDS) {
        expect(commands.commands.has(id, "control")).toBe(true);
      }
      const byId = Object.fromEntries(
        commands.contributions
          .contributionsOfKind("command")
          .map((entry) => [entry.id, entry])
      );
      expect(byId["control.command.costs"].pluginId).toBe("control");
      expect(byId["control.command.costs"].data).toMatchObject({
        name: "costs",
        title: "Costs",
      });
      expect(byId["control.command.pending"].data.name).toBe("pending");
      expect(byId["control.command.new"].data.name).toBe("new");
      expect(byId["control.command.setting"].data.name).toBe("setting");
      expect(byId["control.command.generic"].data.name).toBe("control");

      const listed = await commands.dispatcher.list();
      expect(
        listed
          .filter((entry) => entry.pluginId === "control")
          .map((entry) => entry.name)
          .sort()
      ).toEqual(["control", "costs", "new", "pending", "setting"]);
    } finally {
      commands.dispose();
      controlHarness.dispose();
      host.restore();
    }
  });

  it("reconciles the policy-filtered command catalogue, removing and restoring /costs", async () => {
    const host = stubHostServices(createHostSettings().values);
    const controlHarness = createControl();
    const commands = createCommandHarness(controlHarness.control);
    try {
      controlHarness.control.replacePolicy(
        createDefaultPolicy({
          policyRev: "pv_command_deny_costs",
          commandDeny: ["usage.cost.summary"],
        })
      );
      expect(commandIds(commands)).not.toContain("control.command.costs");
      expect(commands.commands.has("control.command.costs", "control")).toBe(
        false
      );
      expect(commandIds(commands)).toEqual([
        "control.command.generic",
        "control.command.new",
        "control.command.pending",
        "control.command.setting",
      ]);

      controlHarness.control.replacePolicy(
        createDefaultPolicy({
          policyRev: "pv_command_deny_all",
          commandAllow: [],
        })
      );
      expect(commandIds(commands)).toEqual([]);
      expect(handlerIds(commands)).toEqual([]);

      controlHarness.control.replacePolicy(
        createDefaultPolicy({ policyRev: "pv_command_restore" })
      );
      expect(commandIds(commands)).toEqual(CURATED_IDS);
      expect(handlerIds(commands)).toEqual(CURATED_IDS);
    } finally {
      commands.dispose();
      controlHarness.dispose();
      host.restore();
    }
  });

  it("returns a typed POLICY_DENIED error and never executes a denied op through /control", async () => {
    const cost = {
      groups: vi.fn(async () => []),
      saved: vi.fn(async () => []),
    };
    const host = stubHostServices({
      "harness-cost": cost,
      "harness-projects": { list: vi.fn(async () => []) },
    });
    const controlHarness = createControl();
    const commands = createCommandHarness(controlHarness.control);
    try {
      controlHarness.control.replacePolicy(
        createDefaultPolicy({
          policyRev: "pv_command_deny_costs",
          commandDeny: ["usage.cost.summary"],
        })
      );

      const generic = commands.commands.handlerFor(
        "control.command.generic",
        "control"
      );
      expect(typeof generic).toBe("function");
      const direct = await generic!({
        args: "usage usage.cost.summary {}",
        commandId: "cmd-direct",
        sessionId: "session-1",
      });
      expect(direct).toMatchObject({ kind: "error" });
      expect((direct as { text: string }).text).toMatch(/^POLICY_DENIED:/);
      expect(cost.groups).not.toHaveBeenCalled();

      const execution = await commands.dispatcher.executeLine(
        "session-1",
        "/control usage usage.cost.summary {}"
      );
      expect(execution.result.kind).toBe("error");
      expect((execution.result as { text: string }).text).toContain(
        "POLICY_DENIED"
      );
      expect(cost.groups).not.toHaveBeenCalled();

      const deniedCurated = await captureRejection(() =>
        commands.dispatcher.executeLine("session-1", "/costs ALP")
      );
      expect(deniedCurated).toBeInstanceOf(UnknownCommandError);
      expect(deniedCurated.code).toBe(404);
      expect(cost.groups).not.toHaveBeenCalled();
      expect(commands.events.map((event) => event.type)).toEqual([
        "command/run",
        "command/done",
      ]);
    } finally {
      commands.dispose();
      controlHarness.dispose();
      host.restore();
    }
  });

  it("emits command/run and command/done events through the existing dispatcher, including error results", async () => {
    const settings = createHostSettings();
    const host = stubHostServices(settings.values);
    const controlHarness = createControl();
    const commands = createCommandHarness(controlHarness.control);
    try {
      const ok = await commands.dispatcher.executeLine(
        "session-1",
        "/setting general.workDetail detailed"
      );
      expect(ok.result.kind).toBe("success");
      expect(commands.events).toHaveLength(2);
      const [runEvent, doneEvent] = commands.events;
      expect(runEvent.type).toBe("command/run");
      expect(runEvent.sessionId).toBe("session-1");
      expect(runEvent.payload.name).toBe("setting");
      expect(runEvent.payload.commandId).toBeDefined();
      expect(doneEvent.type).toBe("command/done");
      expect(doneEvent.payload.commandId).toBe(runEvent.payload.commandId);
      expect(doneEvent.payload.result.kind).toBe("success");
      expect(settings.general.service.save).toHaveBeenCalledWith({
        workDetail: "detailed",
      });

      commands.events.length = 0;
      const failed = await commands.dispatcher.executeLine(
        "session-1",
        "/setting general.workDetail nonsense"
      );
      expect(failed.result.kind).toBe("error");
      expect((failed.result as { text: string }).text).toContain("VALIDATION");
      expect(commands.events.map((event) => event.type)).toEqual([
        "command/run",
        "command/done",
      ]);
      expect(commands.events[1].payload.commandId).toBe(
        commands.events[0].payload.commandId
      );
      expect(commands.events[1].payload.result).toMatchObject({
        kind: "error",
      });
    } finally {
      commands.dispose();
      controlHarness.dispose();
      host.restore();
    }
  });
});
