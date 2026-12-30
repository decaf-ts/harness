import { Service, type MaybeContextualArg } from "@decaf-ts/core";
import { coreProviderHostTools, coreProviderOwnTools } from "../llm/providerOwnTools";
import { Logging } from "@decaf-ts/logging";
import { HarnessError, SessionNotFoundError } from "../../../shared/errors";
import { agentCallNames, type TeamPhaseName, type TeamPosition } from "../../../shared/agents";
import type { Session } from "../../../shared/session/models";
import type { EventBus, NextHandler } from "../events/EventBus";
import type { AgentHierarchyService } from "../hierarchy/AgentHierarchyService";
import type { TeamRules } from "../hierarchy/types";
import {
  renderPrompt,
  type PromptAssembly,
} from "../prompt/SystemPromptService";
import type { SessionLogService } from "../session/SessionLogService";
import type { SkillRegistryService } from "../skills/SkillRegistryService";
import type { AgentProfileService } from "../studio/AgentProfileService";
import type { ToolRegistry } from "../tools/ToolRegistry";
import type { TaskService } from "./TaskService";
import type { TaskFlowService } from "./TaskFlowService";
import { teamText } from "./teamText";

const log = Logging.for("HarnessTeamTurn");

const REMOVED_PREFIXES: readonly string[] = [
  "subagent_",
  "team_",
  "agent_delegate_",
];
const TASK_TOOL_NAMES = ["task_list", "task_read", "task_message", "task_cancel"];
const TEAM_SECTION = "harness:team";

interface TeamStepPayload {
  assembly?: PromptAssembly;
  request?: { agentInstructions?: string } & Record<string, any>;
  sessionId?: string;
  turnId?: string;
  [key: string]: any;
}

/**
 * @description Collaborators of the team turn listener
 * @interface TeamTurnDependencies
 * @category Tasks
 * @memberOf module:harness/core/task
 */
export interface TeamTurnDependencies {
  sessions: SessionLogService;
  /** The flow, or a getter that resolves it at each turn: it is initialized after the base bundle. */
  flow: TaskFlowService | (() => TaskFlowService);
  /** The hierarchies, or a getter that resolves them at each turn. */
  hierarchies: AgentHierarchyService | (() => AgentHierarchyService);
  /** The profiles, or a getter that resolves them at each turn. */
  profiles: AgentProfileService | (() => AgentProfileService);
  tools: ToolRegistry;
}

function serviceOf<T>(dependency: T | (() => T)): T {
  return typeof dependency === "function"
    ? (dependency as () => T)()
    : dependency;
}

function hasPrefix(name: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => name.startsWith(prefix));
}

function tryService<T>(key: string): T | undefined {
  try {
    return (Service.get<any>(key) as T | undefined) ?? undefined;
  } catch {
    return undefined;
  }
}

function copyDefinition(
  tools: ToolRegistry,
  name: string,
  ...args: MaybeContextualArg<any>
): PromptAssembly["tools"][number] | undefined {
  const definition = tools.list(...args).find((entry) => entry.name === name);
  if (!definition) return undefined;
  return {
    name: definition.name,
    description: definition.description,
    parameters: structuredClone(definition.parameters ?? {}),
  };
}

/**
 * @description Listen to `agent/pre-step` and shape the turn of a team
 * @summary A conversation of no team loses every `task_*` tool, except
 * `task_read` when it has a consult of a called agent. A task of no team
 * loses the delegation tools and every `task_*`, hears the text of an agent on a
 * task without its team, and never reads the rules of a team. A conversation of a
 * team loses `subagent_*`, `team_*` and `agent_delegate_*`, receives the `task_*`
 * definitions (`task_plan` only when agents are under it), hears the text of its
 * position and can load the skills its phases name. A conversation of a review
 * receives the text of the reviewer (its instructions, the `review` phase, its
 * place and the rules of the team), the skills of that phase and none of the
 * `task_*`, `subagent_*` or `team_*` tools; a review of a card with no team
 * receives none of that text. A card with no team receives `task_ask` and asks
 * the person only. A team conversation receives `task_ask` and, when
 * `task_plan` is offered or `talk` is `team`, `task_answer`. A team that is
 * gone leaves no text and no `task_*` tool.
 * @param {EventBus} bus - the event bus.
 * @param {TeamTurnDependencies} deps - sessions, flow, hierarchies, profiles and tools.
 * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
 * @returns {function(): void} stops listening.
 * @function registerTeamTurn
 * @category Tasks
 * @memberOf module:harness/core/task
 */
