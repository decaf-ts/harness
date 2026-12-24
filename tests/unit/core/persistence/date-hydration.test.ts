import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Repository, type Repo } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { rehydrateModelDates } from "../../../../src/backend/core/persistence/dateHydration";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import { Session } from "../../../../src/shared/session/models";
import {
  HARNESS_SETTINGS_ID,
  Settings,
} from "../../../../src/backend/server/models/Settings";
import { SkillRecord } from "../../../../src/backend/server/models/SkillRecord";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../tools/support";
import { describe, afterEach } from "vitest";

const ISO = "2026-03-04T05:06:07.008Z";
const UPDATED_ISO = "2026-03-05T06:07:08.009Z";

describe("persistence date hydration", () => {
  const reporter = installReporter("unit-persistence-date-hydration");
  const aliases: string[] = [];
  const roots: string[] = [];

  afterEach(async () => {
    while (aliases.length) {
      try {
        Adapter.unregister(aliases.pop()!);
      } catch {
        // already released
      }
    }
    while (roots.length) {
      await removeDir(roots.pop()!);
    }
  });

  void itReportsOnFailure(
    "rehydrates Session, Settings, and SkillRecord date columns from design types",
    async () => {
      const report = newReport();

      const sessionRaw: Record<string, any> = {
        sessionId: "session-1",
        title: "Session",
        createdAt: ISO,
        updatedAt: ISO,
        model: "mock-model",
        status: "active",
      };
      const session = rehydrateModelDates(Session, sessionRaw);
      report.assertToBe(
        true,
        session.createdAt instanceof Date,
        "Session createdAt hydrated"
      );
      report.assertToBe(
        true,
        session.updatedAt instanceof Date,
        "Session updatedAt hydrated"
      );
      report.assertToBe(
        Date.parse(ISO),
        session.createdAt.getTime(),
        "Session createdAt value preserved"
      );
      report.assertToBe(
        Date.parse(ISO),
        session.updatedAt.getTime(),
        "Session updatedAt value preserved"
      );
      report.assertToBe(
        "string",
        typeof sessionRaw.createdAt,
        "source record is not mutated"
      );

      const settings = rehydrateModelDates(Settings, {
        id: HARNESS_SETTINGS_ID,
        values: { guard: "ask" },
        updatedAt: ISO,
      });
      report.assertToBe(
        true,
        settings.updatedAt instanceof Date,
        "Settings updatedAt hydrated"
      );
      report.assertToBe(
        Date.parse(ISO),
        settings.updatedAt.getTime(),
        "Settings updatedAt value preserved"
      );

      const skill = rehydrateModelDates(SkillRecord, {
        name: "release-notes",
        description: "Drafts release notes",
        source: "project",
        path: "/skills/release-notes/SKILL.md",
        updatedAt: ISO,
      });
      report.assertToBe(
        true,
        skill.updatedAt instanceof Date,
        "SkillRecord updatedAt hydrated"
      );
      report.assertToBe(
        Date.parse(ISO),
        skill.updatedAt.getTime(),
        "SkillRecord updatedAt value preserved"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          session: {
            createdAt: session.createdAt.toISOString(),
            updatedAt: session.updatedAt.toISOString(),
          },
          settings: { updatedAt: settings.updatedAt.toISOString() },
          skill: { updatedAt: skill.updatedAt.toISOString() },
        },
      });
    }
  );

  void itReportsOnFailure(
    "reloads and updates persisted Settings and SkillRecord rows through a fresh HarnessFilesystemAdapter",
    async () => {
      const report = newReport();
      const root = await tempDir("harness-date-hydration-");
      roots.push(root);

      const alias = `harness-date-hydration-${randomUUID()}`;
      aliases.push(alias);
      const firstAdapter = new HarnessFilesystemAdapter(
        { user: "harness", rootDir: root, watch: false },
        alias
      );
      await firstAdapter.initialize();

      const firstSettingsRepo = Repository.forModel<Settings, Repo<Settings>>(
        Settings,
        alias
      );
      const firstSkillRepo = Repository.forModel<
        SkillRecord,
        Repo<SkillRecord>
      >(SkillRecord, alias);

      await firstSettingsRepo.create(
        new Settings({
          id: HARNESS_SETTINGS_ID,
          values: { guard: "ask" },
          updatedAt: new Date(ISO),
        })
      );
      await firstSkillRepo.create(
        new SkillRecord({
          name: "release-notes",
          description: "Drafts release notes",
          source: "project",
          path: "/skills/release-notes/SKILL.md",
          updatedAt: new Date(ISO),
        })
      );

      Adapter.unregister(alias);
      const cache = (
        Repository as unknown as { _cache?: Record<string, unknown> }
      )._cache;
      if (cache) {
        for (const key of Object.keys(cache)) delete cache[key];
      }

      const reloadedAdapter = new HarnessFilesystemAdapter(
        { user: "harness", rootDir: root, watch: false },
        alias
      );
      await reloadedAdapter.initialize();

      const reloadedSettingsRepo = Repository.forModel<
        Settings,
        Repo<Settings>
      >(Settings, alias);
      const reloadedSkillRepo = Repository.forModel<
        SkillRecord,
        Repo<SkillRecord>
      >(SkillRecord, alias);

      const persistedSettings = await reloadedSettingsRepo.read(
        HARNESS_SETTINGS_ID
      );
      report.assertToBe(
        true,
        persistedSettings.updatedAt instanceof Date,
        "reloaded Settings updatedAt is a Date"
      );
      report.assertToBe(
        Date.parse(ISO),
        persistedSettings.updatedAt.getTime(),
        "reloaded Settings updatedAt value"
      );
      report.assertToBe(
        "ask",
        persistedSettings.values.guard,
        "reloaded Settings values preserved"
      );

      const persistedSkill = await reloadedSkillRepo.read("release-notes");
      report.assertToBe(
        true,
        persistedSkill.updatedAt instanceof Date,
        "reloaded SkillRecord updatedAt is a Date"
      );
      report.assertToBe(
        Date.parse(ISO),
        persistedSkill.updatedAt.getTime(),
        "reloaded SkillRecord updatedAt value"
      );
      report.assertToBe(
        "project",
        persistedSkill.source,
        "reloaded SkillRecord source preserved"
      );

      const updatedSettings = await reloadedSettingsRepo.update(
        new Settings({
          ...persistedSettings,
          values: { guard: "auto" },
          updatedAt: new Date(UPDATED_ISO),
        })
      );
      report.assertToBe(
        true,
        updatedSettings.updatedAt instanceof Date,
        "updated Settings updatedAt is a Date"
      );
      report.assertToBe(
        Date.parse(UPDATED_ISO),
        updatedSettings.updatedAt.getTime(),
        "updated Settings updatedAt value"
      );
      report.assertToBe(
        "auto",
        updatedSettings.values.guard,
        "updated Settings value persisted"
      );

      const updatedSkill = await reloadedSkillRepo.update(
        new SkillRecord({
          ...persistedSkill,
          description: "Refreshed release notes",
          updatedAt: new Date(UPDATED_ISO),
        })
      );
      report.assertToBe(
        true,
        updatedSkill.updatedAt instanceof Date,
        "updated SkillRecord updatedAt is a Date"
      );
      report.assertToBe(
        Date.parse(UPDATED_ISO),
        updatedSkill.updatedAt.getTime(),
        "updated SkillRecord updatedAt value"
      );
      report.assertToBe(
        "Refreshed release notes",
        updatedSkill.description,
        "updated SkillRecord description persisted"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          settings: {
            updatedAt: updatedSettings.updatedAt.toISOString(),
            guard: updatedSettings.values.guard,
          },
          skill: {
            updatedAt: updatedSkill.updatedAt.toISOString(),
            description: updatedSkill.description,
          },
        },
      });
    }
  );
});
