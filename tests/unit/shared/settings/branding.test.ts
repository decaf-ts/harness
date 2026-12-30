import {
  DEFAULT_DOCUMENT_TITLE,
  brandingVersions,
  normalizeBrowserTitle,
  resolveBrandingDocumentTitle,
  validateBrandingUpload,
} from "../../../../src/shared/settings";
import { HarnessError } from "../../../../src/shared/errors";
import { describe, test, expect } from "vitest";

/** Mirrors the HTML title getter's ASCII-whitespace collapse. */
function documentTitleAfterAssignment(value: string): string {
  return value.replace(/[\t\n\f\r ]+/g, " ").trim();
}

describe("branding rules", () => {
  test("reads the stored asset versions, zero when unset or invalid", () => {
    expect(brandingVersions(undefined)).toEqual({ logoVersion: 0, faviconVersion: 0 });
    expect(brandingVersions({ heroHeadline: "x", logoVersion: 3, faviconVersion: -1 })).toEqual({
      logoVersion: 3,
      faviconVersion: 0,
    });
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
