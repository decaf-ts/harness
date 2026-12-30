import {
  assertSafeRemoteTarget,
  isBlockedHostname,
  isPrivateIpAddress,
  normalizeRemoteImageUrl,
} from "../../../../plugins/modlens/src/net/network";
import {
  ModlensBlockedTargetError,
  ModlensImageError,
} from "../../../../plugins/modlens/src/errors";
import { describe, it, expect } from "vitest";

describe("modlens SSRF guard: hostname policy", () => {
  it("blocks loopback and cloud metadata hostnames", () => {
    for (const hostname of [
      "localhost",
      "LOCALHOST",
      "app.localhost",
      "deep.app.localhost",
      "metadata.google.internal",
    ]) {
      expect(isBlockedHostname(hostname)).toBe(true);
      expect(() => isBlockedHostname(hostname)).not.toThrow();
    }
  });

  it("accepts ordinary public hostnames and rejects empty input", () => {
    expect(isBlockedHostname("example.com")).toBe(false);
    expect(isBlockedHostname("images.example.org")).toBe(false);
    expect(isBlockedHostname("")).toBe(true);
    expect(isBlockedHostname("   ")).toBe(true);
  });
});

describe("modlens SSRF guard: IP address policy", () => {
  it("blocks private and reserved IPv4 literals", () => {
    for (const ip of [
      "127.0.0.1",
      "10.0.0.1",
      "169.254.169.254",
      "192.168.0.1",
      "100.64.0.1",
      "0.0.0.0",
      "172.16.5.4",
      "198.18.0.1",
      "224.0.0.1",
      "255.255.255.255",
    ]) {
      expect(isPrivateIpAddress(ip)).toBe(true);
    }
  });

  it("accepts public IPv4 literals", () => {
    for (const ip of ["8.8.8.8", "93.184.216.34", "1.1.1.1"]) {
      expect(isPrivateIpAddress(ip)).toBe(false);
    }
  });

  it("blocks IPv6 loopback, link-local, ULA, multicast and v4-mapped private addresses", () => {
    for (const ip of [
      "::",
      "::1",
      "fe80::1",
      "fc00::1",
      "fdff:ffff::1",
      "ff02::1",
      "2001:db8::1",
      "::ffff:127.0.0.1",
      "::ffff:10.1.2.3",
    ]) {
      expect(isPrivateIpAddress(ip)).toBe(true);
    }
  });

  it("treats unparseable values as private so callers fail closed", () => {
    expect(isPrivateIpAddress("not-an-address")).toBe(true);
    expect(isPrivateIpAddress("999.1.1.1")).toBe(true);
  });
});

describe("modlens SSRF guard: target assertion", () => {
  it("rejects blocked hostnames and literal private targets", async () => {
    for (const url of [
      "http://localhost/image.png",
      "http://app.localhost/image.png",
      "http://metadata.google.internal/latest/meta-data",
      "http://127.0.0.1/image.png",
      "http://10.0.0.1/image.png",
      "http://169.254.169.254/latest/meta-data",
      "http://192.168.0.1/image.png",
      "http://100.64.0.1/image.png",
      "http://0.0.0.0/image.png",
      "http://[::1]/image.png",
      "http://[fe80::1]/image.png",
      "http://[fc00::1]/image.png",
      "http://[::ffff:127.0.0.1]/image.png",
    ]) {
      await expect(assertSafeRemoteTarget(new URL(url))).rejects.toBeInstanceOf(
        ModlensBlockedTargetError
      );
    }
  });

  it("accepts a public literal target without a DNS lookup", async () => {
    const pinned = await assertSafeRemoteTarget(
      new URL("http://93.184.216.34/image.png")
    );

    expect(pinned.hostname).toBe("93.184.216.34");
    expect(pinned.address).toBe("93.184.216.34");
    expect(pinned.family).toBe(4);
  });

  it("keeps the rejection message actionable about local files", async () => {
    let error: unknown;
    try {
      await assertSafeRemoteTarget(new URL("http://127.0.0.1/image.png"));
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(ModlensBlockedTargetError);
    expect((error as Error).message).toContain("save it to a file");
  });
});

describe("modlens image URL normalization", () => {
  it("accepts http and https URLs and trims surrounding whitespace", () => {
    expect(normalizeRemoteImageUrl(" https://example.com/a.png ").href).toBe(
      "https://example.com/a.png"
    );
    expect(normalizeRemoteImageUrl("http://example.com/a.png").protocol).toBe(
      "http:"
    );
  });

  it("rejects missing, invalid, non-http and credential-bearing URLs", () => {
    for (const input of ["", "   ", "not a url", "file:///etc/passwd", "ftp://example.com/a.png", "https://user:pass@example.com/a.png"]) {
      expect(() => normalizeRemoteImageUrl(input)).toThrow(ModlensImageError);
    }
  });
});
