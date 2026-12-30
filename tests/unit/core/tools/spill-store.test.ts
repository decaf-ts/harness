import "reflect-metadata";
import { lstat, mkdir, readFile, symlink, utimes } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  DEFAULT_SPILL_RETENTION_DAYS,
  DEFAULT_SPILL_ROOT,
  SPILL_RETRIEVAL_HINT,
  SpillStore,
  encodeSegment,
  isPathInside,
  resolveSpillStoreConfig,
  spillSessionDirName,
} from "../../../../src/backend/core/tools/SpillStore";
import {
  SPILL_TOOL_NAME,
  SpillTool,
} from "../../../../src/backend/core/tools/builtin/spill.tool";
import { removeDir, tempDir } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

function storeWith(
  root: string,
  retentionDays = DEFAULT_SPILL_RETENTION_DAYS
): SpillStore {
  const store = new SpillStore();
  store.initialize({ startupCleanup: false }, { root, retentionDays });
  return store;
}

const SESSION_ID = "spill-session-1";

describe("spill store configuration and encoding", () => {
  it("resolves detached defaults and validates overrides", () => {
    const resolved = resolveSpillStoreConfig();
    expect(resolved.root).toBe(DEFAULT_SPILL_ROOT);
    expect(resolved.retentionDays).toBe(DEFAULT_SPILL_RETENTION_DAYS);
    expect(resolved.previewChars).toBeGreaterThan(0);
    expect(Object.isFrozen(resolved)).toBe(true);

    const raw = { root: "/tmp/spill-test", retentionDays: 7, previewChars: 10 };
    const overridden = resolveSpillStoreConfig(raw);
    raw.retentionDays = 1;
    expect(overridden.retentionDays).toBe(7);
    expect(overridden.root).toBe("/tmp/spill-test");

    const cases: Array<[Record<string, any>, RegExp]> = [
      [{ retentionDays: -1 }, /retentionDays .* non-negative integer/],
      [{ retentionDays: 1.5 }, /retentionDays .* non-negative integer/],
      [{ previewChars: -2 }, /previewChars .* non-negative integer/],
      [{ root: 5 }, /unknown key|root/],
      [{ retention: 3 }, /unknown key "retention"/],
    ];
    for (const [config, pattern] of cases) {
      expect(() => resolveSpillStoreConfig(config)).toThrow(pattern);
    }
  });

  it("encodes untrusted names as one injective path-safe segment", () => {
    const encoded = encodeSegment("../../etc/passwd");
    expect(encoded).not.toContain("/");
    expect(encoded).not.toContain("\\");
    expect(encoded).toBe("..~002F..~002Fetc~002Fpasswd");
    expect(encodeSegment(".")).toBe("~002E");
    expect(encodeSegment("..")).toBe("~002E~002E");
    expect(encodeSegment("")).toBe("~");
    expect(encodeSegment("a/b")).not.toBe(encodeSegment("a_b"));
    expect(spillSessionDirName(SESSION_ID)).toMatch(/^session-[0-9a-f]{12}$/);
  });
});

