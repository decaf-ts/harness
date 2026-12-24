/**
 * @module harness-board-jira/tests/unit/provider-hardening
 * @summary Regression coverage for the SAA-3656 security hardening: the
 * default environment-backed secret resolver enforces the Jira/Atlassian
 * secret namespace (without echoing rejected names), a scoped `baseUrl` or
 * `siteUrl` must be a valid https URL without embedded credentials or a
 * loopback/private/link-local/metadata host, and project keys are validated
 * before they are interpolated into the derived JQL.
 */

import { Mock, describe, expect, vi } from "vitest";
import "reflect-metadata";
import * as dns from "node:dns/promises";
import type { JiraServiceConfig } from "@decaf-ts/integrations/io/jira";
import type { BoardIntakeScope } from "../../src/contracts.js";
import { JiraBoardSourceProvider } from "../../src/provider.js";

vi.mock("node:dns/promises", async () => {
  const actual = await vi.importActual<typeof import("node:dns/promises")>("node:dns/promises");
  return Object.assign({}, actual, { lookup: vi.fn(actual.lookup) });
});

const actualDns =
  await vi.importActual<typeof import("node:dns/promises")>("node:dns/promises");

const SECRET = "jira-hardening-token-value";

const DISALLOWED_SECRET_NAMES = [
  "PAPERCLIP_API_KEY",
  "ENCRYPTION_KEY",
  "DATABASE_URL",
  "HARNESS__AUTH__TOKEN",
];

const ALLOWED_SECRET_NAMES = [
  "JIRA_HARDENING_TOKEN",
  "ATLASSIAN_HARDENING_TOKEN",
  "HARNESS_JIRA_HARDENING_TOKEN",
  "jira_lowercase_token",
  "atlassian_lowercase_token",
  "harness_jira_lowercase_token",
];

const UNSAFE_HOSTS = [
  "https://localhost/path",
  "https://api.localhost/path",
  "https://localhost.localdomain/path",
  "https://127.0.0.1/path",
  "https://10.1.2.3/path",
  "https://172.16.5.4/path",
  "https://192.168.1.2/path",
  "https://169.254.169.254/latest/meta-data",
  "https://100.64.0.1/path",
  "https://[::1]/path",
  "https://metadata.google.internal/path",
];

// SAA-3668 F-B: IPv4-in-IPv6 and trailing-dot encodings that evaded the
// literal host guard before SAA-3656. Each must be decoded/canonicalized and
// rejected as loopback/private/link-local before a client is built.
const SSRF_BYPASS_ENCODINGS = [
  "https://[::ffff:169.254.169.254]/",
  "https://[::ffff:127.0.0.1]/",
  "https://[::ffff:10.0.0.1]/",
  "https://[::ffff:192.168.1.1]/",
  "https://[::ffff:0:127.0.0.1]/",
  "https://[::ffff:0a00:1]/",
  "https://[64:ff9b::127.0.0.1]/",
  "https://localhost./",
  "https://metadata.google.internal./",
  "https://0x7f000001/",
  "https://0177.0.0.1/",
  "https://2130706433/",
  "https://127.1/",
];

const DNS_ALIAS_HOSTS = ["127.0.0.1.nip.io", "localtest.me"];

const PUBLIC_HOSTS = [
  "https://api.github.example.com",
  "https://8.8.8.8",
  "https://[2606:4700:4700::1111]",
];

const DNS_PROBE_TIMEOUT_MS = 4000;

interface DnsRecord {
  address: string;
  family: number;
}

async function realLoopbackRecords(
  hostname: string
): Promise<DnsRecord[] | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const records = await Promise.race([
      actualDns.lookup(hostname, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("dns-probe-timeout")),
          DNS_PROBE_TIMEOUT_MS
        );
      }),
    ]);
    return records.some((record) => record.address === "127.0.0.1")
      ? records
      : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function mockNextLookup(records: DnsRecord[]): void {
  (dns.lookup as unknown as Mock).mockResolvedValueOnce(records);
}

const INVALID_PROJECT_KEYS = [
  "1ABC",
  "AB-C",
  "AB C",
  'AB"C',
  "AB\\C",
  "AB.C",
  "_ABC",
  "AB\nC",
];

