/**
 * @module harness-board-jira/tests/unit/provider-intake
 * @summary Unit coverage for scoped versus unscoped Jira intake: scoped
 * configuration propagation, credential resolution through the secret
 * reference, environment isolation, failure on missing/disabled integration
 * bindings, and the injected-client backward-compatibility path.
 */

import { describe, expect, vi } from "vitest";
import "reflect-metadata";
import type { JiraServiceConfig } from "@decaf-ts/integrations/io/jira";
import type { BoardIntakeScope } from "../../src/contracts.js";
import { JiraBoardSourceProvider } from "../../src/provider.js";

const SECRET = "jira-scoped-token-value";

interface SearchInput {
  jql: string;
  maxResults?: number;
  fields?: string[];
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
    expect(calls[0]).toMatchObject({ maxResults: 50 });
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
      maxResults: 25,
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

  it("derives the scoped JQL from projectKey/projectKeys and caps maxResults", async () => {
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
      jql: 'project = "SCOPED" order by created DESC',
      maxResults: 100,
    });
    expect(calls[1]).toMatchObject({
      jql: 'project in ("ALPHA", "BETA") order by created DESC',
      maxResults: 50,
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
});
