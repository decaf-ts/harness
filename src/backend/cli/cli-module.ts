import type { Command } from "commander";
import { createHarnessCli } from "./program";

export default function harnessCliModule(): Command {
  return createHarnessCli({ exitOverride: false });
}
