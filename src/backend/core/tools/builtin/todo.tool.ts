import { HarnessError } from "../../../../shared/errors";
import { Tool, type JsonSchema, type ToolExecutionContext, type ToolOutput } from "../Tool";

/**
 * @description Lifecycle state of one todo entry
 * @summary `in_progress` marks the single active item; `completed` marks done
 * work; `pending` is not yet started.
 * @typedef TodoStatus
 * @category Tools
 */
export type TodoStatus = "pending" | "in_progress" | "completed";

/**
 * @description One entry in a session todo list
 * @summary `content` is the trimmed, non-empty task description and is unique
 * within a list; `status` is one of {@link TodoStatus}.
 * @interface TodoItem
 * @category Tools
 */
export interface TodoItem {
  content: string;
  status: TodoStatus;
}

const TODO_STATUSES: readonly TodoStatus[] = [
  "pending",
  "in_progress",
  "completed",
];

const TODO_WRITE_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["todos"],
  properties: {
    todos: {
      type: "array",
      description: "Whole replacement list of todos.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["content", "status"],
        properties: {
          content: { type: "string" },
          status: {
            type: "string",
            enum: [...TODO_STATUSES],
          },
        },
      },
    },
  },
};

const TODO_READ_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {},
};

/**
 * @description In-memory, per-session todo list store
 * @summary Lists live only for the lifetime of the store instance; nothing is
 * persisted. Each session id maps to one whole-replacement list, and read/write
 * copy items so callers cannot mutate stored state. {@link registerBuiltinTools}
 * shares one store between the read and write tools.
 * @class TodoStore
 * @category Tools
 */
export class TodoStore {
  private readonly lists = new Map<string, TodoItem[]>();

  /**
   * @description Replace a session's todo list
   * @summary Copies the supplied items and stores them under the session id.
   * The previous list is discarded.
   * @param {string} sessionId - the owning session.
   * @param {Array<TodoItem>} todos - the full replacement list.
   * @returns {Array<TodoItem>} the stored copy of the list.
   */
  write(sessionId: string, todos: TodoItem[]): TodoItem[] {
    const next = todos.map((todo) => ({ ...todo }));
    this.lists.set(sessionId, next);
    return next;
  }

  /**
   * @description Read a session's todo list
   * @param {string} sessionId - the owning session.
   * @returns {Array<TodoItem>} a shallow copy of the list, empty when the
   * session has none.
   */
  read(sessionId: string): TodoItem[] {
    return [...(this.lists.get(sessionId) ?? [])];
  }
}

/**
 * @description Validate and normalize a raw `todos` argument
 * @summary Requires an array of objects, trims `content`, rejects empty or
 * duplicate content, and accepts only known statuses. Returns a fresh list
 * containing only `content` and `status`.
 * @param {unknown} raw - the raw tool argument.
 * @returns {Array<TodoItem>} the normalized todo list.
 * @throws {HarnessError} when the value is not an array, an entry is not an
 * object, content is empty or duplicated, or the status is unknown.
 * @function normalizeTodos
 * @category Tools
 */
export function normalizeTodos(raw: unknown): TodoItem[] {
  if (!Array.isArray(raw)) {
    throw new HarnessError("todo_write requires a todos array");
  }
  const seen = new Set<string>();
  return raw.map((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new HarnessError(`todos[${index}] must be an object`);
    }
    const record = entry as Record<string, unknown>;
    const content =
      typeof record.content === "string" ? record.content.trim() : "";
    if (!content) {
      throw new HarnessError(`todos[${index}].content must be a non-empty string`);
    }
    if (seen.has(content)) {
      throw new HarnessError(`todos[${index}].content duplicates "${content}"`);
    }
    seen.add(content);
    if (
      typeof record.status !== "string" ||
      !(TODO_STATUSES as readonly string[]).includes(record.status)
    ) {
      throw new HarnessError(
        `todos[${index}].status must be one of ${TODO_STATUSES.join(", ")}`
      );
    }
    return { content, status: record.status as TodoStatus };
  });
}

/**
 * @description Built-in `todo_write` tool that replaces a session's todo list
 * @summary Normalizes the supplied entries and stores the whole list in the
 * shared {@link TodoStore}. The response repeats the stored list as JSON.
 * @class TodoWriteTool
 * @extends Tool
 * @category Tools
 */
export class TodoWriteTool extends Tool {
  /**
   * @description Tool name, `todo_write`
   */
  readonly name = "todo_write";

  /**
   * @description Model-facing description of the write tool
   */
  readonly description =
    "Replace the session todo list. Keeps a plan visible while multi-step work is in progress.";

  /**
   * @description JSON schema requiring a `todos` array of `{ content, status }`
   */
  readonly parameters = TODO_WRITE_PARAMETERS;

  /**
   * @description Create a write tool over a todo store
   * @param {TodoStore} [store] - the store to write to; a private store is
   * created when omitted.
   */
  constructor(private readonly store: TodoStore = new TodoStore()) {
    super();
  }

  /**
   * @description Replace the current session's todo list
   * @param {Record<string, any>} args - required `todos` array.
   * @param {ToolExecutionContext} context - supplies the session id.
   * @returns {Promise<ToolOutput>} the stored list as pretty-printed JSON plus
   * `todos` and `sessionId` metadata.
   * @throws {HarnessError} when normalization fails (see
   * {@link normalizeTodos}).
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const todos = normalizeTodos(args.todos);
    this.store.write(context.sessionId, todos);
    return {
      content: JSON.stringify({ todos }, null, 2),
      meta: { todos, sessionId: context.sessionId },
    };
  }
}

/**
 * @description Built-in `todo_read` tool that returns a session's todo list
 * @summary Reads the list from the shared {@link TodoStore}; unknown sessions
 * yield an empty list rather than an error.
 * @class TodoReadTool
 * @extends Tool
 * @category Tools
 */
export class TodoReadTool extends Tool {
  /**
   * @description Tool name, `todo_read`
   */
  readonly name = "todo_read";

  /**
   * @description Model-facing description of the read tool
   */
  readonly description = "Read the session todo list.";

  /**
   * @description JSON schema accepting no arguments
   */
  readonly parameters = TODO_READ_PARAMETERS;

  /**
   * @description Create a read tool over a todo store
   * @param {TodoStore} store - the store shared with the write tool.
   */
  constructor(private readonly store: TodoStore) {
    super();
  }

  /**
   * @description Read the current session's todo list
   * @param {Record<string, any>} _args - unused; the schema declares no
   * arguments.
   * @param {ToolExecutionContext} context - supplies the session id.
   * @returns {Promise<ToolOutput>} the list as pretty-printed JSON plus `todos`
   * and `sessionId` metadata.
   */
  async execute(
    _args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const todos = this.store.read(context.sessionId);
    return {
      content: JSON.stringify({ todos }, null, 2),
      meta: { todos, sessionId: context.sessionId },
    };
  }
}
