import { describe, expect, it } from "vitest";
import {
  NAVIGATOR_DEFAULT_WIDTH,
  clampNavigatorWidth,
  navigatorGeometry,
  navigatorLayoutMode,
} from "./navigator-layout";

describe("navigator layout geometry", () => {
  it("C31 navigator width and layout are fixed", () => {
    expect(NAVIGATOR_DEFAULT_WIDTH).toBe(240);
    expect(navigatorLayoutMode(400)).toBe("side");
    expect(navigatorLayoutMode(399)).toBe("cover");
    expect(navigatorGeometry(800)).toMatchObject({ mode: "side", width: 240, min: 160, max: 480 });
    expect(navigatorGeometry(320)).toMatchObject({ mode: "cover", max: 320 });
    expect(clampNavigatorWidth(100, { min: 160, max: 480 })).toBe(160);
    expect(clampNavigatorWidth(500, { min: 160, max: 480 })).toBe(480);
  });
});
