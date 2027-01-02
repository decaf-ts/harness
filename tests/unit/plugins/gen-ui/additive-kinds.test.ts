import "reflect-metadata";
import { processGenuiSpec } from "../../../../plugins/gen-ui/src/shared/genui/guard/process";
import { validateGenuiSpec } from "../../../../plugins/gen-ui/src/shared/genui/guard/validate";
import { GENUI_LIMITS } from "../../../../plugins/gen-ui/src/shared/genui/runtime/limits";
import { safeMediaSrc } from "../../../../plugins/gen-ui/src/shared/genui/runtime/value-utils";
import { describe, expect, it } from "vitest";

type Processed = ReturnType<typeof processGenuiSpec>;
type Node = Record<string, any>;

const singleNode = (processed: Processed): Node => {
  expect(processed.spec?.items).toHaveLength(1);
  return processed.spec!.items[0] as Node;
};

const rows = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ label: `row-${index}`, start: "01:00", end: "02:00" }));

describe("gen-ui additive kinds: schedule", () => {
  it("accepts a week schedule with flat rows and reports no errors", () => {
    const raw = {
      type: "schedule",
      view: "week",
      title: "Team week",
      axis: { start: "09:00", end: "17:00" },
      rows: [
        { label: "Standup", start: "09:00", end: "09:30", tone: "accent" },
        { label: "Deep work", start: "10:00", end: "12:00", hint: "focus" },
      ],
    };

    const processed = processGenuiSpec(raw);
    expect(processed.errors).toEqual([]);
    expect(validateGenuiSpec(raw).ok).toBe(true);

    const node = singleNode(processed);
    expect(node.type).toBe("schedule");
    expect(node.view).toBe("week");
    expect(node.title).toBe("Team week");
    expect(node.axis).toEqual({ start: "09:00", end: "17:00" });
    expect(node.rows).toHaveLength(2);
    expect(node.rows[0]).toMatchObject({ label: "Standup", start: "09:00", end: "09:30" });
  });

  it("accepts a timeline schedule with grouped rows", () => {
    const raw = {
      type: "schedule",
      view: "timeline",
      axis: { start: "08:00", end: "18:00" },
      rows: [
        {
          group: "Morning",
          items: [
            { label: "Plan", start: "08:00", end: "08:30" },
            { label: "Build", start: "08:30", end: "12:00" },
          ],
        },
        { group: "Afternoon", items: [{ label: "Review", start: "13:00", end: "15:00" }] },
      ],
    };

    const processed = processGenuiSpec(raw);
    expect(processed.errors).toEqual([]);
    expect(validateGenuiSpec(raw).ok).toBe(true);

    const node = singleNode(processed);
    expect(node.type).toBe("schedule");
    expect(node.view).toBe("timeline");
    expect(node.rows).toHaveLength(2);
    expect(node.rows[0]).toMatchObject({ group: "Morning" });
    expect(node.rows[0].items).toHaveLength(2);
    expect(node.rows[1].items[0]).toMatchObject({ label: "Review", start: "13:00", end: "15:00" });
  });

  it("accepts 24:00 as an end bound", () => {
    const raw = {
      type: "schedule",
      axis: { start: "22:00", end: "24:00" },
      rows: [{ label: "Late shift", start: "22:00", end: "24:00" }],
    };
    const processed = processGenuiSpec(raw);
    expect(processed.errors).toEqual([]);
    expect(validateGenuiSpec(raw).ok).toBe(true);
  });
});

