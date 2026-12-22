import { describe, expect, it } from "vitest";
import { resolveWorkspaceLink } from "./markdown-media";

describe("links of a preview", () => {
  it("resolves against the folder of the file and never leaves the workspace", () => {
    expect(resolveWorkspaceLink("docs/a/readme.md", "../img/x%20y.png?v=1#f")).toBe("docs/img/x y.png");
    expect(resolveWorkspaceLink("docs/readme.md", "/LICENSE")).toBe("LICENSE");
    for (const href of ["../../etc/passwd", "https://x", "#top", "//host/x"]) {
      expect(resolveWorkspaceLink("docs/readme.md", href), href).toBeNull();
    }
  });
});
