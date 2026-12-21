import {
  DEFAULT_BRANDING_SETTINGS,
  HERO_HEADLINE_MAX_LENGTH,
  normalizeBrandingSettings,
  validateBrandingPatch,
  validateBrandingUpload,
} from "../../../../src/shared/settings";
import { HarnessError } from "../../../../src/shared/errors";

describe("branding rules", () => {
  test("C21 the hero headline accepts 80 characters and rejects 81", () => {
    const eighty = "a".repeat(HERO_HEADLINE_MAX_LENGTH);
    expect(normalizeBrandingSettings({ heroHeadline: eighty }).heroHeadline).toBe(
      eighty
    );
    expect(validateBrandingPatch({ heroHeadline: eighty }).heroHeadline).toBe(
      eighty
    );
    expect(normalizeBrandingSettings({ heroHeadline: "" }).heroHeadline).toBe("");
    expect(() =>
      normalizeBrandingSettings({ heroHeadline: "a".repeat(81) })
    ).toThrow("Hero headline must be at most 80 characters");
    expect(() =>
      validateBrandingPatch({ heroHeadline: "a".repeat(81) })
    ).toThrow("Hero headline must be at most 80 characters");
  });

  test("C26 blank harness name and app title are stored empty", () => {
    const patch = validateBrandingPatch({
      harnessName: "   ",
      appTitle: "\t \n",
    });
    expect(patch.harnessName).toBe("");
    expect(patch.appTitle).toBe("");
    const normalized = normalizeBrandingSettings({
      harnessName: "   ",
      appTitle: "  ",
    });
    expect(normalized.harnessName).toBe("");
    expect(normalized.appTitle).toBe("");
    expect(normalizeBrandingSettings(undefined)).toEqual(DEFAULT_BRANDING_SETTINGS);
  });

  test("validateBrandingUpload enforces targets, media types and caps", () => {
    const png = Buffer.alloc(16, 1).toString("base64");
    expect(
      validateBrandingUpload("logo", "image/png", png).contentType
    ).toBe("image/png");
    expect(
      validateBrandingUpload("favicon", "image/x-icon", png).target
    ).toBe("favicon");
    expect(() =>
      validateBrandingUpload("logo", "image/x-icon", png)
    ).toThrow(/Unsupported media type/);
    expect(() =>
      validateBrandingUpload("favicon", "image/gif", png)
    ).toThrow(/Unsupported media type/);
    expect(() =>
      validateBrandingUpload("logo", "image/png", "not base64!")
    ).toThrow(/valid base64/);

    const atCap = Buffer.alloc(524288, 1).toString("base64");
    expect(validateBrandingUpload("logo", "image/png", atCap).size).toBe(524288);
    const overCap = Buffer.alloc(524289, 1).toString("base64");
    let error: unknown;
    try {
      validateBrandingUpload("logo", "image/png", overCap);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).code).toBe(413);
  });
});
