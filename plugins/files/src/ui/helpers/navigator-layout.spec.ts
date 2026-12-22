import { describe, expect, it } from "vitest";
import {
  NAVIGATOR_DEFAULT_WIDTH,
  NAVIGATOR_MIN_WIDTH,
  clampNavigatorWidth,
  navigatorGeometry,
  navigatorLayoutMode,
} from "./navigator-layout";

describe("navigator layout geometry", () => {
  it("C31 navigator geometry and layout follow the dsh breakpoints", () => {
    expect(NAVIGATOR_DEFAULT_WIDTH).toBe(260);
    expect(NAVIGATOR_MIN_WIDTH).toBe(180);

    expect(navigatorLayoutMode(560)).toBe("push");
    expect(navigatorLayoutMode(559)).toBe("overlay");
    expect(navigatorLayoutMode(400)).toBe("overlay");
    expect(navigatorLayoutMode(399)).toBe("fill");

    const wide = navigatorGeometry(800);
    expect(wide.mode).toBe("push");
    expect(wide.width).toBe(260);
    expect(wide.min).toBe(180);
    expect(wide.max).toBe(464);

    const medium = navigatorGeometry(500);
    expect(medium.mode).toBe("overlay");
    expect(medium.max).toBe(380);

    const narrow = navigatorGeometry(320);
    expect(narrow.mode).toBe("fill");
    expect(narrow.width).toBe(260);

    expect(clampNavigatorWidth(100, { min: 180, max: 464 })).toBe(180);
    expect(clampNavigatorWidth(500, { min: 180, max: 464 })).toBe(464);
    expect(clampNavigatorWidth(300, { min: 180, max: 464 })).toBe(300);
  });
});
