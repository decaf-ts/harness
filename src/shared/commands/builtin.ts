import type { CommandDefinitionId, CommandDescriptor } from "./types";

/**
 * @description Stable first-party command definition ids
 * @summary Shared by server registration and client face selection. A plugin
 * that shadows a command name keeps its own identity: first-party copy and
 * aliases attach only to rows carrying one of these definition ids.
 * @const BUILTIN_COMMAND_DEFINITION_IDS
 * @category Commands
 */
export const BUILTIN_COMMAND_DEFINITION_IDS = {
  goal: "harness.command.goal",
  plan: "harness.command.plan",
  feedback: "harness.command.feedback",
  compact: "harness.command.compact",
  permission: "harness.command.permission",
  model: "harness.command.model",
  export: "harness.command.export",
} as const satisfies Record<string, CommandDefinitionId>;

/**
 * @description First-party command capability names
 * @typedef BuiltinCommandName
 * @category Commands
 */
export type BuiltinCommandName = keyof typeof BUILTIN_COMMAND_DEFINITION_IDS;

/**
 * @description Registered English command names for the first-party commands
 * @const BUILTIN_COMMAND_NAMES
 * @category Commands
 */
export const BUILTIN_COMMAND_NAMES = {
  goal: "goal",
  plan: "plan",
  feedback: "feedback",
  compact: "compact",
  permission: "permission",
  model: "model",
  export: "export",
} as const satisfies Record<BuiltinCommandName, string>;

/**
 * @description Typed spellings recognized by command input, per shipped locale
 * @summary English and Portuguese tokens (the harness ships `en` and `pt`
 * catalogues; there is no `zh` locale). Exact registered names always win over
 * these aliases.
 * @const builtinCommandTokens
 * @category Commands
 */
export const builtinCommandTokens = {
  en: BUILTIN_COMMAND_NAMES,
  pt: {
    goal: "objetivo",
    plan: "plano",
    feedback: "feedback",
    compact: "compactar",
    permission: "permissao",
    model: "modelo",
    export: "exportar",
  },
} as const satisfies Record<"en" | "pt", Record<BuiltinCommandName, string>>;

/**
 * @description Alias token to first-party capability lookup
 * @summary Maps every `en` and `pt` spelling to its capability name.
 * @const BUILTIN_COMMAND_ALIASES
 * @category Commands
 */
export const BUILTIN_COMMAND_ALIASES: ReadonlyMap<string, BuiltinCommandName> =
  new Map(
    (Object.keys(BUILTIN_COMMAND_DEFINITION_IDS) as BuiltinCommandName[]).flatMap(
      (name) =>
        [
          builtinCommandTokens.en[name],
          builtinCommandTokens.pt[name],
        ].map((token) => [token, name] as const)
    )
  );

/**
 * @description Identify a first-party capability by descriptor identity
 * @param {{ definitionId?: string }} descriptor - catalogue descriptor to inspect.
 * @return {BuiltinCommandName | undefined} the capability name, or undefined for
 * another definition.
 * @function builtinCommandName
 * @category Commands
 */
export function builtinCommandName(descriptor: {
  definitionId?: string;
}): BuiltinCommandName | undefined {
  if (!descriptor?.definitionId) return undefined;
  return (Object.keys(BUILTIN_COMMAND_DEFINITION_IDS) as BuiltinCommandName[]).find(
    (name) =>
      descriptor.definitionId === BUILTIN_COMMAND_DEFINITION_IDS[name]
  );
}

/**
 * @description Resolve one catalogue descriptor's first-party definition id
 * @param {BuiltinCommandName} name - capability name.
 * @return {CommandDefinitionId} the registered definition id.
 * @function builtinCommandDefinitionId
 * @category Commands
 */
export function builtinCommandDefinitionId(
  name: BuiltinCommandName
): CommandDefinitionId {
  return BUILTIN_COMMAND_DEFINITION_IDS[name];
}

/**
 * @description Whether a descriptor carries a first-party definition id
 * @param {Pick<CommandDescriptor, "definitionId">} descriptor - descriptor to test.
 * @return {boolean} true for a first-party row.
 * @function isBuiltinCommandDescriptor
 * @category Commands
 */
export function isBuiltinCommandDescriptor(
  descriptor: Pick<CommandDescriptor, "definitionId">
): boolean {
  return builtinCommandName(descriptor) !== undefined;
}
