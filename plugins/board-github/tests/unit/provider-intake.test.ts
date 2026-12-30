/**
 * @module harness-board-github/tests/unit/provider-intake
 * @summary Unit coverage for scoped versus unscoped GitHub intake: scoped
 * configuration propagation, credential resolution through the secret
 * reference, environment isolation, failure on missing/disabled integration
 * bindings, and the injected-client backward-compatibility path.
 */

import { describe, expect, vi } from "vitest";
import "reflect-metadata";
import type { GithubServiceConfig } from "@decaf-ts/integrations/devops/github";
import type { BoardIntakeScope } from "../../src/contracts.js";
import { GithubBoardSourceProvider } from "../../src/provider.js";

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
      externalId: "2",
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
});
