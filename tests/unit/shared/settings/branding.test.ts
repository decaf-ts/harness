import {
  DEFAULT_BRANDING_SETTINGS,
  DEFAULT_DOCUMENT_TITLE,
  HERO_HEADLINE_MAX_LENGTH,
  normalizeBrandingSettings,
  normalizeBrowserTitle,
  resolveBrandingDocumentTitle,
  validateBrandingPatch,
  validateBrandingUpload,
} from "../../../../src/shared/settings";
import { HarnessError } from "../../../../src/shared/errors";

/** Mirrors the HTML title getter's ASCII-whitespace collapse. */
function documentTitleAfterAssignment(value: string): string {
  return value.replace(/[\t\n\f\r ]+/g, " ").trim();
}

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

  test("the document title collapses whitespace to a fixed point and falls back to Decaf Harness", () => {
    const resolved = resolveBrandingDocumentTitle("My  App");
    expect(resolved).toBe("My App");
    expect(documentTitleAfterAssignment(resolved)).toBe(resolved);
    expect(resolveBrandingDocumentTitle("")).toBe(DEFAULT_DOCUMENT_TITLE);
    expect(resolveBrandingDocumentTitle(" \t ")).toBe(DEFAULT_DOCUMENT_TITLE);
    expect(normalizeBrowserTitle("  My\nApp\t ")).toBe("My App");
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
