/**
 * @module harness-board-github/tests/unit/provider-intake
 * @summary Unit coverage for scoped versus unscoped GitHub intake: scoped
 * configuration propagation, credential resolution through the secret
 * reference, environment isolation, failure on missing/disabled integration
 * bindings, and the injected-client backward-compatibility path.
 */

import { describe, expect, vi } from "vitest";
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { GithubServiceConfig } from "@decaf-ts/integrations/devops/github";
import type { BoardIntakeScope } from "../../src/contracts.js";
import {
  BoardGithubService,
  GithubBoardSourceProvider,
} from "../../src/provider.js";

const SECRET = "github-scoped-token-value";

interface ListOptions {
  state?: "open" | "closed" | "all";
  limit?: number;
  page?: number;
}

interface ListClientDouble {
  calls: ListOptions[];
  client: {
    listIssues(options?: ListOptions): Promise<unknown[]>;
  };
}

function listClient(issues: unknown[] = []): ListClientDouble {
  const calls: ListOptions[] = [];
  return {
    calls,
    client: {
      async listIssues(options?: ListOptions): Promise<unknown[]> {
        calls.push(options ?? {});
        return issues;
      },
    },
  };
}

function scopedScope(): BoardIntakeScope {
  return {
    organizationId: "organization",
    projectId: "project-1",
    integration: {
      binding: {
        enabled: true,
        config: {
          baseUrl: "https://scoped.github.example",
          owner: "scoped-owner",
          repo: "scoped-repo",
          state: "closed",
          limit: 25,
          timeout: 4321,
        },
      },
    },
    credential: {
      binding: { secretRef: "secretRef:GITHUB_SCOPED_TOKEN" },
    },
  };
}

const fixedSecret = {
  async resolve(): Promise<string> {
    return SECRET;
  },
};

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

