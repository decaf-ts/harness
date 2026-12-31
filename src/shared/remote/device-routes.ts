import "reflect-metadata";
import { remoteVisitorIsLimited, type RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { ComputerOnlyError } from "../errors";

/** One route an admitted remote device may call, with the reason it is on the list. */
export interface DeviceRouteRule {
  readonly method: string;
  readonly path: string;
  readonly reason: string;
  /** The route opens only while "Terminal on devices" is on. */
  readonly terminal?: boolean;
}

function r(
  method: string,
  path: string,
  reason: string,
  terminal = false
): DeviceRouteRule {
  return terminal
    ? { method: method.toUpperCase(), path, reason, terminal: true }
    : { method: method.toUpperCase(), path, reason };
}

/**
 * The ONE list of what an admitted device may use through the outside door.
 * Everything else, including generated routes, new routes and plugin routes, is refused by default.
 * Each family is written route by route from the plan and carries its reason.
 */
export const DEVICE_ROUTES: readonly DeviceRouteRule[] = [
  // Conversation and its events.
  r("GET", "/sessions", "list conversations"),
  r("POST", "/sessions", "open a conversation"),
  r("GET", "/sessions/page", "list the conversations of a workspace by page"),
  r("GET", "/sessions/archived", "list archived conversations by page"),
  r("GET", "/sessions/archived/groups", "count archived conversations by workspace"),
  r("GET", "/sessions/last-used-models", "model hints for the composer"),
  r("GET", "/sessions/:id", "read a conversation"),
  r("GET", "/sessions/:id/events", "conversation events"),
  r("GET", "/sessions/:id/history", "conversation history"),
  r("GET", "/sessions/:id/stream", "live conversation stream"),
  r("POST", "/sessions/:id/messages", "send a message"),
  r("PATCH", "/sessions/:id", "rename a conversation"),
  r("POST", "/sessions/:id/turns/current/cancel", "stop the running turn"),
  r("POST", "/sessions/:id/fork", "fork a conversation"),
  r("POST", "/sessions/:id/rewind", "rewind a conversation"),
  r("GET", "/sessions/:id/context", "read conversation scope"),
  r("POST", "/sessions/:id/context", "change conversation scope"),
  r("POST", "/sessions/:id/settings", "change conversation preferences"),
  r("GET", "/sessions/:id/permission", "read the approval mode"),
  r("POST", "/sessions/:id/permission", "change the approval mode within the device ceiling"),
  r("GET", "/sessions/:id/approvals", "read pending approvals"),
  r("GET", "/sessions/:id/graph", "read graph involvement"),
  r("GET", "/sessions/:id/goal", "read a goal"),
  r("POST", "/sessions/:id/goal/edit", "edit a goal"),
  r("POST", "/sessions/:id/goal/pause", "pause a goal"),
  r("POST", "/sessions/:id/goal/resume", "resume a goal"),
  r("POST", "/sessions/:id/goal/clear", "clear a goal"),
  r("GET", "/sessions/:id/commands", "read slash commands"),
  r("POST", "/sessions/:id/commands", "run a slash command"),
  r("GET", "/sessions/:id/export", "export a conversation"),
  r("POST", "/sessions/:id/feedback", "record feedback"),
  r("GET", "/sessions/:id/connectors", "read conversation connectors"),
  r("GET", "/sessions/:id/instructions", "read conversation instructions"),
  r("GET", "/sessions/:id/tasks", "read conversation tasks"),
  r("POST", "/sessions/:id/tasks/:taskId/stop", "stop a conversation task"),

  // Conversation streams and the updates entry.
  r("GET", "/events/stream", "conversation event stream"),
  r("GET", "/interactions/stream", "interaction stream"),
  r("GET", "/approvals/stream", "approval stream"),
  r("GET", "/sse/events/stream", "conversation event stream"),
  r("GET", "/sse/interactions/stream", "interaction stream"),
  r("GET", "/sse/approvals/stream", "approval stream"),
  r("GET", "/sse/jobs/stream", "job stream for devices allowed to use the terminal", true),
  r("GET", "/updates", "updates entry stream"),
  r("POST", "/updates/subscribe", "subscribe to allowed update items"),
  r("POST", "/updates/unsubscribe", "unsubscribe from update items"),
  r("GET", "/session-auto-resume", "read recovery status"),
  r("GET", "/session-auto-resume/stream", "recovery stream"),
  r("POST", "/session-auto-resume/decide", "answer recovery"),

  // Attachments and interactions.
  r("POST", "/attachments", "upload an attachment"),
  r("GET", "/attachments", "list attachments"),
  r("GET", "/attachments/:id", "read attachment metadata"),
  r("DELETE", "/attachments/:id", "remove own attachment"),
  r("GET", "/attachments/:id/content", "read attachment content"),
  r("GET", "/interactions", "list pending interactions"),
  r("GET", "/interactions/:id", "read an interaction"),
  r("POST", "/interactions/:id/answer", "answer a question or approval within the device ceiling"),
  r("POST", "/interactions/:id/cancel", "cancel an interaction within the device ceiling"),
  r("GET", "/approvals", "list approvals"),
  r("GET", "/approvals/access", "learn what approval secret this device needs"),
  r("GET", "/approvals/:id", "read an approval"),
  r("POST", "/approvals/session", "obtain a nonce for a configured approval credential"),
  r("POST", "/approvals/:id", "approve or deny within the device ceiling"),

  // Files of a workspace (not adding, moving or removing workspaces).
  r("GET", "/workspaces", "list workspaces"),
  r("GET", "/workspaces/baseline", "read workspace baseline"),
  r("GET", "/workspaces/index", "read workspace index status"),
  r("GET", "/workspaces/stream", "workspace changes stream"),
  r("GET", "/workspaces/:id", "read a workspace"),
  r("GET", "/workspaces/:id/activity", "read workspace activity"),
  r("GET", "/workspaces/:id/branch", "read workspace branch"),
  r("GET", "/workspaces/:id/projects", "list workspace projects"),
  r("GET", "/workspaces/:id/status", "read workspace status"),
  r("GET", "/workspaces/:id/checks", "read the checks of a workspace"),
  r("GET", "/workspaces/:id/checks/last", "read the last results of the checks"),
  r("GET", "/workspaces/:id/checks/runs", "read the runs of the checks"),
  r("GET", "/workspaces/:id/checks/runs/:runId/log", "read what a check printed"),
  r("POST", "/workspaces/:id/index", "refresh the workspace index"),
  r("POST", "/workspaces/:id/sessions", "attach a conversation to a workspace"),
  r("DELETE", "/workspaces/:id/sessions/:sessionId", "detach a conversation from a workspace"),
  r("POST", "/workspaces/:id/sessions/:sessionId/order", "order a conversation"),
  r("POST", "/workspaces/:id/sessions/archive", "archive conversations"),
  r("POST", "/workspaces/sessions/:sessionId/archive", "archive a conversation"),
  r("POST", "/workspaces/sessions/:sessionId/unarchive", "open an archived conversation"),
  r("POST", "/workspaces/sessions/:sessionId/pin", "pin a conversation"),
  r("POST", "/workspaces/sessions/:sessionId/unpin", "unpin a conversation"),
  r("POST", "/workspaces/sessions/:sessionId/unread", "mark a conversation as unread"),
  r("POST", "/workspaces/sessions/:sessionId/read", "mark a conversation as read"),
  r("GET", "/workspaces/:workspaceId/files/list", "list workspace files"),
  r("GET", "/workspaces/:workspaceId/files/meta", "read file metadata"),
  r("GET", "/workspaces/:workspaceId/files/raw", "read a file"),
  r("GET", "/workspaces/:workspaceId/files/read", "read a file"),
  r("GET", "/workspaces/:workspaceId/files/search", "search workspace files"),
  r("GET", "/workspaces/:workspaceId/files/tree", "read the workspace tree"),
  r("GET", "/workspaces/:workspaceId/files/content", "read file content"),
  r("PUT", "/workspaces/:workspaceId/files/content", "save a file"),
  r("GET", "/workspaces/:workspaceId/files/content/page", "read a content page"),
  r("GET", "/workspaces/:workspaceId/files/download", "download a workspace file"),
  r("POST", "/workspaces/:workspaceId/files/preview", "create a sandboxed preview"),
  r("POST", "/workspaces/:workspaceId/files/create", "create a workspace file"),
  r("POST", "/workspaces/:workspaceId/files/rename", "rename a workspace file"),
  r("POST", "/workspaces/:workspaceId/files/delete", "delete a workspace file"),
  r("POST", "/workspaces/:workspaceId/files/upload", "upload a workspace file"),
  r("GET", "/files/search", "search workspace files"),
  r("GET", "/files/settings", "read file preferences"),
  r("GET", "/files/sessions/:sessionId/quotes", "read file session quotes"),
  r("PUT", "/files/sessions/:sessionId/quotes", "save file session quotes"),
  r("GET", "/files/extras", "list file extras"),
  r("GET", "/files/extras/job", "read file extras job"),
  r("GET", "/files/extras/:id/files/:name", "read an installed file extra asset"),
  r("GET", "/files-preview/:ticket/*", "serve a files preview by its signed ticket"),

  // Git reads; writes stay for S5.
  r("GET", "/workspaces/:workspaceId/git/status", "read git status"),
  r("GET", "/workspaces/:workspaceId/git/marks", "read git marks"),
  r("GET", "/workspaces/:workspaceId/git/lines", "read git line info"),
  r("GET", "/workspaces/:workspaceId/git/blame", "read git blame"),
  r("GET", "/workspaces/:workspaceId/git/branch-changes", "read the branch changes against the base"),
  r("GET", "/workspaces/:workspaceId/git/diff", "read git diff"),
  r("GET", "/workspaces/:workspaceId/git/commit-diff", "read a commit diff"),
  r("GET", "/workspaces/:workspaceId/git/show", "read a git object"),
  r("GET", "/workspaces/:workspaceId/git/file", "read a file at a revision"),
  r("GET", "/workspaces/:workspaceId/git/branches", "read branches"),
  r("GET", "/workspaces/:workspaceId/git/log", "read git log"),
  r("GET", "/workspaces/:workspaceId/git/graph", "read git graph"),
  r("GET", "/workspaces/:workspaceId/git/worktrees", "read worktrees"),
  r("GET", "/workspaces/:workspaceId/git/config", "read git config"),
  r("GET", "/workspaces/:workspaceId/git/suggest", "read commit suggestions"),
  r("GET", "/workspaces/:workspaceId/git/push", "read the push state"),
  r("GET", "/workspaces/:workspaceId/git/pull-request", "read pull request info"),
  r("GET", "/workspaces/:workspaceId/git/preview", "read git preview info"),
  r("GET", "/git-preview/*", "serve a git preview by its signed ticket"),
  r("GET", "/git/settings", "read git preferences"),

  // Preferences, agents, workflows, tasks, commands and the screens' reads.
  r("GET", "/auth/session", "read the sign-in state"),
  r("GET", "/general-settings", "read general preferences"),
  r("GET", "/workspace-settings", "read workspace preferences"),
  r("POST", "/workspace-settings/pin/check", "check a confirmation PIN typed on this device"),
  r("GET", "/settings", "read server settings"),
  r("GET", "/branding/:target", "read branding assets"),
  r("GET", "/plugins", "read plugin status for the page"),
  r("GET", "/plugins/ui-contributions", "read the UI contribution catalogue"),
  r("GET", "/plugins/:id/detail", "read plugin details"),
  r("GET", "/plugins/:id/ui/index.js", "load plugin UI modules"),
  r("GET", "/plugins/:id/theme/:file", "load plugin theme stylesheets"),
  r("GET", "/side-panel/settings", "read right-panel preferences"),
  r("GET", "/memory/settings", "read memory preferences"),
  r("GET", "/modlens/settings", "read modlens preferences"),
  r("GET", "/genui/settings", "read gen-ui preferences"),
  r("GET", "/workflow/settings", "read workflow preferences"),
  r("GET", "/genui/assets/:file", "read gen-ui assets"),
  r("POST", "/genui/actions", "run a gen-ui action"),
  r("GET", "/genui/engines", "read gen-ui engines"),
  r("GET", "/genui/engines/job", "read gen-ui engine job"),
  r("GET", "/commands", "list commands"),
  r("POST", "/commands/:id/dispatch", "dispatch a command"),
  r("GET", "/custom-commands", "list custom commands"),
  r("GET", "/custom-commands/projects", "list custom command projects"),
  r("GET", "/custom-commands/file", "read a custom command file"),
  r("GET", "/custom-commands/source", "read a custom command source"),
  r("POST", "/custom-commands", "create a custom command"),
  r("PUT", "/custom-commands", "change a custom command"),
  r("DELETE", "/custom-commands", "remove a custom command"),
  r("POST", "/custom-commands/toggle", "toggle a custom command"),
  r("POST", "/custom-commands/expand", "expand a custom command"),
  r("GET", "/agents", "list agents"),
  r("POST", "/agents", "create an agent"),
  r("GET", "/agents/:id", "read an agent"),
  r("PATCH", "/agents/:id", "change an agent"),
  r("DELETE", "/agents/:id", "remove an agent"),
  r("POST", "/agents/:id/publish", "publish an agent version"),
  r("POST", "/agents/:id/test", "test an agent"),
  r("GET", "/agents/:id/versions", "read agent versions"),
  r("GET", "/agents/:id/versions/:revision", "read an agent version"),
  r("POST", "/agents/runs", "start an agentic run"),
  r("GET", "/agents/runs/:runId", "read an agentic run"),
  r("POST", "/agents/runs/:runId/cancel", "cancel an agentic run"),
  r("GET", "/agents/runs/:runId/stream", "stream an agentic run"),
  r("GET", "/hierarchies", "list hierarchies"),
  r("POST", "/hierarchies", "create a hierarchy"),
  r("POST", "/hierarchies/:id/copy", "copy a hierarchy"),
  r("GET", "/hierarchies/resolve", "resolve a hierarchy"),
  r("GET", "/hierarchies/:id", "read a hierarchy"),
  r("PATCH", "/hierarchies/:id", "change a hierarchy"),
  r("DELETE", "/hierarchies/:id", "remove a hierarchy"),
  r("GET", "/hierarchies/:id/resolve", "resolve a hierarchy"),
  r("POST", "/hierarchies/:id/nodes", "add a hierarchy node"),
  r("PATCH", "/hierarchies/:id/nodes/:nodeId", "change a hierarchy node"),
  r("DELETE", "/hierarchies/:id/nodes/:nodeId", "remove a hierarchy node"),
  r("POST", "/hierarchies/:id/nodes/reorder", "reorder hierarchy nodes"),
  r("GET", "/workflows", "list workflows"),
  r("POST", "/workflows", "create a workflow"),
  r("GET", "/workflows/triggers", "read the workflow triggers"),
  r("GET", "/workflows/:id", "read a workflow"),
  r("GET", "/workflows/:id/trigger", "read a workflow trigger"),
  r("GET", "/workflows/:id/trigger/events", "read what a workflow trigger received"),
  r("PATCH", "/workflows/:id", "change a workflow"),
  r("DELETE", "/workflows/:id", "remove a workflow"),
  r("POST", "/workflows/:id/publish", "publish a workflow"),
  r("POST", "/workflows/:id/run", "run a workflow"),
  r("GET", "/workflows/:id/runs", "read workflow runs"),
  r("GET", "/workflows/:id/averages", "read the usual cost of a workflow block"),
  r("POST", "/workflows/:id/validate", "validate a workflow"),
  r("GET", "/workflows/:id/versions", "read workflow versions"),
  r("GET", "/workflows/:id/versions/:revision", "read a workflow version"),
  r("GET", "/workflows/runs/:runId", "read a workflow run"),
  r("POST", "/workflows/runs/:runId/pause", "pause a workflow run"),
  r("POST", "/workflows/runs/:runId/cancel", "cancel a workflow run"),
  r("GET", "/workflows/runs/:runId/events", "read workflow run events"),
  r("POST", "/workflows/runs/:runId/resume", "resume a workflow run"),
  r("GET", "/workflows/runs/:runId/stream", "stream a workflow run"),
  r("POST", "/workflows/validate", "validate a workflow definition"),
  r("GET", "/workflow/catalogue", "list workflow catalogue"),
  r("GET", "/workflow/presets", "list workflow presets"),
  r("GET", "/workflow/roles", "read workflow roles"),
  r("GET", "/workflow/sessions/:sessionId/poteto", "read workflow session preferences"),
  r("POST", "/workflow/sessions/:sessionId/poteto", "change workflow session preferences"),
  r("GET", "/workflow/sessions/:sessionId/checkpoint", "read workflow checkpoint"),
  r("POST", "/workflow/sessions/:sessionId/checkpoint/observe", "observe workflow checkpoint"),
  r("POST", "/workflow/sessions/:sessionId/checkpoint/reset", "reset workflow checkpoint"),
  r("GET", "/projects", "list projects"),
  r("GET", "/projects/overview", "read the projects overview"),
  r("GET", "/projects/tasks", "list the tasks of the projects"),
  r("GET", "/projects/:id", "read a project"),
  r("GET", "/projects/:id/overview", "read one project with its numbers"),
  r("GET", "/tasks", "list tasks"),
  r("POST", "/tasks", "create a task"),
  r("GET", "/tasks/:id", "read a task"),
  r("GET", "/tasks/:id/thread", "read what was said about a task"),
  r("POST", "/tasks/:id/questions/:messageId/answer", "answer a task question"),
  r("GET", "/tasks/:id/evidence", "read the evidence of a task"),
  r("GET", "/tasks/:id/pull-request", "read the pull request of a task"),
  r("PATCH", "/tasks/:id", "change a task"),
  r("POST", "/tasks/:id/decompose", "decompose a task"),
  r("GET", "/tasks/:id/dependencies", "read task dependencies"),
  r("POST", "/tasks/:id/dependencies", "change task dependencies"),
  r("GET", "/tasks/:id/route", "read task routing"),
  r("POST", "/tasks/:id/route", "route a task to a conversation"),
  r("DELETE", "/tasks/:id/route", "clear task routing"),
  r("POST", "/tasks/:id/transition", "transition a task"),
  r("POST", "/tasks/:id/column", "move a card to a column"),
  r("DELETE", "/tasks/:id/folder", "remove the folder a merged task kept"),
  r("GET", "/evals", "list evals"),
  r("POST", "/evals", "create an eval"),
  r("POST", "/evals/prompt/compare", "compare prompt evals"),
  r("POST", "/evals/:id/run", "run an eval"),
  r("GET", "/evals/:id/runs", "read eval runs"),
  r("GET", "/evals/:id/cases", "read eval cases"),
  r("PUT", "/evals/:id/cases", "change eval cases"),
  r("GET", "/evals/runs/:runId", "read an eval run"),
  r("GET", "/evals/runs/:runId/results", "read eval results"),
  r("GET", "/evals/:id", "read an eval"),
  r("PATCH", "/evals/:id", "change an eval"),
  r("DELETE", "/evals/:id", "remove an eval"),
  r("GET", "/board", "read board"),
  r("GET", "/board/columns", "read board columns"),
  r("GET", "/board/columns/:columnId/tasks", "read the cards of a board column"),
  r("GET", "/board/usage", "read what an orchestration spent"),
  r("GET", "/orchestrations", "read the past orchestrations"),
  r("GET", "/agent-conversations", "read the agents of a workspace"),
  r("GET", "/board/sources", "read board sources"),
  r("GET", "/board/sources/settings", "read board source settings"),
  r("GET", "/board/sources/:sourceId/effective", "read board source settings"),
  r("GET", "/board/sources/:sourceId/log", "read board source log"),
  r("GET", "/graph", "read graph"),
  r("POST", "/graph/validate", "validate graph"),
  r("GET", "/ai/providers", "list model providers for the selector"),
  r("GET", "/ai/routing", "read model routing"),
  r("GET", "/ai/cost", "read cost"),
  r("GET", "/ai/cost/days", "read cost by day"),
  r("GET", "/ai/cost/groups", "read cost sums"),
  r("GET", "/ai/cost/page", "read cost calls by page"),
  r("GET", "/ai/cost/sessions", "read the cost of each conversation"),
  r("GET", "/ai/cost/agents", "read the cost of each agent"),
  r("GET", "/ai/cost/names", "read cost names"),
  r("GET", "/ai/cost/statement", "read the monthly cost statement"),
  r("GET", "/ai/cost/estimate", "read the estimate of the next call cost"),
  r("GET", "/ai/cost/totals", "read cost totals"),
  r("GET", "/ai/budget", "read budget"),
  r("GET", "/ai/budgets", "read all budgets and alerts"),
  r("GET", "/usage/accounts", "read usage accounts"),
  r("GET", "/usage/accounts/:id", "read a usage account"),
  r("GET", "/audit", "read audit trail"),
  r("GET", "/audit/count", "read audit count"),
  r("GET", "/audit/:id", "read an audit entry"),
  r("GET", "/inbox", "read inbox"),
  r("GET", "/inbox/badge", "read inbox badge"),
  r("GET", "/inbox/:id", "read an inbox item"),
  r("POST", "/inbox/:id/read", "mark an inbox item read"),
  r("POST", "/inbox/:id/unread", "mark an inbox item unread"),
  r("POST", "/inbox/read-all", "mark inbox read"),
  r("GET", "/memory/skills", "list memory skills"),
  r("GET", "/memory/skills/aliases", "list memory skill aliases"),
  r("GET", "/memory/skills/:name", "read a memory skill"),
  r("GET", "/skills", "list skills"),
  r("GET", "/skills/:name/source", "read a skill source"),
  r("GET", "/skills/library", "list skill library"),
  r("GET", "/skills/library/candidates", "list skill candidates"),
  r("GET", "/marketplace/catalog", "read marketplace catalogue"),
  r("GET", "/marketplace/catalog/:id", "read a marketplace item"),

  // Terminal and jobs: only with "Terminal on devices" on. Terminal settings never.
  r("GET", "/jobs", "list jobs while the terminal is allowed on devices", true),
  r("POST", "/jobs", "start a job while the terminal is allowed on devices", true),
  r("GET", "/jobs/:jobId", "read a job while the terminal is allowed on devices", true),
  r("POST", "/jobs/:jobId/kill", "kill a job while the terminal is allowed on devices", true),
  r("GET", "/jobs/:jobId/output", "read job output while the terminal is allowed on devices", true),
  r("GET", "/terminal/status", "read terminal status while the terminal is allowed on devices", true),
  r("POST", "/terminal/live/:client/attach", "attach terminal while allowed on devices", true),
  r("POST", "/terminal/live/:client/close", "close terminal while allowed on devices", true),
  r("POST", "/terminal/live/:client/input", "type in terminal while allowed on devices", true),
  r("POST", "/terminal/live/:client/park", "park terminal while allowed on devices", true),
  r("POST", "/terminal/live/:client/pin", "pin terminal while allowed on devices", true),
  r("POST", "/terminal/live/:client/resize", "resize terminal while allowed on devices", true),
  r("POST", "/terminal/live/:client/skip-wait", "skip terminal wait while allowed on devices", true),
  r("POST", "/terminal/live/:client/watch", "watch terminal while allowed on devices", true),
  r("GET", "/terminal/live/:client/transcript/:id", "read terminal transcript while allowed on devices", true),
  r("GET", "/terminal/pty/sessions", "list pty sessions while allowed on devices", true),
  r("POST", "/terminal/pty/sessions", "open pty session while allowed on devices", true),
  r("GET", "/terminal/pty/sessions/:id", "read pty session while allowed on devices", true),
  r("DELETE", "/terminal/pty/sessions/:id", "delete pty session while allowed on devices", true),
  r("POST", "/terminal/pty/sessions/:id/close", "close pty session while allowed on devices", true),
  r("POST", "/terminal/pty/sessions/:id/input", "type in pty session while allowed on devices", true),
  r("GET", "/terminal/pty/sessions/:id/read", "read pty session output while allowed on devices", true),
  r("POST", "/terminal/pty/sessions/:id/resize", "resize pty session while allowed on devices", true),
  r("POST", "/terminal/pty/sessions/:id/signal", "signal pty session while allowed on devices", true),
  // Terminal interactions are the approval/question channel, not shell access.
  r("GET", "/terminal/interactions", "list terminal interactions"),
  r("GET", "/terminal/interactions/:id", "read a terminal interaction"),
  r("POST", "/terminal/interactions/:id/answer", "answer a question or approval within the device ceiling"),
  r("POST", "/terminal/interactions/:id/cancel", "cancel a terminal interaction within the device ceiling"),
];

/** Update source names a device may follow (all are read-only screen data). */
export const DEVICE_UPDATE_SOURCES: ReadonlySet<string> = new Set([
  "Session",
  "Notice",
  "WorkspaceFolder",
  "GitWorkspace",
  "FilesExtra",
  "GenuiEngine",
  "SessionTasks",
  "WorkflowRun",
  "AgenticRun",
  "Recovery",
  "Board",
  "AgentConversations",
  "WorkspaceChecks",
  "Workflows",
]);

/**
 * Update item of the terminals of one page. A device may follow it only while
 * "Terminal on devices" is on; turning the switch off ends the device's open connections.
 */
const DEVICE_TERMINAL_UPDATE_SOURCE = "Terminal";

function normalizePath(path: string): string {
  const clean = (path || "/").split("?")[0].split("#")[0];
  const withSlash = clean.startsWith("/") ? clean : `/${clean}`;
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, "") || "/" : withSlash;
}

