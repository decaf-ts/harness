/**
 * @module harness-core/ui/provide.spec
 * @summary The harness page transition: entering fade-in duration and opacity-only keyframes, leaving page
 * held hidden, and the reduced-motion case with no visible animation.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { HARNESS_PAGE_TRANSITION_MS, harnessPageTransition } from "./provide";

const originalMatchMedia = window.matchMedia;

const mockReducedMotion = (matches: boolean) => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)" && matches,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
};

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe("harnessPageTransition", () => {
  it("fades the entering page in with opacity only for the transition duration", () => {
    mockReducedMotion(false);
    const enteringEl = document.createElement("div");
    const leavingEl = document.createElement("div");
    const entering = harnessPageTransition(document.createElement("ion-router-outlet"), {
      enteringEl,
      leavingEl,
    }).childAnimations[0];

    expect(entering.elements).toEqual([enteringEl]);
    expect(entering.getDuration()).toBe(HARNESS_PAGE_TRANSITION_MS);
    expect(entering.getDuration()).toBe(110);
    const keyframes = entering.getKeyframes();
    expect(keyframes).toEqual([
      { offset: 0, opacity: "0.01" },
      { offset: 1, opacity: "1" },
    ]);
    expect(keyframes.every((frame) => Object.keys(frame).every((key) => key === "offset" || key === "opacity"))).toBe(
      true
    );
  });

  it("holds the leaving page hidden during the fade so only the entering page shows", () => {
    mockReducedMotion(false);
    const enteringEl = document.createElement("div");
    const leavingEl = document.createElement("div");
    const leaving = harnessPageTransition(document.createElement("ion-router-outlet"), {
      enteringEl,
      leavingEl,
    }).childAnimations[1];

    expect(leaving.elements).toEqual([leavingEl]);
    expect(leaving.getDuration()).toBe(HARNESS_PAGE_TRANSITION_MS);
    expect(leaving.getKeyframes()).toEqual([
      { offset: 0, opacity: "0" },
      { offset: 1, opacity: "0" },
    ]);
  });

  it("returns an empty animation under prefers-reduced-motion: reduce", () => {
    mockReducedMotion(true);
    const animation = harnessPageTransition(document.createElement("ion-router-outlet"), {
      enteringEl: document.createElement("div"),
      leavingEl: document.createElement("div"),
    });

    expect(animation.childAnimations).toEqual([]);
    expect(animation.getKeyframes()).toEqual([]);
    expect(animation.getDuration()).toBe(0);
  });
});
