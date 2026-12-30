import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = path.resolve(__dirname, "../../..");

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

describe("integration test setup", () => {
  it("C10 npm run test:integration builds plugin workspaces first and README documents it", () => {
    const pkg = JSON.parse(read("package.json")) as {
      scripts: Record<string, string>;
    };
    // The red-gates delivery builds the client page in the same hook when it is missing or older
    // than the frontend and plugin UI sources, so a fresh clone passes the two remote suites.
    expect(pkg.scripts["pretest:integration"]).toBe("npm run build:plugins && node bin/client-build-if-stale.mjs");
    expect(pkg.scripts["test:integration"]).toContain("vitest");
    expect(pkg.scripts["test:integration"]).not.toContain("build:plugins");

    const readme = read("README.md");
    expect(readme).toContain("test:integration");
    expect(readme).toContain("pretest:integration");
    expect(readme).toContain("build:plugins");
    expect(readme).toMatch(/npx vitest[^.]*build:plugins/s);
  });
});
