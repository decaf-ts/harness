import { afterAll, beforeAll, describe } from "vitest";
import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  exerciseResumeRestart,
  SilentSessionBus,
} from "./resume-scenario";

describe("session auto-resume restart integration (filesystem)", () => {
  let alias: string;
  let root: string;
  let sessions: SessionLogService;

  beforeAll(async () => {
    alias = `session-auto-resume-restart-fs-${randomUUID()}`;
    root = mkdtempSync(join(tmpdir(), "harness-auto-resume-fs-"));
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "fs", root, alias });
    Adapter.setCurrent(alias);
    (sessions as unknown as { bus: SilentSessionBus }).bus =
      new SilentSessionBus();
  });

  afterAll(() => {
    Adapter.unregister(alias);
    rmSync(root, { recursive: true, force: true });
  });

  it("resumes a crashed session exactly once against durable filesystem storage", async () => {
    await exerciseResumeRestart(sessions);
  });
});