interface SearchInput {
  jql: string;
  maxResults?: number;
  fields?: string[];
}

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

function searchClient(): {
  calls: SearchInput[];
  client: { search(input: SearchInput): Promise<unknown> };
} {
  const calls: SearchInput[] = [];
  const client = {
    async search(input: SearchInput): Promise<unknown> {
      calls.push(input);
      return { issues: [] };
    },
  };
  return { calls, client };
}

function captureClient(): {
  configs: Array<JiraServiceConfig | undefined>;
  createClient: (config: JiraServiceConfig | undefined) => {
    search(input: SearchInput): Promise<unknown>;
  };
} {
  const configs: Array<JiraServiceConfig | undefined> = [];
  const { client } = searchClient();
  return {
    configs,
    createClient(config: JiraServiceConfig | undefined) {
      configs.push(config);
      return client;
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

describe("Jira provider secret namespace hardening (unit)", () => {
  it.each(DISALLOWED_SECRET_NAMES)(
    "rejects the disallowed secret %s without echoing it",
    async (name) => {
      const { configs, createClient } = captureClient();
      const provider = new JiraBoardSourceProvider(undefined, {
        createClient,
      });

      const error = await rejection(
        provider.intake(scopedScope({}, `secretRef:${name}`))
      );

      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toMatch(
        /permitted secret namespace/i
      );
      expect((error as Error).message).not.toContain(name);
      expect(configs).toHaveLength(0);
    }
  );

  it.each(DISALLOWED_SECRET_NAMES)(
    "rejects the disallowed ${credential:%s} token without echoing it",
    async (name) => {
      const { createClient } = captureClient();
      const provider = new JiraBoardSourceProvider(undefined, {
        createClient,
      });

      const error = await rejection(
        provider.intake(scopedScope({}, `\${credential:${name}}`))
      );

      expect((error as Error).message).toMatch(
        /permitted secret namespace/i
      );
      expect((error as Error).message).not.toContain(name);
    }
  );

  it.each(ALLOWED_SECRET_NAMES)(
    "resolves the allowed secret %s (namespace is case-insensitive)",
    async (name) => {
      process.env[name] = SECRET;
      try {
        const { configs, createClient } = captureClient();
        const provider = new JiraBoardSourceProvider(undefined, {
          createClient,
        });

        await provider.intake(scopedScope({}, `secretRef:${name}`));

        expect(configs).toHaveLength(1);
        expect(configs[0]?.token).toBe(SECRET);
      } finally {
        delete process.env[name];
      }
    }
  );

  it("leaves an injected secretResolver seam unconstrained by the namespace", async () => {
    const references: string[] = [];
    const { configs, createClient } = captureClient();
    const provider = new JiraBoardSourceProvider(undefined, {
      createClient,
      secretResolver: {
        async resolve(reference: string): Promise<string> {
          references.push(reference);
          return SECRET;
        },
      },
    });

    await provider.intake(
      scopedScope({}, "secretRef:PAPERCLIP_API_KEY")
    );

    expect(references).toEqual(["secretRef:PAPERCLIP_API_KEY"]);
    expect(configs[0]?.token).toBe(SECRET);
  });

  it("honors an explicit allowedSecretPrefixes override", async () => {
    process.env.CUSTOM_JIRA_TOKEN = SECRET;
    try {
      const { configs, createClient } = captureClient();
      const provider = new JiraBoardSourceProvider(undefined, {
        createClient,
        allowedSecretPrefixes: ["CUSTOM_"],
      });

      await provider.intake(
        scopedScope({}, "secretRef:CUSTOM_JIRA_TOKEN")
      );
      expect(configs[0]?.token).toBe(SECRET);

      const error = await rejection(
        provider.intake(scopedScope({}, "secretRef:JIRA_HARDENING_TOKEN"))
      );
      expect((error as Error).message).toMatch(
        /permitted secret namespace/i
      );
    } finally {
      delete process.env.CUSTOM_JIRA_TOKEN;
    }
  });
});

describe("Jira provider baseUrl/siteUrl hardening (unit)", () => {
  it.each(["baseUrl", "siteUrl"] as const)(
    "allows a safe https %s",
    async (field) => {
      const { configs, createClient } = captureClient();
      const provider = new JiraBoardSourceProvider(undefined, {
        createClient,
      });
      const url = "https://scoped.atlassian.example";

      await provider.intake(scopedScope({ [field]: url }));

      expect(configs[0]?.baseUrl).toBe(url);
    }
  );

  it.each(PUBLIC_HOSTS)(
    "allows the public host %s by default",
    async (url) => {
      const { configs, createClient } = captureClient();
      const provider = new JiraBoardSourceProvider(undefined, {
        createClient,
      });

      await provider.intake(scopedScope({ baseUrl: url }));

      expect(configs[0]?.baseUrl).toBe(url);
    }
  );

  it("allows an http private host only when both opt-ins are set", async () => {
    const { configs, createClient } = captureClient();
    const provider = new JiraBoardSourceProvider(undefined, {
      createClient,
      allowHttpBaseUrl: true,
      allowPrivateBaseUrl: true,
    });
    const url = "http://127.0.0.1:8080/rest";

    await provider.intake(scopedScope({ baseUrl: url }));

    expect(configs[0]?.baseUrl).toBe(url);
  });

  it.each(["baseUrl", "siteUrl"] as const)(
    "rejects a %s that does not parse as a URL",
    async (field) => {
      const { createClient } = captureClient();
      const provider = new JiraBoardSourceProvider(undefined, {
        createClient,
      });

      const error = await rejection(
        provider.intake(scopedScope({ [field]: "not a url" }))
      );

      expect((error as Error).message).toMatch(/valid URL/i);
    }
  );

  it.each(["baseUrl", "siteUrl"] as const)(
    "rejects an http %s by default",
    async (field) => {
      const { createClient } = captureClient();
      const provider = new JiraBoardSourceProvider(undefined, {
        createClient,
      });

      const error = await rejection(
        provider.intake(
          scopedScope({ [field]: "http://scoped.atlassian.example" })
        )
      );

      expect((error as Error).message).toMatch(/must use https/i);
    }
  );

  it.each(["baseUrl", "siteUrl"] as const)(
    "allows an http %s only with the allowHttpBaseUrl override",
    async (field) => {
      const { configs, createClient } = captureClient();
      const provider = new JiraBoardSourceProvider(undefined, {
        createClient,
        allowHttpBaseUrl: true,
      });
      const url = "http://scoped.atlassian.example";

      await provider.intake(scopedScope({ [field]: url }));

      expect(configs[0]?.baseUrl).toBe(url);
    }
  );

  it.each([
    "https://user:pass@scoped.atlassian.example",
    "https://user@scoped.atlassian.example",
  ])("rejects embedded credentials in %s", async (url) => {
    const { createClient } = captureClient();
    const provider = new JiraBoardSourceProvider(undefined, {
      createClient,
    });

    const error = await rejection(provider.intake(scopedScope({ baseUrl: url })));

    expect((error as Error).message).toMatch(/must not embed credentials/i);
  });

  it.each(UNSAFE_HOSTS)(
    "rejects the unsafe host in %s by default",
    async (url) => {
      const { configs, createClient } = captureClient();
      const provider = new JiraBoardSourceProvider(undefined, {
        createClient,
      });

      const error = await rejection(
        provider.intake(scopedScope({ baseUrl: url }))
      );

      expect((error as Error).message).toMatch(
        /loopback, private, or link-local/i
      );
      expect(configs).toHaveLength(0);
    }
  );

  it.each(SSRF_BYPASS_ENCODINGS)(
    "rejects the SAA-3668 F-B encoding %s by default",
    async (baseUrl) => {
      const { configs, createClient } = captureClient();
      const provider = new JiraBoardSourceProvider(undefined, {
        createClient,
      });

      const error = await rejection(
        provider.intake(scopedScope({ baseUrl }))
      );

      expect((error as Error).message).toMatch(
        /loopback, private, or link-local/i
      );
      expect(configs).toHaveLength(0);
    }
  );

  it.each(DNS_ALIAS_HOSTS)(
    "rejects the DNS-alias host %s before building a client",
    async (host) => {
      const records = await realLoopbackRecords(host);
      if (!records) {
        console.warn(
          `skipping DNS-alias assertion: ${host} did not resolve to 127.0.0.1 in this environment`
        );
        return;
      }
      mockNextLookup(records);

      const { configs, createClient } = captureClient();
      const provider = new JiraBoardSourceProvider(undefined, {
        createClient,
      });

      const error = await rejection(
        provider.intake(scopedScope({ baseUrl: `https://${host}/` }))
      );

      expect((error as Error).message).toMatch(
        /loopback, private, or link-local/i
      );
      expect(configs).toHaveLength(0);
    }
  );

  it("allows a private/loopback host with the allowPrivateBaseUrl override", async () => {
    const { configs, createClient } = captureClient();
    const provider = new JiraBoardSourceProvider(undefined, {
      createClient,
      allowPrivateBaseUrl: true,
    });
    const url = "https://localhost:8443/rest";

    await provider.intake(scopedScope({ siteUrl: url }));

    expect(configs[0]?.baseUrl).toBe(url);
  });

  it("still requires https on a private host when only allowPrivateBaseUrl is set", async () => {
    const { createClient } = captureClient();
    const provider = new JiraBoardSourceProvider(undefined, {
      createClient,
      allowPrivateBaseUrl: true,
    });

    const error = await rejection(
      provider.intake(scopedScope({ baseUrl: "http://127.0.0.1/rest" }))
    );

    expect((error as Error).message).toMatch(/must use https/i);
  });
});

describe("Jira provider project-key and JQL hardening (unit)", () => {
  function providerWithCapture(): {
    provider: JiraBoardSourceProvider;
    calls: SearchInput[];
  } {
    const { calls, client } = searchClient();
    const provider = new JiraBoardSourceProvider(undefined, {
      createClient() {
        return client;
      },
    });
    return { provider, calls };
  }

  it.each(INVALID_PROJECT_KEYS)(
    "throws for the invalid projectKey %j",
    async (key) => {
      const { provider, calls } = providerWithCapture();

      const error = await rejection(
        provider.intake(scopedScope({ projectKey: key }))
      );

      expect((error as Error).message).toMatch(
        /may contain only letters, digits, and underscores/i
      );
      expect(calls).toHaveLength(0);
    }
  );

  it.each(INVALID_PROJECT_KEYS)(
    "throws for an invalid entry in projectKeys (%j)",
    async (key) => {
      const { provider, calls } = providerWithCapture();

      const error = await rejection(
        provider.intake(scopedScope({ projectKeys: ["VALID", key] }))
      );

      expect((error as Error).message).toMatch(
        /may contain only letters, digits, and underscores/i
      );
      expect(calls).toHaveLength(0);
    }
  );

  it("derives a correctly quoted JQL from a valid projectKey", async () => {
    const { provider, calls } = providerWithCapture();

    await provider.intake(scopedScope({ projectKey: "ABC_123" }));

    expect(calls).toHaveLength(1);
    expect(calls[0].jql).toBe(
      'project = "ABC_123" order by created DESC'
    );
  });

  it("derives a correctly quoted JQL from multiple valid projectKeys", async () => {
    const { provider, calls } = providerWithCapture();

    await provider.intake(
      scopedScope({ projectKeys: ["ALPHA", "BETA_2"] })
    );

    expect(calls).toHaveLength(1);
    expect(calls[0].jql).toBe(
      'project in ("ALPHA", "BETA_2") order by created DESC'
    );
  });

  it.each(['AB"C', "AB\\C"])(
    "rejects the escape-sensitive project key %j so derived JQL cannot be injected",
    async (key) => {
      const { provider, calls } = providerWithCapture();

      const error = await rejection(
        provider.intake(scopedScope({ projectKey: key }))
      );

      expect((error as Error).message).toMatch(
        /may contain only letters, digits, and underscores/i
      );
      expect(calls).toHaveLength(0);
    }
  );
});
