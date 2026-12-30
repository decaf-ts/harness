import "reflect-metadata";
import { spawnSync } from "node:child_process";
import { chmod, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  parseWorkspaceSearchParams,
  searchWorkspace,
} from "../../../../plugins/files/src/backend/workspace-search";
import { childEnvironment } from "../../../../src/backend/core/tools/childEnvironment";
import { WorkspaceSearchTimeoutError } from "../../../../plugins/files/src/shared/errors";
import { removeDir, tempDir } from "../../core/tools/support";
import { describe, test, expect, afterEach } from "vitest";

const DEFAULT_QUERY = {
  query: "",
  exclude: [] as string[],
  hidden: false,
  gitignore: false,
};

describe("workspace files search", () => {
  let root = "";

  afterEach(async () => {
    if (root) await removeDir(root);
    root = "";
  });

  test("C9 search matches names and paths and never enters excluded or hidden directories", async () => {
    root = await tempDir("harness-workspace-search-");
    await mkdir(join(root, "apps"), { recursive: true });
    await writeFile(join(root, "apps", "main.ts"), "export {}");
    await mkdir(join(root, "src", "gen"), { recursive: true });
    await writeFile(join(root, "src", "App.ts"), "export {}");
    await writeFile(join(root, "src", "gen", "secret.ts"), "export {}");
    await mkdir(join(root, "lib", "gen"), { recursive: true });
    await writeFile(join(root, "lib", "gen", "keep.ts"), "export {}");
    await mkdir(join(root, "a", "node_modules", "pkg"), { recursive: true });
    await writeFile(join(root, "a", "node_modules", "pkg", "app.js"), "1");
    await mkdir(join(root, ".hidden"), { recursive: true });
    await writeFile(join(root, ".hidden", "app-secret.ts"), "1");
    await writeFile(join(root, ".dotapp.ts"), "1");
    // Make an excluded directory unreadable: entering it would flag incomplete.
    const locked = join(root, "node_modules");
    await mkdir(locked, { recursive: true });
    await writeFile(join(locked, "app-locked.js"), "1");
    await chmod(locked, 0o000);
    try {
      const byName = await searchWorkspace(root, {
        ...DEFAULT_QUERY,
        query: "app",
        exclude: ["node_modules"],
      });
      expect(byName.matches).toEqual(
        expect.arrayContaining([
          { path: "apps", type: "directory" },
          { path: "src/App.ts", type: "file" },
        ])
      );
      expect(byName.matches.map((match) => match.path)).not.toContain(
        "lib/gen/keep.ts"
      );
      expect(
        byName.matches.some((match) => match.path.includes("node_modules"))
      ).toBe(false);
      expect(byName.incomplete).toBe(false);

      const byPath = await searchWorkspace(root, {
        ...DEFAULT_QUERY,
        query: "src/app",
        exclude: [],
      });
      expect(byPath.matches).toEqual([
        { path: "src/App.ts", type: "file" },
      ]);

      const byPathExclusion = await searchWorkspace(root, {
        ...DEFAULT_QUERY,
        query: "gen",
        exclude: ["src/gen"],
      });
      expect(byPathExclusion.matches.map((match) => match.path)).toEqual([
        "lib/gen",
      ]);
      expect(
        byPathExclusion.matches.some((match) =>
          match.path.startsWith("src/gen")
        )
      ).toBe(false);
      const excludedByPath = await searchWorkspace(root, {
        ...DEFAULT_QUERY,
        query: "lib/gen/keep",
        exclude: ["src/gen"],
      });
      expect(excludedByPath.matches).toEqual([
        { path: "lib/gen/keep.ts", type: "file" },
      ]);

      const byNameExclusion = await searchWorkspace(root, {
        ...DEFAULT_QUERY,
        query: ".",
        exclude: ["node_modules"],
      });
      expect(
        byNameExclusion.matches.some((match) =>
          match.path.includes("node_modules")
        )
      ).toBe(false);

      const withoutHidden = await searchWorkspace(root, {
        ...DEFAULT_QUERY,
        query: "app",
        exclude: ["node_modules"],
        hidden: false,
      });
      expect(
        withoutHidden.matches.some(
          (match) =>
            match.path.startsWith(".") || match.path.includes("/.")
        )
      ).toBe(false);

      const withHidden = await searchWorkspace(root, {
        ...DEFAULT_QUERY,
        query: "app",
        exclude: ["node_modules"],
        hidden: true,
      });
      expect(withHidden.matches.map((match) => match.path)).toEqual(
        expect.arrayContaining([".dotapp.ts", ".hidden/app-secret.ts"])
      );
    } finally {
      await chmod(locked, 0o755);
    }
  });

  test("C10 gitignore applies only inside a git repository", async () => {
    root = await tempDir("harness-workspace-search-git-");
    await mkdir(join(root, "dist"), { recursive: true });
    await mkdir(join(root, "src"), { recursive: true });
    await writeFile(join(root, ".gitignore"), "dist/\n");
    await writeFile(join(root, "dist", "main.js"), "1");
    await writeFile(join(root, "src", "main.ts"), "1");
    const init = spawnSync("git", ["init", "-q"], { cwd: root });
    expect(init.status).toBe(0);

    const respecting = await searchWorkspace(root, {
      ...DEFAULT_QUERY,
      query: "main",
      gitignore: true,
    });
    expect(respecting.matches.map((match) => match.path)).not.toContain(
      "dist/main.js"
    );
    expect(respecting.matches.map((match) => match.path)).toContain(
      "src/main.ts"
    );

    const ignoring = await searchWorkspace(root, {
      ...DEFAULT_QUERY,
      query: "main",
      gitignore: false,
    });
    expect(ignoring.matches.map((match) => match.path)).toEqual(
      expect.arrayContaining(["dist/main.js", "src/main.ts"])
    );

    const plain = await tempDir("harness-workspace-search-nogit-");
    try {
      await mkdir(join(plain, "dist"), { recursive: true });
      await writeFile(join(plain, ".gitignore"), "dist/\n");
      await writeFile(join(plain, "dist", "main.js"), "1");
      const noRepo = await searchWorkspace(plain, {
        ...DEFAULT_QUERY,
        query: "main",
        gitignore: true,
      });
      expect(noRepo.matches.map((match) => match.path)).toContain(
        "dist/main.js"
      );
    } finally {
      await removeDir(plain);
    }
  });

  test("git ls-files receives the filtered environment builder", async () => {
    root = await tempDir("harness-workspace-search-env-");
    await writeFile(join(root, "match.txt"), "x");
    const bin = join(root, "bin");
    await mkdir(bin, { recursive: true });
    const envFile = join(root, "git-env.json");
    const fakeGit = join(bin, "git");
    await writeFile(
      fakeGit,
      `#!/usr/bin/env node\nrequire("node:fs").writeFileSync(process.env.PROBE_ENV_FILE, JSON.stringify(process.env));\n`,
      "utf8"
    );
    await chmod(fakeGit, 0o755);
    const saved = {
      PATH: process.env.PATH,
      FAKE_API_KEY: process.env.FAKE_API_KEY,
      HARNESS__X: process.env.HARNESS__X,
      DATABASE_URL: process.env.DATABASE_URL,
      PROBE_ENV_FILE: process.env.PROBE_ENV_FILE,
    };
    process.env.PATH = `${bin}:${saved.PATH ?? ""}`;
    process.env.FAKE_API_KEY = "fake-provider-key";
    process.env.HARNESS__X = "fake-internal";
    process.env.DATABASE_URL = "postgres://user:fake@db/app";
    process.env.PROBE_ENV_FILE = envFile;
    try {
      await searchWorkspace(root, {
        ...DEFAULT_QUERY,
        query: "match",
        gitignore: true,
        childEnvironment: () => childEnvironment(),
      });
      const seen = JSON.parse(await readFile(envFile, "utf8")) as Record<string, string>;
      expect(seen.FAKE_API_KEY).toBeUndefined();
      expect(seen.HARNESS__X).toBeUndefined();
      expect(seen.DATABASE_URL).toBe("postgres://user:fake@db/app");
      expect(seen.PROBE_ENV_FILE).toBe(envFile);
      expect(seen.PATH).toBeTruthy();
      expect(seen.HOME).toBeTruthy();
    } finally {
      for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  test("C11 search enforces result entry and time budgets and never follows symlinks", async () => {
    root = await tempDir("harness-workspace-search-budget-");
    const many = join(root, "many");
    await mkdir(many, { recursive: true });
    await Promise.all(
      Array.from({ length: 513 }, (_, index) =>
        writeFile(
          join(many, `match-${String(index).padStart(3, "0")}.txt`),
          "x"
        )
      )
    );

    const capped = await searchWorkspace(root, {
      ...DEFAULT_QUERY,
      query: "match",
    });
    expect(capped.matches).toHaveLength(512);
    expect(capped.count).toBe(512);
    expect(capped.truncated).toBe(true);
    expect(capped.incomplete).toBe(false);

    const entryCap = await searchWorkspace(root, {
      ...DEFAULT_QUERY,
      query: "match",
      limits: { maxResults: 512, maxEntries: 2, timeoutMs: 30000 },
    });
    expect(entryCap.incomplete).toBe(true);

    const outside = await tempDir("harness-workspace-search-outside-");
    const locked = join(root, "locked");
    await mkdir(locked, { recursive: true });
    await writeFile(join(locked, "match-locked.txt"), "1");
    await writeFile(join(outside, "passwd"), "secret");
    try {
      await symlink("/etc", join(root, "link"), "dir");
      const linked = await searchWorkspace(root, {
        ...DEFAULT_QUERY,
        query: "passwd",
      });
      expect(
        linked.matches.some((match) => match.path.startsWith("link"))
      ).toBe(false);
      expect(linked.matches).toHaveLength(0);

      await chmod(locked, 0o000);
      try {
        const unreadable = await searchWorkspace(root, {
          ...DEFAULT_QUERY,
          query: "match",
        });
        expect(unreadable.incomplete).toBe(true);
      } finally {
        await chmod(locked, 0o755);
      }
    } finally {
      await removeDir(outside);
    }

    await expect(
      searchWorkspace(root, {
        ...DEFAULT_QUERY,
        query: "match",
        limits: { maxResults: 512, maxEntries: 100000, timeoutMs: 1 },
      })
    ).rejects.toMatchObject({
      code: 503,
      message: expect.stringContaining("WorkspaceSearchTimeout"),
    });
    await expect(
      searchWorkspace(root, {
        ...DEFAULT_QUERY,
        query: "match",
        limits: { maxResults: 512, maxEntries: 100000, timeoutMs: 0 },
      })
    ).rejects.toBeInstanceOf(WorkspaceSearchTimeoutError);
  });

  test("search parameters validate q exclude hidden and gitignore", () => {
    expect(
      parseWorkspaceSearchParams({
        q: "  app  ",
        exclude: ["./dist/", "src/gen"],
        hidden: "true",
        gitignore: "false",
      })
    ).toEqual({
      query: "app",
      exclude: ["dist", "src/gen"],
      hidden: true,
      gitignore: false,
    });
    expect(parseWorkspaceSearchParams({ q: "a" })).toEqual({
      query: "a",
      exclude: [],
      hidden: false,
      gitignore: true,
    });
    expect(() => parseWorkspaceSearchParams({ q: "" })).toThrow(
      /must not be empty/
    );
    expect(() => parseWorkspaceSearchParams({ q: "a".repeat(257) })).toThrow(
      /at most 256/
    );
    expect(() => parseWorkspaceSearchParams({ q: "a\0b" })).toThrow(/NUL/);
    expect(() =>
      parseWorkspaceSearchParams({
        q: "a",
        exclude: Array.from({ length: 65 }, () => "dist"),
      })
    ).toThrow(/At most 64/);
    for (const invalid of ["../x", "*.log", "/etc"]) {
      expect(() =>
        parseWorkspaceSearchParams({ q: "a", exclude: [invalid] })
      ).toThrow(/Invalid exclude rule/);
    }
  });
});
