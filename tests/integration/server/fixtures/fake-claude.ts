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
  /** Models the start of the Agent SDK announces. */
  models?: Array<Record<string, unknown>>;
  /** Answer of the `get_usage` request. */
  usage?: Record<string, unknown>;
  /** The program starts a child and never ends by itself. */
  hang?: boolean;
  /**
   * How it answers a message; with `hang`, it starts a child and never ends the answer; with
   * `stall`, it never answers the start of the Agent SDK either.
   */
  turn?: { session?: string; text?: string; thinking?: string; hang?: boolean; stall?: boolean; use?: { name: string; input?: Record<string, unknown> } };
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
  /** Every message the program received from the Agent SDK since the last `forget`. */
  received(): Array<Record<string, any>>;
  /** Every tool use of the program since the last `forget`. */
  used(): Array<Record<string, any>>;
  forget(): void;
}

/** The login the fake program has at first. */
export const FAKE_LOGIN = {
  authMethod: "claude.ai",
  email: "person@example.test",
  orgId: "org-1",
  subscriptionType: "max",
};

/** The models the fake program announces at first. */
export const FAKE_MODELS = [
  {
    value: "large",
    displayName: "Large",
    description: "The large one",
    supportsEffort: true,
    supportedEffortLevels: ["low", "high"],
  },
  { value: "small", displayName: "Small", description: "The small one" },
];

/** The quota the fake program gives at first. */
export const FAKE_USAGE = {
  session: {},
  subscription_type: "max",
  rate_limits_available: true,
  rate_limits: {
    five_hour: { utilization: 25, resets_at: "2030-01-01T05:00:00Z" },
    seven_day: { utilization: 40, resets_at: "2030-01-07T00:00:00Z" },
    model_scoped: [{ display_name: "Large", utilization: 60, resets_at: null }],
  },
  behaviors: null,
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
  const input = join(folder, "fake-input.jsonl");
  const tools = join(folder, "fake-tools.jsonl");
  const lines = (file: string) =>
    existsSync(file)
      ? readFileSync(file, "utf8")
          .split("\n")
          .filter(Boolean)
          .map((line) => JSON.parse(line))
      : [];
  const fake: FakeClaude = {
    path,
    searchPath: `${folder}:${EMPTY_SEARCH_PATH}`,
    set: (state) =>
      writeFileSync(
        join(folder, "fake-state.json"),
        JSON.stringify({
          version: "9.8.7",
          login: FAKE_LOGIN,
          models: FAKE_MODELS,
          usage: FAKE_USAGE,
          ...state,
        })
      ),
    calls: () => lines(log),
    received: () => lines(input),
    used: () => lines(tools),
    forget: () => {
      rmSync(log, { force: true });
      rmSync(input, { force: true });
      rmSync(tools, { force: true });
    },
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