interface CompiledRule {
  readonly rule: DeviceRouteRule;
  readonly regexp: RegExp;
}

function compileRule(rule: DeviceRouteRule): RegExp {
  const segments = normalizePath(rule.path)
    .split("/")
    .filter(Boolean)
    .map((segment) => {
      if (segment === "*" || /^\*\w+$/.test(segment)) return "(.*)";
      if (segment.startsWith(":")) {
        const star = segment.endsWith("*");
        return star ? "(.*)" : "([^/]+)";
      }
      return segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    });
  return new RegExp(`^/${segments.join("/")}/?$`, "i");
}

const COMPILED_RULES: readonly CompiledRule[] = DEVICE_ROUTES.map((rule) => ({
  rule,
  regexp: compileRule(rule),
}));

/** Whether a route matches the one device list and the visitor's terminal switch. */
export function matchDeviceRoute(
  method: string,
  path: string,
  visitor: RemoteVisitor
): DeviceRouteRule | undefined {
  const verb = method.toUpperCase();
  const candidate = verb === "HEAD" ? "GET" : verb;
  const normalized = normalizePath(path);
  if (!remoteVisitorIsLimited(visitor)) {
    return { method: candidate, path: normalized, reason: "full access as the person at the computer" };
  }
  for (const { rule, regexp } of COMPILED_RULES) {
    if (rule.method !== candidate && rule.method !== "ALL") continue;
    if (rule.method === "ALL" && candidate !== "GET") continue;
    if (!regexp.test(normalized)) continue;
    if (rule.terminal && !visitor.terminal) return undefined;
    return rule;
  }
  return undefined;
}

