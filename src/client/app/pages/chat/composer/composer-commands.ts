/**
 * Pure command-palette catalog, filtering, and parsing for the harness
 * composer.
 *
 * The catalog is intentionally static: commands either act locally on the
 * composer or are forwarded to the page, which owns the session behaviour. No
 * framework imports.
 */

/**
 * One command offered by the composer command palette.
 *
 * @interface ComposerCommand
 * @property {string} name - command name without the leading slash.
 * @property {string} [description] - human-readable description.
 * @property {Array} [aliases] - alternative names matched by the prefix filter.
 * @property {string} [group] - group heading used to organize the palette.
 * @property {boolean} [acceptsArgs] - whether the command accepts trailing arguments.
 */
export interface ComposerCommand {
  /** Command name without the leading slash. */
  name: string;
  /** Human-readable description. */
  description?: string;
  // Alternative names matched by the prefix filter.
  aliases?: readonly string[];
  /** Group heading used to organize the palette. */
  group?: string;
  /** Whether the command accepts trailing arguments (`/model gpt`). */
  acceptsArgs?: boolean;
}

/** Parsed slash-command input. */
export interface ComposerCommandInvocation {
  /** Command name without the leading slash. */
  name: string;
  /** Raw trailing arguments (empty string when none). */
  args: string;
}

/** Group label for the palette when a command does not declare one. */
export const COMPOSER_COMMAND_DEFAULT_GROUP = "general";

/**
 * Built-in composer commands. Hosts may extend this list by passing their own
 * catalog into {@link filterComposerCommands}.
 */
export const COMPOSER_COMMANDS: readonly ComposerCommand[] = [
  {
    name: "help",
    description: "Show available commands and keyboard shortcuts",
    group: "general",
  },
  {
    name: "clear",
    description: "Clear the draft and pending attachments",
    aliases: ["reset"],
    group: "composer",
  },
  {
    name: "attach",
    description: "Attach files to the next message",
    aliases: ["upload"],
    group: "composer",
  },
  {
    name: "new",
    description: "Start a new conversation",
    group: "session",
  },
  {
    name: "compact",
    description: "Compact the current conversation context",
    aliases: ["summarize"],
    group: "session",
    acceptsArgs: true,
  },
  {
    name: "model",
    description: "Choose the model for this session",
    group: "session",
    acceptsArgs: true,
  },
  {
    name: "permissions",
    description: "Review the active permission preset",
    aliases: ["permission"],
    group: "security",
    acceptsArgs: true,
  },
  {
    name: "settings",
    description: "Open harness settings",
    group: "general",
  },
  {
    name: "skills",
    description: "Browse the skills offered by this harness",
    group: "general",
  },
  {
    name: "stop",
    description: "Stop the running response",
    group: "composer",
  },
];

/** Normalize a raw slash query by dropping one leading slash and trimming. */
export function normalizeComposerCommandQuery(query: string): string {
  return query.replace(/^\//, "").trim().toLowerCase();
}

function commandKeys(command: ComposerCommand): string[] {
  return [command.name, ...(command.aliases ?? [])].map((key) =>
    key.toLowerCase()
  );
}

/**
 * Filter the command catalog by a prefix query.
 *
 * A blank query returns every command. Name/alias prefix matches rank above
 * substring matches; equal matches keep catalog order.
 *
 * @param commands - Catalog to filter.
 * @param query - Raw query (leading `/` optional).
 * @returns Matching commands in ranked order.
 */
export function filterComposerCommands(
  commands: readonly ComposerCommand[],
  query: string
): ComposerCommand[] {
  const normalized = normalizeComposerCommandQuery(query);
  if (!normalized) return [...commands];
  const prefix: ComposerCommand[] = [];
  const contains: ComposerCommand[] = [];
  for (const command of commands) {
    const keys = commandKeys(command);
    if (keys.some((key) => key.startsWith(normalized))) {
      prefix.push(command);
    } else if (keys.some((key) => key.includes(normalized))) {
      contains.push(command);
    }
  }
  return [...prefix, ...contains];
}

/**
 * Whether a command matches an exact name or alias.
 *
 * @param command - Command to test.
 * @param name - Name without the leading slash.
 * @returns True on an exact name/alias match.
 */
export function composerCommandMatchesName(
  command: ComposerCommand,
  name: string
): boolean {
  const target = name.toLowerCase();
  return commandKeys(command).includes(target);
}

/**
 * Parse a slash-command invocation from a draft line.
 *
 * @param input - Raw draft text (may include a leading `/`).
 * @returns The parsed invocation, or `null` when the input is not a command.
 */
export function parseComposerCommand(
  input: string
): ComposerCommandInvocation | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith("/")) return null;
  const body = trimmed.slice(1);
  if (body.length === 0) return null;
  const match = /^([^\s/]+)(?:[\s]+([\s\S]*))?$/.exec(body);
  if (!match) return null;
  return { name: match[1], args: (match[2] ?? "").trim() };
}

/**
 * Find the catalog entry for a slash-command invocation.
 *
 * @param input - Raw draft text.
 * @param commands - Catalog to search.
 * @returns The matching command, or `null` when none matches.
 */
export function resolveComposerCommand(
  input: string,
  commands: readonly ComposerCommand[] = COMPOSER_COMMANDS
): ComposerCommand | null {
  const invocation = parseComposerCommand(input);
  if (!invocation) return null;
  return (
    commands.find((command) =>
      composerCommandMatchesName(command, invocation.name)
    ) ?? null
  );
}

/**
 * Group filtered commands by their `group`, preserving first-seen order.
 *
 * @param {Array} commands - the commands to group.
 * @return {Array} group buckets in first-seen order.
 */
export function groupComposerCommands(
  commands: readonly ComposerCommand[]
): { group: string; commands: ComposerCommand[] }[] {
  const order: string[] = [];
  const buckets = new Map<string, ComposerCommand[]>();
  for (const command of commands) {
    const group = command.group ?? COMPOSER_COMMAND_DEFAULT_GROUP;
    if (!buckets.has(group)) {
      buckets.set(group, []);
      order.push(group);
    }
    buckets.get(group)?.push(command);
  }
  return order.map((group) => ({ group, commands: buckets.get(group) ?? [] }));
}

/**
 * Whether a keyboard event is the command-palette launcher (Ctrl/Cmd+K).
 *
 * @param event - Keyboard event-like object.
 * @returns True for Ctrl+K or Meta+K without Alt.
 */
export function isComposerCommandPaletteShortcut(event: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}): boolean {
  return (
    (event.ctrlKey === true || event.metaKey === true) &&
    event.altKey !== true &&
    event.key.toLowerCase() === "k"
  );
}
