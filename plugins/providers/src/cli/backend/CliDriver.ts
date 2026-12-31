import type { ProviderModelRecord } from "../../shared/models/CustomProviderModel";
import type { CliStatus, CliUsage } from "../shared/contracts";
import type { CliMcpServerRecord } from "../shared/models/CliMcpServer";
import type { CliPermission } from "./permission";
import type { CliProcesses } from "./processes";

/**
 * @description How to run a CLI with one of its logins
 * @summary Made by `CliService.config`. The two sets of variables come apart because the driver
 * takes out of `inherited` what would change its account, address or model, and the user may set
 * any of those in `variables`: `{ ...cleaned(inherited), ...variables }`, then the folder and the
 * token.
 * @interface CliConfig
 * @category Providers
 */
export interface CliConfig {
  /** Path of the program. */
  command: string;
  /** Variables of the server, without the ones of the harness and the keys of the providers. */
  inherited: Record<string, string>;
  /** Variables of the user, secret ones included. Never log one. */
  variables: Record<string, string>;
  /** Id of the profile. */
  profile: string;
  /** Folder that holds the login of the profile; absent for the login of this computer. */
  folder?: string;
  /** Login token of the profile, given by the user. Never log it. */
  token?: string;
  isolated: boolean;
  /** MCP servers that are on. */
  mcpServers: CliMcpServerRecord[];
  /** Longest time of one answer, in milliseconds. */
  timeLimitMs: number;
  /** Starts every process of the driver, so that they end with the CLI. */
  processes: CliProcesses;
}

/** One tool of the harness given to the program. */
export interface CliHostTool {
  /** Canonical name of the tool in the harness. */
  name: string;
  /** What the tool does, as the model reads it. */
  description: string;
  /** JSON Schema of its arguments. */
  parameters: Record<string, unknown>;
  /**
   * Runs the tool for the conversation through the registry of the harness.
   * @param input - arguments of the call.
   * @param callId - id of the call.
   * @param signal - aborts the call when the program stops waiting.
   * @return the model-facing content and whether it failed.
   */
  run(
    input: Record<string, unknown>,
    callId: string,
    signal: AbortSignal
  ): Promise<{ content: string; isError?: boolean }>;
}

/** What the person answered, or a rule decided, about one tool of the CLI. */
export type CliVerdict = { allowed: true } | { allowed: false; message: string };

/** One selectable option of a question the CLI asks the person. */
export interface CliQuestionOption {
  label: string;
  description?: string;
}

/** One question the CLI asks the person before it goes on. */
export interface CliQuestion {
  question: string;
  header?: string;
  options?: CliQuestionOption[];
  multiSelect?: boolean;
}

/** The answers to the questions of the CLI, keyed by the text of each question. */
export type CliAnswers = Record<string, string>;

/** Asks the person the questions of the CLI; `undefined` when nobody can answer. */
export type CliAskUser = (
  questions: CliQuestion[],
  signal?: AbortSignal
) => Promise<CliAnswers | undefined>;

/** One image of a message, base64 encoded, as the program takes it. */
export interface CliImage {
  mediaType: string;
  data: string;
}

/** One tool the CLI wants to run. */
export interface CliToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
  /**
   * What the tool does, as its driver knows it: a `read` passes, a `write` is refused on some
   * `path`s, a `command` runs a shell. Absent for any other tool.
   */
  access?: "read" | "write" | "command";
  /**
   * Files a `write` changes: every file of one call, moves included. `path` stays for a call that
   * changes one file.
   */
  paths?: string[];
  /** File a `write` changes when the call names one. */
  path?: string;
  /**
   * Set when the program did not apply the mode of the conversation itself, so the gate decides the
   * call under the mode: a write inside the workspace passes in `edits` and `auto` (the git folder
   * asks in `edits`; in `auto` its hooks, `config` and `config.worktree` stay read only and ask,
   * and a worktree git folder asks), and every other write goes to the person; a command is still
   * asked about.
   */
  byMode?: true;
  /**
   * Whether approving a command runs it without isolation. Absent keeps the command question as
   * before; `false` asks for a command without claiming isolation is removed.
   */
  withoutIsolation?: boolean;
  /** Aborts when the CLI no longer waits for the answer. */
  signal?: AbortSignal;
}

/**
 * @description One message to a CLI
 * @interface CliRequest
 * @category Providers
 */
