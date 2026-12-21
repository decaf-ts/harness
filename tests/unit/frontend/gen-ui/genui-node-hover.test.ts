import { genuiNodeTheme } from "../../../../src/ui/gen-ui/components/genui-node/theme";

describe("GenUI table row hover theme", () => {
  it("C30 GenUI table base carries the light and dark hover utilities", () => {
    const base = genuiNodeTheme.tableCellBase;
    expect(base).toContain("hover:bg-gray-50");
    expect(base).toContain("dark:hover:bg-white/5");
    expect(base).not.toContain("#");
    expect(base).not.toContain("rgb(");
  });
});
