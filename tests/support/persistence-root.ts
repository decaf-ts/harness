import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";

function contains(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/**
 * Gives a test file a persistence root of its own, unless the suite set one.
 * A root inside the repository (the real `./.harness/data` included), or a
 * root an exported tree carries, is refused.
 */
export function isolatePersistenceRoot(
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd(),
  runRoot: string = env.HARNESS_VITEST_HOMES || tmpdir()
): string {
  const configured = env.PERSISTENCE__ROOT?.trim();
  if (configured) {
    const root = resolve(cwd, configured);
    if (contains(resolve(cwd), root)) {
      throw new Error(
        `Refusing PERSISTENCE__ROOT="${configured}": a test run keeps its data outside the repository (resolved ${root})`
      );
    }
    return root;
  }
  const root = mkdtempSync(join(runRoot, "harness-vitest-data-"));
  env.PERSISTENCE__ROOT = root;
  return root;
}
