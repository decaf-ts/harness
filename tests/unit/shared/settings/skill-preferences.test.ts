import {
  DEFAULT_SKILL_PREFERENCES,
  formatValidationError,
  normalizeSkillPreferences,
  validationFieldForMessage,
} from "../../../../src/shared/settings";
import { HarnessError } from "../../../../src/shared/errors";
import { describe, it, expect } from "vitest";

function rejection(input: unknown): HarnessError {
  try {
    normalizeSkillPreferences(input);
  } catch (error) {
    if (error instanceof HarnessError) return error;
    throw error;
  }
  throw new Error(
    `Expected normalizeSkillPreferences(${JSON.stringify(input)}) to throw`
  );
}

describe("skills settings preferences", () => {
  it("[C20] an absent skills group reads as the defaults", () => {
    expect(normalizeSkillPreferences(undefined)).toEqual({
      catalogDescriptionMaxLength: 500,
      excludedSkills: [],
      customRoots: [],
      watch: true,
    });
    expect(normalizeSkillPreferences(null)).toEqual(
      DEFAULT_SKILL_PREFERENCES
    );
    expect(normalizeSkillPreferences({})).toEqual({
      catalogDescriptionMaxLength: 500,
      excludedSkills: [],
      customRoots: [],
      watch: true,
    });
  });

  it("[C31] the skills limits accept the boundaries and reject one past them with field messages", () => {
    const low = rejection({ catalogDescriptionMaxLength: 2 });
    expect(low.code).toBe(400);
    expect(low.message).toContain("catalogDescriptionMaxLength");
    expect(validationFieldForMessage(formatValidationError(low.message))).toBe(
      "catalogDescriptionMaxLength"
    );

    const high = rejection({ catalogDescriptionMaxLength: 2001 });
    expect(high.code).toBe(400);
    expect(high.message).toContain("catalogDescriptionMaxLength");

    expect(
      normalizeSkillPreferences({ catalogDescriptionMaxLength: 3 })
        .catalogDescriptionMaxLength
    ).toBe(3);
    expect(
      normalizeSkillPreferences({ catalogDescriptionMaxLength: 2000 })
        .catalogDescriptionMaxLength
    ).toBe(2000);

    const twoHundred = Array.from({ length: 200 }, (_, i) => `skill-${i}`);
    expect(
      normalizeSkillPreferences({ excludedSkills: twoHundred }).excludedSkills
    ).toHaveLength(200);
    const tooManyNames = rejection({
      excludedSkills: [...twoHundred, "skill-200"],
    });
    expect(tooManyNames.code).toBe(400);
    expect(tooManyNames.message).toContain("excludedSkills");
    expect(validationFieldForMessage(formatValidationError(tooManyNames.message))).toBe(
      "excludedSkills"
    );

    const twentyRoots = Array.from(
      { length: 20 },
      (_, i) => `/tmp/skill-root-${i}`
    );
    expect(
      normalizeSkillPreferences({ customRoots: twentyRoots }).customRoots
    ).toHaveLength(20);
    const tooManyRoots = rejection({
      customRoots: [...twentyRoots, "/tmp/skill-root-20"],
    });
    expect(tooManyRoots.code).toBe(400);
    expect(tooManyRoots.message).toContain("customRoots");
    expect(validationFieldForMessage(formatValidationError(tooManyRoots.message))).toBe("customRoots");

    const badName = rejection({ excludedSkills: ["Bad_Name"] });
    expect(badName.code).toBe(400);
    expect(badName.message).toContain("excludedSkills");

    const relativeRoot = rejection({ customRoots: ["relative/dir"] });
    expect(relativeRoot.code).toBe(400);
    expect(relativeRoot.message).toContain("customRoots");

    const badWatch = rejection({ watch: "yes" });
    expect(badWatch.code).toBe(400);
    expect(badWatch.message).toContain("watch");
    expect(validationFieldForMessage(formatValidationError(badWatch.message))).toBe("watch");
  });

  it("accepts a complete valid group", () => {
    expect(
      normalizeSkillPreferences({
        catalogDescriptionMaxLength: "250",
        excludedSkills: ["review-pr", "only-user"],
        customRoots: ["/opt/skills", "C:\\skills"],
        watch: false,
      })
    ).toEqual({
      catalogDescriptionMaxLength: 250,
      excludedSkills: ["review-pr", "only-user"],
      customRoots: ["/opt/skills", "C:\\skills"],
      watch: false,
    });
  });
});
