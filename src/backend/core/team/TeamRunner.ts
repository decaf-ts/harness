import type { MaybeContextualArg } from "@decaf-ts/core";
import type { SubagentService } from "../subagent/SubagentService";
import { TeamError, TeamRunError } from "./errors";
import { TeamTaskService } from "./TeamTaskService";
import {
  assertTeamNodeGraph,
  TeamTaskGraphError,
  topologicalOrder,
  type TeamTaskGraphViolation,
} from "./task-graph";
import type {
  TeamNode,
  TeamNodeExecutionContext,
  TeamNodeExecutor,
  TeamNodeResult,
  TeamRunRequest,
  TeamRunResult,
  TeamTaskView,
} from "./types";
import { requiredText, taskIdOf, teamIdOf } from "./validation";

const NODE_GRAPH_ERROR_CODES: Record<TeamTaskGraphViolation, any> = {
  missing: "TEAM_RUN_INVALID",
  duplicate: "TEAM_RUN_INVALID",
  cycle: "TEAM_TASK_DEPENDENCY_CYCLE",
};

export interface TeamRunnerOptions {
  waitTimeoutMs?: number;
}

export class TeamRunner {
  constructor(
    private readonly teams: TeamTaskService,
    private readonly options: TeamRunnerOptions = {}
  ) {}

