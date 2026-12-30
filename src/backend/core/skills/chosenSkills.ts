import { Service, type MaybeContextualArg } from "@decaf-ts/core";
import type { AgentProfileService } from "../studio/AgentProfileService";

/**
 * @description The skills a conversation may list and load
 * @summary The one question every way to a skill asks: the catalogue, the
 * `skill` tool and a message that starts with `/name`. The answer comes from
 * `AgentProfileService.skillsForSession`. An agent that cannot be read has no
 * skill, so a failure never offers more than was chosen.
 * @param {string} [sessionId] - the conversation that asks.
 * @param {...MaybeContextualArg} args - optional decaf context arguments.
 * @return {Promise<Array<string> | undefined>} the chosen names, or
 * `undefined` when every skill is available: no agent, or none chosen.
 * @function chosenSkills
 * @category Skills
 */
export async function chosenSkills(
  sessionId: string | undefined,
  ...args: MaybeContextualArg<any>[]
): Promise<readonly string[] | undefined> {
  if (!sessionId) return undefined;
  let profiles: AgentProfileService;
  try {
    profiles = Service.get<any>("harness-agent-profiles") as AgentProfileService;
  } catch {
    return undefined;
  }
  try {
    return await profiles.skillsForSession(sessionId, ...args);
  } catch {
    return [];
  }
}
