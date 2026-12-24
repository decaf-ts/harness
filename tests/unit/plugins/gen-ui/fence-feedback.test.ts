import {
  extractGenuiFences,
  fenceCorrectionText,
  fenceFailures,
  fenceFingerprint,
  FENCE_REPAIR_MARKER_PREFIX,
  MAX_CORRECTIONS_PER_SEQUENCE,
} from "../../../../plugins/gen-ui/src/backend/fences/feedback";

const fenced = (body: string, label = "decaf-ui") => `before\n\`\`\`${label}\n${body}\n\`\`\`\nafter`;

describe("genui fence extraction", () => {
  it("C5 extractGenuiFences accepts decaf-ui and legacy dsh-ui fences in document order", () => {
    const fences = extractGenuiFences(
      [
        "intro",
        "```decaf-ui>",
        '{"items":[{"type":"text","content":"one"}]}',
        "```",
        "```js",
        "const x = 1;",
        "```",
        "```dsh-ui",
        '{"items":[{"type":"text","content":"two"}]}',
      ].join("\n")
    );

    expect(fences).toHaveLength(2);
    expect(fences[0].closed).toBe(true);
    expect(fences[0].index).toBe(1);
    expect(fences[0].raw).toContain("one");
    expect(fences[1].closed).toBe(false);
    expect(fences[1].index).toBe(2);
    expect(fences[1].raw).toContain("two");
  });

  it("ignores non-genui fences and lookalike labels", () => {
    const fences = extractGenuiFences(
      [
        "```js",
        "x",
        "```",
        "```decaf-ui-something",
        '{"items":[]}',
        "```",
        "```dsh-ui-something",
        '{"items":[]}',
        "```",
      ].join("\n")
    );
    expect(fences).toEqual([]);
  });
});

describe("genui fence failure classification", () => {
  it("accepts a renderable fence", () => {
    expect(
      fenceFailures(fenced('{"items":[{"type":"text","content":"ok"}]}'))
    ).toEqual([]);
    expect(
      fenceFailures(fenced('{"items":[{"type":"text","content":"ok"}]}', "dsh-ui"))
    ).toEqual([]);
  });

  it("C6 fenceFailures classifies decaf-ui and legacy dsh-ui invalid bodies the same", () => {
    for (const label of ["decaf-ui", "dsh-ui"]) {
      const failures = fenceFailures(fenced("not json", label));
      expect(failures).toHaveLength(1);
      expect(failures[0].index).toBe(1);
      expect(failures[0].fingerprint).toBe(fenceFingerprint("not json"));
      expect(failures[0].detail).toContain("error=invalid_json");
      expect(failures[0].detail).toContain("repair=failed");
    }
  });

  it("classifies trailing content outside the JSON root", () => {
    const failures = fenceFailures(fenced('{"items":[]} trailing prose'));
    expect(failures).toHaveLength(1);
    expect(failures[0].detail).toContain("error=unconsumed_content");
    expect(failures[0].detail).toContain("preserve_unconsumed_content=true");
  });

  it("classifies an unterminated fence that would not render", () => {
    const failures = fenceFailures("intro\n```decaf-ui\nnot json");
    expect(failures).toHaveLength(1);
    expect(failures[0].detail).toContain("error=unterminated_fence");
    expect(failures[0].detail).toContain("required=closing_fence");
  });

  it("uses a stable 12-character fingerprint", () => {
    expect(fenceFingerprint('  {"a":1}  ')).toBe(fenceFingerprint('{"a":1}'));
    expect(fenceFingerprint('{"a":1}')).toMatch(/^[0-9a-f]{12}$/);
    expect(fenceFingerprint('{"a":1}')).not.toBe(fenceFingerprint('{"a":2}'));
  });
});

describe("genui correction text", () => {
  it("carries every fingerprint and a repeat-safe instruction", () => {
    const failures = fenceFailures(fenced("not json"));
    const text = fenceCorrectionText(failures);

    expect(text.startsWith(FENCE_REPAIR_MARKER_PREFIX)).toBe(true);
    expect(FENCE_REPAIR_MARKER_PREFIX).toBe("[genui-fence-repair #");
    expect(text).toContain("[genui-fence-repair]");
    expect(text).toContain("status=render_failed");
    expect(text).toContain("fences=1");
    expect(text).toContain("next=resend_corrected_fence_only");
    expect(text).toContain("repeat_rendered_content=false");
    expect(text).toContain(`fingerprint=${failures[0].fingerprint}`);
    expect(text).toContain("reply_language=conversation");
  });

  it("asks for the unconsumed text back when content was outside the root", () => {
    const failures = fenceFailures(fenced('{"items":[]} leaked'));
    const text = fenceCorrectionText(failures);
    expect(text).toContain("next=resend_corrected_fence_and_preserved_text");
    expect(text).toContain("preserve_unconsumed_content=true");
  });

  it("bounds one repair sequence at two corrections", () => {
    expect(MAX_CORRECTIONS_PER_SEQUENCE).toBe(2);
  });
});
