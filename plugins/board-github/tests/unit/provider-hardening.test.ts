/**
 * @module harness-board-github/tests/unit/provider-hardening
 * @summary Regression coverage for the SAA-3656 security hardening: the
 * default environment-backed secret resolver enforces the GitHub secret
 * namespace (without echoing rejected names), and a scoped `baseUrl` must be
 * a valid https URL without embedded credentials or a loopback/private/
 * link-local/metadata host, with explicit opt-in overrides.
 */

import { Mock, describe, expect, vi } from "vitest";
import "reflect-metadata";
import * as dns from "node:dns/promises";
import type { GithubServiceConfig } from "@decaf-ts/integrations/devops/github";
import type { BoardIntakeScope } from "../../src/contracts.js";
import { GithubBoardSourceProvider } from "../../src/provider.js";

vi.mock("node:dns/promises", async () => {
  const actual = await vi.importActual<typeof import("node:dns/promises")>("node:dns/promises");
  return Object.assign({}, actual, { lookup: vi.fn(actual.lookup) });
});

const actualDns =
  await vi.importActual<typeof import("node:dns/promises")>("node:dns/promises");

const SECRET = "github-hardening-token-value";

const DISALLOWED_SECRET_NAMES = [
  "PAPERCLIP_API_KEY",
  "ENCRYPTION_KEY",
  "DATABASE_URL",
  "HARNESS__AUTH__TOKEN",
];

