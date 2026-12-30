import "reflect-metadata";
import {
  readdir,
  readFile,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { suggestChecks } from "../../../../src/backend/core/task/checks/suggest";
import { removeDir, tempDir } from "../tools/support";

describe("suggestChecks", () => {
  const folders: string[] = [];

  async function newFolder(): Promise<string> {
    const dir = await tempDir("harness-suggest-checks-");
    folders.push(dir);
    return dir;
  }

  async function folder(files: Record<string, string>): Promise<string> {
    const dir = await newFolder();
    for (const [name, content] of Object.entries(files)) {
      await writeFile(join(dir, name), content, "utf8");
    }
    return dir;
  }

  afterEach(async () => {
    await Promise.all(folders.splice(0).map((dir) => removeDir(dir)));
  });

  it("proposes the scripts of package.json with the program of its lock file", async () => {
    const dir = await folder({
      "package.json": JSON.stringify({
        scripts: {
          build: "tsc",
          test: "vitest run",
          lint: "eslint .",
          typecheck: "tsc --noEmit",
          other: "ignored",
        },
      }),
      "pnpm-lock.yaml": "",
    });
    expect(await suggestChecks(dir)).toEqual({
      setup: "pnpm install --frozen-lockfile",
      setupMinutes: 30,
      checks: [
        { name: "typecheck", run: "pnpm run typecheck", minutes: 10 },
        { name: "lint", run: "pnpm run lint", minutes: 10 },
        { name: "test", run: "pnpm test", minutes: 10 },
        { name: "build", run: "pnpm run build", minutes: 10 },
      ],
    });
  });

  it("uses yarn and npm from the lock file, npm when there is none", async () => {
    const scripts = JSON.stringify({ scripts: { lint: "eslint ." } });
    const yarn = await folder({
      "package.json": scripts,
      "yarn.lock": "",
    });
    expect(await suggestChecks(yarn)).toEqual({
      setup: "yarn install --frozen-lockfile",
      setupMinutes: 30,
      checks: [{ name: "lint", run: "yarn run lint", minutes: 10 }],
    });
    const npm = await folder({
      "package.json": scripts,
      "package-lock.json": "{}",
    });
    expect(await suggestChecks(npm)).toEqual({
      setup: "npm ci",
      setupMinutes: 30,
      checks: [{ name: "lint", run: "npm run lint", minutes: 10 }],
    });
    const none = await folder({ "package.json": scripts });
    expect(await suggestChecks(none)).toEqual({
      setupMinutes: 30,
      checks: [{ name: "lint", run: "npm run lint", minutes: 10 }],
    });
  });

  it("the script that npm writes by itself is no check", async () => {
    const dir = await folder({
      "package.json": JSON.stringify({
        scripts: {
          test: 'echo "Error: no test specified" && exit 1',
          lint: "eslint .",
        },
      }),
    });
    expect(await suggestChecks(dir)).toEqual({
      setupMinutes: 30,
      checks: [{ name: "lint", run: "npm run lint", minutes: 10 }],
    });
  });

  it("reads a Makefile with test and lint, ignoring := targets", async () => {
    const dir = await folder({
      Makefile: "all:\n\techo all\ntest:\n\techo test\nlint :\n\techo lint\n",
    });
    expect(await suggestChecks(dir)).toEqual({
      setupMinutes: 30,
      checks: [
        { name: "test", run: "make test", minutes: 10 },
        { name: "lint", run: "make lint", minutes: 10 },
      ],
    });
    const assigned = await folder({ Makefile: "lint := eslint .\ntest := vitest\n" });
    expect(await suggestChecks(assigned)).toEqual({
      setupMinutes: 30,
      checks: [],
    });
  });

  it("reads pytest in pyproject.toml", async () => {
    const dir = await folder({
      "pyproject.toml": '[tool.poetry.group.dev.dependencies]\nPYTEST = "^8.0"\n',
    });
    expect(await suggestChecks(dir)).toEqual({
      setupMinutes: 30,
      checks: [{ name: "test", run: "pytest", minutes: 10 }],
    });
  });

  it("a taken name gets the name of its program", async () => {
    const dir = await folder({
      "package.json": JSON.stringify({
        scripts: { test: "vitest run", lint: "eslint ." },
      }),
      Makefile: "test:\n\techo test\nlint:\n\techo lint\n",
      "pyproject.toml": "pytest\n",
    });
    expect(await suggestChecks(dir)).toEqual({
      setupMinutes: 30,
      checks: [
        { name: "lint", run: "npm run lint", minutes: 10 },
        { name: "test", run: "npm test", minutes: 10 },
        { name: "make-test", run: "make test", minutes: 10 },
        { name: "make-lint", run: "make lint", minutes: 10 },
        { name: "pytest", run: "pytest", minutes: 10 },
      ],
    });
  });

  it("a link, a file above 1 MiB and an invalid package.json give nothing", async () => {
    const target = await folder({
      "package.json": JSON.stringify({ scripts: { lint: "eslint ." } }),
    });
    const linked = await folder({ "pnpm-lock.yaml": "" });
    await symlink(
      join(target, "package.json"),
      join(linked, "package.json")
    );
    expect(await suggestChecks(linked)).toEqual({
      setupMinutes: 30,
      checks: [],
    });

    const huge = await folder({
      "package.json":
        JSON.stringify({ scripts: { lint: "eslint ." } }) +
        " ".repeat(1024 * 1024 + 10),
    });
    expect(await suggestChecks(huge)).toEqual({
      setupMinutes: 30,
      checks: [],
    });

    const invalid = await folder({
      "package.json": '{ "scripts": { "lint": "eslint ." }',
      Makefile: "test:\n\techo test\n",
    });
    expect(await suggestChecks(invalid)).toEqual({
      setupMinutes: 30,
      checks: [{ name: "test", run: "make test", minutes: 10 }],
    });
  });

  it("nothing known gives an empty list", async () => {
    const dir = await newFolder();
    expect(await suggestChecks(dir)).toEqual({
      setupMinutes: 30,
      checks: [],
    });
  });

  it("it changes no file", async () => {
    const dir = await folder({
      "package.json": JSON.stringify({ scripts: { test: "vitest run" } }),
      "pnpm-lock.yaml": "lockfileVersion: 9\n",
      Makefile: "test:\n\techo test\n",
      "pyproject.toml": "pytest\n",
    });
    const before = await readdir(dir);
    const contents = await Promise.all(
      before.map((name) => readFile(join(dir, name), "utf8"))
    );
    await suggestChecks(dir);
    const after = await readdir(dir);
    expect(after).toEqual(before);
    expect(
      await Promise.all(before.map((name) => readFile(join(dir, name), "utf8")))
    ).toEqual(contents);
  });
});
