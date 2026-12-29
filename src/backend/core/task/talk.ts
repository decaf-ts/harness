import type { TeamRules } from "../hierarchy/types";

/**
 * @description Who is allowed to ask whom in a task of a team
 * @summary The person is always allowed. Who gave the work is always allowed. An agent
 * under the caller is always allowed. Anyone else of the team is allowed only when the
 * `talk` setting is `"team"`.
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
 * any member of the team only with `talk: "team"`. Without team rules only the person and who
 * gave the work are allowed.
 * @param {Pick<TeamRules, "under" | "members"> | undefined} rules - the rules of the team, when there is one.
 * @param {"under" | "team"} talk - the setting of who an agent may talk to.
 * @param {TalkFrom} from - who asks and who gave the work.
 * @param {string} to - `person` or an agent profile id.
 * @returns {TalkDecision} whether `to` is allowed and every allowed target.
 * @function mayTalk
 * @category Tasks
 */
export function mayTalk(
  rules: Pick<TeamRules, "under" | "members"> | undefined,
  talk: "under" | "team",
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
    if (talk === "team") {
      for (const id of rules.members()) add(id);
    }
  }
  return { allowed: Boolean(to) && targets.includes(to), targets };
}
