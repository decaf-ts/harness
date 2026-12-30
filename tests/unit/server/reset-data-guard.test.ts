import "reflect-metadata";
import { randomUUID } from "node:crypto";
import * as os from "node:os";
import { access, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, it, expect, afterEach, vi, type Mock } from "vitest";

// Replace only `rm` so a pre-fix run that reaches the delete call can never
// remove a real path. The guard is expected to refuse before `rm` is invoked.
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    rm: vi.fn(async () => {
      throw new Error("RESET_DELETE_WAS_ATTEMPTED");
    }),
  };
});

let mockHome = "";
vi.mock("node:os", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:os")>();
  return {
    ...actual,
    homedir: () => mockHome,
  };
});

const actualFs = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
const resetDelete = rm as unknown as Mock;

const RESET_ENV = "HARNESS__RESET_DATA";

async function loadBootstrap(): Promise<typeof import("../../../src/backend/server/bootstrap")> {
  return import("../../../src/backend/server/bootstrap");
}

describe("F4 - --reset-data target guard", () => {
  const cleanup: string[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    resetDelete.mockClear();
    mockHome = "";
    delete process.env[RESET_ENV];
    delete process.env.HARNESS__HOME;
    while (cleanup.length) {
      const target = cleanup.pop() as string;
      await actualFs.rm(target, { recursive: true, force: true });
    }
  });

  async function tempDir(prefix: string): Promise<string> {
    const dir = await mkdtemp(join(os.tmpdir(), `harness-reset-${prefix}-`));
    cleanup.push(dir);
    return dir;
  }

  async function expectRefusedWithoutDeleting(root: string): Promise<void> {
    const { bootstrapHarnessServer } = await loadBootstrap();
    resetDelete.mockClear();

    await expect(
      bootstrapHarnessServer({
        persistence: { adapter: "fs", root },
        commandLine: ["--reset-data", "--yes"],
      })
    ).rejects.toBeDefined();

    expect(resetDelete).not.toHaveBeenCalled();
  }

  it("does not enable reset from HARNESS__RESET_DATA alone", async () => {
    const { resolveHarnessBootConfig } = await loadBootstrap();
    process.env[RESET_ENV] = "1";

    const resolved = resolveHarnessBootConfig({
      persistence: { adapter: "fs", root: join(os.tmpdir(), "harness-reset-env") },
      commandLine: [],
    });

    expect(resolved.resetData).toBe(false);
  });

  it.each([
    ["filesystem root", "/", "/"],
    ["working directory", "cwd", process.cwd()],
    ["ancestor of cwd", "ancestor", dirname(process.cwd())],
  ])("refuses %s without attempting a delete", async (_label, _kind, root) => {
    await expectRefusedWithoutDeleting(root);
  });

  it("refuses the home directory without attempting a delete", async () => {
    const home = await tempDir("home");
    mockHome = home;

    await expectRefusedWithoutDeleting(home);
  });

  it("refuses a symlink target without attempting a delete", async () => {
    const base = await tempDir("symlink");
    const realDir = join(base, "real-data");
    await mkdir(realDir, { recursive: true });
    const link = join(base, "linked-data");
    await symlink(realDir, link);

    await expectRefusedWithoutDeleting(link);
  });

  it("refuses an allowed-looking target whose ancestor symlink escapes the allowed roots without deleting", async () => {
    const home = await tempDir("home-symlink-ancestor");
    const external = await tempDir("external");
    const externalData = join(external, "persistence");
    await mkdir(externalData, { recursive: true });
    const sentinel = join(externalData, "sentinel.txt");
    await writeFile(sentinel, "outside-allowed-roots");
    await symlink(external, join(home, "linked"));
    process.env.HARNESS__HOME = home;

    const target = join(home, "linked", "persistence");
    await expectRefusedWithoutDeleting(target);
    await expect(access(sentinel)).resolves.toBeUndefined();
  });

  it("refuses <cwd>/.harness/data when <cwd>/.harness is a symlink into an external important directory", async () => {
    const fakeCwd = await tempDir("cwd-harness-symlink");
    const home = await tempDir("home-cwd-harness-symlink");
    const important = await tempDir("important-cwd-harness");
    mockHome = home;
    const data = join(important, "data");
    await mkdir(data, { recursive: true });
    const sentinel = join(data, "sentinel.txt");
    await writeFile(sentinel, "outside-allowed-roots");
    await symlink(important, join(fakeCwd, ".harness"));
    vi.spyOn(process, "cwd").mockReturnValue(fakeCwd);

    await expectRefusedWithoutDeleting(join(fakeCwd, ".harness", "data"));
    await expect(access(sentinel)).resolves.toBeUndefined();
  });

  it("refuses <homeLink>/data when HARNESS__HOME is a symlink into an external important directory", async () => {
    const fakeCwd = await tempDir("cwd-home-symlink");
    const home = await tempDir("home-home-symlink");
    const important = await tempDir("important-home-link");
    mockHome = home;
    const data = join(important, "data");
    await mkdir(data, { recursive: true });
    const sentinel = join(data, "sentinel.txt");
    await writeFile(sentinel, "outside-allowed-roots");
    const homeLink = join(fakeCwd, "home-link");
    await symlink(important, homeLink);
    process.env.HARNESS__HOME = homeLink;
    vi.spyOn(process, "cwd").mockReturnValue(fakeCwd);

    await expectRefusedWithoutDeleting(join(homeLink, "data"));
    await expect(access(sentinel)).resolves.toBeUndefined();
  });

  it("refuses an allowed root whose ancestor is a symlink into an external important directory", async () => {
    const fakeCwd = await tempDir("cwd-ancestor-symlink");
    const home = await tempDir("home-ancestor-symlink");
    const important = await tempDir("important-ancestor-link");
    const linkBase = await tempDir("ancestor-link-base");
    mockHome = home;
    const data = join(important, "home", "data");
    await mkdir(data, { recursive: true });
    const sentinel = join(data, "sentinel.txt");
    await writeFile(sentinel, "outside-allowed-roots");
    await symlink(important, join(linkBase, "link"));
    process.env.HARNESS__HOME = join(linkBase, "link", "home");
    vi.spyOn(process, "cwd").mockReturnValue(fakeCwd);

    await expectRefusedWithoutDeleting(
      join(process.env.HARNESS__HOME, "data")
    );
    await expect(access(sentinel)).resolves.toBeUndefined();
  });

  it("does not widen the allowed roots for HARNESS__HOME pointing at /, home, cwd, or their ancestors", async () => {
    const fakeCwd = await tempDir("cwd-unwidened");
    const home = await tempDir("home-unwidened");
    const important = await tempDir("important-unwidened");
    mockHome = home;
    const data = join(important, "data");
    await mkdir(data, { recursive: true });
    const sentinel = join(data, "sentinel.txt");
    await writeFile(sentinel, "outside-allowed-roots");
    vi.spyOn(process, "cwd").mockReturnValue(fakeCwd);

    const candidates = [
      "/",
      home,
      dirname(home),
      fakeCwd,
      dirname(fakeCwd),
    ];
    for (const candidate of candidates) {
      process.env.HARNESS__HOME = candidate;
      await expectRefusedWithoutDeleting(data);
      await expect(access(sentinel)).resolves.toBeUndefined();
    }
  });

  it("accepts a symlink-free <cwd>/.harness/data target", async () => {
    const { resolveHarnessBootConfig } = await loadBootstrap();
    const fakeCwd = await tempDir("cwd-accept-harness");
    const home = await tempDir("home-accept-harness");
    mockHome = home;
    const root = join(fakeCwd, ".harness", "data");
    await mkdir(root, { recursive: true });
    process.env.HARNESS__HOME = join(home, "decaf");
    vi.spyOn(process, "cwd").mockReturnValue(fakeCwd);

    const resolved = resolveHarnessBootConfig({
      persistence: { adapter: "fs", root },
      commandLine: ["--reset-data", "--yes"],
    });

    expect(resolved.resetData).toBe(true);
    expect(resolved.persistence.root).toBe(root);
  });

  it("accepts a path inside the harness home", async () => {
    const { resolveHarnessBootConfig } = await loadBootstrap();
    const home = await tempDir("home-accept");
    const root = join(home, "data");
    await mkdir(root, { recursive: true });
    process.env.HARNESS__HOME = home;

    const resolved = resolveHarnessBootConfig({
      persistence: { adapter: "fs", root },
      commandLine: ["--reset-data", "--yes"],
    });

    expect(resolved.resetData).toBe(true);
    expect(resolved.persistence.root).toBe(root);
  });

  it("accepts --clean-data as an alias for --reset-data when parsing and resolving boot config", async () => {
    const { parseHarnessCommandLine, resolveHarnessBootConfig } =
      await loadBootstrap();
    const home = await tempDir("home-clean-alias");
    const root = join(home, "data");
    await mkdir(root, { recursive: true });
    process.env.HARNESS__HOME = home;

    const parsed = parseHarnessCommandLine(["--clean-data", "--yes"]);
    expect(parsed.options.resetData).toBe(true);
    expect(parsed.rest).toEqual(["--yes"]);

    const resolved = resolveHarnessBootConfig({
      persistence: { adapter: "fs", root },
      commandLine: ["--clean-data", "--yes"],
    });

    expect(resolved.resetData).toBe(true);
    expect(resolved.persistence.root).toBe(root);
    expect(resetDelete).not.toHaveBeenCalled();
  });

  it("leaves the working directory intact when boot refuses to reset it", async () => {
    const { bootstrapHarnessServer } = await loadBootstrap();
    const sentinel = join(process.cwd(), `.reset-guard-${randomUUID()}`);
    await writeFile(sentinel, "sentinel");

    try {
      await expect(
        bootstrapHarnessServer({
          persistence: { adapter: "fs", root: process.cwd() },
          commandLine: ["--reset-data", "--yes"],
        })
      ).rejects.toBeDefined();
      await expect(access(sentinel)).resolves.toBeUndefined();
    } finally {
      await actualFs.rm(sentinel, { force: true });
    }
  });
});
