import { describe, it, expect, vi, beforeEach } from "vitest";

const { lookup } = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup }));

import {
  assertSafeRemoteTarget,
  isPrivateIpAddress,
} from "../../../../plugins/modlens/src/net/network";
import { ModlensBlockedTargetError } from "../../../../plugins/modlens/src/errors";

const BLOCKED_EMBEDDED = [
  // IPv4-mapped
  "::ffff:169.254.169.254",
  "::ffff:127.0.0.1",
  "0:0:0:0:0:ffff:a9fe:a9fe",
  "::FFFF:10.0.0.1",
  // NAT64 64:ff9b::/96 and local-use 64:ff9b:1::/48
  "64:ff9b::a9fe:a9fe",
  "64:FF9B::169.254.169.254",
  "0064:ff9b:0000:0000:0000:0000:a9fe:a9fe",
  "64:ff9b::127.0.0.1",
  "64:ff9b:1::a9fe:a9fe",
  // IPv4-compatible ::/96
  "::a9fe:a9fe",
  "::169.254.169.254",
  "0:0:0:0:0:0:A9FE:A9FE",
  "::127.0.0.1",
  // 6to4 2002::/16
  "2002:a9fe:a9fe::",
  "2002:A9FE:A9FE:0:0:0:0:1",
  "2002:7f00:1::1",
  // Teredo 2001::/32 (inverted client address)
  "2001::5601:5601",
  "2001:0:808:808:0:0:80ff:fffe",
  // ISATAP
  "2606:4700::5efe:169.254.169.254",
  // Deprecated site-local fec0::/10
  "fec0::1",
  "fec0::",
  "FEC0::1",
  "feff:ffff:ffff:ffff:ffff:ffff:ffff:ffff",
];

const PUBLIC_ADDRESSES = [
  "8.8.8.8",
  "93.184.216.34",
  "2606:4700:4700::1111",
  "2001:4860:4860::8888",
  "64:ff9b::808:808",
  "2002:808:808::1",
];

describe("modlens SSRF guard uses the shared egress policy", () => {
  beforeEach(() => {
    lookup.mockReset();
  });

  it.each(BLOCKED_EMBEDDED)("blocks %s", (address) => {
    expect(isPrivateIpAddress(address)).toBe(true);
  });

  it.each(PUBLIC_ADDRESSES)("accepts %s", (address) => {
    expect(isPrivateIpAddress(address)).toBe(false);
  });

  it.each([
    "http://[::ffff:169.254.169.254]/image.png",
    "http://[64:ff9b::a9fe:a9fe]/image.png",
    "http://[::a9fe:a9fe]/image.png",
    "http://[2002:a9fe:a9fe::]/image.png",
    "http://[fec0::1]/image.png",
  ])("rejects the bracketed literal in %s", async (url) => {
    await expect(assertSafeRemoteTarget(new URL(url))).rejects.toBeInstanceOf(
      ModlensBlockedTargetError
    );
  });

  it.each([
    "::ffff:169.254.169.254",
    "64:ff9b::a9fe:a9fe",
    "::a9fe:a9fe",
    "2002:a9fe:a9fe::",
    "2001::5601:5601",
    "fec0::1",
  ])("rejects a DNS answer carrying %s", async (address) => {
    lookup.mockResolvedValue([{ address, family: 6 }]);
    await expect(
      assertSafeRemoteTarget(new URL("https://images.example.test/a.png"))
    ).rejects.toBeInstanceOf(ModlensBlockedTargetError);
  });

  it("checks every DNS answer and pins the first public one", async () => {
    lookup.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "64:ff9b::a9fe:a9fe", family: 6 },
    ]);
    await expect(
      assertSafeRemoteTarget(new URL("https://images.example.test/a.png"))
    ).rejects.toBeInstanceOf(ModlensBlockedTargetError);

    lookup.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "2606:4700:4700::1111", family: 6 },
    ]);
    await expect(
      assertSafeRemoteTarget(new URL("https://images.example.test/a.png"))
    ).resolves.toEqual({
      hostname: "images.example.test",
      address: "93.184.216.34",
      family: 4,
    });
  });

  it("accepts a public bracketed literal without a DNS lookup", async () => {
    const pinned = await assertSafeRemoteTarget(
      new URL("https://[2606:4700:4700::1111]/a.png")
    );
    expect(pinned).toEqual({
      hostname: "2606:4700:4700::1111",
      address: "2606:4700:4700::1111",
      family: 6,
    });
    expect(lookup).not.toHaveBeenCalled();
  });
});
