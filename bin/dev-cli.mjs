#!/usr/bin/env node
/**
 * Repository entry for the CLI (`npm run cli`): gives the process the
 * development default harness home (`HARNESS__DEFAULT_HOME`, via
 * `bin/dev-home.cjs`) and then runs the same `bin/harness.cjs` the installed
 * package exposes. The installed command itself keeps `~/.decaf-harness`.
 */
import { applyDevHarnessHome } from "./dev-home.cjs";

applyDevHarnessHome();
await import("./harness.cjs");
