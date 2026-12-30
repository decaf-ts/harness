import type { TeamRules } from "../hierarchy/types";

/**
 * @description Who is allowed to ask whom in a task of a team
 * @summary The person is always allowed. Who gave the work is always allowed. An agent
 * under the caller is always allowed. Anyone else of the team is allowed only when the
 * `talk` setting is `"team"` or `"any"` (a task question does not reach outside its team).
 * @interface TalkFrom
 * @category Tasks
 */
export interface TalkFrom {
  /** Agent profile id of the one that asks. */
  agentId: string;
  /** Agent profile id of the one that gave the work, when it is an agent other than the caller. */
  requesterAgentId?: string;
}

/**
 * @description Answer of {@link mayTalk}: whether the target may be asked and whom the caller may ask
 * @interface TalkDecision
 * @category Tasks
 */
export interface TalkDecision {
  /** Whether the target is among the allowed ones. */
  allowed: boolean;
  /** Allowed targets, as `person` or agent profile ids, each once, the caller left out. */
  targets: string[];
}

/**
 * @description Whether one caller may ask one target
 * @summary The person, always; who gave the work, always; an agent under the caller, always;
 * any member of the team only with `talk: "team"` or `"any"`. Without team rules only the
 * person and who gave the work are allowed.
 * @param {Pick<TeamRules, "under" | "members"> | undefined} rules - the rules of the team, when there is one.
 * @param {"under" | "team" | "any"} talk - the setting of who an agent may talk to; `"any"` counts as `"team"` here.
 * @param {TalkFrom} from - who asks and who gave the work.
 * @param {string} to - `person` or an agent profile id.
 * @returns {TalkDecision} whether `to` is allowed and every allowed target.
 * @function mayTalk
 * @category Tasks
 */
export function mayTalk(
  rules: Pick<TeamRules, "under" | "members"> | undefined,
  talk: "under" | "team" | "any",
  from: TalkFrom,
  to: string
): TalkDecision {
  const targets: string[] = ["person"];
  const add = (id: string | undefined): void => {
    if (!id || id === from.agentId || targets.includes(id)) return;
    targets.push(id);
  };
  add(from.requesterAgentId);
  if (rules) {
    for (const id of rules.under(from.agentId)) add(id);
    if (talk === "team" || talk === "any") {
      for (const id of rules.members()) add(id);
    }
  }
  return { allowed: Boolean(to) && targets.includes(to), targets };
}

/**
 * @description Whether an agent may ask for a change of code
 * @summary The value the person chose; else whether the agent leads others in
 * one of these teams: it is the lead of a team, or an agent in the middle of
 * its tree. Absent keeps the default of the agent.
 * @param {string} agentId - agent profile id of the one that asks.
 * @param {boolean | undefined} askCode - the stored choice of the agent; absent follows the place.
 * @param {readonly TeamRules[]} teams - the rules of the teams where the agent has a place.
 * @returns {boolean} whether it may ask for code.
 * @function mayAskCode
 * @category Tasks
 */
export function mayAskCode(
  agentId: string,
  askCode: boolean | undefined,
  teams: readonly TeamRules[]
): boolean {
  if (typeof askCode === "boolean") return askCode;
  return teams.some((rules) => rules.under(agentId).length > 0);
}

/**
 * @description What {@link talkReach} reads to decide whom an agent may ask
 * @interface TalkReachInput
 * @category Tasks
 */
export interface TalkReachInput {
  /** Agent that asks. */
  agentId: string;
  /** Setting of the agents. */
  talk: "under" | "team" | "any";
  /** Every agent of the library, in the order of the list; read only when `talk` is `any`. */
  all: readonly string[];
  /** Rules of each team where the agent has a place; for a task of a team, only that team. */
  teams: readonly TeamRules[];
  /** Agents the person named in his last message of this conversation. */
  named: readonly string[];
  /** Agents that wait, at any distance, for the answer of this one. */
  waiting: readonly string[];
}

/**
 * @description Ids of the agents an agent may ask with `task_talk`
 * @summary In the order of the teams and of their trees, then the named ones; each once.
 * `under` gives the agents under it in each team; `team` every member of each team;
 * `any` the members of each team and then every other agent of the library. The asker
 * itself and the agents that wait for its answer are left out.
 * @param {TalkReachInput} input - the agent, the setting, the teams and the names and waits of the conversation.
 * @returns {string[]} the agent profile ids it may ask, each once.
 * @function talkReach
 * @category Tasks
 */
export function talkReach(input: TalkReachInput): string[] {
  const reach: string[] = [];
  const waiting = new Set(input.waiting);
  const add = (id: string): void => {
    if (!id || id === input.agentId || waiting.has(id) || reach.includes(id)) {
      return;
    }
    reach.push(id);
  };
  for (const rules of input.teams) {
    if (input.talk === "under") {
      for (const id of rules.under(input.agentId)) add(id);
    } else {
      for (const id of rules.members()) add(id);
    }
  }
  if (input.talk === "any") {
    for (const id of input.all) add(id);
  }
  for (const id of input.named) add(id);
  return reach;
}