describe("gen-ui additive kinds: gantt", () => {
  it("accepts a clock-axis gantt with progress, groups, and a now marker", () => {
    const raw = {
      type: "gantt",
      title: "Day plan",
      axis: { start: "09:00", end: "17:00" },
      now: "12:00",
      nowLabel: "Now",
      rows: [
        { label: "Build", start: "09:00", end: "11:00", progress: 40 },
        {
          group: "Afternoon",
          items: [{ label: "Review", start: "12:00", end: "14:00", progress: 0 }],
        },
      ],
    };

    const processed = processGenuiSpec(raw);
    expect(processed.errors).toEqual([]);
    expect(validateGenuiSpec(raw).ok).toBe(true);

    const node = singleNode(processed);
    expect(node.type).toBe("gantt");
    expect(node.axis).toEqual({ start: "09:00", end: "17:00" });
    expect(node.now).toBe("12:00");
    expect(node.nowLabel).toBe("Now");
    expect(node.rows[0]).toMatchObject({ label: "Build", progress: 40 });
    expect(node.rows[1].items[0]).toMatchObject({ label: "Review" });
  });

  it("infers a date axis when none is supplied and repairs a milestone", () => {
    const raw = {
      type: "gantt",
      rows: [
        { label: "Phase", start: "2026-01-01", end: "2026-01-05", progress: 100 },
        { label: "Launch", start: "2026-01-10", milestone: true },
      ],
    };

    const processed = processGenuiSpec(raw);
    expect(processed.errors).toEqual([]);
    expect(validateGenuiSpec(raw).ok).toBe(true);

    const node = singleNode(processed);
    expect(node.type).toBe("gantt");
    const milestone = node.rows[1];
    expect(milestone.milestone).toBe(true);
    expect(milestone.end).toBe("2026-01-10");
    expect(milestone.start).toBe("2026-01-10");
  });
});

describe("gen-ui additive kinds: x-post", () => {
  it("accepts a single post with images and a limit", () => {
    const raw = {
      type: "x-post",
      author: { name: "Ada Lovelace", handle: "ada", verified: true },
      posts: [{ text: "Hello world", images: ["https://cdn.example.com/a.png"] }],
      timestamp: "2h",
      limit: 280,
    };

    const processed = processGenuiSpec(raw);
    expect(processed.errors).toEqual([]);
    expect(validateGenuiSpec(raw).ok).toBe(true);

    const node = singleNode(processed);
    expect(node.type).toBe("x-post");
    expect(node.author).toMatchObject({ name: "Ada Lovelace", handle: "ada", verified: true });
    expect(node.posts).toHaveLength(1);
    expect(node.posts[0]).toMatchObject({
      text: "Hello world",
      images: ["https://cdn.example.com/a.png"],
    });
    expect(node.limit).toBe(280);
  });

  it("accepts a thread with a quoted post", () => {
    const raw = {
      type: "x-post",
      author: { name: "Ada" },
      posts: [
        { text: "First" },
        { text: "Second", quote: { text: "Quoted body", name: "Grace", handle: "grace" } },
      ],
    };

    const processed = processGenuiSpec(raw);
    expect(processed.errors).toEqual([]);
    expect(validateGenuiSpec(raw).ok).toBe(true);

    const node = singleNode(processed);
    expect(node.posts).toHaveLength(2);
    expect(node.posts[1].quote).toEqual({ text: "Quoted body", name: "Grace", handle: "grace" });
  });
});

describe("gen-ui additive kinds: linkedin-post", () => {
  it("accepts a linkedin post with images and a device", () => {
    const raw = {
      type: "linkedin-post",
      author: { name: "Ada", headline: "Engineer", avatar: "https://cdn.example.com/u.png" },
      text: "A longer form thoughts post",
      images: ["https://cdn.example.com/a.png", "/files/b.png"],
      device: "mobile",
      timestamp: "1d",
    };

    const processed = processGenuiSpec(raw);
    expect(processed.errors).toEqual([]);
    expect(validateGenuiSpec(raw).ok).toBe(true);

    const node = singleNode(processed);
    expect(node.type).toBe("linkedin-post");
    expect(node.author).toMatchObject({ name: "Ada", headline: "Engineer" });
    expect(node.text).toBe("A longer form thoughts post");
    expect(node.images).toEqual(["https://cdn.example.com/a.png", "/files/b.png"]);
    expect(node.device).toBe("mobile");
  });
});

