import "reflect-metadata";
import { GithubService } from "@decaf-ts/integrations/devops/github";
import type {
  BoardSourceProvider,
  ExternalTaskInput,
  TaskPriority,
  TaskStatus,
} from "./contracts";

/**
 * @description Minimal GitHub issue-listing surface used by the provider.
 * @summary Kept structurally small so tests can inject a double without
 * standing up HTTP.
 * @interface GithubListClient
 */
export interface GithubListClient {
  listIssues(options?: {
    state?: "open" | "closed" | "all";
    limit?: number;
    page?: number;
  }): Promise<unknown[]>;
}

const DEFAULT_LIMIT = 50;

function asText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

function mapState(state: unknown): TaskStatus {
  return asText(state)?.toLowerCase() === "closed" ? "done" : "todo";
}

function mapPriority(labels: unknown): TaskPriority | undefined {
  const names = Array.isArray(labels)
    ? labels.map((label) =>
        typeof label === "string"
          ? label
          : asText((label as { name?: unknown })?.name)
      )
    : [];
  const lower = names.filter(Boolean).map((name) => String(name).toLowerCase());
  if (lower.some((label) => /critical|p0|blocker/.test(label))) {
    return "critical";
  }
  if (lower.some((label) => /high|p1/.test(label))) return "high";
  if (lower.some((label) => /low|p3|minor/.test(label))) return "low";
  return undefined;
}

/**
 * @description GitHub-backed board-source provider.
 * @summary Pulls open issues through {@link GithubService.listIssues} and
 * normalizes them into {@link ExternalTaskInput} rows. The token and default
 * repository come from the `devops.github` environment slice; a test double can
 * be injected through the constructor.
 * @class GithubBoardSourceProvider
 * @implements {BoardSourceProvider}
 * @memberOf module:harness-board-github
 * @example
 * ```typescript
 * import { GithubBoardSourceProvider } from "@decaf-ts/harness-board-github";
 *
 * const provider = new GithubBoardSourceProvider();
 * console.log((await provider.intake()).length);
 * ```
 */
export class GithubBoardSourceProvider implements BoardSourceProvider {
  readonly id = "github";
  readonly title = "GitHub";
  readonly provider = "github";
  readonly source = "github" as const;
  readonly pluginId = "board.github";

  constructor(private readonly client?: GithubListClient) {}

  private github(): GithubListClient {
    return this.client ?? new GithubService();
  }

  /**
   * @description Pull and normalize open GitHub issues.
   * @returns {Promise<ExternalTaskInput[]>} normalized external tasks.
   */
  async intake(): Promise<ExternalTaskInput[]> {
    const issues = (await this.github().listIssues({
      state: "open",
      limit: DEFAULT_LIMIT,
    })) as Array<Record<string, any>>;
    const tasks: ExternalTaskInput[] = [];
    for (const issue of Array.isArray(issues) ? issues : []) {
      const number = issue?.number;
      const externalId =
        number === undefined || number === null ? undefined : String(number);
      if (!externalId) continue;
      const title = asText(issue.title) ?? `GitHub issue #${externalId}`;
      tasks.push({
        externalId,
        title,
        description: asText(issue.body),
        status: mapState(issue.state),
        priority: mapPriority(issue.labels),
        externalUrl: asText(issue.htmlUrl) ?? asText(issue.html_url),
      });
    }
    return tasks;
  }
}
