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

/** One step of a scripted turn of the fake program. */
export type FakeCodexStep =
  | { notify: [string, Record<string, unknown>] }
  | {
      request: { id: number | string; method: string; params: Record<string, unknown> };
      wait?: boolean;
    }
  | { complete: "completed" | "failed" | "interrupted"; error?: { message: string } }
  | { exit: number }
  | { hang: true }
  | { sleep: number };

/** What the fake program answers. */
export interface FakeCodexState {
  version?: string;
  /** What `account/read` prints as the account; `null` when signed out. */
  account?: Record<string, unknown> | null;
  /** Models of one `model/list` page. */
  models?: Array<Record<string, unknown>>;
  /** Models of each page of `model/list`, in order; each answer carries the cursor of the next. */
  modelPages?: Array<Array<Record<string, unknown>>>;
  /** Answer of `account/rateLimits/read`. */
  usage?: Record<string, unknown>;
  /** `initialize` answers an error instead of its result. */
  refuseInitialize?: boolean;
  /** JSON-RPC error of `account/read`. */
  accountError?: { code: number; message: string };
  /** JSON-RPC error of `model/list`. */
  modelError?: { code: number; message: string };
  /** JSON-RPC error of `account/rateLimits/read`. */
  usageError?: { code: number; message: string };
  /** JSON-RPC error of `thread/start`. */
  threadStartError?: { code: number; message: string };
  /** JSON-RPC error of `thread/resume`; a text for an error of `no rollout`. */
  resumeError?: string | { code: number; message: string };
  /** JSON-RPC error of `turn/start`. */
  turnStartError?: { code: number; message: string };
  /** JSON-RPC error of `turn/steer`; with `turnId`, only for that `expectedTurnId`. */
  turnSteerError?: { code: number; message: string; turnId?: string };
  /** Milliseconds `turn/interrupt` waits before sending `turn/completed`. */
  interruptDelay?: number;
  /** Steps of every turn that has no script of its own. */
  turnScript?: FakeCodexStep[];
  /** Steps of each turn, in order, across processes of the program. */
  turns?: FakeCodexStep[][];
  /** `turn/interrupt` is ignored and the turn is never over by itself. */
  ignoreInterrupt?: boolean;
  /** Starts a child process that survives the program unless its group is ended. */
  spawnChild?: boolean;
  /** Never answers and never ends by itself. */
  stall?: boolean;
  /** Starts a child and never answers nor ends by itself. */
  hang?: boolean;
}

/** One start of the fake program. */
export interface FakeCodexCall {
  pid: number;
  /** The process it started, with `hang`. */
  child?: number;
  args: string[];
  cwd: string;
  env: Record<string, string>;
}

/** A fake `codex` installed in a folder. */
export interface FakeCodex {
  /** Path of the program. */
  path: string;
  /** A `PATH` where this program is the only `codex`. */
  searchPath: string;
  set(state: FakeCodexState): void;
  /** Every start since the last `forget`. */
  calls(): FakeCodexCall[];
  /** Every frame the program received on the app-server since the last `forget`. */
  received(): Array<Record<string, any>>;
  forget(): void;
}

/** The version the fake program prints at first. */
export const FAKE_CODEX_VERSION = "0.180.0";

/** The login the fake program has at first. */
export const FAKE_CODEX_ACCOUNT = {
  type: "chatgpt",
  email: "person@example.test",
  planType: "plus",
  workspaceName: "Example Workspace",
};

/** The models the fake program announces at first. */
export const FAKE_CODEX_MODELS = [
  {
    id: "gpt-6",
    displayName: "GPT-6",
    hidden: false,
    isDefault: true,
    supportedReasoningEfforts: [
      { reasoningEffort: "low", description: "Fast" },
      { reasoningEffort: "high", description: "Deep" },
    ],
    inputModalities: ["text", "image"],
  },
];

/** The quota the fake program gives at first, in Unix seconds for each reset. */
export const FAKE_CODEX_USAGE = {
  rateLimits: {
    limitId: "codex",
    limitName: null,
    normalModelSlug: null,
    primary: { usedPercent: 25, windowDurationMins: 300, resetsAt: 1893456000 },
    secondary: { usedPercent: 40, windowDurationMins: 10080, resetsAt: 1893974400 },
    planType: "plus",
  },
  rateLimitsByLimitId: null,
};

/** A `PATH` with the tools of the system and no `codex`. */
const EMPTY_SEARCH_PATH = "/usr/bin:/bin";

/**
 * Puts a fake `codex` in a new folder, which must stay out of the data folder: it writes the
 * environment it receives. The tests give {@link FakeCodex.searchPath} to the server, as the real
 * program may be on the `PATH` of this computer.
 */
export function installFakeCodex(folder: string, first: FakeCodexState = {}): FakeCodex {
  mkdirSync(folder, { recursive: true });
  copyFileSync(join(__dirname, "fake-codex.cjs"), join(folder, "fake-codex.cjs"));
  const path = join(folder, "codex");
  writeFileSync(path, `#!/bin/sh\nexec "${process.execPath}" "${folder}/fake-codex.cjs" "$@"\n`);
  chmodSync(path, 0o755);
  const log = join(folder, "fake-calls.jsonl");
  const input = join(folder, "fake-input.jsonl");
  const lines = (file: string) =>
    existsSync(file)
      ? readFileSync(file, "utf8")
          .split("\n")
          .filter(Boolean)
          .map((line) => JSON.parse(line))
      : [];
  const fake: FakeCodex = {
    path,
    searchPath: `${folder}:${EMPTY_SEARCH_PATH}`,
    set: (state) =>
      writeFileSync(
        join(folder, "fake-state.json"),
        JSON.stringify({
          version: FAKE_CODEX_VERSION,
          account: FAKE_CODEX_ACCOUNT,
          models: FAKE_CODEX_MODELS,
          usage: FAKE_CODEX_USAGE,
          ...state,
        })
      ),
    calls: () => lines(log),
    received: () => lines(input),
    forget: () => {
      rmSync(log, { force: true });
      rmSync(input, { force: true });
      rmSync(join(folder, "fake-thread-counter"), { force: true });
      rmSync(join(folder, "fake-turn-counter"), { force: true });
    },
  };
  fake.set(first);
  return fake;
}
