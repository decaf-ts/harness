jest.mock("@decaf-ts/for-angular/charts", () => ({ ECHART_PRESET_NAMES: [] }));

import { genuiTextBlockId } from "../../../../src/ui/gen-ui/fence";

const fence = (payload: Record<string, unknown>, language = "decaf-ui"): string =>
  ["```" + language, JSON.stringify(payload), "```"].join("\n");

const FIRST = fence({ items: [{ type: "input", id: "first", label: "First" }] });
const SECOND = fence({ items: [{ type: "input", id: "second", label: "Second" }] });

describe("genuiTextBlockId", () => {
  it("is stable across the live and replay shapes of the same text part", () => {
    const livePartText = ["Here are the fields:", FIRST].join("\n");
    const replayPartText = ["Here are the fields:", FIRST].join("\n");

    expect(genuiTextBlockId(livePartText)).not.toBeNull();
    expect(genuiTextBlockId(livePartText)).toBe(genuiTextBlockId(replayPartText));
  });

  it("ignores prose before and trailing tokens streamed after the closed fence", () => {
    const closed = `Intro\n${FIRST}`;
    const withTrailingProse = `${closed}\n\nMore text still streaming`;

    expect(genuiTextBlockId(withTrailingProse)).toBe(genuiTextBlockId(closed));
  });

  it("distinguishes different fence payloads and legacy dsh-ui labels", () => {
    expect(genuiTextBlockId(FIRST)).not.toBe(genuiTextBlockId(SECOND));
    expect(genuiTextBlockId(fence({ items: [{ type: "text", content: "hi" }] }, "dsh-ui"))).toBe(
      genuiTextBlockId(fence({ items: [{ type: "text", content: "hi" }] }, "decaf-ui"))
    );
  });

  it("combines every closed fence of a multi-fence text part deterministically", () => {
    const both = `${FIRST}\n\n${SECOND}`;

    expect(genuiTextBlockId(both)).not.toBeNull();
    expect(genuiTextBlockId(both)).toBe(genuiTextBlockId(both));
    expect(genuiTextBlockId(both)).not.toBe(genuiTextBlockId(FIRST));
  });

  it("returns null while the fence is unclosed or the text carries no GenUI fence", () => {
    expect(genuiTextBlockId("plain text")).toBeNull();
    expect(genuiTextBlockId("```decaf-ui\n{\"items\":[]}")).toBeNull();
  });
});
