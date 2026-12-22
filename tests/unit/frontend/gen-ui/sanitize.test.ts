/**
 * @jest-environment ./tests/unit/frontend/jsdom.environment.cjs
 */
import "@angular/compiler";
import {
  safeHref,
  safeMediaSrc,
  sanitizeSvg,
} from "@harness/gen-ui";
import { sanitizeEChartOption } from "@decaf-ts/for-angular/charts";

function parseSvgDocument(markup: string): Document {
  return new DOMParser().parseFromString(markup, "image/svg+xml");
}

function parseSvg(markup: string): Element {
  return parseSvgDocument(markup).documentElement;
}

describe("safeHref", () => {
  it("accepts http, https, mailto and same-origin relative destinations", () => {
    expect(safeHref("https://example.com/a")).toBe("https://example.com/a");
    expect(safeHref("http://example.com/a")).toBe("http://example.com/a");
    expect(safeHref("mailto:someone@example.com")).toBe("mailto:someone@example.com");
    expect(safeHref("/relative/path")).toBe("/relative/path");
    expect(safeHref("  https://example.com/a  ")).toBe("https://example.com/a");
  });

  it.each([
    ["javascript", "javascript:alert(1)"],
    ["mixed-case javascript", "JaVaScRiPt:alert(1)"],
    ["data", "data:text/html,<script>alert(1)</script>"],
    ["vbscript", "vbscript:msgbox(1)"],
    ["control characters", "java\nscript:alert(1)"],
  ])("rejects a %s destination", (_label, href) => {
    expect(safeHref(href)).toBeNull();
  });

  it("rejects non-string, blank and unresolved values", () => {
    expect(safeHref(null)).toBeNull();
    expect(safeHref(undefined)).toBeNull();
    expect(safeHref(3)).toBeNull();
    expect(safeHref("")).toBeNull();
    expect(safeHref("   ")).toBeNull();
  });
});

describe("safeMediaSrc", () => {
  it("accepts only http(s) media sources (absolute or same-origin relative)", () => {
    expect(safeMediaSrc("https://cdn.example/x.png")).toBe("https://cdn.example/x.png");
    expect(safeMediaSrc("http://cdn.example/x.png")).toBe("http://cdn.example/x.png");
    expect(safeMediaSrc("/assets/x.png")).toBe("/assets/x.png");
  });

  it.each([
    ["mailto", "mailto:someone@example.com"],
    ["javascript", "javascript:alert(1)"],
    ["data", "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="],
    ["vbscript", "vbscript:msgbox(1)"],
    ["control characters", "https://cdn.example/\nx.png"],
  ])("rejects a %s source", (_label, src) => {
    expect(safeMediaSrc(src)).toBeNull();
  });

  it("rejects non-string values", () => {
    expect(safeMediaSrc(null)).toBeNull();
    expect(safeMediaSrc({})).toBeNull();
  });
});

