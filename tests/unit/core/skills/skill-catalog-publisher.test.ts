import "reflect-metadata";
import { renderSkillCatalogUpdate } from "../../../../src/backend/core/skills/SkillCatalogPublisher";
import { describe, it, expect } from "vitest";

describe("renderSkillCatalogUpdate escaping (F3)", () => {
  it("escapes HTML markup in a catalog entry name", () => {
    const rendered = renderSkillCatalogUpdate([
      {
        name: "<script>alert(1)</script>",
        description: "safe description",
        source: "project",
        invocation: { modelInvocable: true, userInvocable: true },
      },
    ]);

    expect(rendered).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(rendered).not.toContain("<script>alert(1)</script>");
  });

  it("escapes HTML markup in a catalog entry description", () => {
    const rendered = renderSkillCatalogUpdate([
      {
        name: "safe-name",
        description: "<img src=x onerror=alert(1)>",
        source: "project",
        invocation: { modelInvocable: true, userInvocable: true },
      },
    ]);

    expect(rendered).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(rendered).not.toContain("<img src=x onerror=alert(1)>");
  });
});
