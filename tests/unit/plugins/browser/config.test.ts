import "reflect-metadata";
import { BrowserError } from "../../../../plugins/browser/src/shared/errors";
import { resolveBrowserConfig } from "../../../../plugins/browser/src/backend/config";
import { describe, expect, it } from "vitest";

describe("browser folders (N7)", () => {
  it("never defaults to the current folder", () => {
    expect(() => resolveBrowserConfig({}, "/home/u")).toThrowError(BrowserError);
    const own = resolveBrowserConfig({}, "/home/u", "/home/u/harness");
    expect(own.dataDir).toBe("/home/u/harness/browser");
    expect(own.externalsDir).toBe("/home/u/harness/externals");
    const explicit = resolveBrowserConfig(
      { BROWSER__DATA_DIR: "/d", BROWSER__EXTERNALS_DIR: "/e" },
      "/home/u"
    );
    expect(explicit.dataDir).toBe("/d");
    expect(explicit.externalsDir).toBe("/e");
  });
});
