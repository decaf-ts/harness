/**
 * GENERATED FILE — do not edit by hand.
 * Produced by `bin/plugin-list.mjs` (`npm run plugin-list`) from the plugins that have `src/ui/plugin.ts`.
 */
import type { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { BrowserPlugin } from "@decaf-ts/harness-browser/ui/shell";
import { CommandsPlugin } from "@decaf-ts/harness-commands/ui/shell";
import { FilesPlugin } from "@decaf-ts/harness-files/ui/shell";
import { GenuiPlugin } from "@decaf-ts/harness-genui/ui/shell";
import { GitPlugin } from "@decaf-ts/harness-git/ui/shell";
import { MemoryPlugin } from "@decaf-ts/harness-memory/ui/shell";
import { ModlensPlugin } from "@decaf-ts/harness-modlens/ui/shell";
import { ProvidersPlugin } from "@decaf-ts/harness-providers/ui/shell";
import { TerminalPlugin } from "@decaf-ts/harness-terminal/ui/shell";
import { WorkspacesPlugin } from "@decaf-ts/harness-workspaces/ui/shell";

export const HARNESS_PLUGINS: readonly HarnessPlugin[] = [new BrowserPlugin(), new CommandsPlugin(), new FilesPlugin(), new GenuiPlugin(), new GitPlugin(), new MemoryPlugin(), new ModlensPlugin(), new ProvidersPlugin(), new TerminalPlugin(), new WorkspacesPlugin()];
