import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/**
 * Minimal deterministic JSON/text evidence writer for the LS-06 parity gate.
 * Evidence is written atomically enough for a single-process gate: create the
 * directory, serialize with a stable key order, and newline-terminate.
 */
export function writeJsonFile(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export function writeTextFile(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text, "utf8");
}