describe("gen-ui additive kinds: alias normalization", () => {
  it("normalizes x-post tweets/user aliases and post content/body/media aliases", () => {
    const raw = {
      type: "x-post",
      user: { name: "Ada" },
      tweets: [
        { content: "first", media: ["https://cdn.example.com/a.png"] },
        { body: "second" },
      ],
    };

    const processed = processGenuiSpec(raw);
    expect(processed.errors).toEqual([]);
    expect(validateGenuiSpec(raw).ok).toBe(true);

    const normalized = processed.normalized as Node;
    expect(normalized.user).toBeUndefined();
    expect(normalized.tweets).toBeUndefined();
    expect(normalized.author).toEqual({ name: "Ada" });
    expect(normalized.posts[0]).toMatchObject({
      text: "first",
      images: ["https://cdn.example.com/a.png"],
    });
    expect(normalized.posts[0].content).toBeUndefined();
    expect(normalized.posts[0].media).toBeUndefined();
    expect(normalized.posts[1].text).toBe("second");

    const aliases = processed.warnings.filter((warning) => warning.kind === "alias");
    expect(aliases.some((warning) => warning.field === "tweets" && warning.canonical === "posts")).toBe(true);
    expect(aliases.some((warning) => warning.field === "user" && warning.canonical === "author")).toBe(true);
    expect(aliases.some((warning) => warning.field === "content" && warning.canonical === "text")).toBe(true);
    expect(aliases.some((warning) => warning.field === "body" && warning.canonical === "text")).toBe(true);
    expect(aliases.some((warning) => warning.field === "media" && warning.canonical === "images")).toBe(true);
  });

  it("normalizes linkedin-post content/body/user/media aliases", () => {
    const raw = {
      type: "linkedin-post",
      user: { name: "Ada" },
      content: "Body copy",
      body: "ignored",
      media: ["https://cdn.example.com/a.png"],
    };

    const processed = processGenuiSpec(raw);
    expect(processed.errors).toEqual([]);
    expect(validateGenuiSpec(raw).ok).toBe(true);

    const normalized = processed.normalized as Node;
    expect(normalized.author).toEqual({ name: "Ada" });
    expect(normalized.text).toBe("Body copy");
    expect(normalized.images).toEqual(["https://cdn.example.com/a.png"]);
    expect(normalized.user).toBeUndefined();
    expect(normalized.content).toBeUndefined();
    expect(normalized.body).toBeUndefined();
    expect(normalized.media).toBeUndefined();
  });

  it("does not emit a false required-field error for alias-only input", () => {
    const raw = { type: "linkedin-post", user: { name: "Ada" }, body: "text" };
    expect(validateGenuiSpec(raw)).toEqual({ ok: true, errors: [] });
  });
});

describe("gen-ui additive kinds: limits", () => {
  it("defines the documented caps", () => {
    expect(GENUI_LIMITS.maxXThreadPosts).toBe(25);
    expect(GENUI_LIMITS.maxSocialImages).toBe(4);
    expect(GENUI_LIMITS.maxScheduleRows).toBe(60);
  });

  it("caps an X thread at maxXThreadPosts", () => {
    const processed = processGenuiSpec({
      type: "x-post",
      author: { name: "Ada" },
      posts: Array.from({ length: GENUI_LIMITS.maxXThreadPosts + 5 }, (_, index) => ({ text: `p${index}` })),
    });
    expect(processed.errors).toEqual([]);
    const node = singleNode(processed);
    expect(node.posts).toHaveLength(GENUI_LIMITS.maxXThreadPosts);
  });

  it("caps social images at maxSocialImages for x-post and linkedin-post", () => {
    const images = Array.from({ length: GENUI_LIMITS.maxSocialImages + 4 }, (_, index) => `https://cdn.example.com/${index}.png`);

    const xPost = processGenuiSpec({ type: "x-post", author: { name: "A" }, posts: [{ text: "t", images }] });
    expect(xPost.errors).toEqual([]);
    expect(singleNode(xPost).posts[0].images).toHaveLength(GENUI_LIMITS.maxSocialImages);

    const linkedin = processGenuiSpec({ type: "linkedin-post", author: { name: "A" }, text: "t", images });
    expect(linkedin.errors).toEqual([]);
    expect(singleNode(linkedin).images).toHaveLength(GENUI_LIMITS.maxSocialImages);
  });

  it("caps schedule and gantt rows at maxScheduleRows", () => {
    const schedule = processGenuiSpec({
      type: "schedule",
      axis: { start: "00:00", end: "24:00" },
      rows: rows(GENUI_LIMITS.maxScheduleRows + 10),
    });
    expect(schedule.errors).toEqual([]);
    expect(singleNode(schedule).rows).toHaveLength(GENUI_LIMITS.maxScheduleRows);

    const gantt = processGenuiSpec({
      type: "gantt",
      rows: Array.from({ length: GENUI_LIMITS.maxScheduleRows + 10 }, (_, index) => ({
        label: `g${index}`,
        start: "2026-01-01",
        end: "2026-01-02",
      })),
    });
    expect(gantt.errors).toEqual([]);
    expect(singleNode(gantt).rows).toHaveLength(GENUI_LIMITS.maxScheduleRows);
  });
});