describe("sanitizeSvg", () => {
  it("keeps allowlisted svg geometry and attributes", () => {
    const cleaned = sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#fff"/><path d="M0 0h24v24H0z"/></svg>',
    );
    const svg = parseSvg(cleaned);

    expect(svg.localName.toLowerCase()).toBe("svg");
    expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(svg.querySelector("circle")?.getAttribute("r")).toBe("10");
    expect(svg.querySelector("circle")?.getAttribute("fill")).toBe("#fff");
    expect(svg.querySelector("path")?.getAttribute("d")).toBe("M0 0h24v24H0z");
  });

  it("strips disallowed elements, scripts and event handlers", () => {
    const cleaned = sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><foreignObject><body xmlns="http://www.w3.org/1999/xhtml">x</body></foreignObject><rect width="1" height="1" onclick="alert(3)"/></svg>',
    );

    expect(cleaned.toLowerCase()).not.toContain("script");
    expect(cleaned.toLowerCase()).not.toContain("foreignobject");
    expect(cleaned).not.toMatch(/\son\w+\s*=/i);
    expect(cleaned).not.toContain("alert(");
    expect(cleaned).toContain("rect");
  });

  it("removes javascript: and external hrefs but keeps same-document fragments", () => {
    const hostile = sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><use href="javascript:alert(1)"/><use xlink:href="https://evil.example/x.svg#frag"/><use href="#ok"/></svg>',
    );
    const uses = parseSvgDocument(hostile).getElementsByTagName("use");

    expect(uses).toHaveLength(3);
    expect(uses[0]?.getAttribute("href")).toBeNull();
    expect(uses[1]?.getAttribute("xlink:href")).toBeNull();
    expect(uses[2]?.getAttribute("href")).toBe("#ok");
    expect(hostile.toLowerCase()).not.toContain("evil.example");
  });

  it("removes an entity-encoded javascript: href", () => {
    const cleaned = sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="java&#x73;cript:alert(1)"/></svg>',
    );
    expect(cleaned.toLowerCase()).not.toContain("javascript");
    expect(cleaned).not.toContain("alert(1)");
    expect(parseSvg(cleaned).querySelector("use")?.getAttribute("xlink:href")).toBeNull();
  });

  it("removes the inline style attribute", () => {
    const cleaned = sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1" style="fill:url(javascript:alert(1))"/></svg>',
    );
    expect(cleaned).not.toContain("style=");
    expect(cleaned.toLowerCase()).not.toContain("javascript");
  });

  it("fails closed for empty, malformed and non-svg input", () => {
    expect(sanitizeSvg("")).toBe("");
    expect(sanitizeSvg("   ")).toBe("");
    expect(sanitizeSvg(42)).toBe("");
    expect(sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg"><text>&unknown;</text></svg>')).toBe("");
    expect(sanitizeSvg('<html><body><img src="x" onerror="alert(1)"/></body></html>')).toBe("");
  });
});

describe("sanitizeEChartOption", () => {
  it("drops handler/graphic/html/renderer keys at every depth", () => {
    const cleaned = sanitizeEChartOption({
      onclick: "alert(1)",
      graphic: { elements: [] },
      html: "<script>alert(1)</script>",
      renderer: "svg",
      series: [{ type: "bar", label: { formatter: "ok" }, ONCLICK: "alert(2)" }],
    });

    expect(cleaned).not.toHaveProperty("onclick");
    expect(cleaned).not.toHaveProperty("graphic");
    expect(cleaned).not.toHaveProperty("html");
    expect(cleaned).not.toHaveProperty("renderer");
    const series = cleaned["series"] as Array<Record<string, unknown>>;
    expect(series[0]).not.toHaveProperty("ONCLICK");
    expect(series[0]?.["label"]).toEqual({ formatter: "ok" });
  });

  it("strips url() and dangerous schemes from string values", () => {
    const cleaned = sanitizeEChartOption({
      title: "javascript:alert(1)",
      background: "url(https://evil.example/x.png)",
      note: "safe text",
    });
    expect(cleaned["title"]).not.toContain("javascript");
    expect(cleaned["background"]).not.toContain("url(");
    expect(cleaned["note"]).toBe("safe text");
  });

  it("forces the tooltip to richText rendering", () => {
    const cleaned = sanitizeEChartOption({ tooltip: { trigger: "item", renderMode: "html" } });
    expect(cleaned["tooltip"]).toEqual({ trigger: "item", renderMode: "richText" });
  });

  it("bounds depth and array length", () => {
    let deep: Record<string, unknown> = { leaf: "ok" };
    for (let index = 0; index < 15; index += 1) deep = { nested: deep };

    const cleaned = sanitizeEChartOption(deep, 3, 4);
    let cursor: unknown = cleaned;
    let levels = 0;
    while (cursor !== null && typeof cursor === "object") {
      levels += 1;
      cursor = (cursor as Record<string, unknown>)["nested"] ?? null;
    }
    expect(levels).toBeLessThanOrEqual(4);

    const array = sanitizeEChartOption({ data: Array.from({ length: 10 }, (_, index) => index) }, 10, 4);
    expect((array["data"] as unknown[]).length).toBe(4);
  });

  it("returns an object for non-object input", () => {
    expect(sanitizeEChartOption(null)).toEqual({ tooltip: { renderMode: "richText" } });
    expect(sanitizeEChartOption("nope")).toEqual({ tooltip: { renderMode: "richText" } });
  });
});
