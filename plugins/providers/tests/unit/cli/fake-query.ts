import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

/** What the fake `query` of the Agent SDK answers. */
export interface FakeAnswers {
  models?: () => Promise<unknown>;
  usage?: () => Promise<unknown>;
}

/**
 * An implementation of `query` for `jest.mock`: it answers the two questions and keeps the options of
 * each start. With `program`, it also starts that program through the spawner it was given.
 */
export function fakeQuery(answers: FakeAnswers, program?: { command: string; args: string[] }) {
  const started: Array<Record<string, any>> = [];
  const pids: number[] = [];
  const implementation = ({ options }: { options: Record<string, any> }) => {
    started.push(options);
    if (program) {
      const child = options.spawnClaudeCodeProcess({ ...program, env: options.env });
      pids.push(child.pid);
    }
    return {
      supportedModels: () => answers.models!(),
      usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: () => answers.usage!(),
      close: () => undefined,
    };
  };
  return { implementation, started, pids };
}

/** Writes a login file that expired and can be renewed, with values that are not a login. */
export function expireLogin(root: string): void {
  const folder = join(root, "home", ".claude");
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, ".credentials.json"),
    JSON.stringify({ claudeAiOauth: { expiresAt: 1, refreshToken: "not-a-token" } })
  );
}
