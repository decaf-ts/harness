/**
 * @module tests/unit/plugins/open-in-app/icons.test
 * @description Own-icon resolution proofs.
 */
import { resolveAppIcon } from "../../../../plugins/open-in-app/src/backend/icons.js";
import type { DiscoveredApp } from "../../../../plugins/open-in-app/src/backend/discovery.js";
import { MemoryFs } from "./support.js";
import { describe, test, expect } from "vitest";

function app(iconPath: string | null): DiscoveredApp {
  return {
    id: "app.desktop",
    name: "App",
    kind: "editor",
    iconPath,
    launch: { kind: "linux-desktop", exec: "app %f", terminal: false, desktopPath: "/x", icon: null },
  };
}

describe("open-in-app own icon resolution", () => {
  test("resolves png, svg and ico bytes with their content type and null otherwise", async () => {
    const fs = new MemoryFs();
    fs.addFile("/icons/app.png", new Uint8Array([1, 2, 3]));
    fs.addFile("/icons/app.svg", "<svg/>");
    fs.addFile("/icons/app.ico", new Uint8Array([4, 5]));
    expect(await resolveAppIcon(app("/icons/app.png"), { fs })).toEqual({
      bytes: new Uint8Array([1, 2, 3]),
      contentType: "image/png",
    });
    const svg = await resolveAppIcon(app("/icons/app.svg"), { fs });
    expect(svg?.contentType).toBe("image/svg+xml");
    expect(Buffer.from(svg!.bytes).toString("utf8")).toBe("<svg/>");
    expect((await resolveAppIcon(app("/icons/app.ico"), { fs }))?.contentType).toBe(
      "image/x-icon"
    );
    expect(await resolveAppIcon(app(null), { fs })).toBeNull();
    expect(await resolveAppIcon(app("/icons/missing.png"), { fs })).toBeNull();
    expect(await resolveAppIcon(app("/icons/app.bmp"), { fs })).toBeNull();
  });

  test("converts icns through the injected converter and falls back to null", async () => {
    const fs = new MemoryFs();
    fs.addFile("/icons/app.icns", new Uint8Array([9]));
    const converted = await resolveAppIcon(app("/icons/app.icns"), {
      fs,
      convertIcns: async () => new Uint8Array([7, 8]),
    });
    expect(converted).toEqual({
      bytes: new Uint8Array([7, 8]),
      contentType: "image/png",
    });
    expect(
      await resolveAppIcon(app("/icons/app.icns"), {
        fs,
        convertIcns: async () => null,
      })
    ).toBeNull();
  });
});
