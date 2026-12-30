/**
 * @module harness-chat/ui/components/slash-commands/command-menu
 * @description Pure menu model of the slash-command plane: first-party faces,
 * section order, fuzzy matching and dispatch-kind resolution.
 * @summary Builds the menu rows from the effective session catalogue (or the
 * global `GET /commands` catalogue before a session exists), orders the
 * empty-query sections by usage, and ranks typed queries with
 * prefix matches first and no section headings.
 */
import { builtinCommandName } from '@decaf-ts/harness/shared';
import { Logging } from '@decaf-ts/logging';
import type {
  BuiltinCommandName,
  CommandDescriptor,
  SkillCatalogEntry,
} from '@decaf-ts/harness/shared';
import type {
  AgentChatCommandKind,
  AgentChatCommandSection,
  AgentChatSlashCommand,
} from '../../../shared/types';
import type { HarnessClientCommand } from '../../services/harness-client-commands.service';

/** Translator used to resolve the localized copy of a menu row. */
export type CommandTranslate = (
  key: string,
  params?: Record<string, unknown>
) => string;

/**
 * @description One display-ready slash-command menu row
 * @summary Extends the composer slash-command shape with the required face of
 * the menu: localized title, glyph, section, dispatch kind and the
 * `/name` alias shown when the title differs from the registered name.
 * @interface CommandMenuRow
 * @memberOf module:harness-chat/ui/components/slash-commands/command-menu
 */
export interface CommandMenuRow extends AgentChatSlashCommand {
  /** Registered command name without the leading slash. */
  readonly name: string;
  /** Localized row title. */
  readonly title: string;
  /** Localized description; empty for the client File row. */
  readonly description: string;
  /** Icon sprite glyph name. */
  readonly glyph: string;
  /** Section of the empty-query menu the row belongs to. */
  readonly section: AgentChatCommandSection;
  /** How accepting the row dispatches. */
  readonly kind: AgentChatCommandKind;
  /** `/name` alias shown when the title differs from the name, else `null`. */
  readonly alias: string | null;
  /** First-party capability face selected by identity, when recognized. */
  readonly capability?: BuiltinCommandName | 'file';
  /** True for a user-invocable skill row; accepting or sending it sends a message. */
  readonly skill?: boolean;
  /** Set on the row of a client-owned command. */
  readonly client?: HarnessClientCommand;
}

/** Registered name of the client-only File row (it owns no host command). */
export const FILE_COMMAND_NAME = 'file';

/** Icon sprite glyph of every first-party menu row. */
export const COMMAND_MENU_GLYPHS: Readonly<
  Record<BuiltinCommandName | 'file', string>
> = {
  file: 'paperclip',
  goal: 'target',
  plan: 'clipboard-list',
  feedback: 'send',
  compact: 'arrows-minimize',
  permission: 'shield',
  model: 'cpu',
  export: 'download',
};

/** Dispatch kind of every first-party menu row. */
export const COMMAND_MENU_KINDS: Readonly<
  Record<BuiltinCommandName | 'file', AgentChatCommandKind>
> = {
  file: 'action',
  goal: 'leadingInput',
  plan: 'action',
  feedback: 'leadingInput',
  compact: 'execute',
  permission: 'popupSelect',
  model: 'popupSelect',
  export: 'execute',
};

/** Row names per empty-query section, in usage order. */
export const COMMAND_SECTIONS: Readonly<
  Record<AgentChatCommandSection, readonly string[]>
> = {
  add: ['file', 'goal', 'plan', 'feedback'],
  commands: ['compact', 'permission', 'model', 'export'],
  skills: [],
};

/** Glyph of a user-invocable skill row. */
export const SKILL_MENU_GLYPH = 'sparkles';

/** Default glyph of a plugin row that declares no icon. */
const PLUGIN_GLYPH = 'terminal';

/**
 * @description Select the first-party dispatch kind of a catalogue row
 * @summary Built-in rows are selected by their `definitionId`; any other
 * descriptor with an `input` hint is a claim (`leadingInput`) and the rest
 * execute directly. The client File row is always an `action`.
 * @param {Pick<CommandDescriptor, 'definitionId' | 'input'> & { name?: string }} descriptor -
 * effective catalogue row.
 * @return {AgentChatCommandKind} the row's dispatch kind.
 * @function resolveCommandKind
 * @memberOf module:harness-chat/ui/components/slash-commands/command-menu
 */
