import { describe, expect } from "vitest";
import "reflect-metadata";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import {
  PROVIDER_TEST_ALLOWLIST_ENV,
  PROVIDER_TEST_TIMEOUT_MS,
  detectFastModels,
  providerModelsEndpoint,
  providerTestAllowlist,
  testProviderConnection,
  listProviderModels,
  requireProviderAddress,
} from "../../src/backend/services/connection-test";
import {
  ProviderEgressError,
  ProviderValidationError,
} from "../../src/shared/errors";

interface CapturedCall {
  url: string;
  init: RequestInit;
}

function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function captureFetch(
  handler: (url: string, init: RequestInit) => Promise<Response>
): { fetchImpl: typeof fetch; calls: CapturedCall[] } {
  const calls: CapturedCall[] = [];
  const fetchImpl = (async (input: any, init: RequestInit = {}) => {
    const url = typeof input === "string" ? input : String(input);
    calls.push({ url, init });
    return handler(url, init);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

const PUBLIC_BASE = "https://93.184.216.34/v1";

describe("connection-test base URL and endpoint derivation", () => {
  it.each([
    ["another scheme", "ftp://93.184.216.34/v1"],
    ["embedded credentials", "https://user:pass@93.184.216.34/v1"],
    ["query string", "https://93.184.216.34/v1?key=1"],
    ["fragment", "https://93.184.216.34/v1#frag"],
    ["invalid", "https://"],
    ["empty", ""],
  ])("rejects an invalid provider base URL (%s)", (_label, value) => {
    expect(() => requireProviderAddress(value)).toThrow(
      ProviderValidationError
    );
  });

  it("accepts a plain http base URL", () => {
    expect(requireProviderAddress("http://93.184.216.34/v1")).toBe("http://93.184.216.34/v1");
  });

  it("accepts a clean https base URL", () => {
    expect(requireProviderAddress(PUBLIC_BASE)).toBe(
      `${PUBLIC_BASE}`
    );
  });

  it("derives only the /models path from the stored base", () => {
    expect(providerModelsEndpoint(new URL(PUBLIC_BASE)).toString()).toBe(
      `${PUBLIC_BASE}/models`
    );
    expect(
      providerModelsEndpoint(
        new URL("https://93.184.216.34/api/openai/v1/")
      ).toString()
    ).toBe("https://93.184.216.34/api/openai/v1/models");
  });

  it("parses the operator allowlist defensively", () => {
    expect(providerTestAllowlist({} as NodeJS.ProcessEnv)).toEqual([]);
    expect(
      providerTestAllowlist({
        [PROVIDER_TEST_ALLOWLIST_ENV]: " localhost, 127.0.0.1 , [::1],localhost, ",
      } as unknown as NodeJS.ProcessEnv)
    ).toEqual(["localhost", "127.0.0.1", "::1"]);
  });

  it("exposes the documented 8 second timeout default", () => {
    expect(PROVIDER_TEST_TIMEOUT_MS).toBe(8_000);
  });
});

describe("fast-tier model detection", () => {
  it("reads service_tiers ids priority and fast, legacy speed tiers and supportsFastMode", () => {
    expect(
      detectFastModels({
        data: [
          { id: "priority-id", service_tiers: [{ id: "priority" }] },
          { id: "fast-id", service_tiers: [{ id: "fast" }] },
          { id: "named", service_tiers: [{ name: "Fast" }] },
          { id: "legacy", additional_speed_tiers: ["fast"] },
          { id: "claude", supportsFastMode: true },
          { id: "plain", service_tiers: [{ id: "default" }] },
        ],
      })
    ).toEqual(["priority-id", "fast-id", "named", "legacy", "claude"]);
  });
});

describe("connection-test egress negatives", () => {
  it.each([
    ["link-local", "https://169.254.10.10/v1"],
    ["link-local v6", "http://[fe80::1]/v1"],
    ["IPv6 metadata", "http://[fd00:ec2::254]/v1"],
    ["metadata address", "https://169.254.169.254/latest/meta-data"],
    ["metadata hostname", "https://metadata.google.internal/v1"],
  ])("blocks a %s target by default without a request", async (_label, baseUrl) => {
    const { fetchImpl, calls } = captureFetch(async () => jsonResponse({}));

    await expect(
      testProviderConnection({ providerId: "p", baseUrl, fetchImpl, env: {} as NodeJS.ProcessEnv })
    ).rejects.toBeInstanceOf(ProviderEgressError);
    expect(calls).toHaveLength(0);
  });

  it.each([
    ["loopback v4", "http://127.0.0.1:11434/v1"],
    ["loopback v6", "http://[::1]:11434/v1"],
    ["rfc1918 10/8", "http://10.1.2.3/v1"],
    ["rfc1918 172.16/12", "https://172.16.5.5/v1"],
    ["rfc1918 192.168/16", "http://192.168.0.5:8080/v1"],
  ])("reaches a %s provider with no operator setting", async (_label, baseUrl) => {
    const { fetchImpl, calls } = captureFetch(async () => jsonResponse({ data: [] }));
    const result = await testProviderConnection({
      providerId: "p",
      baseUrl,
      fetchImpl,
      env: {} as NodeJS.ProcessEnv,
    });
    expect(result.ok).toBe(true);
    expect(calls.map((call) => call.url)).toEqual([`${baseUrl}/models`]);
  });

  it.each([
    ["only the local network", ["192.168.0.9"], true],
    ["a link-local address", ["169.254.1.1"], false],
    ["a local and a link-local address", ["127.0.0.1", "169.254.169.254"], false],
  ])("judges a name that resolves to %s", async (_label, addresses, reached) => {
    const { fetchImpl, calls } = captureFetch(async () => jsonResponse({ data: [] }));
    const run = testProviderConnection({
      providerId: "p",
      baseUrl: "http://models.lan/v1",
      fetchImpl,
      env: {} as NodeJS.ProcessEnv,
      resolveHost: async () => addresses.map((address) => ({ address, family: 4 })),
    });
    if (reached) await expect(run).resolves.toMatchObject({ ok: true });
    else await expect(run).rejects.toBeInstanceOf(ProviderEgressError);
    expect(calls).toHaveLength(reached ? 1 : 0);
  });

  it.each([
    ["a metadata name on a private address", "http://metadata.google.internal/v1", "10.0.0.1"],
    ["a metadata name on a metadata IPv6", "http://metadata.google.internal/v1", "fd20:ce::254"],
    ["a metadata IPv6 literal", "http://[fd20:ce::254]/v1", "fd20:ce::254"],
    ["the pod identity IPv6 literal", "http://[fd00:ec2::23]/v1", "fd00:ec2::23"],
  ])("refuses %s without a request", async (_label, baseUrl, address) => {
    const { fetchImpl, calls } = captureFetch(async () => jsonResponse({}));
    await expect(
      testProviderConnection({
        providerId: "p",
        baseUrl,
        fetchImpl,
        env: {} as NodeJS.ProcessEnv,
        resolveHost: async () => [{ address, family: address.includes(":") ? 6 : 4 }],
      })
    ).rejects.toBeInstanceOf(ProviderEgressError);
    expect(calls).toHaveLength(0);
  });

  it("lists the models of a server on this machine over http", async () => {
    const server = createServer((request, response) => {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ data: request.url === "/v1/models" ? [{ id: "local" }] : [] }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    try {
      const { port } = server.address() as AddressInfo;
      const result = await listProviderModels({
        providerId: "p",
        baseUrl: `http://127.0.0.1:${port}/v1`,
        env: {} as NodeJS.ProcessEnv,
      });
      expect(result.models).toEqual([{ id: "local" }]);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("rejects another scheme before any egress check", async () => {
    const { fetchImpl, calls } = captureFetch(async () => jsonResponse({}));
    await expect(
      testProviderConnection({
        providerId: "p",
        baseUrl: "ftp://93.184.216.34/v1",
        fetchImpl,
        env: {} as NodeJS.ProcessEnv,
      })
    ).rejects.toBeInstanceOf(ProviderValidationError);
    expect(calls).toHaveLength(0);
  });

  it("permits an explicit loopback dev endpoint from the operator allowlist", async () => {
    const { fetchImpl, calls } = captureFetch(async () =>
      jsonResponse({ data: [{ id: "m1" }] })
    );

    const result = await testProviderConnection({
      providerId: "dev",
      baseUrl: "https://127.0.0.1:8443/v1",
      fetchImpl,
      env: {
        [PROVIDER_TEST_ALLOWLIST_ENV]: "127.0.0.1",
      } as unknown as NodeJS.ProcessEnv,
    });

    expect(result).toMatchObject({
      ok: true,
      status: 200,
      models: 1,
      url: "https://127.0.0.1:8443/v1/models",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://127.0.0.1:8443/v1/models");
    expect(calls[0].init.method).toBe("GET");
    expect((calls[0].init.headers as Record<string, string>).accept).toBe(
      "application/json"
    );
    expect((calls[0].init.headers as Record<string, string>).authorization).toBeUndefined();
  });

  it("refuses redirects so no other host is reached", async () => {
    const { fetchImpl, calls } = captureFetch(async () =>
      new Response(null, {
        status: 302,
        headers: { location: "https://169.254.169.254/latest/meta-data" },
      })
    );

    const result = await testProviderConnection({
      providerId: "p",
      baseUrl: PUBLIC_BASE,
      fetchImpl,
      env: {} as NodeJS.ProcessEnv,
    });

    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/redirect/i);
    expect(result.status).toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it("requests only the stored base URL plus the derived /models path", async () => {
    const { fetchImpl, calls } = captureFetch(async () => jsonResponse({ data: [] }));

    const result = await testProviderConnection({
      providerId: "p",
      baseUrl: "https://93.184.216.34/api/openai/v1/",
      fetchImpl,
      env: {} as NodeJS.ProcessEnv,
    });

    expect(result.url).toBe("https://93.184.216.34/api/openai/v1/models");
    expect(calls.map((call) => call.url)).toEqual([
      "https://93.184.216.34/api/openai/v1/models",
    ]);
  });

  it("bounds a hanging request with the abort timeout", async () => {
    const fetchImpl = ((_url: string, init: RequestInit = {}) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init.signal as AbortSignal | undefined;
        const abort = () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        };
        if (signal?.aborted) abort();
        else signal?.addEventListener("abort", abort, { once: true });
      })) as unknown as typeof fetch;

    const result = await testProviderConnection({
      providerId: "slow",
      baseUrl: PUBLIC_BASE,
      timeoutMs: 1_000,
      fetchImpl,
      env: {} as NodeJS.ProcessEnv,
    });

    expect(result.ok).toBe(false);
    expect(result.timedOut).toBe(true);
    expect(result.reason).toContain("timed out after 1000ms");
  });

  it("reports success with status, latency, and model count", async () => {
    const { fetchImpl } = captureFetch(async () =>
      jsonResponse({ data: [{ id: "a" }, { id: "b" }] })
    );

    const result = await testProviderConnection({
      providerId: "p",
      baseUrl: PUBLIC_BASE,
      fetchImpl,
      env: {} as NodeJS.ProcessEnv,
    });

    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
    expect(result.models).toBe(2);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(result.url).toBe(`${PUBLIC_BASE}/models`);
  });
});

describe("connection-test credential handling", () => {
  it.each([401, 403])(
    "returns a secret-safe failure for status %i",
    async (status) => {
      const { fetchImpl, calls } = captureFetch(async () =>
        jsonResponse({ error: "denied" }, status)
      );

      const result = await testProviderConnection({
        providerId: "p",
        baseUrl: PUBLIC_BASE,
        credentialRef: "${credential:PROVIDER_TEST_KEY}",
        resolveCredential: async () => "sk-live-SECRET",
        fetchImpl,
        env: {} as NodeJS.ProcessEnv,
      });

      expect(result.ok).toBe(false);
      expect(result.status).toBe(status);
      expect(result.reason).toContain("rejected");
      expect(JSON.stringify(result)).not.toContain("sk-live-SECRET");
      expect((calls[0].init.headers as Record<string, string>).authorization).toBe(
        "Bearer sk-live-SECRET"
      );
    }
  );

  it("returns a secret-safe failure for a 5xx response", async () => {
    const { fetchImpl } = captureFetch(async () =>
      jsonResponse({ error: "boom" }, 500)
    );

    const result = await testProviderConnection({
      providerId: "p",
      baseUrl: PUBLIC_BASE,
      fetchImpl,
      env: {} as NodeJS.ProcessEnv,
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe(500);
    expect(result.reason).toContain("500");
  });

  it("rejects raw key material as a credential reference", async () => {
    const { fetchImpl, calls } = captureFetch(async () => jsonResponse({}));

    await expect(
      testProviderConnection({
        providerId: "p",
        baseUrl: PUBLIC_BASE,
        credentialRef: "sk-live-raw",
        resolveCredential: async () => "sk-live-raw",
        fetchImpl,
        env: {} as NodeJS.ProcessEnv,
      })
    ).rejects.toBeInstanceOf(ProviderValidationError);
    expect(calls).toHaveLength(0);
  });

  it("fails closed when the credential reference resolves to nothing", async () => {
    const { fetchImpl, calls } = captureFetch(async () => jsonResponse({}));

    await expect(
      testProviderConnection({
        providerId: "p",
        baseUrl: PUBLIC_BASE,
        credentialRef: "${credential:PROVIDER_TEST_KEY}",
        resolveCredential: async () => "",
        fetchImpl,
        env: {} as NodeJS.ProcessEnv,
      })
    ).rejects.toBeInstanceOf(ProviderEgressError);
    expect(calls).toHaveLength(0);
  });

  it.each(["sk-invalid key", "sk-a\nb"])(
    "[C36-send] refuses the referenced key %j on test and on listing without a request",
    async (key) => {
      const { fetchImpl, calls } = captureFetch(async () => jsonResponse({}));
      const options = {
        providerId: "p",
        baseUrl: PUBLIC_BASE,
        credentialRef: "${credential:PROVIDER_TEST_KEY}",
        resolveCredential: async () => key,
        fetchImpl,
        env: {} as NodeJS.ProcessEnv,
      };

      for (const request of [testProviderConnection, listProviderModels]) {
        await expect(request(options)).rejects.toBeInstanceOf(ProviderEgressError);
      }
      expect(calls).toHaveLength(0);
    }
  );
});

describe("connection-test listing reasons", () => {
  it.each([401, 403, 500])(
    "C40 the listing says why it failed: status %i",
    async (status) => {
      const { fetchImpl } = captureFetch(async () => jsonResponse({ error: "no" }, status));

      const result = await listProviderModels({
        providerId: "p",
        baseUrl: PUBLIC_BASE,
        apiKey: "sk-live-SECRET",
        fetchImpl,
        env: {} as NodeJS.ProcessEnv,
      });

      expect(result.supported).toBe(true);
      expect(result.models).toEqual([]);
      expect(result.status).toBe(status);
      expect(result.timedOut).toBeUndefined();
      expect(JSON.stringify(result)).not.toContain("sk-live-SECRET");
    }
  );

  it("C40 the listing says why it failed: no answer in time", async () => {
    const fetchImpl = ((_url: string, init: RequestInit = {}) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init.signal as AbortSignal | undefined;
        const abort = () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        };
        if (signal?.aborted) abort();
        else signal?.addEventListener("abort", abort, { once: true });
      })) as unknown as typeof fetch;

    const result = await listProviderModels({
      providerId: "p",
      baseUrl: PUBLIC_BASE,
      timeoutMs: 1_000,
      fetchImpl,
      env: {} as NodeJS.ProcessEnv,
    });

    expect(result.supported).toBe(true);
    expect(result.models).toEqual([]);
    expect(result.timedOut).toBe(true);
    expect(result.status).toBeUndefined();
  });

  it("C40 the listing says why it failed: address not reached, and with a user refused", async () => {
    const { fetchImpl } = captureFetch(async () => {
      throw new TypeError("fetch failed");
    });

    const unreached = await listProviderModels({
      providerId: "p",
      baseUrl: PUBLIC_BASE,
      fetchImpl,
      env: {} as NodeJS.ProcessEnv,
    });

    expect(unreached.supported).toBe(true);
    expect(unreached.models).toEqual([]);
    expect(unreached.status).toBeUndefined();
    expect(unreached.timedOut).toBeUndefined();
    expect(unreached.reason).toContain("could not be reached");

    await expect(
      listProviderModels({
        providerId: "p",
        baseUrl: "https://user:pass@93.184.216.34/v1",
        fetchImpl,
        env: {} as NodeJS.ProcessEnv,
      })
    ).rejects.toBeInstanceOf(ProviderValidationError);
  });
});
