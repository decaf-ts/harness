/**
 * @module harness-board-jira/tests/unit/provider-intake
 * @summary Unit coverage for scoped versus unscoped Jira intake: scoped
 * configuration propagation, credential resolution through the secret
 * reference, environment isolation, failure on missing/disabled integration
 * bindings, and the injected-client backward-compatibility path.
 */

import { describe, expect, vi } from "vitest";
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { JiraServiceConfig } from "@decaf-ts/integrations/io/jira";
import type { BoardIntakeScope } from "../../src/contracts.js";
import { JiraBoardSourceProvider } from "../../src/provider.js";

const SECRET = "jira-scoped-token-value";

interface SearchInput {
  jql: string;
  maxResults?: number;
  fields?: string[];
  nextPageToken?: string;
}

interface SearchClientDouble {
  calls: SearchInput[];
  client: {
    search(input: SearchInput): Promise<unknown>;
  };
}

function searchClient(issues: unknown[] = []): SearchClientDouble {
  const calls: SearchInput[] = [];
  return {
    calls,
    client: {
      async search(input: SearchInput): Promise<unknown> {
        calls.push(input);
        return { issues };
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
          baseUrl: "https://scoped.atlassian.example",
          siteUrl: "https://ignored.atlassian.example",
          username: "bot@example.com",
          jql: 'project = "SCOPED" order by created DESC',
          maxResults: 25,
          timeout: 4321,
        },
      },
    },
    credential: {
      binding: { secretRef: "secretRef:JIRA_SCOPED_TOKEN" },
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

describe("Jira board source provider intake (unit)", () => {
  it("unscoped intake builds no scoped config and keeps the default search", async () => {
    const { client, calls } = searchClient([
      { key: "JIRA-1", fields: { summary: "Unscoped issue" } },
    ]);
    const configs: Array<JiraServiceConfig | undefined> = [];
    const provider = new JiraBoardSourceProvider(undefined, {
      createClient(config) {
        configs.push(config);
        return client;
      },
    });

    const rows = await provider.intake();

    expect(configs).toEqual([undefined]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ maxResults: 100 });
    expect(calls[0].jql).toBe("order by created DESC");
    expect(calls[0].fields).toContain("summary");
    expect(rows).toEqual([
      {
        externalId: "JIRA-1",
        title: "Unscoped issue",
        description: undefined,
        status: undefined,
        priority: undefined,
        assignee: undefined,
      },
    ]);
  });

  it("takes the comment total of the issue and leaves it out when absent", async () => {
    const { client, calls } = searchClient([
      { key: "JIRA-C1", fields: { summary: "Talks", comment: { total: 4 } } },
      { key: "JIRA-C2", fields: { summary: "None" } },
      { key: "JIRA-C3", fields: { summary: "Odd", comment: { total: -1 } } },
    ]);
    const provider = new JiraBoardSourceProvider(client);

    const rows = await provider.intake();

    expect(calls[0].fields).toContain("comment");
    expect(rows[0].comments).toBe(4);
    expect("comments" in rows[1]).toBe(false);
    expect("comments" in rows[2]).toBe(false);
  });

  it("flattens an ADF description object and preserves a plain string description", async () => {
    const { client } = searchClient([
      {
        key: "JIRA-ADF",
        fields: {
          summary: "ADF issue",
          description: {
            type: "doc",
            version: 1,
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "Flattened" },
                  { type: "text", text: "ADF description" },
                ],
              },
              {
                type: "paragraph",
                content: [{ type: "text", text: "second line" }],
              },
            ],
          },
        },
      },
      {
        key: "JIRA-PLAIN",
        fields: { summary: "Plain issue", description: "Plain body" },
      },
    ]);
    const provider = new JiraBoardSourceProvider(client);

    const rows = await provider.intake();

    expect(rows[0]).toMatchObject({
      externalId: "JIRA-ADF",
      description: "Flattened ADF description second line",
    });
    expect(rows[1]).toMatchObject({
      externalId: "JIRA-PLAIN",
      description: "Plain body",
    });
  });

  it("keeps the injected-client constructor backward compatible when unscoped", async () => {
    const { client, calls } = searchClient([
      { key: "JIRA-9", fields: { summary: "Injected client issue" } },
    ]);

    const rows = await new JiraBoardSourceProvider(client).intake();

    expect(calls).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      externalId: "JIRA-9",
      title: "Injected client issue",
    });
  });

  it("scoped intake builds the client from the integration config and resolves the credential secret", async () => {
    const { client, calls } = searchClient([
      {
        key: "JIRA-2",
        fields: {
          summary: "Scoped issue",
          description: "scoped body",
          status: { name: "In Progress" },
          priority: { name: "High" },
          assignee: { displayName: "Ada" },
        },
      },
    ]);
    const references: string[] = [];
    const configs: Array<JiraServiceConfig | undefined> = [];
    const provider = new JiraBoardSourceProvider(undefined, {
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

    expect(references).toEqual(["secretRef:JIRA_SCOPED_TOKEN"]);
    expect(configs).toHaveLength(1);
    expect(configs[0]).toMatchObject({
      baseUrl: "https://scoped.atlassian.example",
      username: "bot@example.com",
      token: SECRET,
      timeout: 4321,
    });
    expect(configs[0]?.token).toBe(SECRET);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      jql: 'project = "SCOPED" order by created DESC',
      maxResults: 100,
    });
    expect(rows[0]).toMatchObject({
      externalId: "JIRA-2",
      title: "Scoped issue",
      status: "in_progress",
      priority: "high",
      assignee: "Ada",
    });
    expect(JSON.stringify(rows)).not.toContain(SECRET);
  });

  it("resolves every supported secret reference form through the default environment-backed resolver", async () => {
    const envName = "HARNESS_JIRA_TEST_SCOPED_TOKEN";
    process.env[envName] = SECRET;
    try {
      for (const reference of [
        `secretRef:${envName}`,
        `\${credential:${envName}}`,
        envName,
      ]) {
        const { client, calls } = searchClient([
          { key: "JIRA-3", fields: { summary: "Env secret issue" } },
        ]);
        const configs: Array<JiraServiceConfig | undefined> = [];
        const provider = new JiraBoardSourceProvider(undefined, {
          createClient(config) {
            configs.push(config);
            return client;
          },
        });
        const scope = scopedScope();
        scope.credential = { binding: { secretRef: reference } };

        await provider.intake(scope);

        expect(calls).toHaveLength(1);
        expect(configs[0]?.token).toBe(SECRET);
      }
    } finally {
      delete process.env[envName];
    }
  });

  it("derives the scoped JQL from projectKey/projectKeys and reads pages of 100", async () => {
    const { client, calls } = searchClient([]);
    const provider = new JiraBoardSourceProvider(undefined, {
      secretResolver: {
        async resolve(): Promise<string> {
          return SECRET;
        },
      },
      createClient() {
        return client;
      },
    });

    const single = scopedScope();
    single.integration = {
      binding: {
        enabled: true,
        config: { projectKey: "SCOPED", maxResults: 500 },
      },
    };
    const many = scopedScope();
    many.integration = {
      binding: {
        enabled: true,
        config: { projectKeys: ["ALPHA", "BETA"], maxResults: 0 },
      },
    };

    await provider.intake(single);
    await provider.intake(many);

    expect(calls[0]).toMatchObject({
      jql: 'project = "SCOPED" order by updated DESC',
      maxResults: 100,
    });
    expect(calls[1]).toMatchObject({
      jql: 'project in ("ALPHA", "BETA") order by updated DESC',
      maxResults: 100,
    });
  });

  it("keeps explicit undefined base fields so a scoped call cannot inherit global environment settings", async () => {
    const { client } = searchClient([]);
    const configs: Array<JiraServiceConfig | undefined> = [];
    const provider = new JiraBoardSourceProvider(undefined, {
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
      binding: { enabled: true, config: { projectKey: "SCOPED" } },
    };
    await provider.intake(scope);

    const config = configs[0];
    expect(config).toBeDefined();
    for (const key of ["baseUrl", "username", "timeout"] as const) {
      expect(Object.prototype.hasOwnProperty.call(config, key)).toBe(true);
      expect(config?.[key]).toBeUndefined();
    }
    expect(config?.token).toBe(SECRET);
  });

  it("falls back to the siteUrl when the scoped config has no baseUrl", async () => {
    const { client } = searchClient([]);
    const configs: Array<JiraServiceConfig | undefined> = [];
    const provider = new JiraBoardSourceProvider(undefined, {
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
      binding: {
        enabled: true,
        config: { siteUrl: "https://site.atlassian.example" },
      },
    };
    await provider.intake(scope);

    expect(configs[0]?.baseUrl).toBe("https://site.atlassian.example");
  });

  it("fails a scoped intake with no effective integration instead of using global settings", async () => {
    const built: Array<JiraServiceConfig | undefined> = [];
    const provider = new JiraBoardSourceProvider(undefined, {
      createClient(config) {
        built.push(config);
        return searchClient().client;
      },
    });

    const error = await rejection(provider.intake({ projectId: "project-1" }));

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/effective integration binding/i);
    expect(built).toEqual([]);
  });

  it("fails a scoped intake whose integration binding is disabled", async () => {
    const built: Array<JiraServiceConfig | undefined> = [];
    let resolved = 0;
    const provider = new JiraBoardSourceProvider(undefined, {
      secretResolver: {
        async resolve(): Promise<string> {
          resolved += 1;
          return SECRET;
        },
      },
      createClient(config) {
        built.push(config);
        return searchClient().client;
      },
    });

    const error = await rejection(
      provider.intake({
        integration: { binding: { enabled: false, config: { baseUrl: "x" } } },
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
      const { client } = searchClient([
        { key: "JIRA-4", fields: { summary: "Secret-safe issue" } },
      ]);
      const provider = new JiraBoardSourceProvider(undefined, {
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

  it("reads pages by nextPageToken up to 10 and stops when a page has none", async () => {
    const calls: SearchInput[] = [];
    const pages = new Map<string | undefined, unknown>([
      [
        undefined,
        {
          issues: [{ key: "JIRA-1", fields: { summary: "One" } }],
          nextPageToken: "p2",
        },
      ],
      [
        "p2",
        { issues: [{ key: "JIRA-2", fields: { summary: "Two" } }] },
      ],
    ]);
    const client = {
      async search(input: SearchInput): Promise<unknown> {
        calls.push(input);
        return pages.get(input.nextPageToken);
      },
    };
    const provider = new JiraBoardSourceProvider(client);

    const rows = await provider.intake();

    expect(calls).toHaveLength(2);
    expect(calls[0].nextPageToken).toBeUndefined();
    expect(calls[1].nextPageToken).toBe("p2");
    expect(calls.every((call) => call.maxResults === 100)).toBe(true);
    expect(rows.map((row) => row.externalId)).toEqual(["JIRA-1", "JIRA-2"]);

    let always = 0;
    const endless = {
      async search(): Promise<unknown> {
        always += 1;
        return {
          issues: [{ key: `JIRA-${always}`, fields: { summary: "More" } }],
          nextPageToken: "next",
        };
      },
    };
    const capped = await new JiraBoardSourceProvider(endless).intake();
    expect(always).toBe(10);
    expect(capped).toHaveLength(10);
  });

  it("stops when the last ticket of a page was updated before since less 5 minutes", async () => {
    const since = Date.parse("2026-12-29T12:00:00.000Z");
    const old = new Date(since - 10 * 60_000).toISOString();
    const recent = new Date(since - 60_000).toISOString();
    for (const [updated, pages] of [
      [old, 1],
      [recent, 2],
    ] as const) {
      let calls = 0;
      const client = {
        async search(): Promise<unknown> {
          calls += 1;
          return {
            issues: [
              {
                key: `JIRA-${calls}`,
                fields: { summary: "Issue", updated },
              },
            ],
            ...(calls < 2 ? { nextPageToken: "p2" } : {}),
          };
        },
      };
      const provider = new JiraBoardSourceProvider(client, {
        secretResolver: fixedSecret,
      });
      await provider.intake(scopedScope(), { since });
      expect(calls).toBe(pages);
    }
  });

  it("reads the field map, status, labels and sprint of a ticket", async () => {
    const updated = "2026-12-29T12:00:00.000Z";
    const { client, calls } = searchClient([
      {
        key: "JIRA-7",
        fields: {
          customitle: "Mapped title",
          details: "Mapped body",
          custpriority: { name: "High" },
          customlabels: ["alpha", "beta"],
          customsprint: [
            { name: "Old Sprint", state: "closed" },
            { name: "Active Sprint", state: "active" },
          ],
          status: { name: "In Review" },
          updated,
        },
      },
    ]);
    const provider = new JiraBoardSourceProvider(client, {
      secretResolver: fixedSecret,
    });
    const scope = scopedScope();
    scope.integration = {
      binding: {
        enabled: true,
        config: {
          baseUrl: "https://scoped.atlassian.example",
          fieldMap: {
            title: "fields.customitle",
            description: "details",
            priority: "fields.custpriority",
            labels: "customlabels",
            sprint: "customsprint",
          },
        },
      },
    };

    const rows = await provider.intake(scope);

    expect(calls[0].fields).toEqual(
      expect.arrayContaining([
        "summary",
        "description",
        "status",
        "priority",
        "assignee",
        "updated",
        "labels",
        "customitle",
        "details",
        "custpriority",
        "customlabels",
        "customsprint",
      ])
    );
    expect(rows[0]).toMatchObject({
      externalId: "JIRA-7",
      title: "Mapped title",
      description: "Mapped body",
      priority: "high",
      status: "in_review",
      externalStatus: "In Review",
      labels: ["alpha", "beta", "sprint: Active Sprint"],
      externalUrl: "https://scoped.atlassian.example/browse/JIRA-7",
      updatedAt: Date.parse(updated),
    });
  });

  it("knows an issue address of the binding host and refuses another host", async () => {
    const { client } = searchClient([]);
    const provider = new JiraBoardSourceProvider(client, {
      secretResolver: fixedSecret,
    });
    await provider.intake(scopedScope());

    expect(
      provider.knows("https://scoped.atlassian.example/browse/ABC-12")
    ).toBe(true);
    expect(
      provider.knows("https://other.atlassian.example/browse/ABC-12")
    ).toBe(false);
    expect(
      provider.knows("http://scoped.atlassian.example/browse/ABC-12")
    ).toBe(false);
  });

  it("picks tickets by address with one key in search", async () => {
    const { client, calls } = searchClient([
      { key: "ABC-1", fields: { summary: "Found", updated: "2026-12-29T12:00:00.000Z" } },
    ]);
    const provider = new JiraBoardSourceProvider(client, {
      secretResolver: fixedSecret,
    });

    const picked = await provider.pick(
      [
        "https://scoped.atlassian.example/browse/ABC-1",
        "https://scoped.atlassian.example/browse/ABC-2",
      ],
      scopedScope()
    );

    expect(calls).toHaveLength(1);
    expect(calls[0].jql).toBe('key in ("ABC-1", "ABC-2")');
    expect(picked[0]).toMatchObject({
      link: "https://scoped.atlassian.example/browse/ABC-1",
      item: { externalId: "ABC-1", title: "Found" },
    });
    expect(picked[1]).toMatchObject({
      link: "https://scoped.atlassian.example/browse/ABC-2",
      why: "Not found in Jira",
    });
  });

  it("reads the key from the vault before the environment", async () => {
    const envName = "HARNESS_JIRA_TEST_VAULT_TOKEN";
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
        const provider = new JiraBoardSourceProvider(undefined, {
          createClient(config) {
            tokens.push(config?.token);
            return searchClient().client;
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

  it("pick refuses links of another host", async () => {
    const { client, calls } = searchClient([]);
    const provider = new JiraBoardSourceProvider(client, {
      secretResolver: fixedSecret,
    });

    const picked = await provider.pick(
      ["https://other.atlassian.example/browse/ABC-1"],
      scopedScope()
    );

    expect(calls).toHaveLength(0);
    expect(picked).toEqual([
      {
        link: "https://other.atlassian.example/browse/ABC-1",
        why: "Not a Jira issue address",
      },
    ]);
  });
});
