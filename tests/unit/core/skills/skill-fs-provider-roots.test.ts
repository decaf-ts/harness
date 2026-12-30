import "reflect-metadata";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { SkillFsProvider } from "../../../../src/backend/core/skills/SkillFsProvider";
import { removeDir, tempDir, waitFor } from "../tools/support";
import { afterEach, describe, expect, it, vi } from "vitest";

interface Watched {
  watchers: Map<string, { close(): void }>;
  ancestorWatchers: Map<string, { watcher: { close(): void } }>;
}

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe("SkillFsProvider root refresh (L4)", () => {
  const roots: string[] = [];

  afterEach(async () => {
    while (roots.length) await removeDir(roots.pop()!);
  });

  it("refreshes only when the root list changed and closes the watchers of roots that left", async () => {
    const root = await tempDir("skill-roots-");
    roots.push(root);
    const first = join(root, "first", "skills");
    const second = join(root, "second", "skills");
    await mkdir(first, { recursive: true });
    await mkdir(second, { recursive: true });
    const base = join(root, "project", "skills");
    await mkdir(base, { recursive: true });
    let extra = [first];
    const provider = new SkillFsProvider({
      workspaceRoot: root,
      projectRoots: [base],
      projectAgentRoots: [],
      customRoots: [],
      userRoots: [],
      userAgentRoots: [],
      watch: true,
      debounceMs: 10,
      extraProjectRoots: async () => extra,
    });
    const watched = provider as unknown as Watched;
    const onChange = vi.fn();
    const dispose = provider.watch(onChange);
    try {
      await waitFor(
        () => watched.watchers.has(first),
        (has) => has
      );
      // Same root list: no refresh and no notification.
      provider.refreshRoots();
      await delay(60);
      expect(onChange).not.toHaveBeenCalled();
      expect(watched.watchers.has(first)).toBe(true);

      // New root: the old watcher closes and the catalog refreshes once.
      extra = [second];
      provider.refreshRoots();
      await waitFor(
        () => watched.watchers.has(second) && !watched.watchers.has(first),
        (ok) => ok
      );
      expect(watched.watchers.has(first)).toBe(false);
      expect(watched.ancestorWatchers.has(first)).toBe(false);
      await waitFor(() => onChange.mock.calls.length > 0, (called) => called);
    } finally {
      dispose();
    }
  });
});
