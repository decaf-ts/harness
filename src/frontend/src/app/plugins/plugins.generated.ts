/**
 * GENERATED FILE — do not edit by hand.
 * Produced by `bin/plugin-list.mjs` (`npm run plugin-list`) from the plugins that have `src/ui/plugin.ts`.
 */
import type { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { ProvidersPlugin } from "@decaf-ts/harness-providers/ui/shell";
import { TerminalPlugin } from "@decaf-ts/harness-terminal/ui/shell";

export const HARNESS_PLUGINS: readonly HarnessPlugin[] = [new ProvidersPlugin(), new TerminalPlugin()];
