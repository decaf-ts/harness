/**
 * @module tests/unit/storyboard-guide-scenario.test
 * @description Structural invariants for the harness click-by-click user-guide
 * storyboard scenario.
 * @summary Every step must carry a real target, copy, an interaction action and
 * a "why"; routes must be real application routes; and the scenario/step
 * defaults must be the new spotlight + callout guide strategies.
 *
 * The scenario is an umbrella-only artifact: it imports the sibling
 * `for-angular` sources directly, so it can only be compiled when the harness is
 * checked out next to `for-angular` (the decaf-ts umbrella). The suite skips
 * cleanly in a standalone harness checkout instead of failing resolution.
 */

import { existsSync } from "fs";
import { resolve } from "path";
import { describe, it, expect, beforeAll } from "vitest";

const UMBRELLA_ROOT = resolve(__dirname, "../../..");
const SIBLING_FOR_ANGULAR = resolve(
  UMBRELLA_ROOT,
  "for-angular/src/storyboard/components/storyboard-tutorial/storyboard-tutorial.focus.ts"
);
const IN_UMBRELLA = existsSync(SIBLING_FOR_ANGULAR);
const SUPPORTED_ACTIONS = new Set(["click", "drag", "input", "keys"]);

async function loadPath(relativeToUnit: string): Promise<any> {
  const target = resolve(__dirname, relativeToUnit);
  const loaded = await import(`${target}`);
  return loaded?.default ?? loaded;
}

if (!IN_UMBRELLA) {
  describe.skip("harness user-guide storyboard scenario (requires the sibling for-angular checkout)", () => {
    it("is skipped outside the decaf-ts umbrella", () => {
      expect(IN_UMBRELLA).toBe(false);
    });
  });
} else {
  describe("harness user-guide storyboard scenario", () => {
    let GUIDE_SCENARIO: any;
    let GUIDE_STEPS: any[];
    let SPOTLIGHT: any;
    let CALLOUT: any;
    let countsByChapter: () => Record<string, number>;
    let SpotlightFocusStrategy: any;
    let GuideCalloutMessageStrategy: any;

    beforeAll(async () => {
      const scenario = await loadPath("../../workdocs/user-guide/storyboard.scenario");
      GUIDE_SCENARIO = scenario.GUIDE_SCENARIO;
      GUIDE_STEPS = scenario.GUIDE_STEPS;
      SPOTLIGHT = scenario.SPOTLIGHT;
      CALLOUT = scenario.CALLOUT;
      countsByChapter = scenario.countsByChapter;

      const focus = await loadPath(
        "../../../for-angular/src/storyboard/components/storyboard-tutorial/storyboard-tutorial.focus"
      );
      const message = await loadPath(
        "../../../for-angular/src/storyboard/components/storyboard-tutorial/storyboard-tutorial.message"
      );
      SpotlightFocusStrategy = focus.SpotlightFocusStrategy;
      GuideCalloutMessageStrategy = message.GuideCalloutMessageStrategy;
    });

    it("declares steps and a flattened step list", () => {
      expect(GUIDE_SCENARIO.steps.length).toBeGreaterThan(0);
      expect(GUIDE_STEPS).toHaveLength(GUIDE_SCENARIO.steps.length);
    });

    it("uses the spotlight focus and callout message strategies as defaults", () => {
      expect(GUIDE_SCENARIO.focus).toBeInstanceOf(SpotlightFocusStrategy);
      expect(GUIDE_SCENARIO.message).toBeInstanceOf(GuideCalloutMessageStrategy);
      expect(SPOTLIGHT).toBeInstanceOf(SpotlightFocusStrategy);
      expect(CALLOUT).toBeInstanceOf(GuideCalloutMessageStrategy);
      expect(SPOTLIGHT.name).toBe("spotlight");
      expect(CALLOUT.name).toBe("callout");

      for (const step of GUIDE_STEPS) {
        expect(step.focus).toBeInstanceOf(SpotlightFocusStrategy);
        expect(step.message).toBeInstanceOf(GuideCalloutMessageStrategy);
      }
    });

    it("keeps step ids unique and every step inside a chapter", () => {
      const seen = new Set<string>();
      const duplicates: string[] = [];
      const unchaptered: string[] = [];
      for (const step of GUIDE_STEPS) {
        if (seen.has(step.id)) duplicates.push(step.id);
        seen.add(step.id);
        if (!step.data?.chapter?.trim()) unchaptered.push(step.id);
      }
      expect(duplicates).toEqual([]);
      expect(unchaptered).toEqual([]);
    });

    it("accounts for every step in the per-chapter counts", () => {
      const total = Object.values(countsByChapter()).reduce((sum, count) => sum + count, 0);
      expect(total).toBe(GUIDE_STEPS.length);
    });

    it("marks the last step as final", () => {
      expect(GUIDE_STEPS.filter((step) => step.final).length).toBeGreaterThanOrEqual(1);
      expect(GUIDE_STEPS[GUIDE_STEPS.length - 1].final).toBe(true);
    });

    it("gives every step a complete, actioned, real-route guide definition", () => {
      const failures: string[] = [];
      for (const step of GUIDE_STEPS) {
        const id = step.id;
        if (typeof step.target !== "string" || !step.target.trim()) {
          failures.push(`${id}: target`);
        }
        if (!step.title?.trim()) failures.push(`${id}: title`);
        if (!step.content?.trim()) failures.push(`${id}: content`);
        if (!step.data?.why?.trim()) failures.push(`${id}: data.why`);
        if (!step.data?.action?.trim()) failures.push(`${id}: data.action`);

        const action = step.action;
        if (!action) {
          failures.push(`${id}: step.action`);
        } else {
          if (!SUPPORTED_ACTIONS.has(action.type)) failures.push(`${id}: action.type=${action.type}`);
          if (typeof action.selector !== "string" || !action.selector.trim()) {
            failures.push(`${id}: action.selector`);
          }
        }

        if (typeof step.route !== "string") {
          failures.push(`${id}: route`);
        } else {
          if (!step.route.startsWith("/")) failures.push(`${id}: route=${step.route}`);
          if (/-fixture/.test(step.route)) failures.push(`${id}: fixture route=${step.route}`);
        }
      }
      expect(failures).toEqual([]);
    });
  });
}