const ALLOWED_SECRET_NAMES = [
  "GITHUB_HARDENING_TOKEN",
  "GH_HARDENING_TOKEN",
  "HARNESS_GITHUB_HARDENING_TOKEN",
  "github_lowercase_token",
  "gh_lowercase_token",
  "harness_github_lowercase_token",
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

function captureClient(): {
  configs: Array<GithubServiceConfig | undefined>;
  createClient: (config: GithubServiceConfig | undefined) => {
    listIssues(): Promise<unknown[]>;
  };
} {
  const configs: Array<GithubServiceConfig | undefined> = [];
  const client = {
    async listIssues(): Promise<unknown[]> {
      return [];
    },
  };
  return {
    configs,
    createClient(config: GithubServiceConfig | undefined) {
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

describe("GitHub provider secret namespace hardening (unit)", () => {
  it.each(DISALLOWED_SECRET_NAMES)(
    "rejects the disallowed secret %s without echoing it",
    async (name) => {
      const { configs, createClient } = captureClient();
      const provider = new GithubBoardSourceProvider(undefined, {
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
      const provider = new GithubBoardSourceProvider(undefined, {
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
        const provider = new GithubBoardSourceProvider(undefined, {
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
    const provider = new GithubBoardSourceProvider(undefined, {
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
    process.env.CUSTOM_GITHUB_TOKEN = SECRET;
    try {
      const { configs, createClient } = captureClient();
      const provider = new GithubBoardSourceProvider(undefined, {
        createClient,
        allowedSecretPrefixes: ["CUSTOM_"],
      });

      await provider.intake(
        scopedScope({}, "secretRef:CUSTOM_GITHUB_TOKEN")
      );
      expect(configs[0]?.token).toBe(SECRET);

      const error = await rejection(
        provider.intake(
          scopedScope({}, "secretRef:GITHUB_HARDENING_TOKEN")
        )
      );
      expect((error as Error).message).toMatch(
        /permitted secret namespace/i
      );
    } finally {
      delete process.env.CUSTOM_GITHUB_TOKEN;
    }
  });
});

describe("GitHub provider baseUrl hardening (unit)", () => {
  it("allows a safe https baseUrl", async () => {
    const { configs, createClient } = captureClient();
    const provider = new GithubBoardSourceProvider(undefined, {
      createClient,
    });

    await provider.intake(
      scopedScope({ baseUrl: "https://api.github.example.com" })
    );

    expect(configs[0]?.baseUrl).toBe("https://api.github.example.com");
  });

  it.each(PUBLIC_HOSTS)(
    "allows the public host %s by default",
    async (baseUrl) => {
      const { configs, createClient } = captureClient();
      const provider = new GithubBoardSourceProvider(undefined, {
        createClient,
      });

      await provider.intake(scopedScope({ baseUrl }));

      expect(configs[0]?.baseUrl).toBe(baseUrl);
    }
  );

  it("allows an http private host only when both opt-ins are set", async () => {
    const { configs, createClient } = captureClient();
    const provider = new GithubBoardSourceProvider(undefined, {
      createClient,
      allowHttpBaseUrl: true,
      allowPrivateBaseUrl: true,
    });

    await provider.intake(
      scopedScope({ baseUrl: "http://127.0.0.1:8080/api" })
    );

    expect(configs[0]?.baseUrl).toBe("http://127.0.0.1:8080/api");
  });

  it("rejects a baseUrl that does not parse as a URL", async () => {
    const { configs, createClient } = captureClient();
    const provider = new GithubBoardSourceProvider(undefined, {
      createClient,
    });

    const error = await rejection(
      provider.intake(scopedScope({ baseUrl: "not a url" }))
    );

    expect((error as Error).message).toMatch(/valid URL/i);
    expect(configs).toHaveLength(0);
  });

  it("rejects an http baseUrl by default", async () => {
    const { createClient } = captureClient();
    const provider = new GithubBoardSourceProvider(undefined, {
      createClient,
    });

    const error = await rejection(
      provider.intake(
        scopedScope({ baseUrl: "http://api.github.example.com" })
      )
    );

    expect((error as Error).message).toMatch(/must use https/i);
  });

  it("allows an http baseUrl only with the allowHttpBaseUrl override", async () => {
    const { configs, createClient } = captureClient();
    const provider = new GithubBoardSourceProvider(undefined, {
      createClient,
      allowHttpBaseUrl: true,
    });

    await provider.intake(
      scopedScope({ baseUrl: "http://api.github.example.com" })
    );

    expect(configs[0]?.baseUrl).toBe("http://api.github.example.com");
  });

  it.each([
    "https://user:pass@api.github.example.com",
    "https://user@api.github.example.com",
  ])("rejects embedded credentials in %s", async (baseUrl) => {
    const { createClient } = captureClient();
    const provider = new GithubBoardSourceProvider(undefined, {
      createClient,
    });

    const error = await rejection(provider.intake(scopedScope({ baseUrl })));

    expect((error as Error).message).toMatch(/must not embed credentials/i);
  });

  it.each(UNSAFE_HOSTS)(
    "rejects the unsafe host in %s by default",
    async (baseUrl) => {
      const { configs, createClient } = captureClient();
      const provider = new GithubBoardSourceProvider(undefined, {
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

  it.each(SSRF_BYPASS_ENCODINGS)(
    "rejects the SAA-3668 F-B encoding %s by default",
    async (baseUrl) => {
      const { configs, createClient } = captureClient();
      const provider = new GithubBoardSourceProvider(undefined, {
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
      const provider = new GithubBoardSourceProvider(undefined, {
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
    const provider = new GithubBoardSourceProvider(undefined, {
      createClient,
      allowPrivateBaseUrl: true,
    });

    await provider.intake(
      scopedScope({ baseUrl: "https://localhost:8443/api" })
    );

    expect(configs[0]?.baseUrl).toBe("https://localhost:8443/api");
  });

  it("still requires https on a private host when only allowPrivateBaseUrl is set", async () => {
    const { createClient } = captureClient();
    const provider = new GithubBoardSourceProvider(undefined, {
      createClient,
      allowPrivateBaseUrl: true,
    });

    const error = await rejection(
      provider.intake(scopedScope({ baseUrl: "http://127.0.0.1/api" }))
    );

    expect((error as Error).message).toMatch(/must use https/i);
  });
});
