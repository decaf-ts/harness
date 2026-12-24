import { afterAll, beforeAll, describe } from "vitest";
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  exerciseResumeRestart,
  SilentSessionBus,
} from "./resume-scenario";

describe("session auto-resume restart integration (RAM)", () => {
  let alias: string;
  let adapter: RamAdapter;
  let sessions: SessionLogService;

  beforeAll(async () => {
    alias = `session-auto-resume-restart-${randomUUID()}`;
    adapter = new RamAdapter({ user: "harness" }, alias);
    await adapter.initialize();
    Adapter.setCurrent(alias);
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    (sessions as unknown as { bus: SilentSessionBus }).bus =
      new SilentSessionBus();
  });

  afterAll(() => {
    Adapter.unregister(alias);
  });

  it("resumes a crashed session exactly once and a third restart resumes nothing", async () => {
    await exerciseResumeRestart(sessions);
  });
});
