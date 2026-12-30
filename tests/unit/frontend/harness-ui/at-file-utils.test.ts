/**
 * C3 regression guard: runs the moved at-file `utils.spec.ts` cases under Vitest.
 * The moved spec uses only the runner globals (`describe`, `it`, `expect`),
 * which Vitest provides through `globals: true`; importing the globals here
 * keeps this file with an explicit runner import.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { describe, it, expect } from "vitest";
import "../../../../plugins/core/src/ui/mentions/utils.spec";
