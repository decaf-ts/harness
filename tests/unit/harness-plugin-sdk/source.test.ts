/**
 * @module harness-plugin-sdk/tests/unit/source
 * @summary The one guard of source addresses: a server inside the network of
 * the person passes only with the person's word, metadata and link-local
 * addresses never pass, and every address uses https.
 */
import * as dns from "node:dns/promises";
import { describe, expect, it, vi } from "vitest";
import { safeBaseUrl } from "../../../harness-plugin-sdk/src/source";

vi.mock("node:dns/promises", async () => {
  const actual = await vi.importActual<typeof import("node:dns/promises")>(
    "node:dns/promises"
  );
  return Object.assign({}, actual, { lookup: vi.fn(actual.lookup) });
});

async function refusal(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error: unknown) {
    return error as Error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

describe("the guard of source addresses", () => {
  it("refuses the inside of the network without the word of the person, and metadata always", async () => {
    const inside = [
      "https://10.1.2.3/path",
      "https://172.16.5.4/path",
      "https://192.168.1.2/path",
      "https://100.64.0.1/path",
      "https://[fc00::1]/path",
      "https://localhost/path",
      "https://127.0.0.1/path",
      "https://[::1]/path",
    ];
    for (const address of inside) {
      const refused = await refusal(safeBaseUrl(address, { service: "GitHub" }));
      expect(refused.message, address).toMatch(/must not target/i);
      expect(await safeBaseUrl(address, { service: "GitHub", network: true })).toBe(address);
    }

    const never = [
      "https://0.0.0.0/path",
      "https://169.254.169.254/latest/meta-data",
      "https://[fe80::1]/path",
      "https://[ff02::1]/path",
      "https://metadata.google.internal/path",
      "https://metadata.amazonaws.com/path",
      "https://metadata.azure.internal/path",
      "https://localhost.localdomain/path",
      "https://api.localhost/path",
      "https://[::ffff:169.254.169.254]/",
    ];
    for (const address of never) {
      for (const network of [false, true]) {
        const refused = await refusal(
          safeBaseUrl(address, { service: "GitHub", network })
        );
        expect(refused.message, `${address} (network ${network})`).toMatch(
          /must not target/i
        );
      }
    }

    const publicAddress = "https://8.8.8.8/path";
    expect(await safeBaseUrl(publicAddress, { service: "GitHub" })).toBe(publicAddress);
    expect(
      await safeBaseUrl(publicAddress, { service: "GitHub", network: true })
    ).toBe(publicAddress);

    for (const network of [false, true]) {
      const refused = await refusal(
        safeBaseUrl("http://gitlab.example/path", { service: "GitLab", network })
      );
      expect(refused.message).toMatch(/must use https/i);
    }
  });

  it("refuses a name of the internet that resolves inside without the word of the person", async () => {
    (dns.lookup as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([
      { address: "10.0.0.5", family: 4 },
    ]);
    const address = "https://git.internal.example/path";
    const refused = await refusal(safeBaseUrl(address, { service: "GitLab" }));
    expect(refused.message).toMatch(/must not target/i);
    expect(await safeBaseUrl(address, { service: "GitLab", network: true })).toBe(address);

    (dns.lookup as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([
      { address: "169.254.169.254", family: 4 },
    ]);
    const metadata = await refusal(
      safeBaseUrl(address, { service: "GitLab", network: true })
    );
    expect(metadata.message).toMatch(/must not target/i);

    (dns.lookup as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([
      { address: "10.0.0.5", family: 4 },
    ]);
    expect(await safeBaseUrl(address, { service: "GitLab", network: true })).toBe(address);
  });
});