export function resolveCommandKind(
  descriptor: Pick<CommandDescriptor, 'definitionId' | 'input'> & {
    name?: string;
  }
): AgentChatCommandKind {
  const capability = builtinCommandName(descriptor);
  if (capability) return COMMAND_MENU_KINDS[capability];
  if (descriptor.name === FILE_COMMAND_NAME) return COMMAND_MENU_KINDS.file;
  return descriptor.input ? 'leadingInput' : 'execute';
}

/**
 * @description Normalize a typed menu query
 * @summary Strips a leading slash, trims and lowercases, so `/` and an empty
 * string both mean an empty query.
 * @param {string} query - raw query typed after the slash or empty.
 * @return {string} the normalized query.
 * @function normalizeMenuQuery
 * @memberOf module:harness-chat/ui/components/slash-commands/command-menu
 */
export function normalizeMenuQuery(query: string): string {
  return String(query ?? '')
    .trim()
    .replace(/^\//, '')
    .trim()
    .toLowerCase();
}

/**
 * @description Rank one candidate text against a query
 * @summary Returns `0` for a prefix match, `1` for a contiguous substring, `2`
 * for an ordered case-insensitive subsequence, and `null` when the query is not
 * a subsequence of the text.
 * @param {string} query - typed query, already normalized.
 * @param {string} text - candidate name, title or alias.
 * @return {number | null} the match tier, best first, or `null`.
 * @function matchTextTier
 * @memberOf module:harness-chat/ui/components/slash-commands/command-menu
 */
export function matchTextTier(query: string, text: string): number | null {
  const needle = normalizeMenuQuery(query);
  if (!needle) return 0;
  const haystack = String(text ?? '').toLowerCase();
  if (haystack.startsWith(needle)) return 0;
  if (haystack.includes(needle)) return 1;
  let at = 0;
  for (const char of needle) {
    const found = haystack.indexOf(char, at);
    if (found < 0) return null;
    at = found + 1;
  }
  return 2;
}

/** Best match tier of one row over its name, title, alias and lookup aliases. */
function rowMatchTier(
  command: AgentChatSlashCommand,
  query: string
): number | null {
  const candidates = [
    command.name,
    command.title ?? '',
    command.alias ?? '',
    ...(command.aliases ?? []),
  ].filter((candidate) => candidate.length > 0);
  let best: number | null = null;
  for (const candidate of candidates) {
    const tier = matchTextTier(query, candidate);
    if (tier === null) continue;
    if (best === null || tier < best) best = tier;
  }
  return best;
}

/**
 * @description Filter and rank menu rows against a typed query
 * @summary An empty query returns every row unchanged (callers keep the
 * section ordering). A non-empty query keeps rows whose name, title or alias
 * matches as a case-insensitive ordered subsequence, prefix matches first,
 * then contiguous substrings, then subsequences, ties in input order.
 * @param {readonly T[]} commands - menu rows in display order.
 * @param {string} query - raw query, with or without a leading slash.
 * @return {T[]} the matching rows in ranked order.
 * @function filterCommandMenuRows
 * @memberOf module:harness-chat/ui/components/slash-commands/command-menu
 */
export function filterCommandMenuRows<T extends AgentChatSlashCommand>(
  commands: readonly T[],
  query: string
): T[] {
  const normalized = normalizeMenuQuery(query);
  if (!normalized) return [...commands];
  const ranked: Array<{ row: T; index: number; tier: number }> = [];
  commands.forEach((row, index) => {
    const tier = rowMatchTier(row, normalized);
    if (tier !== null) ranked.push({ row, index, tier });
  });
  ranked.sort(
    (left, right) => left.tier - right.tier || left.index - right.index
  );
  return ranked.map((entry) => entry.row);
}

/** `/name` alias shown when the localized title differs from the name. */
function aliasOf(title: string, name: string): string | null {
  return title.toLowerCase() === name.toLowerCase() ? null : `/${name}`;
}

/** Section of a first-party capability name. */
function sectionOf(capability: BuiltinCommandName): AgentChatCommandSection {
  return COMMAND_SECTIONS.add.includes(capability) ? 'add' : 'commands';
}

/** Build the menu row of one catalogue descriptor. */
function menuRowFromDescriptor(
  descriptor: CommandDescriptor,
  t: CommandTranslate
): CommandMenuRow {
  const capability = builtinCommandName(descriptor);
  const input = descriptor.input;
  if (capability) {
    const title = t(`harness.commands.label.${capability}`);
    return {
      id: descriptor.id,
      name: descriptor.name,
      title,
      description: t(`harness.commands.description.${capability}`),
      glyph: COMMAND_MENU_GLYPHS[capability],
      section: sectionOf(capability),
      kind: COMMAND_MENU_KINDS[capability],
      alias: aliasOf(title, descriptor.name),
      capability,
      ...(descriptor.definitionId
        ? { definitionId: descriptor.definitionId }
        : {}),
      ...(descriptor.pluginId ? { pluginId: descriptor.pluginId } : {}),
      ...(input?.hint ? { hint: input.hint } : {}),
      ...(input?.attachments === true ? { attachments: true } : {}),
    };
  }
  const title = descriptor.label ?? descriptor.name;
  return {
    id: descriptor.id,
    name: descriptor.name,
    title,
    description: descriptor.description ?? '',
    glyph: descriptor.icon ?? PLUGIN_GLYPH,
    section: 'commands',
    kind: resolveCommandKind(descriptor),
    alias: aliasOf(title, descriptor.name),
    ...(descriptor.definitionId
      ? { definitionId: descriptor.definitionId }
      : {}),
    ...(descriptor.pluginId ? { pluginId: descriptor.pluginId } : {}),
    ...(descriptor.scope ? { scope: descriptor.scope } : {}),
    ...(input?.hint ? { hint: input.hint } : {}),
    ...(input?.attachments === true ? { attachments: true } : {}),
  };
}

/**
 * @description Build the ordered menu rows from an effective command catalogue
 * @summary The plain client File row opens the Add section, followed by Goal,
 * Plan and Feedback, then Compact, Permission, Model and Export in Commands,
 * then any other row (plugin commands) sorted by name. Rows sharing a name are
 * deduplicated in catalogue order, so the first keeps the visible name; command
 * files are told apart by id and both listed, the project one first. A
 * catalogue row named `file` is hidden behind the client File row. User-invocable
 * skills close the menu as the Skills section, sorted by name; a skill whose name
 * matches a host command is dropped, because a host command always wins. A skill
 * with `modelInvocable: false` carries the localized user-only prefix in its
 * description. Client commands join the Commands section; one whose name a host
 * command holds is logged and dropped.
 * @param {readonly CommandDescriptor[]} descriptors - effective catalogue rows.
 * @param {CommandTranslate} t - localized copy lookup.
 * @param {readonly SkillCatalogEntry[]} [skills=[]] - merged skill catalog rows.
 * @param {readonly HarnessClientCommand[]} [clientCommands=[]] - client-owned commands.
 * @return {CommandMenuRow[]} the ordered rows, each carrying its section.
 * @function buildCommandMenuRows
 * @memberOf module:harness-chat/ui/components/slash-commands/command-menu
 */
export function buildCommandMenuRows(
  descriptors: readonly CommandDescriptor[],
  t: CommandTranslate,
  skills: readonly SkillCatalogEntry[] = [],
  clientCommands: readonly HarnessClientCommand[] = []
): CommandMenuRow[] {
  const rows: CommandMenuRow[] = [];
  const seen = new Set<string>();
  for (const descriptor of descriptors ?? []) {
    if (!descriptor || typeof descriptor.name !== 'string') continue;
    const name = descriptor.name.trim();
    if (name.length === 0 || name === FILE_COMMAND_NAME) continue;
    // two command files may share a name; their ids tell them apart
    const key = descriptor.scope ? descriptor.id : name;
    if (seen.has(key)) continue;
    seen.add(key).add(name);
    rows.push(menuRowFromDescriptor({ ...descriptor, name }, t));
  }
  for (const client of clientCommands) {
    // a host command of the same name keeps the name; the client one is dropped
    if (seen.has(client.name) || client.name === FILE_COMMAND_NAME) {
      Logging.for('buildCommandMenuRows').error(
        `Client command "/${client.name}" collides with a host command`
      );
      continue;
    }
    seen.add(client.name);
    const title = client.label?.() ?? client.name;
    rows.push({
      name: client.name,
      title,
      description: client.description?.() ?? '',
      glyph: client.icon ?? PLUGIN_GLYPH,
      section: 'commands',
      kind: client.ui.kind === 'popupSelect' ? 'popupSelect' : 'action',
      alias: aliasOf(title, client.name),
      client,
    });
  }
  const listed = new Set([
    ...COMMAND_SECTIONS.add,
    ...COMMAND_SECTIONS.commands,
  ]);
  const byName = new Map(rows.map((row) => [row.name, row]));
  const pick = (names: readonly string[]): CommandMenuRow[] =>
    names.flatMap((name) => {
      const row = byName.get(name);
      return row ? [row] : [];
    });
  const fileTitle = t('harness.commands.label.file');
  const fileRow: CommandMenuRow = {
    name: FILE_COMMAND_NAME,
    title: fileTitle,
    description: '',
    glyph: COMMAND_MENU_GLYPHS.file,
    section: 'add',
    kind: COMMAND_MENU_KINDS.file,
    alias: aliasOf(fileTitle, FILE_COMMAND_NAME),
    capability: 'file',
  };
  const add = [
    fileRow,
    ...pick(COMMAND_SECTIONS.add.filter((name) => name !== FILE_COMMAND_NAME)),
  ];
  const plugins = rows
    .filter((row) => !listed.has(row.name))
    // the project row of a name comes first: typing the name runs it
    .sort(
      (left, right) =>
        left.name.localeCompare(right.name) ||
        Number(right.scope === 'project') - Number(left.scope === 'project')
    );
  const commands = [...pick(COMMAND_SECTIONS.commands), ...plugins].map(
    (row) => ({ ...row, section: 'commands' as const })
  );
  const skillRows: CommandMenuRow[] = [];
  const skillNames = new Set<string>();
  for (const skill of skills ?? []) {
    if (!skill || typeof skill.name !== 'string') continue;
    const name = skill.name.trim();
    if (name.length === 0 || name === FILE_COMMAND_NAME) continue;
    if (seen.has(name) || skillNames.has(name)) continue;
    if (skill.invocation?.userInvocable === false) continue;
    skillNames.add(name);
    const description = String(skill.description ?? '').trim();
    const userOnly = skill.invocation?.modelInvocable === false;
    skillRows.push({
      name,
      title: name,
      description: userOnly
        ? `${t('harness.commands.skill.userOnly')}${description ? ` · ${description}` : ''}`
        : description,
      glyph: SKILL_MENU_GLYPH,
      section: 'skills',
      kind: 'execute',
      alias: null,
      skill: true,
    });
  }
  skillRows.sort((left, right) => left.name.localeCompare(right.name));
  return [...add, ...commands, ...skillRows];
}

/**
 * @description Resolve the menu row of a typed token in the current catalogue
 * @summary Exact registered names win; a Portuguese or English alias resolves
 * to the first-party row by its definition id. The client File row resolves
 * by its own name only.
 * @param {string} token - typed command token without the leading slash.
 * @param {readonly CommandMenuRow[]} rows - ordered menu rows.
 * @param {(token: string, descriptors: readonly CommandDescriptor[]) => CommandDescriptor | undefined} resolve -
 * shared alias resolver over the effective catalogue.
 * @param {readonly CommandDescriptor[]} descriptors - effective catalogue rows.
 * @return {CommandMenuRow | undefined} the matching row, when present.
 * @function resolveMenuRow
 * @memberOf module:harness-chat/ui/components/slash-commands/command-menu
 */
export function resolveMenuRow(
  token: string,
  rows: readonly CommandMenuRow[],
  resolve: (
    token: string,
    descriptors: readonly CommandDescriptor[]
  ) => CommandDescriptor | undefined,
  descriptors: readonly CommandDescriptor[]
): CommandMenuRow | undefined {
  if (!token) return undefined;
  if (token === FILE_COMMAND_NAME) {
    return rows.find((row) => row.name === FILE_COMMAND_NAME);
  }
  const exact = rows.find((row) => row.name === token);
  if (exact) return exact;
  const descriptor = resolve(token, descriptors);
  if (!descriptor) return undefined;
  return rows.find(
    (row) =>
      row.name === descriptor.name &&
      (descriptor.definitionId === undefined ||
        row.definitionId === descriptor.definitionId)
  );
}