/** Whether the path is in the list, ignoring the terminal switch (for diagnostics). */
export function deviceRouteRuleFor(
  method: string,
  path: string
): DeviceRouteRule | undefined {
  const verb = method.toUpperCase();
  const candidate = verb === "HEAD" ? "GET" : verb;
  const normalized = normalizePath(path);
  return COMPILED_RULES.find(
    ({ rule, regexp }) =>
      (rule.method === candidate || rule.method === "ALL") &&
      regexp.test(normalized)
  )?.rule;
}

/** Whether a device may follow one updates topic. */
export function deviceMayObserveTopic(visitor: RemoteVisitor | undefined, topic: unknown): boolean {
  if (!visitor) return true;
  if (!remoteVisitorIsLimited(visitor)) return true;
  if (typeof topic !== "string") return false;
  const name = /^([A-Za-z]\w*)\./.exec(topic)?.[1];
  if (!name) return false;
  if (name === DEVICE_TERMINAL_UPDATE_SOURCE) return visitor.terminal;
  return DEVICE_UPDATE_SOURCES.has(name);
}

/** Throws 403 plain words when the matched route or path is not on the one device list. */
export function assertDeviceRoute(
  visitor: RemoteVisitor | undefined,
  method: string,
  path: string
): void {
  if (!visitor) return;
  if (!remoteVisitorIsLimited(visitor)) return;
  const verb = method.toUpperCase();
  const candidate = verb === "HEAD" ? "GET" : verb;
  const normalized = normalizePath(path);
  let terminalOnly = false;
  for (const { rule, regexp } of COMPILED_RULES) {
    if (rule.method !== candidate && rule.method !== "ALL") continue;
    if (!regexp.test(normalized)) continue;
    if (rule.terminal && !visitor.terminal) {
      terminalOnly = true;
      continue;
    }
    return;
  }
  throw new ComputerOnlyError(
    terminalOnly
      ? "This action is only open to a remote device when Terminal on devices is on"
      : "This action is not open to a remote device"
  );
}