describe("spill store text and image artifacts", () => {
  let root: string;

  beforeEach(async () => {
    root = await tempDir("harness-spill-store-");
  });

  afterEach(async () => {
    await removeDir(root);
  });

  it("spills text with a locator, preview, byte count and retrieval hint", async () => {
    const store = storeWith(root);
    const content = "line one\nline two\nline three";
    const ref = await store.save({
      owner: { sessionId: SESSION_ID },
      source: {
        kind: "tool",
        toolName: "probe",
        callId: "call-1",
        label: "result",
      },
      suggestedName: "probe.txt",
      content,
    });

    expect(ref.kind).toBe("text");
    expect(ref.bytes).toBe(Buffer.byteLength(content, "utf8"));
    expect(ref.bytes).toBe(content.length);
    expect(ref.retrievalHint).toBe(SPILL_RETRIEVAL_HINT);
    expect(ref.preview).toContain("line one");
    expect(isPathInside(root, ref.locator)).toBe(true);
    expect(dirname(ref.locator)).toBe(
      join(root, spillSessionDirName(SESSION_ID))
    );
    expect(await readFile(ref.locator, "utf8")).toBe(content);
  });

  it("stores a suggested name that tries to traverse without escaping the root", async () => {
    const store = storeWith(root);
    const ref = await store.save({
      owner: { sessionId: SESSION_ID },
      suggestedName: "../../etc/passwd.txt",
      content: "safe",
    });
    expect(isPathInside(root, ref.locator)).toBe(true);
    expect(dirname(ref.locator)).toBe(
      join(root, spillSessionDirName(SESSION_ID))
    );
    const base = ref.locator.split("/").pop()!;
    expect(base).not.toContain("/");
    expect(base).toContain("~002F");
    expect(await readFile(ref.locator, "utf8")).toBe("safe");
  });

  it("spills an image as decoded binary and reads it back as base64", async () => {
    const store = storeWith(root);
    const bytes = Buffer.from("fake-image-bytes-".repeat(64), "utf8");
    const content = `data:image/png;base64,${bytes.toString("base64")}`;
    const ref = await store.save({
      owner: { sessionId: SESSION_ID },
      suggestedName: "screen.img",
      content,
      kind: "image",
      mimeType: "image/png",
    });

    expect(ref.kind).toBe("image");
    expect(ref.bytes).toBe(bytes.length);
    expect(ref.mimeType).toBe("image/png");
    expect(ref.preview).toContain("image/png");
    expect(isPathInside(root, ref.locator)).toBe(true);

    const read = await store.read(ref.locator);
    expect(read.kind).toBe("image");
    expect(read.mimeType).toBe("image/png");
    expect(read.bytes).toBe(bytes.length);
    expect(Buffer.from(read.content, "base64").equals(bytes)).toBe(true);
  });

  it("retrieves a spilled item after the store is reopened on the same root", async () => {
    const content = `restart-${"payload ".repeat(50)}`;
    const first = storeWith(root);
    const ref = await first.save({
      owner: { sessionId: SESSION_ID },
      suggestedName: "restart.txt",
      content,
    });

    // A fresh configuration/instance pointed at the same root models a restarted
    // process that only has the locator from the durable record.
    const reopened = storeWith(root);
    const read = await reopened.read(ref.locator);
    expect(read.locator).toBe(ref.locator);
    expect(read.kind).toBe("text");
    expect(read.content).toBe(content);
    expect(read.bytes).toBe(Buffer.byteLength(content, "utf8"));
  });

  it("returns a line-windowed retrieval with truncation accounting", async () => {
    const store = storeWith(root);
    const content = "a\nb\nc\nd\ne";
    const ref = await store.save({
      owner: { sessionId: SESSION_ID },
      suggestedName: "lines.txt",
      content,
    });
    const read = await store.read(ref.locator, { offset: 1, limit: 2 });
    expect(read.content).toBe("b\nc");
    expect(read.offset).toBe(1);
    expect(read.limit).toBe(2);
    expect(read.totalLines).toBe(5);
    expect(read.truncated).toBe(true);
  });

  it("exposes the retrieval tool over the store", async () => {
    const store = storeWith(root);
    const ref = await store.save({
      owner: { sessionId: SESSION_ID },
      suggestedName: "tool.txt",
      content: "alpha\nbeta",
    });
    const tool = new SpillTool(store);
    expect(tool.name).toBe(SPILL_TOOL_NAME);
    const output = await tool.execute(
      { locator: ref.locator, offset: 0, limit: 10 },
      { sessionId: SESSION_ID, workspaceRoot: root, workingDirectory: root }
    );
    expect(output.content).toContain("1|alpha");
    expect(output.content).toContain("2|beta");
    expect((output.meta as any).kind).toBe("text");
    expect((output.meta as any).bytes).toBe(Buffer.byteLength("alpha\nbeta"));
  });
});

describe("spill store path guard", () => {
  let root: string;

  beforeEach(async () => {
    root = await tempDir("harness-spill-guard-");
  });

  afterEach(async () => {
    await removeDir(root);
  });

  it("rejects absolute, escaping, and malformed locators", async () => {
    const store = storeWith(root);
    await expect(store.read("/etc/passwd")).rejects.toThrow(
      /escapes the spill root/
    );
    await expect(store.read(join(root, "..", "escape.txt"))).rejects.toThrow(
      /escapes the spill root/
    );
    await expect(
      store.read(join(root, "session-abc", "file.txt"))
    ).rejects.toThrow(/valid spilled artifact path/);
    await expect(
      store.read(join(root, spillSessionDirName(SESSION_ID), "../x.txt"))
    ).rejects.toThrow(/valid spilled artifact path/);
    await expect(store.read("relative/path.txt")).rejects.toThrow(
      /must be an absolute path/
    );
  });

  it("rejects a symlinked artifact instead of following it", async () => {
    const store = storeWith(root);
    const outside = join(root, "outside.txt");
    const directory = join(root, spillSessionDirName(SESSION_ID));
    await mkdir(directory, { recursive: true });
    const link = join(directory, "abcdef123456-link.txt");
    await symlink(outside, link);
    expect((await lstat(link)).isSymbolicLink()).toBe(true);
    await expect(store.read(link)).rejects.toThrow(/not a regular file/);
  });
});

describe("spill store retention", () => {
  let root: string;

  beforeEach(async () => {
    root = await tempDir("harness-spill-retention-");
  });

  afterEach(async () => {
    await removeDir(root);
  });

  it("removes expired artifacts and keeps fresh ones", async () => {
    const store = storeWith(root, 1);
    const expired = await store.save({
      owner: { sessionId: SESSION_ID },
      suggestedName: "expired.txt",
      content: "expired",
    });
    const fresh = await store.save({
      owner: { sessionId: SESSION_ID },
      suggestedName: "fresh.txt",
      content: "fresh",
    });
    const old = new Date(Date.now() - 2 * 86_400_000);
    await utimes(expired.locator, old, old);

    const result = await store.cleanup();
    expect(result.enabled).toBe(true);
    expect(result.removed).toBe(1);
    await expect(store.read(expired.locator)).rejects.toThrow(
      /was not found/
    );
    expect((await store.read(fresh.locator)).content).toBe("fresh");
  });

  it("disables cleanup when retentionDays is zero", async () => {
    const store = storeWith(root, 0);
    const ref = await store.save({
      owner: { sessionId: SESSION_ID },
      suggestedName: "kept.txt",
      content: "kept",
    });
    const old = new Date(Date.now() - 365 * 86_400_000);
    await utimes(ref.locator, old, old);
    const result = await store.cleanup();
    expect(result.enabled).toBe(false);
    expect(result.removed).toBe(0);
    expect((await store.read(ref.locator)).content).toBe("kept");
  });
});
