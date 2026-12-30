import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import {
  SkillCatalogPublisher,
  SKILLS_CATALOG_UPDATE_EVENT,
  digestSkillCatalog,
} from "../../../src/backend/core/skills/SkillCatalogPublisher";
import { SkillFsProvider } from "../../../src/backend/core/skills/SkillFsProvider";
import { SkillRegistryService } from "../../../src/backend/core/skills/SkillRegistryService";
import type { SessionEvent } from "../../../src/shared/session/models";
import {
  removeDir,
  sleep,
  tempDir,
  waitFor,
} from "../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("integration: in-session skill catalog republish", () => {
  let base: string;
  let bus: EventBus;
  let sessions: SessionLogService;
  let skills: SkillRegistryService;
  let agents: AgentLoopService;
  let publisher: SkillCatalogPublisher;
  let adapterAlias: string;
  let disposeProvider: (() => void) | undefined;
  let disposePublisher: (() => void) | undefined;

  beforeEach(async () => {
    base = await tempDir("harness-skill-republish-");
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-skill-republish-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    skills = new SkillRegistryService();
    disposeProvider = skills.registerProvider(
      new SkillFsProvider({
        projectRoots: [join(base, "project")],
        customRoots: [],
        userRoots: [join(base, "user")],
        watch: false,
      })
    );
    agents = new AgentLoopService();
    publisher = new SkillCatalogPublisher();
  });

  afterEach(async () => {
    disposePublisher?.();
    disposePublisher = undefined;
    disposeProvider?.();
    disposeProvider = undefined;
    bus.clear();
    Adapter.unregister(adapterAlias);
    await removeDir(base);
  });

  it("publishes a durable replacement catalog once per real catalog change", async () => {
    const session = await sessions.createSession({ title: "republish" });
    agents.createAgent({ sessionId: session.sessionId });
    disposePublisher = publisher.initialize();

    await waitFor(
      async () => publisher.digestFor(session.sessionId),
      (digest) => typeof digest === "string" && digest.length === 64,
      4000,
      25
    );

    const body =
      "---\nname: republish-skill\ndescription: Added while the session is active\n---\n\nUse this skill mid-session.\n";
    await skills.save("republish-skill", body, "project");

    const events = await waitFor(
      () => sessions.history(session.sessionId),
      (history) =>
        history.some(
          (event) => event.type === SKILLS_CATALOG_UPDATE_EVENT
        ),
      5000,
      25
    );
    const update = events.find(
      (event) => event.type === SKILLS_CATALOG_UPDATE_EVENT
    ) as SessionEvent;
    const payload = update.payload as Record<string, any>;

    expect(payload.digest).toMatch(/^[a-f0-9]{64}$/);
    expect(payload.digest).toBe(digestSkillCatalog(payload.catalog));
    expect(payload.catalog.map((entry: any) => entry.name)).toContain(
      "republish-skill"
    );
    expect(payload.message).toBeDefined();
    expect(payload.message.role).toBe("user");
    expect(payload.message.content).toContain("<available_skills>");
    expect(payload.message.content).toContain("republish-skill");

    const messages = await sessions.deriveMessages(session.sessionId);
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: "user",
          content: expect.stringContaining("republish-skill"),
        }),
      ])
    );

    await skills.save("republish-skill", body, "project");
    await sleep(120);
    await publisher.refreshAll();
    const after = await sessions.history(session.sessionId);
    expect(
      after.filter((event) => event.type === SKILLS_CATALOG_UPDATE_EVENT)
    ).toHaveLength(1);
  });
});
