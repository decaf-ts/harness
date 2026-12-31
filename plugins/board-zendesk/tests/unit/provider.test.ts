/**
 * @module harness-board-zendesk/tests/unit/provider
 * @summary The Zendesk provider and its service: normalized items, pages and
 * end, `since`, `check`, `knows`, `pick`, state writing, the key header, no key
 * in an error and "a comment is never public".
 */
import "reflect-metadata";
import { describe, expect, it } from "vitest";
import type { BoardIntakeScope } from "../../src/contracts";
import {
  BoardZendeskService,
  ZendeskBoardSourceProvider,
  type ZendeskListClient,
  type ZendeskTicketRow,
} from "../../src/provider";

const SECRET = "zd-test-key-0001";

function scopedScope(
  config: Record<string, unknown> = {},
  secretRef?: string
): BoardIntakeScope {
  const scope: BoardIntakeScope = {
    organizationId: "organization",
    projectId: "project-1",
    integration: { binding: { enabled: true, config } },
  };
  if (secretRef) scope.credential = { binding: { secretRef } };
  return scope;
}

function providerOf(client: ZendeskListClient): ZendeskBoardSourceProvider {
  return new ZendeskBoardSourceProvider(client, {
    secretResolver: { async resolve() { return SECRET; } },
  });
}

describe("BoardZendeskService", () => {
  it("builds the Basic header of the account and key", () => {
    const service = new BoardZendeskService();
    const headers = (
      service as unknown as {
        authHeaders(config: { username?: string; token?: string }): Record<string, string>;
      }
    ).authHeaders({ username: "mara@orbit.dev", token: SECRET });
    expect(headers).toEqual({
      Authorization: `Basic ${Buffer.from(`mara@orbit.dev/token:${SECRET}`).toString("base64")}`,
    });
  });

  it("searches with the fixed ordering and maps a 429 to wait", async () => {
    const calls: Array<{ url: string; params: Record<string, unknown> }> = [];
    const service = new BoardZendeskService();
    (service as unknown as { _client: unknown })._client = {
      async get(url: string, options?: { params?: Record<string, unknown> }) {
        calls.push({ url, params: options?.params ?? {} });
        if (calls.length === 1) {
          return { data: { results: [{ id: 1 }], next_page: "next" } };
        }
        const error = new Error("slow down") as Error & { response?: { status: number } };
        error.response = { status: 429 };
        throw error;
      },
    };
    const first = await service.search({ query: "type:ticket bug", page: 1 });
    expect(calls[0]).toEqual({
      url: "/api/v2/search.json",
      params: {
        query: "type:ticket bug",
        sort_by: "updated_at",
        sort_order: "desc",
        per_page: 100,
        page: 1,
      },
    });
    expect(first).toEqual({ tickets: [{ id: 1 }], nextPage: "next" });
    await expect(
      service.search({ query: "type:ticket bug", page: 2 })
    ).rejects.toThrow("Zendesk asked to wait");
  });
});