  async run(
    request: TeamRunRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TeamRunResult> {
    const teamId = teamIdOf(request?.teamId);
    const actorId = requiredText(request?.actorId, "actorId", 256);
    if (!Array.isArray(request?.nodes) || request.nodes.length === 0) {
      throw new TeamError(
        "a team run requires at least one node",
        "TEAM_RUN_INVALID"
      );
    }
    if (!request.executor || typeof request.executor.execute !== "function") {
      throw new TeamError(
        "a team run requires an executor",
        "TEAM_RUN_INVALID"
      );
    }
    const nodes = this.normalizeNodes(request.nodes);
    this.assertNodeGraph(nodes);

    const byId = new Map<string, TeamNode>();
    for (const node of nodes) byId.set(node.id, node);

    const tasks = new Map<string, TeamTaskView>();
    for (const nodeId of topologicalOrder(nodes)) {
      const node = byId.get(nodeId)!;
      const created = await this.teams.createTask(
        {
          teamId,
          id: node.id,
          subject: node.subject,
          description: node.description,
          blockedBy: node.blockedBy ?? [],
          writeScopes: node.writeScopes ?? [],
        },
        ...args
      );
      tasks.set(node.id, created);
    }

    const results: Record<string, TeamNodeResult> = {};
    const completed: string[] = [];
    const failures: unknown[] = [];
    const pending = new Map<string, Promise<TeamNodeResult>>();

    const runNode = (nodeId: string): Promise<TeamNodeResult> => {
      const existing = pending.get(nodeId);
      if (existing !== undefined) return existing;
      const promise = this.executeNode(
        teamId,
        actorId,
        byId.get(nodeId)!,
        request,
        tasks,
        results,
        completed,
        runNode,
        ...args
      ).catch((error: unknown) => {
        failures.push(error);
        throw error;
      });
      pending.set(nodeId, promise);
      return promise;
    };

    const settled = await Promise.allSettled(
      nodes.map((node) => runNode(node.id))
    );

    const failure = this.firstFailure(failures, settled);
    if (failure !== undefined) {
      if (failure instanceof TeamError) throw failure;
      throw new TeamError(
        failure instanceof Error ? failure.message : String(failure),
        "TEAM_NODE_FAILED"
      );
    }

    return {
      teamId,
      results,
      tasks: await this.teams.listTasks(teamId, ...args),
    };
  }

  private async executeNode(
    teamId: string,
    actorId: string,
    node: TeamNode,
    request: TeamRunRequest,
    tasks: Map<string, TeamTaskView>,
    results: Record<string, TeamNodeResult>,
    completed: string[],
    runNode: (nodeId: string) => Promise<TeamNodeResult>,
    ...args: MaybeContextualArg<any>[]
  ): Promise<TeamNodeResult> {
    const blockers = node.blockedBy ?? [];
    if (blockers.length > 0) {
      const blockerRuns = blockers.map((blockerId) => runNode(blockerId));
      await Promise.all(
        blockers.map(async (blockerId, index) => {
          const controller = new AbortController();
          const forward = () => controller.abort(request.signal?.reason);
          if (request.signal) {
            if (request.signal.aborted) forward();
            else request.signal.addEventListener("abort", forward, { once: true });
          }
          try {
            await Promise.race([
              this.teams.waitForTaskCompleted(
                blockerId,
                {
                  teamId,
                  timeoutMs: this.options.waitTimeoutMs ?? 0,
                  signal: controller.signal,
                },
                ...args
              ),
              blockerRuns[index],
            ]);
          } finally {
            controller.abort("dependency settled");
            request.signal?.removeEventListener("abort", forward);
          }
        })
      );
    }

    const current = await this.teams.getTask(teamId, node.id, ...args);
    const claimed = await this.teams.updateTask(
      {
        teamId,
        taskId: node.id,
        expectedRevision: current.revision,
        action: "claim",
        actorId,
        ...(request.isLead === undefined ? {} : { isLead: request.isLead }),
      },
      ...args
    );
    tasks.set(node.id, claimed);

    const executionContext: TeamNodeExecutionContext = {
      teamId,
      node,
      task: claimed,
      ...(request.signal === undefined ? {} : { signal: request.signal }),
      context: args,
    };

    let result: TeamNodeResult;
    try {
      result = await request.executor.execute(executionContext);
      if (result === undefined || typeof result.content !== "string") {
        throw new TeamError(
          `team run node "${node.id}" returned an invalid result`,
          "TEAM_NODE_FAILED"
        );
      }
    } catch (error: unknown) {
      await this.releaseOnFailure(teamId, actorId, node.id, ...args);
      throw new TeamRunError(
        `team run node "${node.id}" failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        {
          teamId,
          node,
          taskId: node.id,
          completed: [...completed],
          results: { ...results },
          cause: error,
        }
      );
    }

    const latest = await this.teams.getTask(teamId, node.id, ...args);
    try {
      const finished = await this.teams.updateTask(
        {
          teamId,
          taskId: node.id,
          expectedRevision: latest.revision,
          action: "complete",
          actorId,
          ...(request.isLead === undefined ? {} : { isLead: request.isLead }),
        },
        ...args
      );
      tasks.set(node.id, finished);
    } catch (error: unknown) {
      throw new TeamRunError(
        `team run node "${node.id}" completed work but could not be marked complete: ${
          error instanceof Error ? error.message : String(error)
        }`,
        {
          teamId,
          node,
          taskId: node.id,
          completed: [...completed],
          results: { ...results },
          cause: error,
        }
      );
    }

    completed.push(node.id);
    results[node.id] = result;
    return result;
  }

  private async releaseOnFailure(
    teamId: string,
    actorId: string,
    taskId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    try {
      const latest = await this.teams.getTask(teamId, taskId, ...args);
      if (latest.status !== "in_progress") return;
      await this.teams.updateTask(
        {
          teamId,
          taskId,
          expectedRevision: latest.revision,
          action: "release",
          actorId,
        },
        ...args
      );
    } catch {
      // Releasing is best effort; the structured run error still surfaces.
    }
  }

  private firstFailure(
    failures: unknown[],
    settled: PromiseSettledResult<TeamNodeResult>[]
  ): unknown {
    const runFailure = failures.find((failure) => failure instanceof TeamRunError);
    if (runFailure !== undefined) return runFailure;
    const teamFailure = failures.find((failure) => failure instanceof TeamError);
    if (teamFailure !== undefined) return teamFailure;
    const rejected = settled.find(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );
    return rejected?.reason;
  }

  private normalizeNodes(nodes: readonly TeamNode[]): TeamNode[] {
    return nodes.map((node) => {
      const id = taskIdOf(node.id);
      const subject = requiredText(node.subject, "subject", 200);
      const description = requiredText(node.description, "description", 16_384);
      const blockedBy = (node.blockedBy ?? []).map((value) => taskIdOf(value));
      return {
        ...node,
        id,
        subject,
        description,
        blockedBy,
      };
    });
  }

  private assertNodeGraph(nodes: readonly TeamNode[]): void {
    try {
      assertTeamNodeGraph(nodes);
    } catch (error: unknown) {
      if (!(error instanceof TeamTaskGraphError)) throw error;
      throw new TeamError(error.message, NODE_GRAPH_ERROR_CODES[error.violation]);
    }
  }
}

export interface SubagentTeamNodeExecutorOptions {
  subagents: SubagentService;
  parentSessionId: string;
  provider?: "spawn" | "fork";
  systemPrompt?: string;
  maxSteps?: number;
}

export class SubagentTeamNodeExecutor implements TeamNodeExecutor {
  constructor(private readonly options: SubagentTeamNodeExecutorOptions) {}

  async execute(context: TeamNodeExecutionContext): Promise<TeamNodeResult> {
    const prompt = `${context.node.subject}\n\n${context.node.description}`;
    const base = {
      parentSessionId: this.options.parentSessionId,
      prompt,
      label: context.node.subject,
      ...(context.signal === undefined ? {} : { signal: context.signal }),
      ...(this.options.systemPrompt === undefined
        ? {}
        : { systemPrompt: this.options.systemPrompt }),
      ...(this.options.maxSteps === undefined
        ? {}
        : { maxSteps: this.options.maxSteps }),
    };
    const result =
      this.options.provider === "fork"
        ? await this.options.subagents.fork(base, ...context.context)
        : await this.options.subagents.spawn(base, ...context.context);
    return {
      content: result.content,
      meta: {
        childSessionId: result.childSessionId,
        provider: result.provider,
        finishReason: result.finishReason,
        steps: result.steps,
        cancelled: result.cancelled,
        nodeId: context.node.id,
      },
    };
  }
}