export interface CliRequest {
  config: CliConfig;
  /** Folder of the workspace. */
  cwd: string;
  /** Text of the new message of the user. */
  prompt: string;
  /** Earlier conversation as fenced text, when the CLI does not have it. */
  history?: string;
  /** Session of the CLI to resume. */
  resume?: string;
  model?: string;
  /** Reasoning level, one the CLI announced for the model. */
  effort?: string;
  /** Conversation of the harness; without one the CLI has no tools and none of its settings. */
  conversation?: string;
  /** Instructions of a request without a conversation. */
  instructions?: string;
  /** Text of the agent of the conversation, appended to the program's own instructions. */
  agentInstructions?: string;
  /** Whether the program may load project instruction files; `false` keeps every one out. */
  projectInstructions?: boolean;
  /** What the mode of the chat lets the CLI do by itself; `ask` when absent. */
  permission?: CliPermission;
  /**
   * The same, read again. A driver asks it before each tool, so that a mode narrowed while a message
   * is answered holds for what is still to run.
   */
  currentPermission?: () => Promise<CliPermission>;
  /** Decides each tool; a driver without it allows none. */
  gate?: (call: CliToolCall) => Promise<CliVerdict>;
  /**
   * Folders no write of the program may reach, as real paths: the persistence root of the server,
   * and its protected folders unless the mode is `full`.
   */
  protectedFolders?: string[];
  /** Images of the new message of the user, base64 encoded, in message order. */
  images?: CliImage[];
  /** Asks the person the questions of the CLI; absent when nobody can answer. */
  askUser?: CliAskUser;
  /**
   * Why a tool may not run whatever the rules of the CLI say. A driver asks it before its CLI
   * applies its own rules, which may allow a tool without the `gate`.
   */
  forbids?: (call: CliToolCall) => Promise<string | undefined>;
  signal?: AbortSignal;
  /** Told for each message the program reads and each tool it opens or closes, so the task flow sees it work. */
  onActivity?: (tool?: { id: string; name: string; done?: true }) => void;
  /** Tools of the harness the program may call in this conversation, given in the same process. */
  hostTools?: CliHostTool[];
}

/** One part of an answer; `session` has the id the CLI gave to its session. A failure is thrown. */
export type CliChunk =
  | { type: "text"; text: string }
  | { type: "reasoning"; text: string }
  | { type: "session"; id: string }
  | {
      type: "usage";
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
    };

/**
 * @description One process that answers the messages of one conversation
 * @interface CliConversation
 * @category Providers
 */
export interface CliConversation {
  /** Whether it can answer no other message. */
  readonly gone?: boolean;
  /**
   * Sends a message and gives its answer, which ends with its `usage`. The folder, the login, the
   * model, the level and the session are the ones it was opened with. An error of a stop or of the
   * time limit has `stopped`, and the message is not sent again.
   */
  send(request: CliRequest): AsyncIterable<CliChunk>;
  /** Quota of the login, asked through the running process. */
  usage?(): Promise<CliUsage>;
  /** Ends the process, also while it starts or answers. */
  close(reason: string): Promise<void>;
}

/**
 * @description What one installed CLI can do
 * @summary Another CLI is another implementation and its line in `drivers.ts`. Only a driver knows
 * the name, the variables, the files and the arguments of its program. It starts every process
 * through `config.processes`, and asks nothing with a login that expired and can be renewed, except
 * in a conversation.
 * @interface CliDriver
 * @category Providers
 */
export interface CliDriver {
  /** Id in the routes, the tables and the folders; its provider is `<id>-cli`. */
  readonly id: string;
  /** Name of the program on `PATH`. */
  readonly command: string;
  /** State of the program and of the login. What it cannot tell stays out, with `stale` and its `reason`. */
  status(config: CliConfig): Promise<CliStatus>;
  /** Models of the login, with the reasoning levels of each. */
  models(config: CliConfig): Promise<ProviderModelRecord[]>;
  /** Quota of the plan of the login. */
  usage(config: CliConfig): Promise<CliUsage>;
  /**
   * Whether the driver can leave project instruction files out when `request.projectInstructions`
   * is `false`. A driver that does not declare `true` has the turn refused instead of loading them.
   */
  readonly honorsProjectInstructions?: boolean;
  /** Whether the driver can give the program tools of the harness (`request.hostTools`) in the same process. */
  readonly hostTools?: boolean;
  /** Whether its models read images; `false` when absent. */
  readonly vision?: boolean;
  /** One message answered by a process of its own. */
  turn(request: CliRequest): AsyncIterable<CliChunk>;
  /**
   * A process that stays open for more messages, when the CLI can do it. `request` is its first
   * message, which fixes how it starts.
   */
  open?(request: CliRequest): Promise<CliConversation>;
}
