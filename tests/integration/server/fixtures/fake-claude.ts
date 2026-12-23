import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

/** What the fake program answers. */
export interface FakeClaudeState {
  version?: string;
  /** Login of this computer, as `auth status --json` prints it; `null` when signed out. */
  login?: Record<string, unknown> | null;
  /** The program starts a child and never ends by itself. */
  hang?: boolean;
}

/** One start of the fake program. */
export interface FakeClaudeCall {
  pid: number;
  /** The process it started, with `hang`. */
  child?: number;
  args: string[];
  cwd: string;
  env: Record<string, string>;
}

/** A fake `claude` installed in a folder. */
export interface FakeClaude {
  /** Path of the program. */
  path: string;
  /** A `PATH` where this program is the only `claude`. */
  searchPath: string;
  set(state: FakeClaudeState): void;
  /** Every start since the last `forget`. */
  calls(): FakeClaudeCall[];
  forget(): void;
}

/** The login the fake program has at first. */
export const FAKE_LOGIN = {
  authMethod: "claude.ai",
  email: "person@example.test",
  orgId: "org-1",
  subscriptionType: "max",
};

/** A `PATH` with the tools of the system and no `claude`. */
export const EMPTY_SEARCH_PATH = "/usr/bin:/bin";

/**
 * Puts a fake `claude` in a new folder, which must stay out of the data folder: it writes the
 * environment it receives. The tests give {@link FakeClaude.searchPath} to the server, as the real
 * program may be on the `PATH` of this computer.
 */
export function installFakeClaude(folder: string, first: FakeClaudeState = {}): FakeClaude {
  mkdirSync(folder, { recursive: true });
  copyFileSync(join(__dirname, "fake-claude.cjs"), join(folder, "fake-claude.cjs"));
  const path = join(folder, "claude");
  writeFileSync(path, `#!/bin/sh\nexec "${process.execPath}" "${folder}/fake-claude.cjs" "$@"\n`);
  chmodSync(path, 0o755);
  const log = join(folder, "fake-calls.jsonl");
  const fake: FakeClaude = {
    path,
    searchPath: `${folder}:${EMPTY_SEARCH_PATH}`,
    set: (state) =>
      writeFileSync(
        join(folder, "fake-state.json"),
        JSON.stringify({ version: "9.8.7", login: FAKE_LOGIN, ...state })
      ),
    calls: () =>
      existsSync(log)
        ? readFileSync(log, "utf8")
            .split("\n")
            .filter(Boolean)
            .map((line) => JSON.parse(line) as FakeClaudeCall)
        : [],
    forget: () => rmSync(log, { force: true }),
  };
  fake.set(first);
  return fake;
}

/** Whether a process exists. */
export function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