export function registerTeamTurn(
  bus: EventBus,
  deps: TeamTurnDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  const sessionByTurn = new Map<string, Promise<Session | undefined>>();
  const warnedSkills = new Set<string>();

  const sessionOf = (
    sessionId: string,
    turnId: string | undefined
  ): Promise<Session | undefined> => {
    const key = turnId ?? sessionId;
    let pending = sessionByTurn.get(key);
    if (!pending) {
      pending = deps.sessions
        .getSession(sessionId, ...args)
        .catch((error: unknown) => {
          if (error instanceof SessionNotFoundError) return undefined;
          throw error;
        });
      sessionByTurn.set(key, pending);
      if (sessionByTurn.size > 64) {
        const oldest = sessionByTurn.keys().next().value;
        if (oldest !== undefined) sessionByTurn.delete(oldest);
      }
    }
    return pending;
  };

  const warnMissingSkill = (
    teamId: string,
    teamName: string,
    skill: string
  ): void => {
    const key = `${teamId}:${skill}`;
    if (warnedSkills.has(key)) return;
    warnedSkills.add(key);
    log.warn(`The skill "${skill}" of the team "${teamName}" is not installed`);
  };

  const handler = async (
    payload: TeamStepPayload,
    next: NextHandler<TeamStepPayload>
  ): Promise<TeamStepPayload> => {
    if (!payload?.assembly || !payload.sessionId || !payload.request) {
      return next();
    }
    try {
      const flow = serviceOf(deps.flow);
      const session = await sessionOf(payload.sessionId, payload.turnId);
      const tools = payload.assembly.tools ?? [];
      if (!session) {
        const filtered = tools.filter((tool) => !tool.name.startsWith("task_"));
        return next({
          ...payload,
          assembly: { ...payload.assembly, tools: filtered },
        });
      }
      if (!session.orchestration && !session.taskId) {
        const filtered = tools.filter((tool) => !tool.name.startsWith("task_"));
        const scope = await flow.below(payload.sessionId, ...args);
        if (scope.below.length > 0) {
          const readDefinition = copyDefinition(deps.tools, "task_read", ...args);
          if (readDefinition) filtered.push(readDefinition);
        }
        return next({
          ...payload,
          assembly: { ...payload.assembly, tools: filtered },
        });
      }

      const tasks = tryService<TaskService>("harness-tasks");
      const allTasks = tasks ? await tasks.list({}, ...args) : [];
      const task = session.taskId
        ? allTasks.find((entry) => entry.id === session.taskId)
        : undefined;
      const settings = flow.settings();
      const review = await flow.isReview(payload.sessionId, ...args);

      if (!session.orchestration && !task?.teamId) {
        const filtered = tools.filter(
          (tool) =>
            !hasPrefix(tool.name, REMOVED_PREFIXES) &&
            !tool.name.startsWith("task_")
        );
        if (review) {
          const sections = payload.assembly.sections.filter(
            (section) => section.name !== TEAM_SECTION
          );
          const system = renderPrompt({
            sections,
            contexts: payload.assembly.contexts,
            variables: payload.assembly.variables,
            tools: filtered,
          });
          return next({
            ...payload,
            assembly: { ...payload.assembly, sections, tools: filtered, system },
          });
        }
        // A card with no team asks the person only.
        if (task) {
          const askDefinition = copyDefinition(deps.tools, "task_ask", ...args);
          if (askDefinition) filtered.push(askDefinition);
          const noteDefinition = copyDefinition(deps.tools, "task_note", ...args);
          if (noteDefinition) filtered.push(noteDefinition);
        }
        const workspaceId = session.workspaceId ?? task?.workspaceId;
        const workspaceTitle = workspaceId
          ? (
              await tryService<{
                get(
                  id: string,
                  ...args: MaybeContextualArg<any>
                ): Promise<{ title?: string } | undefined>;
              }>("harness-workspace-registry")
                ?.get(workspaceId, ...args)
                .catch(() => undefined)
            )?.title
          : undefined;
        const text = teamText({
          position: "worker",
          instructions: settings.workerInstructions,
          phases: [],
          under: [],
          protectedBranches: settings.protectedBranches,
          notes:
          coreProviderOwnTools(session.provider) &&
          !coreProviderHostTools(session.provider)
            ? "line"
            : "tool",
          values: {
            ...(task?.title ? { title: task.title } : {}),
            ...(workspaceTitle ? { workspace: workspaceTitle } : {}),
            ...(task?.worktree?.base ? { baseBranch: task.worktree.base } : {}),
          },
        });
        const sections = [
          ...payload.assembly.sections.filter(
            (section) => section.name !== TEAM_SECTION
          ),
          ...(text.length > 0
            ? [{ name: TEAM_SECTION, text, interpolate: false }]
            : []),
        ];
        const system = renderPrompt({
          sections,
          contexts: payload.assembly.contexts,
          variables: payload.assembly.variables,
          tools: filtered,
        });
        const existing = payload.request.agentInstructions;
        return next({
          ...payload,
          assembly: { ...payload.assembly, sections, tools: filtered, system },
          request: {
            ...payload.request,
            agentInstructions:
              existing && existing.trim().length > 0
                ? `${existing}\n\n${text}`
                : text,
          },
        });
      }

      const hierarchies = serviceOf(deps.hierarchies);
      const profilesService = serviceOf(deps.profiles);
      const teamId = (session.orchestration?.teamId ?? task?.teamId) as string;
      let rules: TeamRules;
      try {
        rules = await hierarchies.rulesOf(teamId, ...args);
      } catch (error: unknown) {
        if (error instanceof HarnessError && error.code === 404) {
          const filtered = tools.filter(
            (tool) => !tool.name.startsWith("task_")
          );
          return next({
            ...payload,
            assembly: { ...payload.assembly, tools: filtered },
          });
        }
        throw error;
      }

      const callerAgentId = session.orchestration
        ? rules.leadAgentId
        : review
          ? session.agentProfileId ?? ""
          : task?.agentProfileId ?? "";
      const position: TeamPosition = session.orchestration
        ? "lead"
        : review
          ? "reviewer"
          : (() => {
              const found = rules.positionOf(callerAgentId);
              return found === "lead" ? "middle" : found;
            })();
      const profiles = await profilesService.list(...args);
      const callNames = agentCallNames(profiles);
      const underIds = rules.under(callerAgentId);
      const underCallNames = underIds.map((id) => callNames.get(id) ?? id);
      const underLabels = underIds.map((id) => {
        const profile = profiles.find((entry) => entry.id === id);
        const callName = callNames.get(id) ?? id;
        const model = profile?.model ?? "";
        const description = profile?.description ?? "";
        return `${callName} (${model}): ${description}`;
      });

      const teamName =
        (await hierarchies
          .get(teamId, ...args)
          .then((view) => view?.name)
          .catch(() => undefined)) ?? teamId;
      const ownedSkills = new Set(await flow.skillsOf(payload.sessionId, ...args));
      const rawPhases = rules.phasesOf(position).map((phase) => ({
        ...phase,
        skills: phase.skills.filter((skill) => ownedSkills.has(skill)),
      }));
      const rawSkills = [...ownedSkills];
      let installed: Set<string> | undefined;
      if (rawSkills.length > 0) {
        const skills = tryService<Pick<SkillRegistryService, "catalog">>(
          "harness-skills"
        );
        if (skills) {
          const catalog = await skills.catalog(...args);
          installed = new Set(catalog.map((entry) => entry.name));
        }
      }
      const phases = rawPhases
        .map((phase) => {
          const kept: string[] = [];
          for (const skill of phase.skills) {
            if (installed && !installed.has(skill)) {
              warnMissingSkill(teamId, teamName, skill);
              continue;
            }
            kept.push(skill);
          }
          return {
            name: phase.name as TeamPhaseName,
            ...(phase.instructions ? { instructions: phase.instructions } : {}),
            skills: kept,
          };
        })
        .filter((phase) => Boolean(phase.instructions) || phase.skills.length > 0);

      const mainTask = session.orchestration
        ? allTasks.find(
            (entry) =>
              !entry.parentId &&
              entry.sessionId === payload.sessionId &&
              entry.status !== "done" &&
              entry.status !== "cancelled"
          )
        : undefined;
      const title = session.orchestration ? mainTask?.title : task?.title;
      const workspaceId =
        session.workspaceId ?? task?.workspaceId ?? mainTask?.workspaceId;
      const workspaceTitle = workspaceId
        ? (
            await tryService<{
              get(
                id: string,
                ...args: MaybeContextualArg<any>
              ): Promise<{ title?: string } | undefined>;
            }>("harness-workspace-registry")
              ?.get(workspaceId, ...args)
              .catch(() => undefined)
          )?.title
        : undefined;
      const instructions =
        (position as string) === "lead"
          ? settings.leadInstructions
          : (position as string) === "reviewer"
            ? settings.reviewerInstructions
            : settings.workerInstructions;
      const text = teamText({
        position,
        instructions,
        phases,
        place: rules.instructionsOf(callerAgentId),
        rules: rules.rules,
        under: review ? [] : underLabels,
        protectedBranches: settings.protectedBranches,
        notes:
          coreProviderOwnTools(session.provider) &&
          !coreProviderHostTools(session.provider)
            ? "line"
            : "tool",
        values: {
          team: teamName,
          ...(title ? { title } : {}),
          ...(workspaceTitle ? { workspace: workspaceTitle } : {}),
          ...((task?.worktree?.base ?? mainTask?.worktree?.base)
            ? { baseBranch: (task?.worktree?.base ?? mainTask?.worktree?.base) as string }
            : {}),
        },
      });

      const nextTools = tools.filter(
        (tool) =>
          !hasPrefix(tool.name, REMOVED_PREFIXES) &&
          !tool.name.startsWith("task_")
      );
      if (!review) {
        for (const name of TASK_TOOL_NAMES) {
          const definition = copyDefinition(deps.tools, name, ...args);
          if (definition) nextTools.push(definition);
        }
        const askDefinition = copyDefinition(deps.tools, "task_ask", ...args);
        if (askDefinition) nextTools.push(askDefinition);
        if (session.taskId) {
          const noteDefinition = copyDefinition(deps.tools, "task_note", ...args);
          if (noteDefinition) nextTools.push(noteDefinition);
        }
        if (underIds.length > 0 || settings.talk === "team") {
          const answerDefinition = copyDefinition(
            deps.tools,
            "task_answer",
            ...args
          );
          if (answerDefinition) nextTools.push(answerDefinition);
        }
      }
      if (!review && underIds.length > 0) {
        const definition = copyDefinition(deps.tools, "task_plan", ...args);
        if (definition) {
          const agentProperty = (
            definition.parameters as {
              properties?: {
                tasks?: {
                  items?: {
                    properties?: Record<string, Record<string, unknown>>;
                  };
                };
              };
            }
          )?.properties?.tasks?.items?.properties?.agent;
          if (agentProperty && typeof agentProperty === "object") {
            agentProperty.enum = [...underCallNames];
          }
          definition.description = `${definition.description}\n\nAgents under you: ${underLabels.join("; ")}`;
          nextTools.push(definition);
        }
        const stopDefinition = copyDefinition(deps.tools, "task_stop", ...args);
        if (stopDefinition) nextTools.push(stopDefinition);
      }
      if (
        rawSkills.length > 0 &&
        !nextTools.some((tool) => tool.name === "skill")
      ) {
        const skillDefinition = copyDefinition(deps.tools, "skill", ...args);
        if (skillDefinition) nextTools.push(skillDefinition);
      }

      const sections = [
        ...payload.assembly.sections.filter(
          (section) => section.name !== TEAM_SECTION
        ),
        ...(text.length > 0
          ? [{ name: TEAM_SECTION, text, interpolate: false }]
          : []),
      ];
      const system = renderPrompt({
        sections,
        contexts: payload.assembly.contexts,
        variables: payload.assembly.variables,
        tools: nextTools,
      });
      const existing = payload.request.agentInstructions;
      return next({
        ...payload,
        assembly: { ...payload.assembly, sections, tools: nextTools, system },
        request: {
          ...payload.request,
          agentInstructions:
            existing && existing.trim().length > 0
              ? `${existing}\n\n${text}`
              : text,
        },
      });
    } catch (error: unknown) {
      log.warn("Team text assembly failed; the turn continues without it", {
        error: error instanceof Error ? error.message : String(error),
      });
      return next();
    }
  };

  return bus.register("agent/pre-step", "waterfall", handler, ...args);
}
