import {
  expandCustomCommandPrompt,
  normalizeName,
  parseCommandFile,
  serializeCommandFile,
  splitCommandArguments,
  substituteArguments,
  validateName,
} from "../../../../plugins/commands/src/shared/index";
import { parseCommand } from "../../../../src/shared/commands/parse-command";
import { describe, it, expect } from "vitest";

describe("custom command rules", () => {
  it("normalizes names and allows 64 characters with underscores", () => {
    expect(normalizeName(" /Front End:Review ")).toBe("front-end-review");
    expect(validateName("do_it")).toBe("do_it");
    expect(validateName("a".repeat(64))).toBeDefined();
    expect(validateName("a".repeat(65))).toBeUndefined();
    expect(validateName("1abc")).toBeUndefined();
    expect(parseCommand(`/${"b".repeat(60)}_x y`)?.name).toBe(
      `${"b".repeat(60)}_x`
    );
  });

  it("parses frontmatter, derives the description and serializes back", () => {
    const parsed = parseCommandFile(
      '---\ndescription: "Review: all"\nargument-hint: <path>\nfoo: 1\n---\n\nBody $1'
    );
    expect(parsed.description).toBe("Review: all");
    expect(parsed.frontmatter["argument-hint"]).toBe("<path>");
    expect(parsed.warnings).toEqual(["unknown frontmatter key: foo"]);
    expect(parsed.body).toBe("Body $1");
    expect(parseCommandFile("# Title\ntext").description).toBe("Title");
    expect(
      parseCommandFile(
        serializeCommandFile({ description: "a: b", body: "x" })
      ).description
    ).toBe("a: b");
  });

  it("splits quoted arguments and substitutes placeholders once", () => {
    expect(splitCommandArguments(`a "b c" 'd' e\\ f`)).toEqual([
      "a",
      "b c",
      "d",
      "e f",
    ]);
    expect(substituteArguments("$1|$2|$3|$0|$ARGUMENTS", 'x "$2"')).toBe(
      'x|$2||$0|x "$2"'
    );
  });

  it("expands a prompt with shell notes, skills and unused arguments", () => {
    const prompt = expandCustomCommandPrompt({
      name: "review",
      scope: "global",
      origin: "local",
      body: "Look at !`git diff` now.\n```!\nls $1\n```",
      skills: "code-reviewer",
      args: "src",
    });
    expect(prompt).toContain("Run custom command /review.");
    expect(prompt).toContain("Required skills: code-reviewer.");
    expect(prompt).toContain("```bash\ngit diff\n```");
    expect(prompt).not.toContain("!`");
    expect(prompt).toContain("ls src");
    const appended = expandCustomCommandPrompt({
      name: "x",
      scope: "project",
      origin: "codex",
      body: "Do it.",
      args: "fast",
    });
    expect(appended).toContain("Command source: project/codex.");
    expect(appended).toContain("Do it.\n\nUser arguments:\nfast");
  });
});
