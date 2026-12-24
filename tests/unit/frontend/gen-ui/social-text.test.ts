import "@angular/compiler";
import { LINKEDIN_FOLD, LINKEDIN_POST_LIMIT, X_POST_LIMIT, X_URL_WEIGHT, countLinkedInChars, countXChars, findXUrls, linkedInFold, normalizeXText, xCharStatus, xDisplayUrl } from "../../../../plugins/gen-ui/src/ui/helpers/social-text";
import { describe, it, expect } from "vitest";

describe("X weighted counting", () => {
  it("uses the official twitter-text v3 weights and limits", () => {
    expect(X_POST_LIMIT).toBe(280);
    expect(X_URL_WEIGHT).toBe(23);
  });

  it("counts every URL as 23 characters regardless of real length", () => {
    expect(countXChars("https://a.co")).toBe(23);
    expect(countXChars("https://example.com/a/very/long/path/that/is/shortened")).toBe(23);
    expect(xCharStatus("https://example.com/x").remaining).toBe(280 - 23);
  });

  it("weighs CJK and emoji sequences with X's rules", () => {
    expect(countXChars("hello")).toBe(5);
    expect(countXChars("日本語")).toBe(6);
    expect(countXChars("👨‍👩‍👧‍👦")).toBe(2);
  });

  it("classifies ok, near, over, invalid and empty states", () => {
    expect(xCharStatus("hello")).toMatchObject({ level: "ok", valid: true, empty: false });
    expect(xCharStatus("")).toMatchObject({ level: "ok", empty: true, valid: false });
    expect(xCharStatus("a".repeat(260))).toMatchObject({ level: "near", remaining: 20, valid: true });
    expect(xCharStatus("a".repeat(281))).toMatchObject({ level: "over", remaining: -1, valid: false });
    expect(xCharStatus("a\uFFFEb")).toMatchObject({ level: "invalid", valid: false });
  });

  it("honours a custom premium limit without changing URL weight", () => {
    expect(xCharStatus("a".repeat(300), 1000).level).toBe("ok");
    expect(countXChars("https://example.com/x")).toBe(23);
  });

  it("finds and displays auto-linked URLs the way X does", () => {
    const urls = findXUrls("Read example.com and https://example.com/x.");
    expect(urls.map((entry) => entry.url)).toEqual(["example.com", "https://example.com/x"]);
    expect(urls[0]).toMatchObject({ start: 5, end: 16 });
    expect(xDisplayUrl("https://www.example.com/a/very/long/path/that/goes/on")).toBe(
      "example.com/a/very/long/path/…",
    );
    expect(xDisplayUrl("https://a.co")).toBe("a.co");
  });

  it("normalises X text to NFC", () => {
    expect(normalizeXText("e\u0301")).toBe("\u00e9");
  });
});

describe("LinkedIn counting and fold estimate", () => {
  it("counts code points, not UTF-16 units", () => {
    expect(countLinkedInChars("abc")).toBe(3);
    expect(countLinkedInChars("😀")).toBe(1);
    expect(countLinkedInChars("a😀b")).toBe(3);
  });

  it("keeps a short post fully visible on both devices", () => {
    const text = "Short post that comfortably fits the preview.";
    const desktop = linkedInFold(text, "desktop");
    expect(desktop).toMatchObject({ truncated: false, cutBy: null, visible: text, totalChars: text.length });
    expect(linkedInFold(text, "mobile").truncated).toBe(false);
  });

  it("cuts long posts against the desktop and mobile budgets", () => {
    const text = "word ".repeat(60).trim();
    const desktop = linkedInFold(text, "desktop");
    const mobile = linkedInFold(text, "mobile");

    expect(desktop.truncated).toBe(true);
    expect(mobile.truncated).toBe(true);
    expect(desktop.cutBy).toBe("chars");
    expect(mobile.cutBy).toBe("chars");
    expect(desktop.visibleChars).toBeLessThanOrEqual(LINKEDIN_FOLD.desktop.chars);
    expect(mobile.visibleChars).toBeLessThanOrEqual(LINKEDIN_FOLD.mobile.chars);
    expect(desktop.visibleChars).toBeGreaterThan(mobile.visibleChars);
  });

  it("cuts on the line budget when blank lines spend whole lines", () => {
    const text = `${"a".repeat(60)}\n\n\n${"b".repeat(60)}`;
    expect(linkedInFold(text, "desktop")).toMatchObject({ truncated: true, cutBy: "lines" });
  });

  it("does not show a fold that would hide only trailing whitespace", () => {
    expect(linkedInFold(`${"x".repeat(180)}\n\n`, "desktop").truncated).toBe(false);
  });

  it("exposes LinkedIn's hard post limit", () => {
    expect(LINKEDIN_POST_LIMIT).toBe(3000);
  });
});
