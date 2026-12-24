import "reflect-metadata";
import { BoardSourceError } from "../../../../src/backend/core/task/errors";
import type { BoardSourceProvider } from "../../../../src/backend/core/board/types";
import type { ExternalTaskInput } from "../../../../src/backend/core/task/types";
import { bootTaskUnit, type TaskUnit } from "../task/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

function fakeProvider(
  id: "jira" | "github",
  items: ExternalTaskInput[]
): BoardSourceProvider {
  return {
    id,
    title: id === "jira" ? "Jira" : "GitHub",
    provider: id,
    source: id,
    async intake(): Promise<ExternalTaskInput[]> {
      return items.map((item) => ({ ...item }));
    },
  };
}

describe("board source registry and board service over a RAM adapter (integration)", () => {
  let unit: TaskUnit;

  beforeEach(async () => {
    unit = await bootTaskUnit("harness-board-service");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("registers, lists, and disposes providers, restoring a replaced provider", async () => {
    const { sources } = unit;
    const alpha = fakeProvider("jira", []);
    const beta = fakeProvider("github", []);

    const disposeAlpha = sources.register(alpha);
    const disposeBeta = sources.register(beta);

    expect(sources.list().map((source) => source.id)).toEqual([
      "github",
      "jira",
    ]);
    expect(sources.get("jira")).toMatchObject({ id: "jira", source: "jira" });

    const replacement = { ...fakeProvider("jira", []), title: "Jira replacement" };
    const disposeReplacement = sources.register(replacement);
    expect(sources.get("jira")?.title).toBe("Jira replacement");
    disposeReplacement();
    expect(sources.get("jira")?.title).toBe("Jira");

    disposeAlpha();
    expect(sources.get("jira")).toBeUndefined();
    expect(sources.list().map((source) => source.id)).toEqual(["github"]);
    disposeAlpha();
    disposeBeta();
    expect(sources.list()).toEqual([]);
  });

  it("rejects malformed providers and unknown sources", async () => {
    const { sources, board } = unit;

    expect(() => sources.register({} as never)).toThrow(BoardSourceError);
    expect(() =>
      sources.register({ id: "  ", intake: async () => [] } as never)
    ).toThrow(BoardSourceError);
    expect(() => sources.register({ id: "no-intake" } as never)).toThrow(
      BoardSourceError
    );

    const registryError = await rejection(sources.intake("ghost"));
    expect(registryError).toBeInstanceOf(BoardSourceError);

    const boardError = await rejection(board.intake("ghost"));
    expect(boardError).toBeInstanceOf(BoardSourceError);
  });

  it("upserts intake by (source, externalId) instead of duplicating rows", async () => {
    const { tasks, sources, board } = unit;
    const items: ExternalTaskInput[] = [
      {
        externalId: "J-1",
        title: "Original title",
        description: "first",
        status: "in_progress",
        priority: "high",
        externalUrl: "https://jira.example/J-1",
      },
      { externalId: "   ", title: "ignored row" },
    ];
    const dispose = sources.register(fakeProvider("jira", items));

    const first = await board.intake("jira");
    expect(first.imported).toHaveLength(1);
    expect(first.skipped).toBe(1);

    const imported = first.imported[0];
    expect(imported).toMatchObject({
      source: "jira",
      externalId: "J-1",
      title: "Original title",
      status: "in_progress",
      priority: "high",
    });

    await tasks.transition(imported.id, "in_review");

    items[0] = {
      ...items[0],
      title: "Updated title",
      description: "second",
    };

    const second = await board.intake("jira");
    expect(second.imported).toHaveLength(1);
    expect(second.imported[0].id).toBe(imported.id);
    expect(second.imported[0].title).toBe("Updated title");
    expect(second.imported[0].description).toBe("second");
    expect(second.imported[0].status).toBe("in_review");

    const rows = await tasks.list({ source: "jira" });
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(imported.id);

    dispose();
  });

  it("lists local plus enabled sources and removes only a disabled source's intake", async () => {
    const { tasks, sources, board } = unit;
    const disposeJira = sources.register(
      fakeProvider("jira", [{ externalId: "J-9", title: "Jira task" }])
    );
    const disposeGithub = sources.register(
      fakeProvider("github", [{ externalId: "7", title: "GitHub issue" }])
    );

    await board.intake("jira");
    await board.intake("github");

    const before = await board.view();
    expect(before.sources.map((source) => source.id).sort()).toEqual([
      "github",
      "jira",
      "local",
    ]);

    disposeJira();

    const after = await board.view();
    expect(after.sources.map((source) => source.id).sort()).toEqual([
      "github",
      "local",
    ]);
    expect(sources.get("github")).toBeDefined();
    expect(sources.get("jira")).toBeUndefined();

    const jiraIntake = await rejection(board.intake("jira"));
    expect(jiraIntake).toBeInstanceOf(BoardSourceError);

    expect(await tasks.list({ source: "github" })).toHaveLength(1);
    expect(await tasks.list({ source: "jira" })).toHaveLength(1);

    disposeGithub();
  });
});
