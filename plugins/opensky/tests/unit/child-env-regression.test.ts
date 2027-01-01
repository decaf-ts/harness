import "reflect-metadata";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PlatformDesktopRunner } from "../../src/backend/native.js";

const CONTEXT = { principal: "tester" };
const CAPTURE_DONE_MARKER = "__OPEN_SKY_CHILD_ENV_DONE__";

const SECRET_ENV: Readonly<Record<string, string>> = {
  OPENAI_API_KEY: "sk-test-openai-secret-1234567890",
  GEMINI_API_KEY: "AIza-test-gemini-secret-1234567890",
  OPENROUTER_API_KEY: "sk-or-test-openrouter-secret-1234567890",
  GITHUB_TOKEN: "ghp_testgithubtoken1234567890",
  MY_SECRET: "my-secret-value-1234567890",
  CUSTOM_API_KEY: "custom-api-key-value-1234567890",
};

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function captureScript(captureFile: string, stdoutHandler = ""): string {
  return [
    "#!/bin/sh",
    `/usr/bin/env > ${shellQuote(captureFile)}`,
    `echo ${CAPTURE_DONE_MARKER} >> ${shellQuote(captureFile)}`,
    ...(stdoutHandler ? [stdoutHandler] : []),
    "exit 0",
    "",
  ].join("\n");
}

function parseEnvCapture(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of text.split("\n")) {
    if (!line || line === CAPTURE_DONE_MARKER) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    result[line.slice(0, separator)] = line.slice(separator + 1);
  }
  return result;
}

async function waitForCapture(file: string, timeoutMs = 5000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const text = await readFile(file, "utf8");
      if (text.includes(CAPTURE_DONE_MARKER)) return text;
    } catch {
      // the helper has not written the file yet
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for captured child environment at ${file}`);
}

async function withProcessEnv(
  overrides: Record<string, string | undefined>,
  action: () => Promise<void>
): Promise<void> {
  const previous: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) previous[key] = process.env[key];
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    await action();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

interface FakeHelperFixture {
  binDir: string;
  runCapture: string;
  xdgOpenCapture: string;
  chromeCapture: string;
}

async function withFakeHelpers(
  action: (fixture: FakeHelperFixture) => Promise<void>
): Promise<void> {
  const root = await mkdtemp(path.join(os.tmpdir(), "opensky-child-env-"));
  const binDir = path.join(root, "bin");
  const runCapture = path.join(root, "xdotool-env.txt");
  const xdgOpenCapture = path.join(root, "xdg-open-env.txt");
  const chromeCapture = path.join(root, "chrome-env.txt");
  try {
    await mkdir(binDir);
    await writeFile(
      path.join(binDir, "xdotool"),
      captureScript(
        runCapture,
        [
          'case "$1" in',
          '  search) echo "4242" ;;',
          '  getwindowname) echo "Regression Window" ;;',
          '  getwindowpid) echo "999999" ;;',
          '  getdisplaygeometry) echo "1280 720" ;;',
          '  *) echo "" ;;',
          "esac",
        ].join("\n")
      ),
      { mode: 0o755 }
    );
    await writeFile(
      path.join(binDir, "xdg-open"),
      captureScript(xdgOpenCapture),
      { mode: 0o755 }
    );
    await writeFile(
      path.join(binDir, "google-chrome"),
      captureScript(chromeCapture),
      { mode: 0o755 }
    );
    await action({ binDir, runCapture, xdgOpenCapture, chromeCapture });
  } finally {
    await rm(root, { recursive: true, force: true }).catch(() => undefined);
  }
}

function expectNoSecretLeak(
  raw: string,
  captured: Record<string, string>,
  expectedPath: string
): void {
  expect(captured.PATH).toBe(expectedPath);
  expect(captured.DISPLAY).toBe(":99");
  for (const [key, value] of Object.entries(SECRET_ENV)) {
    expect(captured[key], `child env key ${key}`).toBeUndefined();
    expect(Object.values(captured), `child env value for ${key}`).not.toContain(
      value
    );
    expect(raw, `raw child env for ${key}`).not.toContain(value);
  }
  expect(
    Object.keys(captured).filter((key) => /(_API_KEY|_TOKEN|_SECRET)$/i.test(key))
  ).toEqual([]);
}

describe("PlatformDesktopRunner default executor child environment (B3)", () => {
  it("strips provider secrets from helpers run through the default run executor", async () => {
    await withFakeHelpers(async ({ binDir, runCapture }) => {
      await withProcessEnv(
        { PATH: binDir, DISPLAY: ":99", ...SECRET_ENV },
        async () => {
          const runner = new PlatformDesktopRunner({
            platform: "linux",
            environment: { DISPLAY: ":99" },
          });
          await expect(runner.listWindows({}, CONTEXT)).resolves.toEqual([
            { id: "4242", title: "Regression Window" },
          ]);
          const raw = await waitForCapture(runCapture);
          expectNoSecretLeak(raw, parseEnvCapture(raw), binDir);
        }
      );
    });
  });

  it("strips provider secrets from detached apps launched through the default spawn executor", async () => {
    await withFakeHelpers(
      async ({ binDir, xdgOpenCapture, chromeCapture }) => {
        await withProcessEnv(
          { PATH: binDir, DISPLAY: ":99", ...SECRET_ENV },
          async () => {
            const runner = new PlatformDesktopRunner({
              platform: "linux",
              environment: { DISPLAY: ":99" },
            });
            await expect(
              runner.openApp({ app: "browser" }, CONTEXT)
            ).resolves.toEqual({ opened: "browser", kind: "app" });
            const xdgRaw = await waitForCapture(xdgOpenCapture);
            expectNoSecretLeak(xdgRaw, parseEnvCapture(xdgRaw), binDir);

            await expect(
              runner.openApp({ app: "chrome" }, CONTEXT)
            ).resolves.toEqual({ opened: "chrome", kind: "app" });
            const chromeRaw = await waitForCapture(chromeCapture);
            expectNoSecretLeak(chromeRaw, parseEnvCapture(chromeRaw), binDir);
          }
        );
      }
    );
  });
});
