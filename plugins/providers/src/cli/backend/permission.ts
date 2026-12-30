/**
 * @description What the mode of the chat lets a CLI do by itself
 * @summary `read-only` and `ask`: the harness decides each tool, and only a tool that reads passes.
 * `edits`: the CLI accepts the edits of the workspace by itself. `auto`: the CLI decides by itself.
 * In both, what it asks goes to the person. `full`: nobody is asked. The data of the harness is not
 * written in any of them. A driver gives each the mode of its program.
 * @typedef {string} CliPermission
 * @category Providers
 */
export type CliPermission = "read-only" | "ask" | "edits" | "auto" | "full";

/** From the narrowest to the widest. */
const WIDTH: Record<CliPermission, number> = {
  "read-only": 0,
  ask: 1,
  edits: 2,
  auto: 3,
  full: 4,
};

/** The fields of a permission preset that say how wide it is. */
export interface CliPresetRule {
  sandbox: string;
  approval: string;
  allow?: string;
}

/**
 * @description The one place where the mode of a conversation becomes what its CLI may do
 * @summary Decided by the rule of the preset, never by its name: the presets are configurable, and
 * one that is none of the usual takes the narrowest mode that fits it. As for the tools of the
 * harness, a default of the deployment that nobody chose skips no question, except the edits of the
 * workspace on the web surface. The permissions of the agent of the harness, which do not exist yet,
 * come in here, and they win over the mode of the chat.
 * @param {CliPresetRule} preset - rule of the preset the server applies to the conversation; a child
 * conversation is never given a wider one than its parent.
 * @param {boolean} selected - whether somebody chose it, in this conversation or one it came from.
 * @param {boolean} humanWidening - whether only a person widens a mode, as on the web surface.
 * @return {CliPermission} what the CLI may do.
 * @function cliPermission
 * @category Providers
 */
export function cliPermission(
  preset: CliPresetRule,
  selected: boolean,
  humanWidening: boolean
): CliPermission {
  const { sandbox, approval, allow } = preset;
  if (sandbox === "read-only") return "read-only";
  if (!selected && (!humanWidening || approval === "never")) return "ask";
  if (sandbox === "danger-full-access") return approval === "never" ? "full" : "ask";
  if (approval === "never") return "ask";
  if (allow === "all") return "auto";
  return allow === "edits" ? "edits" : "ask";
}

/**
 * @description Whether one permission lets less pass than another
 * @param {CliPermission} one - the permission asked about.
 * @param {CliPermission} other - the one it is compared with.
 * @return {boolean} `true` when `one` is narrower.
 * @function isNarrower
 * @category Providers
 */
export function isNarrower(one: CliPermission, other: CliPermission): boolean {
  return WIDTH[one] < WIDTH[other];
}
