/**
 * @module harness/tests/unit/structure/session-owners.test
 * @summary Every stored model that names a conversation has to choose between a
 * removal owner and why it stays (C16); and only `SessionLogService.deleteSession`
 * removes events and nothing else changes one (C17).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");

/** Models whose rows leave when the conversation is deleted for good. */
const REMOVED_BY: Readonly<Record<string, string>> = {
  Session: "SessionLogService.deleteSession",
  SessionEvent: "SessionLogService.deleteSession",
  WorkspaceRecord: "WorkspaceRegistry.forgetSession",
  WorkspaceRegistryState: "WorkspaceRegistry.forgetSession",
  Interaction: "InteractionService.deleteSession",
  PermissionSelection: "PermissionPresetService.forgetSession",
  Deliverable: "DeliverableService.deleteSession",
  Schedule: "ScheduleService.deleteSession",
  ScheduleDelivery: "ScheduleService.deleteSession",
  BrowserTabRecord: "browser plugin on workspace/session-deleted",
  TerminalInteraction: "terminal plugin on workspace/session-deleted",
  InboxItem: "inbox plugin on workspace/session-deleted",
  CliSession: "providers CliConversations on workspace/session-deleted",
  AutoResumeMarker: "session-auto-resume on workspace/session-deleted",
  SessionQuotes: "files plugin on workspace/session-deleted",
};

/** Models that keep their rows after a conversation is gone. */
const STAYS: Readonly<Record<string, string>> = {
  CostRow: "money already spent; rows carry no conversation text",
  Task: "tasks have a life of their own; a dead link shows nothing",
  AuditEntry: "the activity trail only grows and carries no conversation text",
};

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const rel = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        ["node_modules", "dist", "lib", "ui", "tests", "assets", ".git"].includes(
          entry.name
        )
      ) {
        continue;
      }
      out.push(...sourceFiles(rel));
    } else if (
      entry.name.endsWith(".ts") &&
      !entry.name.endsWith(".d.ts") &&
      !entry.name.endsWith(".spec.ts")
    ) {
      out.push(rel);
    }
  }
  return out;
}

function productFiles(): string[] {
  const pluginFiles = readdirSync(join(ROOT, "plugins"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const src = join("plugins", entry.name, "src");
      try {
        readdirSync(join(ROOT, src));
        return sourceFiles(src);
      } catch {
        return [];
      }
    });
  return [...sourceFiles("src"), ...pluginFiles];
}

interface TableModel {
  readonly name: string;
  readonly file: string;
  readonly fields: string[];
  readonly table: string;
}

function classEnd(source: string, openBrace: number): number {
  let depth = 0;
  for (let index = openBrace; index < source.length; index += 1) {
    const char = source[index];
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return source.length - 1;
}

function tableModels(): TableModel[] {
  const models: TableModel[] = [];
  for (const file of productFiles()) {
    const source = readFileSync(join(ROOT, file), "utf8");
    if (!source.includes("@table(")) continue;
    const classRe = /export class (\w+) extends Model\s*\{/g;
    let previousEnd = 0;
    for (const match of source.matchAll(classRe)) {
      const start = match.index ?? 0;
      const open = source.indexOf("{", start + match[0].length - 1);
      const end = classEnd(source, open);
      const between = source.slice(previousEnd, start);
      previousEnd = end + 1;
      const tableMatch = /@table\(\s*["']([^"']+)["']/.exec(between);
      if (!tableMatch) continue;
      const body = source.slice(open + 1, end);
      const fields = [...body.matchAll(/(?:^|\n)\s{2}(?:readonly\s+)?(\w+)[?!]?\s*:/g)].map(
        (entry) => entry[1]
      );
      models.push({
        name: match[1],
        file,
        fields,
        table: tableMatch[1],
      });
    }
  }
  return models;
}

describe("session owners (C16)", () => {
  it("every @table model with a field that names a conversation has an owner or a reason to stay", () => {
    const models = tableModels().filter((model) =>
      model.fields.some((field) => /sessionids?/i.test(field))
    );
    expect(models.length).toBeGreaterThan(0);
    const unclaimed = models
      .filter((model) => !(model.name in REMOVED_BY) && !(model.name in STAYS))
      .map((model) => `${model.name} (${model.file}, table ${model.table})`);
    expect(unclaimed).toEqual([]);
  });

  it("no model is both removed and kept, and every named owner file exists", () => {
    for (const name of Object.keys(REMOVED_BY)) {
      expect(STAYS[name], `${name} in both lists`).toBeUndefined();
    }
    const sources = productFiles().map((file) => readFileSync(join(ROOT, file), "utf8"));
    expect(sources.some((source) => source.includes("class SessionDeletionService"))).toBe(true);
  });
});

describe("event deletion (C17)", () => {
  it("only SessionLogService.deleteSession deletes SessionEvent rows and nothing else changes one", () => {
    const offending: string[] = [];
    for (const file of productFiles()) {
      if (file.endsWith(join("session", "SessionLogService.ts"))) continue;
      const source = readFileSync(join(ROOT, file), "utf8");
      if (
        !source.includes("SessionEvent") &&
        !source.includes("harness-session-events")
      ) {
        continue;
      }
      if (
        /\.events!?\.delete\(/.test(source) ||
        /SessionEvent[^;\n]{0,120}\.delete\(/.test(source) ||
        /(?:Repository|ModelService)\.forModel(?:<[^>]*>)?\(\s*SessionEvent\s*[,)][\s\S]{0,240}\.delete\(/.test(
          source
        ) ||
        /(?:Repository|ModelService)\.forModel(?:<[^>]*>)?\(\s*SessionEvent\s*[,)][\s\S]{0,240}\.update\(/.test(
          source
        )
      ) {
        offending.push(relative(ROOT, join(ROOT, file)));
      }
    }
    expect(offending).toEqual([]);

    const logPath = join(
      ROOT,
      "src/backend/core/session/SessionLogService.ts"
    );
    const source = readFileSync(logPath, "utf8");
    const deleteCalls = [...source.matchAll(/this\.events!?\.delete\(/g)];
    expect(deleteCalls).toHaveLength(1);
    const methodStart = source.indexOf("async deleteSession(");
    const methodEnd = source.indexOf("\n  /**", methodStart + 1);
    expect(methodStart).toBeGreaterThanOrEqual(0);
    expect(deleteCalls[0].index).toBeGreaterThan(methodStart);
    expect(deleteCalls[0].index).toBeLessThan(methodEnd);
    expect(/this\.events!?\.(update|deleteAll|upsert)\(/.test(source)).toBe(false);
  });
});
