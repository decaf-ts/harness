import "reflect-metadata";
import { mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  escapeAttribute,
  expandMentions,
  referenceForm,
  resolveMention,
  rewriteRequestMentions,
  scanMentions,
} from "../../../../plugins/files/src/mention";
import {
  PASTED_MENTION_MARKER,
  isProtectedMentionToken,
  protectPastedMentions,
  stripPastedMentionMarkers,
} from "../../../../plugins/files/src/paste";
import type { MentionMessage as Message } from "../../../../plugins/files/src/contracts";
import { removeDir, tempDir } from "../../core/tools/support";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const signal = new AbortController().signal;

function user(content: string | Array<Record<string, any>>): Message {
  return { role: "user", content };
}

function assistant(content: string): Message {
  return { role: "assistant", content };
}

function textOf(message: Message): string {
  if (typeof message.content === "string") return message.content;
  return message.content
    .filter((block) => block.type === "text")
    .map((block) => String(block.text ?? ""))
    .join("\n");
}

describe("files plugin @mention grammar and confinement", () => {
  let root = "";

  beforeAll(async () => {
    root = await tempDir("harness-files-mentions-");
    await mkdir(join(root, "assets"), { recursive: true });
    await writeFile(join(root, "notes.md"), "notes");
    await writeFile(join(root, "assets", "logo.svg"), "<svg />");
    await mkdir(join(root, "my docs"), { recursive: true });
    await writeFile(join(root, "space file.md"), "spaced");
    await writeFile(join(root, "notes(1)"), "parens");
    await writeFile(join(root, "close]"), "bracket");
    await writeFile(join(root, "brace}"), "brace");
    await writeFile(join(root, "bang!"), "bang");
  });

  afterAll(async () => {
    await removeDir(root);
  });

  it("scans @[^\\s@]+ tokens, deduplicates them in first-seen order, and strips trailing slashes", () => {
    expect(
      scanMentions("@a.txt @b/c.ts @a.txt @dir/ @dir/ @ spaced")
    ).toEqual(["a.txt", "b/c.ts", "dir"]);
  });

  it("scans quoted paths with spaces and keeps them usable by the request rewrite", async () => {
    expect(scanMentions('see @"my docs/" and @"space file.md" and @"missing file"')).toEqual([
      "my docs",
      "space file.md",
      "missing file",
    ]);
    const rewritten = await rewriteRequestMentions(
      { messages: [user('look at @"my docs/" and @"space file.md"')] },
      root,
      signal,
      true
    );
    const text = textOf(rewritten.messages[0]);
    expect(text).toContain('<workspace-reference path="my docs" kind="directory" />');
    expect(text).toContain('<workspace-reference path="space file.md" kind="file" />');
  });

  it("recognizes the paste marker in tokens", () => {
    const text = protectPastedMentions("look at @notes.md");

    expect(text).toBe(`look at @${PASTED_MENTION_MARKER}notes.md`);
    expect(scanMentions(text)).toEqual([]);
    expect(scanMentions(text, false)).toEqual(["notes.md"]);
    expect(isProtectedMentionToken(`${PASTED_MENTION_MARKER}x`)).toBe(true);
    expect(isProtectedMentionToken("x")).toBe(false);
    expect(stripPastedMentionMarkers(text)).toBe("look at @notes.md");
  });

  it("resolves files and directories inside the workspace", async () => {
    await expect(resolveMention("notes.md", root, signal)).resolves.toEqual({
      relative: "notes.md",
      kind: "file",
    });
    await expect(resolveMention("assets", root, signal)).resolves.toEqual({
      relative: "assets",
      kind: "dir",
    });
  });

  it("rejects missing, absolute and escaping tokens", async () => {
    await expect(resolveMention("missing.txt", root, signal)).resolves.toBeUndefined();
    await expect(
      resolveMention("/etc/passwd", root, signal)
    ).resolves.toBeUndefined();
    await expect(resolveMention("../outside.txt", root, signal)).resolves.toBeUndefined();
    await expect(
      resolveMention("assets/../../outside.txt", root, signal)
    ).resolves.toBeUndefined();
  });

  it("escapes every XML attribute value and maps the kind", () => {
    expect(escapeAttribute('a&b"c<d>e')).toBe("a&amp;b&quot;c&lt;d&gt;e");
    expect(referenceForm({ relative: "src/a&b.ts", kind: "file" })).toBe(
      '<workspace-reference path="src/a&amp;b.ts" kind="file" />'
    );
    expect(referenceForm({ relative: "src", kind: "dir" })).toBe(
      '<workspace-reference path="src" kind="directory" />'
    );
  });

  it("expands mentions from user messages only and yields nothing without an absolute cwd", async () => {
    const expanded = await expandMentions(
      [
        user("read @notes.md"),
        assistant("read @notes.md"),
        user("@assets/ @notes.md"),
      ],
      root,
      signal
    );

    expect(expanded).toEqual([
      { relative: "notes.md", kind: "file" },
      { relative: "assets", kind: "dir" },
    ]);
    await expect(expandMentions([user("@notes.md")], undefined, signal)).resolves.toEqual(
      []
    );
    await expect(expandMentions([user("@notes.md")], "relative/path", signal)).resolves.toEqual(
      []
    );
  });

  it("rewrites only the last user message and leaves earlier prose untouched", async () => {
    const request = {
      messages: [
        user("first look at @notes.md"),
        assistant("sure"),
        user("second look at @assets/ and @notes.md and @notes.md"),
      ],
    };

    const rewritten = await rewriteRequestMentions(request, root, signal, true);
    const messages = rewritten.messages as Message[];

    expect(textOf(messages[0])).toBe("first look at @notes.md");
    expect(textOf(messages[0])).not.toContain("workspace-reference");
    expect(textOf(messages[2]).match(/<workspace-reference/gu)).toHaveLength(2);
    expect(textOf(messages[2])).toContain(
      '<workspace-reference path="assets" kind="directory" />'
    );
    expect(textOf(messages[2])).toContain(
      '<workspace-reference path="notes.md" kind="file" />'
    );
  });

  it("retries a token without its trailing punctuation when the raw token does not resolve", async () => {
    const rewritten = await rewriteRequestMentions(
      {
        messages: [
          user("Explain @notes.md. and @notes.md, and @notes.md? and see @assets/."),
        ],
      },
      root,
      signal,
      true
    );

    expect(textOf(rewritten.messages[0]).match(/<workspace-reference[^>]*>/gu)).toEqual([
      '<workspace-reference path="notes.md" kind="file" />',
      '<workspace-reference path="assets" kind="directory" />',
    ]);
  });

  it("prefers a workspace entry whose name ends in punctuation before stripping it", async () => {
    const rewritten = await rewriteRequestMentions(
      { messages: [user("see @notes(1) and @close] and @brace} and @bang! now")] },
      root,
      signal,
      true
    );

    expect(textOf(rewritten.messages[0]).match(/<workspace-reference[^>]*>/gu)).toEqual([
      '<workspace-reference path="notes(1)" kind="file" />',
      '<workspace-reference path="close]" kind="file" />',
      '<workspace-reference path="brace}" kind="file" />',
      '<workspace-reference path="bang!" kind="file" />',
    ]);
  });

  it("resolves a quoted pick whose name ends in punctuation", async () => {
    const rewritten = await rewriteRequestMentions(
      { messages: [user('see @"notes(1)" and @"close]" now')] },
      root,
      signal,
      true
    );

    expect(textOf(rewritten.messages[0]).match(/<workspace-reference[^>]*>/gu)).toEqual([
      '<workspace-reference path="notes(1)" kind="file" />',
      '<workspace-reference path="close]" kind="file" />',
    ]);
  });

  it("requires a start or whitespace before a quoted mention and ignores an @ inside a word", async () => {
    expect(scanMentions('replace "@" with @notes.md')).toEqual(["notes.md"]);
    expect(scanMentions("mail a@b.com and @notes.md")).toEqual(["notes.md"]);
    const rewritten = await rewriteRequestMentions(
      { messages: [user('replace "@" with @notes.md')] },
      root,
      signal,
      true
    );

    expect(textOf(rewritten.messages[0])).toContain(
      '<workspace-reference path="notes.md" kind="file" />'
    );
    expect(textOf(rewritten.messages[0])).not.toContain('path=" with');
  });

  it("injects one reference when a mention also arrives as an attached chip block", async () => {
    const rewritten = await rewriteRequestMentions(
      { messages: [user("review @notes.md\n\n@notes.md")] },
      root,
      signal,
      true
    );

    expect(textOf(rewritten.messages[0]).match(/<workspace-reference[^>]*>/gu)).toEqual([
      '<workspace-reference path="notes.md" kind="file" />',
    ]);
  });

  it("keeps missing paths as plain prose", async () => {
    const rewritten = await rewriteRequestMentions(
      { messages: [user("look at @missing.txt")] },
      root,
      signal,
      true
    );

    expect(textOf(rewritten.messages[0])).toBe("look at @missing.txt");
  });

  it("appends references to content-block user messages without dropping blocks", async () => {
    const rewritten = await rewriteRequestMentions(
      {
        messages: [
          user([
            { type: "text", text: "inspect @notes.md" },
            { type: "image", text: "" },
          ]),
        ],
      },
      root,
      signal,
      true
    );
    const content = rewritten.messages[0].content as Array<Record<string, any>>;

    expect(content).toHaveLength(3);
    expect(content[0]).toEqual({ type: "text", text: "inspect @notes.md" });
    expect(content[1].type).toBe("image");
    expect(content[2].type).toBe("text");
    expect(content[2].text).toContain(
      '<workspace-reference path="notes.md" kind="file" />'
    );
  });

  it("strips pasted markers and skips pasted tokens when the policy is on", async () => {
    const pasted = `look at @${PASTED_MENTION_MARKER}notes.md`;
    const rewritten = await rewriteRequestMentions(
      { messages: [user(pasted)] },
      root,
      signal,
      true
    );

    expect(textOf(rewritten.messages[0])).toBe("look at @notes.md");
    expect(textOf(rewritten.messages[0])).not.toContain("workspace-reference");
  });

  it("treats pasted tokens as references when the policy is off", async () => {
    const pasted = `look at @${PASTED_MENTION_MARKER}notes.md`;
    const rewritten = await rewriteRequestMentions(
      { messages: [user(pasted)] },
      root,
      signal,
      false
    );

    expect(textOf(rewritten.messages[0])).toContain(PASTED_MENTION_MARKER);
    expect(textOf(rewritten.messages[0])).toContain(
      '<workspace-reference path="notes.md" kind="file" />'
    );
  });

  it("returns the same request when there are no user mentions", async () => {
    const request = {
      messages: [assistant("nothing to see"), { role: "system", content: "@notes.md" }],
    };

    const rewritten = await rewriteRequestMentions(request, root, signal, true);

    expect(rewritten).toBe(request);
  });

  it("throws when the request signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      rewriteRequestMentions(
        { messages: [user("@notes.md")] },
        root,
        controller.signal,
        true
      )
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("does not follow a workspace symlink to a target outside the canonical root", async () => {
    const isolatedRoot = await tempDir("harness-files-mention-symlink-root-");
    const outside = await tempDir("harness-files-mention-symlink-outside-");
    try {
      await mkdir(join(isolatedRoot, "links"), { recursive: true });
      await writeFile(join(outside, "secret.md"), "outside secret", "utf8");
      await writeFile(join(isolatedRoot, "inside.md"), "inside", "utf8");
      await symlink(
        join(outside, "secret.md"),
        join(isolatedRoot, "links", "escape.md"),
        "file"
      );
      await symlink(outside, join(isolatedRoot, "links", "escape-dir"), "dir");
      await symlink(
        join(isolatedRoot, "inside.md"),
        join(isolatedRoot, "inside-link.md"),
        "file"
      );

      await expect(
        resolveMention("links/escape.md", isolatedRoot, signal)
      ).resolves.toBeUndefined();
      await expect(
        resolveMention("links/escape-dir/secret.md", isolatedRoot, signal)
      ).resolves.toBeUndefined();
      await expect(
        resolveMention("inside-link.md", isolatedRoot, signal)
      ).resolves.toEqual({ relative: "inside-link.md", kind: "file" });

      const rewritten = await rewriteRequestMentions(
        { messages: [user("see @links/escape.md")] },
        isolatedRoot,
        signal,
        true
      );
      expect(textOf(rewritten.messages[0])).toBe("see @links/escape.md");
      expect(textOf(rewritten.messages[0])).not.toContain("workspace-reference");
    } finally {
      await removeDir(isolatedRoot);
      await removeDir(outside);
    }
  });
});