describe("gen-ui additive kinds: invalid input diagnostics", () => {
  it("rejects a schedule whose axis end is not after start", () => {
    const processed = processGenuiSpec({
      type: "schedule",
      axis: { start: "10:00", end: "10:00" },
      rows: [{ label: "A", start: "10:00", end: "11:00" }],
    });
    expect(processed.errors.some((error) => error.includes("end must be after start"))).toBe(true);
  });

  it("rejects a schedule event outside the axis", () => {
    const processed = processGenuiSpec({
      type: "schedule",
      axis: { start: "09:00", end: "12:00" },
      rows: [{ label: "A", start: "11:00", end: "13:00" }],
    });
    expect(processed.errors.some((error) => error.includes("must fit within axis.start and axis.end"))).toBe(true);
  });

  it("rejects a schedule axis that starts at 24:00", () => {
    const processed = processGenuiSpec({
      type: "schedule",
      axis: { start: "24:00", end: "23:00" },
      rows: [{ label: "A", start: "01:00", end: "02:00" }],
    });
    expect(processed.errors.some((error) => error.includes("start must be a 24-hour clock time"))).toBe(true);
  });

  it("rejects gantt progress outside 0-100", () => {
    const processed = processGenuiSpec({
      type: "gantt",
      axis: { start: "09:00", end: "17:00" },
      rows: [{ label: "A", start: "09:00", end: "10:00", progress: 150 }],
    });
    expect(processed.errors.some((error) => error.includes("progress must be a number between 0 and 100"))).toBe(true);
  });

  it("rejects mismatched gantt time scales between event and axis", () => {
    const processed = processGenuiSpec({
      type: "gantt",
      axis: { start: "09:00", end: "17:00" },
      rows: [{ label: "A", start: "2026-01-01", end: "2026-01-02" }],
    });
    expect(processed.errors.some((error) => error.includes("must match axis time format"))).toBe(true);
  });

  it("rejects a gantt axis whose own start and end use different formats", () => {
    const processed = processGenuiSpec({
      type: "gantt",
      axis: { start: "2026-01-01", end: "09:00" },
      rows: [{ label: "A", start: "09:00", end: "10:00" }],
    });
    expect(processed.errors.some((error) => error.includes("must use the same time format"))).toBe(true);
  });

  it("rejects a social author without a name", () => {
    const processed = processGenuiSpec({
      type: "x-post",
      author: { handle: "ada" },
      posts: [{ text: "hi" }],
    });
    expect(processed.errors.some((error) => error.includes("requires author.name"))).toBe(true);
  });

  it("rejects an empty x-post thread", () => {
    const processed = processGenuiSpec({ type: "x-post", author: { name: "A" }, posts: [] });
    expect(processed.errors.some((error) => error.includes("requires posts"))).toBe(true);
  });

  it("rejects a linkedin post without text", () => {
    const processed = processGenuiSpec({ type: "linkedin-post", author: { name: "A" } });
    expect(processed.errors.some((error) => error.includes("requires text"))).toBe(true);
  });

  it("rejects a non-http(s) social image", () => {
    const processed = processGenuiSpec({
      type: "linkedin-post",
      author: { name: "A" },
      text: "t",
      images: ["ftp://cdn.example.com/a.png"],
    });
    expect(processed.errors.some((error) => error.includes("must be an http(s) or same-origin relative image URL"))).toBe(true);
  });
});