describe("ZendeskBoardSourceProvider", () => {
  it("normalizes tickets with status guess, priority, tags and url", async () => {
    const serviceClient: ZendeskListClient = {
      async search() {
        return {
          nextPage: null,
          tickets: [
            {
              id: 12,
              subject: "Printer broken",
              description: "details",
              status: "open",
              priority: "urgent",
              tags: ["office", "printer"],
              updated_at: "2026-12-29T12:00:00.000Z",
            },
            { id: 13, status: "pending", priority: "normal" },
            { id: 14, status: "hold", priority: "low" },
            { id: 15, status: "solved", priority: "high" },
            { id: 16, status: "closed" },
            { status: "open" },
          ],
        };
      },
    };
    const rows = await providerOf(serviceClient).intake(
      scopedScope(
        { baseUrl: "https://orbit.zendesk.com", username: "mara@orbit.dev" },
        "secretRef:ZENDESK_TOKEN"
      )
    );
    expect(rows).toEqual([
      expect.objectContaining({
        externalId: "12",
        title: "Printer broken",
        description: "details",
        status: "todo",
        externalStatus: "open",
        priority: "critical",
        labels: ["office", "printer"],
        externalUrl: "https://orbit.zendesk.com/agent/tickets/12",
        updatedAt: Date.parse("2026-12-29T12:00:00.000Z"),
      }),
      expect.objectContaining({
        externalId: "13",
        title: "Ticket 13",
        status: "blocked",
        priority: "medium",
      }),
      expect.objectContaining({
        externalId: "14",
        status: "blocked",
        priority: "low",
      }),
      expect.objectContaining({ externalId: "15", status: "done", priority: "high" }),
      expect.objectContaining({ externalId: "16", status: "done", externalStatus: "closed" }),
    ]);
    expect(rows[0]).not.toHaveProperty("comments");
  });

  it("reads pages until next_page is null and passes since as the day", async () => {
    const queries: Array<{ query: string; page: number }> = [];
    const client: ZendeskListClient = {
      async search(input) {
        queries.push(input);
        if (input.page === 1) {
          return {
            nextPage: "next",
            tickets: [{ id: 1, status: "open", updated_at: "2026-12-29T12:00:00.000Z" }],
          };
        }
        return {
          nextPage: null,
          tickets: [{ id: 2, status: "open", updated_at: "2026-12-28T12:00:00.000Z" }],
        };
      },
    };
    const since = Date.parse("2026-12-28T00:00:00.000Z");
    const rows = await providerOf(client).intake(
      scopedScope(
        { baseUrl: "https://orbit.zendesk.com", query: "bug" },
        "secretRef:ZENDESK_TOKEN"
      ),
      { since }
    );
    expect(queries).toEqual([
      { query: "type:ticket bug updated>=2026-12-28", page: 1 },
      { query: "type:ticket bug updated>=2026-12-28", page: 2 },
    ]);
    expect(rows.map((row) => row.externalId)).toEqual(["1", "2"]);

    const calls: Array<{ query: string; page: number }> = [];
    const older = providerOf({
      async search(input) {
        calls.push(input);
        return {
          nextPage: "next",
          tickets: [
            { id: 3, status: "open", updated_at: "2026-12-29T12:00:00.000Z" },
            { id: 4, status: "open", updated_at: "2026-12-20T12:00:00.000Z" },
          ],
        };
      },
    });
    const stopped = await older.intake(
      scopedScope({ baseUrl: "https://orbit.zendesk.com" }, "secretRef:ZENDESK_TOKEN"),
      { since }
    );
    expect(calls).toHaveLength(1);
    expect(stopped.map((row) => row.externalId)).toEqual(["3"]);

    const withoutSince: Array<{ query: string; page: number }> = [];
    const plain = providerOf({
      async search(input) {
        withoutSince.push(input);
        return { nextPage: null, tickets: [] };
      },
    });
    await plain.intake(
      scopedScope({ baseUrl: "https://orbit.zendesk.com" }, "secretRef:ZENDESK_TOKEN")
    );
    expect(withoutSince).toEqual([{ query: "type:ticket", page: 1 }]);
  });

  it("checks the user and refuses a missing id or a 401", async () => {
    const ok = providerOf({ async me() { return { id: 5 }; } });
    await ok.check(
      scopedScope({ baseUrl: "https://orbit.zendesk.com" }, "secretRef:ZENDESK_TOKEN")
    );
    const empty = providerOf({ async me() { return { id: null }; } });
    await expect(
      empty.check(
        scopedScope({ baseUrl: "https://orbit.zendesk.com" }, "secretRef:ZENDESK_TOKEN")
      )
    ).rejects.toThrow("The key was refused");
    const refused = providerOf({
      async me() {
        const error = new Error("unauthorized") as Error & { status?: number };
        error.status = 401;
        throw error;
      },
    });
    await expect(
      refused.check(
        scopedScope({ baseUrl: "https://orbit.zendesk.com" }, "secretRef:ZENDESK_TOKEN")
      )
    ).rejects.toThrow("The key was refused");
  });

  it("knows the addresses of the binding host", () => {
    const provider = providerOf({ async search() { return { tickets: [], nextPage: null }; } });
    const scope = scopedScope(
      { baseUrl: "https://orbit.zendesk.com" },
      "secretRef:ZENDESK_TOKEN"
    );
    expect(provider.knows("https://orbit.zendesk.com/agent/tickets/12", scope)).toBe(true);
    expect(provider.knows("https://orbit.zendesk.com/tickets/12", scope)).toBe(true);
    expect(provider.knows("http://orbit.zendesk.com/agent/tickets/12", scope)).toBe(false);
    expect(provider.knows("https://other.zendesk.com/agent/tickets/12", scope)).toBe(false);
    expect(provider.knows("https://orbit.zendesk.com/agent/tickets/abc", scope)).toBe(false);
    expect(provider.knows("https://orbit.zendesk.com/agent/tickets/12")).toBe(false);
  });

  it("brings tickets by their addresses with pick", async () => {
    const asked: number[][] = [];
    const client: ZendeskListClient = {
      async showMany(ids) {
        asked.push(ids);
        return [{ id: 12, subject: "By address", status: "open" }];
      },
    };
    const answers = await providerOf(client).pick(
      [
        "https://orbit.zendesk.com/agent/tickets/12",
        "https://orbit.zendesk.com/tickets/13",
        "https://other.zendesk.com/agent/tickets/14",
      ],
      scopedScope({ baseUrl: "https://orbit.zendesk.com" }, "secretRef:ZENDESK_TOKEN")
    );
    expect(asked).toEqual([[12, 13]]);
    expect(answers[0]).toMatchObject({
      link: "https://orbit.zendesk.com/agent/tickets/12",
      item: {
        externalId: "12",
        title: "By address",
        externalStatus: "open",
        externalUrl: "https://orbit.zendesk.com/agent/tickets/12",
      },
    });
    expect(answers[1]).toEqual({
      link: "https://orbit.zendesk.com/tickets/13",
      why: "Not found in Zendesk",
    });
    expect(answers[2]).toEqual({
      link: "https://other.zendesk.com/agent/tickets/14",
      why: "Not a Zendesk ticket address",
    });
  });

  it("writes each of the four states, leaves one already there, and refuses closed or unknown", async () => {
    let current: string | undefined = "open";
    const updates: Array<{ id: number; patch: Record<string, unknown> }> = [];
    const client: ZendeskListClient = {
      async ticket() {
        return { id: 12, status: current } as ZendeskTicketRow;
      },
      async updateTicket(id, patch) {
        updates.push({ id, patch });
        current = patch.status;
      },
    };
    const provider = providerOf(client);
    const scope = scopedScope(
      { baseUrl: "https://orbit.zendesk.com" },
      "secretRef:ZENDESK_TOKEN"
    );
    for (const state of ["pending", "hold", "solved", "open"]) {
      expect(await provider.writeStatus("12", state, scope)).toEqual({
        done: true,
        externalStatus: state,
      });
    }
    expect(updates).toEqual([
      { id: 12, patch: { status: "pending" } },
      { id: 12, patch: { status: "hold" } },
      { id: 12, patch: { status: "solved" } },
      { id: 12, patch: { status: "open" } },
    ]);
    expect(await provider.writeStatus("12", "Open", scope)).toEqual({
      done: true,
      externalStatus: "open",
    });
    expect(updates).toHaveLength(4);
    expect(await provider.writeStatus("12", "closed", scope)).toEqual({
      done: false,
      why: 'Zendesk has no status "closed" that can be written',
    });

    current = "closed";
    expect(await provider.writeStatus("12", "open", scope)).toEqual({
      done: false,
      why: "A closed ticket of Zendesk cannot change",
    });
  });

  it("a comment is never public", async () => {
    const updates: Array<{ id: number; patch: Record<string, unknown> }> = [];
    const client: ZendeskListClient = {
      async updateTicket(id, patch) {
        updates.push({ id, patch });
      },
    };
    await providerOf(client).comment(
      "12",
      "12: ready for review\n<details><summary>Change (1 files)</summary>\n\n```diff\n+line\n```\n</details>",
      scopedScope({ baseUrl: "https://orbit.zendesk.com" }, "secretRef:ZENDESK_TOKEN")
    );
    expect(updates).toHaveLength(1);
    expect(updates[0].id).toBe(12);
    const comment = updates[0].patch.comment as { body: string; public: boolean };
    expect(comment.public).toBe(false);
    expect(comment.body).toContain("Change (1 files)");
    expect(comment.body).toContain("+line");
    expect(comment.body).not.toContain("<details>");
    expect(comment.body).not.toContain("{code");
  });

  it("hides the key from an error and asks to wait on a 429", async () => {
    const provider = providerOf({
      async search() {
        throw new Error(`search failed with ${SECRET}`);
      },
    });
    const error = await provider
      .intake(
        scopedScope({ baseUrl: "https://orbit.zendesk.com" }, "secretRef:ZENDESK_TOKEN")
      )
      .then(
        () => undefined,
        (reason: unknown) => reason
      );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain(SECRET);
    expect((error as Error).message).toContain("***");

    const busy = providerOf({
      async search() {
        throw new Error("Zendesk asked to wait");
      },
    });
    await expect(
      busy.intake(
        scopedScope({ baseUrl: "https://orbit.zendesk.com" }, "secretRef:ZENDESK_TOKEN")
      )
    ).rejects.toThrow("Zendesk asked to wait");
  });

  it("resolves the key from the Zendesk secret namespace only", async () => {
    const provider = new ZendeskBoardSourceProvider({
      async search() {
        return { tickets: [], nextPage: null };
      },
    });
    await expect(
      provider.intake(
        scopedScope({ baseUrl: "https://orbit.zendesk.com" }, "secretRef:DATABASE_URL")
      )
    ).rejects.toThrow(/permitted secret namespace/i);
  });
});