describe("GitHub board source provider intake (unit)", () => {
  it("unscoped intake builds no scoped config and keeps the default listing options", async () => {
    const { client, calls } = listClient([
      { number: 1, title: "Unscoped issue", state: "open" },
    ]);
    const configs: Array<GithubServiceConfig | undefined> = [];
    const provider = new GithubBoardSourceProvider(undefined, {
      createClient(config) {
        configs.push(config);
        return client;
      },
    });

    const rows = await provider.intake();

    expect(configs).toEqual([undefined]);
    expect(calls).toEqual([{ state: "open", limit: 50 }]);
    expect(rows[0]).toMatchObject({
      externalId: "1",
      title: "Unscoped issue",
      status: "todo",
    });
  });

  it("takes the comment count of the issue and leaves it out when absent", async () => {
    const { client } = listClient([
      { number: 11, title: "Talks", state: "open", comments: 3 },
      { number: 12, title: "None", state: "open" },
      { number: 13, title: "Odd", state: "open", comments: -2 },
    ]);
    const rows = await new GithubBoardSourceProvider(client).intake();

    expect(rows[0].comments).toBe(3);
    expect("comments" in rows[1]).toBe(false);
    expect("comments" in rows[2]).toBe(false);
  });

  it("keeps the injected-client constructor backward compatible when unscoped", async () => {
    const { client, calls } = listClient([
      { number: 9, title: "Injected client issue", state: "open" },
    ]);

    const rows = await new GithubBoardSourceProvider(client).intake();

    expect(calls).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      externalId: "9",
      title: "Injected client issue",
    });
  });

  it("scoped intake builds the client from the integration config and resolves the credential secret", async () => {
    const { client, calls } = listClient([
      {
        number: 2,
        title: "Scoped issue",
        body: "scoped body",
        state: "closed",
        labels: [{ name: "high" }],
        html_url: "https://scoped.github.example/issues/2",
      },
    ]);
    const references: string[] = [];
    const configs: Array<GithubServiceConfig | undefined> = [];
    const provider = new GithubBoardSourceProvider(undefined, {
      secretResolver: {
        async resolve(reference: string): Promise<string> {
          references.push(reference);
          return SECRET;
        },
      },
      createClient(config) {
        configs.push(config);
        return client;
      },
    });

    const rows = await provider.intake(scopedScope());

    expect(references).toEqual(["secretRef:GITHUB_SCOPED_TOKEN"]);
    expect(configs).toHaveLength(1);
    expect(configs[0]).toMatchObject({
      baseUrl: "https://scoped.github.example",
      owner: "scoped-owner",
      repo: "scoped-repo",
      token: SECRET,
      timeout: 4321,
    });
    expect(configs[0]?.token).toBe(SECRET);
    expect(calls).toEqual([{ state: "closed", limit: 25 }]);
    expect(rows[0]).toMatchObject({
      externalId: "scoped-owner/scoped-repo#2",
      title: "Scoped issue",
      description: "scoped body",
      status: "done",
      priority: "high",
      externalUrl: "https://scoped.github.example/issues/2",
    });
    expect(JSON.stringify(rows)).not.toContain(SECRET);
  });

  it("resolves the secret through the default environment-backed resolver", async () => {
    const envName = "HARNESS_GITHUB_TEST_SCOPED_TOKEN";
    process.env[envName] = SECRET;
    try {
      const { client, calls } = listClient([
        { number: 3, title: "Env secret issue", state: "open" },
      ]);
      const configs: Array<GithubServiceConfig | undefined> = [];
      const provider = new GithubBoardSourceProvider(undefined, {
        createClient(config) {
          configs.push(config);
          return client;
        },
      });
      const scope = scopedScope();
      scope.credential = {
        binding: { secretRef: `${envName}` },
      };

      await provider.intake(scope);

      expect(calls).toHaveLength(1);
      expect(configs[0]?.token).toBe(SECRET);
    } finally {
      delete process.env[envName];
    }
  });

  it("keeps explicit undefined base fields so a scoped call cannot inherit global environment settings", async () => {
    const { client } = listClient([]);
    const configs: Array<GithubServiceConfig | undefined> = [];
    const provider = new GithubBoardSourceProvider(undefined, {
      secretResolver: {
        async resolve(): Promise<string> {
          return SECRET;
        },
      },
      createClient(config) {
        configs.push(config);
        return client;
      },
    });

    const scope = scopedScope();
    scope.integration = {
      binding: { enabled: true, config: { owner: "scoped-owner" } },
    };
    await provider.intake(scope);

    const config = configs[0];
    expect(config).toBeDefined();
    for (const key of ["baseUrl", "timeout"] as const) {
      expect(Object.prototype.hasOwnProperty.call(config, key)).toBe(true);
      expect(config?.[key]).toBeUndefined();
    }
    expect(config?.token).toBe(SECRET);
  });

  it("propagates the scoped state filter and caps limit", async () => {
    const { client, calls } = listClient([]);
    const provider = new GithubBoardSourceProvider(undefined, {
      secretResolver: {
        async resolve(): Promise<string> {
          return SECRET;
        },
      },
      createClient() {
        return client;
      },
    });

    const allState = scopedScope();
    allState.integration = {
      binding: {
        enabled: true,
        config: { state: "all", limit: 500, owner: "o", repo: "r" },
      },
    };
    const emptyLimit = scopedScope();
    emptyLimit.integration = {
      binding: {
        enabled: true,
        config: { state: "open", limit: 0, owner: "o", repo: "r" },
      },
    };

    await provider.intake(allState);
    await provider.intake(emptyLimit);

    expect(calls).toEqual([
      { state: "all", limit: 100 },
      { state: "open", limit: 50 },
    ]);
  });

  it("fails a scoped intake with no effective integration instead of using global settings", async () => {
    const built: Array<GithubServiceConfig | undefined> = [];
    const provider = new GithubBoardSourceProvider(undefined, {
      createClient(config) {
        built.push(config);
        return listClient().client;
      },
    });

    const error = await rejection(provider.intake({ projectId: "project-1" }));

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/effective integration binding/i);
    expect(built).toEqual([]);
  });

  it("fails a scoped intake whose integration binding is disabled", async () => {
    const built: Array<GithubServiceConfig | undefined> = [];
    let resolved = 0;
    const provider = new GithubBoardSourceProvider(undefined, {
      secretResolver: {
        async resolve(): Promise<string> {
          resolved += 1;
          return SECRET;
        },
      },
      createClient(config) {
        built.push(config);
        return listClient().client;
      },
    });

    const error = await rejection(
      provider.intake({
        integration: { binding: { enabled: false, config: { owner: "x" } } },
        credential: { binding: { secretRef: "secretRef:TOKEN" } },
      })
    );

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/enabled integration binding/i);
    expect(built).toEqual([]);
    expect(resolved).toBe(0);
  });

  it("never leaks the resolved secret into results, provider errors, or console output", async () => {
    const captured: string[] = [];
    const capture = (...args: unknown[]): void => {
      captured.push(args.map((value) => String(value)).join(" "));
    };
    const spies = [
      vi.spyOn(console, "log").mockImplementation(capture),
      vi.spyOn(console, "info").mockImplementation(capture),
      vi.spyOn(console, "warn").mockImplementation(capture),
      vi.spyOn(console, "error").mockImplementation(capture),
      vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
        captured.push(String(chunk));
        return true;
      }),
    ];

    try {
      const { client } = listClient([
        { number: 4, title: "Secret-safe issue", state: "open" },
      ]);
      const provider = new GithubBoardSourceProvider(undefined, {
        secretResolver: {
          async resolve(): Promise<string> {
            return SECRET;
          },
        },
        createClient() {
          return client;
        },
      });

      const rows = await provider.intake(scopedScope());
      expect(JSON.stringify(rows)).not.toContain(SECRET);

      const missing = await rejection(provider.intake({ projectId: "p" }));
      expect((missing as Error).message).not.toContain(SECRET);

      const disabled = await rejection(
        provider.intake({ integration: { binding: { enabled: false } } })
      );
      expect((disabled as Error).message).not.toContain(SECRET);

      expect(captured.join("\n")).not.toContain(SECRET);
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });

  it("BoardGithubService.issuesPage reads updated desc, maps issues, drops pull requests and says last", async () => {
    const calls: Array<{ url: string; params: Record<string, unknown> }> = [];
    const responses: unknown[][] = [
      [
        { number: 99, title: "PR", state: "open", pull_request: {} },
        ...Array.from({ length: 99 }, (_, index) => ({
          number: index + 1,
          title: `Issue ${index + 1}`,
          state: "open",
          labels: [{ name: "bug" }],
          html_url: `https://github.com/acme/widgets/issues/${index + 1}`,
          updated_at: "2026-12-29T12:00:00Z",
        })),
      ],
      [{ number: 50, title: "Last", state: "closed" }],
    ];
    const service = new BoardGithubService();
    (service as unknown as { _config: unknown })._config = {
      owner: "acme",
      repo: "widgets",
    };
    (service as unknown as { _client: unknown })._client = {
      async get(url: string, options?: { params?: Record<string, unknown> }) {
        calls.push({ url, params: options?.params ?? {} });
        return { data: responses[calls.length - 1] ?? [] };
      },
    };

    const first = await service.issuesPage({
      page: 1,
      state: "all",
      since: Date.parse("2026-12-28T00:00:00.000Z"),
      labels: ["bug", "urgent"],
    });
    expect(calls[0].url).toBe("/repos/acme/widgets/issues");
    expect(calls[0].params).toMatchObject({
      state: "all",
      sort: "updated",
      direction: "desc",
      per_page: 100,
      page: 1,
      since: "2026-12-28T00:00:00.000Z",
      labels: "bug,urgent",
    });
    expect(first.last).toBe(false);
    expect(first.issues).toHaveLength(99);
    expect(first.issues[0]).toMatchObject({
      number: 1,
      title: "Issue 1",
      labels: ["bug"],
      htmlUrl: "https://github.com/acme/widgets/issues/1",
    });

    const second = await service.issuesPage({ page: 2, state: "open" });
    expect(calls[1].params).not.toHaveProperty("labels");
    expect(second.last).toBe(true);
    expect(second.issues).toHaveLength(1);
    expect(second.issues[0]).toMatchObject({ number: 50, state: "closed" });
  });

  it("forwards the configured labels to the GitHub client and leaves them out when empty", async () => {
    const asked: Array<string[] | undefined> = [];
    const client = {
      async issuesPage(input: { labels?: string[] }) {
        asked.push(input.labels);
        return { issues: [], last: true };
      },
    };
    const provider = new GithubBoardSourceProvider(undefined, {
      secretResolver: {
        async resolve(): Promise<string> {
          return SECRET;
        },
      },
      createClient() {
        return client;
      },
    });
    const withLabels = scopedScope();
    withLabels.integration = {
      binding: {
        enabled: true,
        config: { owner: "scoped-owner", repo: "scoped-repo", labels: ["bug", "urgent"] },
      },
    };
    const withoutLabels = scopedScope();
    withoutLabels.integration = {
      binding: {
        enabled: true,
        config: { owner: "scoped-owner", repo: "scoped-repo", labels: [] },
      },
    };

    await provider.intake(withLabels);
    await provider.intake(withoutLabels);

    expect(asked).toEqual([["bug", "urgent"], undefined]);
  });

  it("reads pages through issuesPage until last and passes since", async () => {
    const calls: Array<{ page: number; state?: string; since?: number }> = [];
    const client = {
      async issuesPage(input: {
        page: number;
        state: "open" | "closed" | "all";
        since?: number;
      }) {
        calls.push(input);
        if (input.page === 1) {
          return {
            issues: [
              {
                number: 1,
                title: "One",
                state: "open",
                labels: ["bug"],
                htmlUrl: "https://github.example/o/r/issues/1",
                updatedAt: "2026-12-29T12:00:00.000Z",
              },
            ],
            last: false,
          };
        }
        return {
          issues: [{ number: 2, title: "Two", state: "closed" }],
          last: true,
        };
      },
    };
    const provider = new GithubBoardSourceProvider(undefined, {
      secretResolver: fixedSecret,
      createClient() {
        return client;
      },
    });
    const scope = scopedScope();
    scope.integration = {
      binding: {
        enabled: true,
        config: {
          baseUrl: "https://github.example",
          owner: "o",
          repo: "r",
          state: "all",
        },
      },
    };
    const since = Date.parse("2026-12-28T00:00:00.000Z");

    const rows = await provider.intake(scope, { since });

    expect(calls).toEqual([
      { page: 1, state: "all", since },
      { page: 2, state: "all", since },
    ]);
    expect(rows).toEqual([
      expect.objectContaining({
        externalId: "o/r#1",
        title: "One",
        status: "todo",
        externalStatus: "open",
        labels: ["bug"],
        externalUrl: "https://github.example/o/r/issues/1",
        updatedAt: Date.parse("2026-12-29T12:00:00.000Z"),
      }),
      expect.objectContaining({
        externalId: "o/r#2",
        title: "Two",
        status: "done",
        externalStatus: "closed",
      }),
    ]);
  });

  it("stops after 10 pages even when every page says there is more", async () => {
    let pages = 0;
    const client = {
      async issuesPage() {
        pages += 1;
        return {
          issues: [{ number: pages, title: `Issue ${pages}`, state: "open" }],
          last: false,
        };
      },
    };
    const provider = new GithubBoardSourceProvider(undefined, {
      secretResolver: fixedSecret,
      createClient() {
        return client;
      },
    });
    const rows = await provider.intake(scopedScope());
    expect(pages).toBe(10);
    expect(rows).toHaveLength(10);
  });

  it("checks the repository and creates nothing", async () => {
    let checked = 0;
    let listed = 0;
    const client = {
      async getRepository() {
        checked += 1;
        return { id: 1 };
      },
      async listIssues() {
        listed += 1;
        return [];
      },
    };
    const provider = new GithubBoardSourceProvider(undefined, {
      secretResolver: fixedSecret,
      createClient() {
        return client;
      },
    });

    await provider.check(scopedScope());

    expect(checked).toBe(1);
    expect(listed).toBe(0);
  });

  it("knows an issue address of the binding repository and refuses another host", async () => {
    const client = {
      async issuesPage() {
        return { issues: [], last: true };
      },
    };
    const provider = new GithubBoardSourceProvider(undefined, {
      secretResolver: fixedSecret,
      createClient() {
        return client;
      },
    });
    await provider.intake(scopedScope());
    expect(
      provider.knows("https://scoped.github.example/scoped-owner/scoped-repo/issues/4")
    ).toBe(true);
    expect(
      provider.knows("https://github.com/scoped-owner/scoped-repo/issues/4")
    ).toBe(false);
    expect(
      provider.knows("https://scoped.github.example/other/scoped-repo/issues/4")
    ).toBe(false);
    expect(
      provider.knows("http://scoped.github.example/scoped-owner/scoped-repo/issues/4")
    ).toBe(false);
  });

  it("picks issues through the pages with state all and answers not found", async () => {
    const calls: Array<{ page: number; state: string }> = [];
    const client = {
      async issuesPage(input: { page: number; state: "open" | "closed" | "all" }) {
        calls.push({ page: input.page, state: input.state });
        if (input.page === 1) {
          return {
            issues: [
              {
                number: 5,
                title: "Five",
                state: "open",
                htmlUrl: "https://scoped.github.example/scoped-owner/scoped-repo/issues/5",
              },
            ],
            last: false,
          };
        }
        return {
          issues: [{ number: 7, title: "Seven", state: "closed" }],
          last: true,
        };
      },
    };
    const provider = new GithubBoardSourceProvider(undefined, {
      secretResolver: fixedSecret,
      createClient() {
        return client;
      },
    });

    const picked = await provider.pick(
      [
        "https://scoped.github.example/scoped-owner/scoped-repo/issues/5",
        "https://scoped.github.example/scoped-owner/scoped-repo/issues/9",
      ],
      scopedScope()
    );

    expect(calls).toEqual([
      { page: 1, state: "all" },
      { page: 2, state: "all" },
    ]);
    expect(picked[0]).toMatchObject({
      link: "https://scoped.github.example/scoped-owner/scoped-repo/issues/5",
      item: {
        externalId: "scoped-owner/scoped-repo#5",
        title: "Five",
      },
    });
    expect(picked[1]).toMatchObject({
      link: "https://scoped.github.example/scoped-owner/scoped-repo/issues/9",
      why: "Not among the last 1,000 issues",
    });
  });

  it("reads the key from the vault before the environment", async () => {
    const envName = "HARNESS_GITHUB_TEST_VAULT_TOKEN";
    process.env[envName] = "env-secret-value";
    try {
      let vaulted = true;
      const vault = {
        async exists(name: string): Promise<boolean> {
          return vaulted && name === envName;
        },
        async retrieve(): Promise<string> {
          return "vault-secret-value";
        },
      };
      const spy = vi.spyOn(Service, "get").mockImplementation(((
        name: string | symbol
      ) => {
        if (name === "harness-secret-store") return vault;
        throw new Error("Unexpected service lookup");
      }) as typeof Service.get);
      try {
        const tokens: Array<string | undefined> = [];
        const provider = new GithubBoardSourceProvider(undefined, {
          createClient(config) {
            tokens.push(config?.token);
            return listClient().client;
          },
        });
        const scope = scopedScope();
        scope.credential = { binding: { secretRef: `secretRef:${envName}` } };
        await provider.intake(scope);
        expect(tokens[0]).toBe("vault-secret-value");

        vaulted = false;
        await provider.intake(scope);
        expect(tokens[1]).toBe("env-secret-value");
      } finally {
        spy.mockRestore();
      }
    } finally {
      delete process.env[envName];
    }
  });

  it("knows github.com issue addresses when the binding base is api.github.com", async () => {
    const client = {
      async issuesPage() {
        return { issues: [], last: true };
      },
    };
    const provider = new GithubBoardSourceProvider(undefined, {
      secretResolver: fixedSecret,
      createClient() {
        return client;
      },
    });
    const scope = scopedScope();
    scope.integration = {
      binding: {
        enabled: true,
        config: {
          baseUrl: "https://api.github.com",
          owner: "acme",
          repo: "widgets",
        },
      },
    };
    await provider.intake(scope);

    expect(provider.knows("https://github.com/acme/widgets/issues/5")).toBe(true);
    expect(provider.knows("https://github.com/other/widgets/issues/5")).toBe(false);
    expect(
      provider.knows("https://github.com/acme/widgets/issues/5", scope)
    ).toBe(true);
  });

  it("pick refuses links of another repository or host", async () => {
    let pages = 0;
    const client = {
      async issuesPage() {
        pages += 1;
        return {
          issues: [{ number: 5, title: "Five", state: "open" }],
          last: true,
        };
      },
    };
    const provider = new GithubBoardSourceProvider(undefined, {
      secretResolver: fixedSecret,
      createClient() {
        return client;
      },
    });

    const picked = await provider.pick(
      [
        "https://scoped.github.example/other/repo/issues/5",
        "https://other.example/scoped-owner/scoped-repo/issues/5",
      ],
      scopedScope()
    );

    expect(pages).toBe(0);
    expect(picked).toEqual([
      {
        link: "https://scoped.github.example/other/repo/issues/5",
        why: "Not a GitHub issue address",
      },
      {
        link: "https://other.example/scoped-owner/scoped-repo/issues/5",
        why: "Not a GitHub issue address",
      },
    ]);
  });
});
