import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Creates one folder for the harness homes of a Vitest run and removes it
 * when the run ends. The setup file makes one empty home per test file under it.
 */
export default async function setup(): Promise<() => void> {
  const homes = mkdtempSync(join(tmpdir(), "harness-vitest-home-"));
  process.env.HARNESS_VITEST_HOMES = homes;
  return () => rmSync(homes, { recursive: true, force: true });
}
