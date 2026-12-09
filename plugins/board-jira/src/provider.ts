import "reflect-metadata";
import { JiraService } from "@decaf-ts/integrations/io/jira";
import type {
  BoardSourceProvider,
  ExternalTaskInput,
  TaskPriority,
  TaskStatus,
} from "./contracts";

/**
 * @description Minimal Jira search surface used by the provider.
 * @summary Kept structurally small so tests can inject a double without
 * standing up HTTP.
 * @interface JiraSearchClient
 */
export interface JiraSearchClient {
  search(input: {
    jql: string;
    maxResults?: number;
    fields?: string[];
  }): Promise<unknown>;
}

const DEFAULT_JQL = "order by created DESC";
const DEFAULT_LIMIT = 50;
const JIRA_FIELDS = [
  "summary",
  "description",
  "status",
  "priority",
  "assignee",
];

function asText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

function mapJiraStatus(name: unknown): TaskStatus | undefined {
  const value = asText(name)?.toLowerCase();
  if (!value) return undefined;
  if (/(done|closed|resolved|complete)/.test(value)) return "done";
  if (/review/.test(value)) return "in_review";
  if (/(progress|doing|active)/.test(value)) return "in_progress";
  if (/(block|imped)/.test(value)) return "blocked";
  if (/(backlog)/.test(value)) return "backlog";
  if (/(open|to ?do|new|ready)/.test(value)) return "todo";
  return undefined;
}

function mapPriority(name: unknown): TaskPriority | undefined {
  const value = asText(name)?.toLowerCase();
  if (!value) return undefined;
  if (/(highest|critical|blocker)/.test(value)) return "critical";
  if (/high/.test(value)) return "high";
  if (/(lowest|low|minor|trivial)/.test(value)) return "low";
  if (/(medium|normal|major)/.test(value)) return "medium";
  return undefined;
}

/**
 * @description Jira-backed board-source provider.
 * @summary Pulls issues through {@link JiraService.search} and normalizes them
 * into {@link ExternalTaskInput} rows. Credentials and the site URL come from
 * the `io.jira` environment slice; a test double can be injected through the
 * constructor.
 * @class JiraBoardSourceProvider
 * @implements {BoardSourceProvider}
 * @memberOf module:harness-board-jira
 * @example
 * ```typescript
 * import { JiraBoardSourceProvider } from "@decaf-ts/harness-board-jira";
 *
 * const provider = new JiraBoardSourceProvider();
 * console.log((await provider.intake()).length);
 * ```
 */
export class JiraBoardSourceProvider implements BoardSourceProvider {
  readonly id = "jira";
  readonly title = "Jira";
  readonly provider = "jira";
  readonly source = "jira" as const;
  readonly pluginId = "board.jira";

  constructor(private readonly client?: JiraSearchClient) {}

  private jira(): JiraSearchClient {
    return this.client ?? new JiraService();
  }

  /**
   * @description Pull and normalize recent Jira issues.
   * @returns {Promise<ExternalTaskInput[]>} normalized external tasks.
   */
  async intake(): Promise<ExternalTaskInput[]> {
    const raw = (await this.jira().search({
      jql: DEFAULT_JQL,
      maxResults: DEFAULT_LIMIT,
      fields: JIRA_FIELDS,
    })) as { issues?: Array<Record<string, any>> } | undefined;
    const issues = Array.isArray(raw?.issues) ? raw!.issues : [];
    const tasks: ExternalTaskInput[] = [];
    for (const issue of issues) {
      const key = asText(issue?.key) ?? asText(issue?.id);
      if (!key) continue;
      const fields = (issue?.fields ?? {}) as Record<string, any>;
      tasks.push({
        externalId: key,
        title: asText(fields.summary) ?? key,
        description: asText(fields.description),
        status: mapJiraStatus(fields.status?.name),
        priority: mapPriority(fields.priority?.name),
        assignee: asText(fields.assignee?.displayName),
      });
    }
    return tasks;
  }
}
