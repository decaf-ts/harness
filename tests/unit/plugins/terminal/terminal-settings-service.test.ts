import "reflect-metadata";
import { ModelService } from "@decaf-ts/core";
import { TerminalSettings } from "../../../../plugins/terminal/src/shared/models/TerminalSettings";
import { TerminalError } from "../../../../plugins/terminal/src/shared/errors";
import { TerminalSettingsService } from "../../../../plugins/terminal/src/backend/services/TerminalSettingsService";
import { TerminalInteractionService } from "../../../../plugins/terminal/src/backend/services/TerminalInteractionService";
import { TerminalApprovalService } from "../../../../plugins/terminal/src/backend/services/TerminalApprovalService";
import { TerminalLiveService } from "../../../../plugins/terminal/src/backend/services/TerminalLiveService";
import type {
  TerminalSettingsData,
  TerminalStreamEvent,
} from "../../../../plugins/terminal/src/shared/live";
import type { TerminalStreamSink } from "../../../../plugins/terminal/src/backend/services/TerminalLiveService";
import {
  bootTerminalUnit,
  openSession,
  resetTerminalServices,
  type TerminalUnitContext,
} from "./support";
import { describe, it, expect, beforeEach, afterEach, beforeAll } from "vitest";

class FakeSink implements TerminalStreamSink {
  readonly events: TerminalStreamEvent[] = [];
  send(event: TerminalStreamEvent): boolean {
    this.events.push(event);
    return true;
  }
  onDrain(): () => void {
    return () => undefined;
  }
  onClose(): void {
    // Not closed by these tests.
  }
}

describe("terminal settings service", () => {
  let context: TerminalUnitContext;
  let settings: TerminalSettingsService;
  let interactions: TerminalInteractionService;
  let approvals: TerminalApprovalService;
  let live: TerminalLiveService;

  beforeAll(async () => {
    context = await bootTerminalUnit("terminal-settings-unit");
  });

  beforeEach(() => {
    resetTerminalServices();
    interactions = new TerminalInteractionService();
    approvals = new TerminalApprovalService();
    settings = new TerminalSettingsService();
    live = new TerminalLiveService();
  });

  afterEach(async () => {
    await live.dispose().catch(() => undefined);
    resetTerminalServices();
  });

  it("C14 terminal settings are kept and applied", async () => {
    const initial = await settings.get();
    expect(initial).toEqual({
      id: "terminal",
      enabled: true,
      questionsEnabled: true,
      questionTimeoutMs: 300_000,
      approvalEnabled: true,
      approvalTimeoutMs: 300_000,
      surfaceEnabled: true,
      agentTools: false,
      shell: "",
      shellArgs: "",
      fontFamily: "",
      fontSize: 12,
    });

    const sink = new FakeSink();
    live.connect("settings-client", sink);
    const listeners: TerminalSettingsData[] = [];
    const dispose = settings.onChange((next) => listeners.push(next));

    const patch = {
      questionsEnabled: false,
      questionTimeoutMs: 1234,
      approvalEnabled: false,
      approvalTimeoutMs: 4321,
      surfaceEnabled: false,
      agentTools: true,
      shell: "/bin/sh",
      shellArgs: "-l --flag",
      fontFamily: "Fira Code",
      fontSize: 18,
    };
    const saved = await settings.update(patch);
    expect(saved).toEqual({ id: "terminal", enabled: true, ...patch });
    expect(await settings.get()).toEqual(saved);

    expect(listeners).toEqual([saved]);
    dispose();
    const settingsEvents = sink.events.filter(
      (event) => event.type === "settings"
    );
    expect(settingsEvents[settingsEvents.length - 1]).toEqual({
      type: "settings",
      settings: saved,
    });

    expect(approvals.enabled).toBe(false);
    const session = await openSession(context.sessions, "settings question");
    const interaction = await interactions.create({
      sessionId: session.sessionId,
      kind: "question",
      payload: { questions: [{ question: "Timed?" }] },
    });
    expect(interaction.expiresAt).toBeDefined();
    expect((interaction.expiresAt as number) - interaction.createdAt).toBe(1234);

    for (const fontSize of [9, 21, 0, 12.5, "12"]) {
      await expect(settings.update({ fontSize } as any)).rejects.toMatchObject({
        code: 400,
      });
    }
    await expect(
      settings.update({ unknownField: true } as any)
    ).rejects.toBeInstanceOf(TerminalError);
    await expect(
      settings.update({ questionTimeoutMs: -1 })
    ).rejects.toMatchObject({ code: 400 });
  });

  it("saving the settings keeps the plugin switch", async () => {
    await settings.update({ enabled: false });
    expect((await settings.update({ fontSize: 13 })).enabled).toBe(false);
    expect((await settings.get()).enabled).toBe(false);
  });

  it("reads the font `default` as empty when it writes and when it reads the row", async () => {
    expect((await settings.update({ fontFamily: "default" })).fontFamily).toBe("");
    const repo = ModelService.forModel<TerminalSettings, ModelService<TerminalSettings>>(TerminalSettings);
    expect((await repo.read("terminal")).fontFamily).toBe("");

    await repo.update(new TerminalSettings({ ...(await repo.read("terminal")), fontFamily: "default" }));
    expect((await settings.get()).fontFamily).toBe("");
    await settings.update({ fontSize: 13 });
    expect((await repo.read("terminal")).fontFamily).toBe("");

    // No other word changes meaning.
    expect((await settings.update({ fontFamily: "Default Mono" })).fontFamily).toBe("Default Mono");
    await settings.update({ fontFamily: "" });
  });
});