describe("gen-ui additive kinds: mermaid/svg content/text aliases", () => {
  it("normalizes mermaid content and text aliases to code", () => {
    for (const alias of ["content", "text"]) {
      const raw = { type: "mermaid", [alias]: "graph TD; A-->B" };
      const processed = processGenuiSpec(raw);
      expect(processed.errors).toEqual([]);
      expect(validateGenuiSpec(raw).ok).toBe(true);
      const node = singleNode(processed);
      expect(node.type).toBe("mermaid");
      expect(node.code).toBe("graph TD; A-->B");
      expect(node[alias]).toBeUndefined();
    }
  });

  it("normalizes svg content and text aliases to code", () => {
    for (const alias of ["content", "text"]) {
      const raw = { type: "svg", [alias]: "<svg><rect/></svg>" };
      const processed = processGenuiSpec(raw);
      expect(processed.errors).toEqual([]);
      expect(validateGenuiSpec(raw).ok).toBe(true);
      const node = singleNode(processed);
      expect(node.type).toBe("svg");
      expect(node.code).toBe("<svg><rect/></svg>");
      expect(node[alias]).toBeUndefined();
    }
  });
});

describe("gen-ui additive kinds: security invariants", () => {
  const unsafeUrls = [
    "javascript:alert(1)",
    "data:image/svg+xml;base64,PHN2Zz4=",
    "java\nscript:alert(1)",
    "https://example.com/\u0000a.png",
    "//example.com/a.png",
  ];

  it("keeps safeMediaSrc as the policy for social images and avatars", () => {
    for (const url of unsafeUrls) {
      expect(safeMediaSrc(url)).toBeUndefined();
    }
    expect(safeMediaSrc("https://cdn.example.com/a.png")).toBe("https://cdn.example.com/a.png");
    expect(safeMediaSrc("/files/a.png")).toBe("/files/a.png");
  });

  it("drops unsafe avatar and image URLs from a repaired x-post and reports them", () => {
    const processed = processGenuiSpec({
      type: "x-post",
      author: { name: "Ada", avatar: "javascript:alert(1)" },
      posts: [
        {
          text: "hi",
          images: ["javascript:alert(1)", "https://cdn.example.com/ok.png", "data:image/png;base64,AA"],
        },
      ],
    });

    expect(processed.errors.some((error) => error.includes("author.avatar"))).toBe(true);
    expect(processed.errors.some((error) => error.includes("images[0]"))).toBe(true);
    expect(processed.errors.some((error) => error.includes("images[2]"))).toBe(true);

    const node = singleNode(processed);
    expect(node.author.avatar).toBeUndefined();
    expect(node.posts[0].images).toEqual(["https://cdn.example.com/ok.png"]);
  });

  it("drops unsafe linkedin-post images, including control characters", () => {
    const processed = processGenuiSpec({
      type: "linkedin-post",
      author: { name: "Ada", avatar: "data:image/png;base64,AA" },
      text: "hi",
      images: ["java\nscript:alert(1)", "https://example.com/\u0000a.png", "https://cdn.example.com/ok.png"],
    });

    const node = singleNode(processed);
    expect(node.author.avatar).toBeUndefined();
    expect(node.images).toEqual(["https://cdn.example.com/ok.png"]);
    expect(processed.errors.some((error) => error.includes("must be an http(s) or same-origin relative image URL"))).toBe(true);
  });

  it("counts schedule and gantt rows as data, not as extra node budget", () => {
    const denseRows = rows(GENUI_LIMITS.maxScheduleRows);
    const processed = processGenuiSpec({
      items: Array.from({ length: 5 }, () => ({
        type: "schedule",
        axis: { start: "00:00", end: "24:00" },
        rows: denseRows,
      })),
    });

    expect(processed.errors).toEqual([]);
    expect(processed.declaredNativeCount).toBe(5);
    expect(processed.renderedNativeCount).toBe(5);
    expect(processed.renderedTotalCount).toBe(5);
    expect(processed.spec?.items).toHaveLength(5);
    for (const item of processed.spec!.items) {
      expect((item as Node).rows).toHaveLength(GENUI_LIMITS.maxScheduleRows);
    }

    const gantt = processGenuiSpec({
      type: "gantt",
      rows: Array.from({ length: GENUI_LIMITS.maxScheduleRows + 10 }, (_, index) => ({
        label: `g${index}`,
        start: "2026-01-01",
        end: "2026-01-02",
      })),
    });
    expect(gantt.errors).toEqual([]);
    expect(gantt.declaredNativeCount).toBe(1);
    expect(gantt.renderedNativeCount).toBe(1);
    expect(gantt.renderedTotalCount).toBe(1);
    expect(singleNode(gantt).rows).toHaveLength(GENUI_LIMITS.maxScheduleRows);
  });
});
