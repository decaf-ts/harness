import "reflect-metadata";
import {
  hasAsciiControl,
  safeHref,
  safeMediaSrc,
} from "../../../../plugins/gen-ui/src/genui/runtime/value-utils.js";
import { processGenuiSpec } from "../../../../plugins/gen-ui/src/genui/guard.js";
import {
  analyzeSubmissionRegistry,
  isSubmissionMemberAnswered,
} from "../../../../plugins/gen-ui/src/genui/submission-registry.js";
import type { GenuiSpec } from "../../../../plugins/gen-ui/src/genui/spec.js";

describe("security invariant: link targets", () => {
  it("keeps only http(s) and mailto hrefs", () => {
    expect(safeHref("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(safeHref("http://example.com")).toBe("http://example.com");
    expect(safeHref("mailto:user@example.com")).toBe("mailto:user@example.com");
  });

  it("rejects active, local, and protocol-relative hrefs", () => {
    for (const value of [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "file:///etc/passwd",
      "//example.com/path",
      "ftp://example.com",
      "vbscript:msgbox(1)",
    ]) {
      expect(safeHref(value)).toBeUndefined();
    }
    expect(safeHref(42)).toBeUndefined();
  });
});

describe("security invariant: media sources", () => {
  it("keeps http(s) and same-origin relative media paths", () => {
    expect(safeMediaSrc("https://cdn.example.com/a.mp4")).toBe("https://cdn.example.com/a.mp4");
    expect(safeMediaSrc("/files/a.png")).toBe("/files/a.png");
    expect(safeMediaSrc("images/a.png")).toBe("images/a.png");
  });

  it("rejects javascript:, data:, file:, protocol-relative, and control characters", () => {
    for (const value of [
      "javascript:alert(1)",
      "data:image/svg+xml;base64,PHN2Zz4=",
      "file:///tmp/private.mp4",
      "//example.com/a.png",
      "\\\\example.com\\a.png",
      "java\nscript:alert(1)",
      "https://example.com/\u0000a.png",
    ]) {
      expect(safeMediaSrc(value)).toBeUndefined();
    }
    expect(hasAsciiControl("java\nscript:")).toBe(true);
    expect(hasAsciiControl("plain")).toBe(false);
  });
});

describe("security invariant: ECharts option sanitizer", () => {
  it("forces richText tooltips and strips script/CSS exfiltration values", () => {
    const processed = processGenuiSpec({
      items: [
        {
          type: "echart",
          option: {
            tooltip: { trigger: "axis", formatter: "<img src=x onerror=alert(1)>" },
            backgroundColor: "javascript:alert(1)",
            customStyle: "url(https://evil.example/leak)",
            xAxis: { data: ["Jan", "Feb"] },
            series: [{ type: "line", data: [1, 2, 3] }],
          },
        },
      ],
    });

    const node = processed.spec?.items[0] as { option?: Record<string, any> };
    expect(node.option).toBeDefined();
    const option = node.option!;
    expect(option.tooltip.renderMode).toBe("richText");
    expect(option.tooltip.trigger).toBe("axis");
    expect(option.tooltip.formatter).toBeUndefined();
    expect(option.backgroundColor).toBeUndefined();
    expect(option.customStyle).toBeUndefined();
    expect(option.xAxis.data).toEqual(["Jan", "Feb"]);
    expect(option.series[0].data).toEqual([1, 2, 3]);
  });

  it("drops nested script and url() strings while keeping scalar data", () => {
    const processed = processGenuiSpec({
      items: [
        {
          type: "echart",
          option: {
            title: { text: "<script>alert(1)</script>", subtext: "ok" },
            series: [{ data: [4, 5, 6], itemStyle: { color: "url(https://x)" } }],
          },
        },
      ],
    });
    const option = (processed.spec?.items[0] as { option: Record<string, any> }).option;
    expect(option.title.subtext).toBe("ok");
    expect(option.title.text).toBeUndefined();
    expect(option.series[0].data).toEqual([4, 5, 6]);
    expect(option.series[0].itemStyle).toBeUndefined();
  });
});

describe("security invariant: secret input fields", () => {
  it("marks password inputs secret and refuses them as required submission members", () => {
    const spec = {
      items: [
        { type: "input", id: "password", inputType: "password" },
        { type: "submit", label: "Send", action: "send", groups: ["password"] },
      ],
    } as GenuiSpec;

    const { registry, diagnostics } = analyzeSubmissionRegistry(spec);
    const member = registry.members.get("password");
    expect(member).toEqual({ kind: "field", key: "password", fieldType: "input", secret: true });
    expect(diagnostics).toContain(
      "items[1].groups[0]: submit.groups cannot require secret field 'password'"
    );
  });

  it("never counts a secret field as answered even when a value is present", () => {
    const spec = { items: [{ type: "input", id: "token", inputType: "password" }] } as GenuiSpec;
    const { registry } = analyzeSubmissionRegistry(spec);
    const member = registry.members.get("token")!;
    expect(
      isSubmissionMemberAnswered(member, {
        answers: {},
        multiAnswers: {},
        fields: { token: "super-secret" },
        secretFields: new Set(["token"]),
      })
    ).toBe(false);
  });
});

describe("security invariant: map specs drop unexpected engine fields", () => {
  it("keeps only the declared map surface and its location records", () => {
    const processed = processGenuiSpec({
      items: [
        {
          type: "map",
          id: "pick",
          title: "Pick",
          style: "https://evil.example/style.json",
          source: { type: "geojson", data: "https://evil.example/data.json" },
          worker: "https://evil.example/worker.js",
          locations: [{ id: "a", label: "A", coordinates: [10, 20] }],
        },
      ],
    });

    const map = processed.spec?.items[0] as Record<string, any>;
    expect(map).toEqual({
      type: "map",
      id: "pick",
      title: "Pick",
      locations: [{ id: "a", label: "A", coordinates: [10, 20] }],
    });
    expect(map.style).toBeUndefined();
    expect(map.source).toBeUndefined();
    expect(map.worker).toBeUndefined();
  });
});
