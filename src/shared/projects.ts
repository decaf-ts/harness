/**
 * @description Health of a project as the Projects page shows it
 * @summary `paused` and `archived` are the stored states, in that order;
 * `attention` when something needs the person or a folder fails, else `healthy`.
 * @typedef {('healthy'|'attention'|'paused'|'archived')} ProjectHealth
 * @category Projects
 */
export type ProjectHealth = "healthy" | "attention" | "paused" | "archived";

/**
 * @description Why a project needs attention, in the order they are listed
 * @summary `blocked` a blocked task, `waiting` a task that waits for the person,
 * `checks` a check of a folder whose last run failed or timed out, `budget` a
 * budget at its alert or over it, `no-folder` no registered folder.
 * @typedef {('blocked'|'waiting'|'checks'|'budget'|'no-folder')} ProjectHealthReason
 * @category Projects
 */
export type ProjectHealthReason =
  | "blocked"
  | "waiting"
  | "checks"
  | "budget"
  | "no-folder";

/**
 * @description Approval mode a project may set for its new conversations
 * @typedef {('agent'|'edits'|'auto'|'full')} ProjectApprovalMode
 * @category Projects
 */
export type ProjectApprovalMode = "agent" | "edits" | "auto" | "full";

/**
 * @description Defaults a project gives to its new conversations
 * @summary Written whole, never merged: a model is chosen with its provider,
 * and a mode is one of the four approval modes.
 * @interface ProjectDefaults
 * @category Projects
 */
export interface ProjectDefaults {
  provider?: string;
  model?: string;
  approvalMode?: ProjectApprovalMode;
}

/**
 * @description An amount in one currency
 * @summary Amounts of two currencies are never added.
 * @interface ProjectMoney
 * @category Projects
 */
export interface ProjectMoney {
  amount: number;
  currency: string;
}

/**
 * @description One project with its numbers, as the overview and the detail answer it
 * @interface ProjectLine
 * @category Projects
 */
export interface ProjectLine {
  id: string;
  name: string;
  key: string;
  description?: string;
  billingCode?: string;
  /** Defaults of its new conversations: model and approval mode. */
  defaults?: ProjectDefaults;
  pinned: boolean;
  pausedAt?: number;
  archivedAt?: number;
  /** Folders that are registered. */
  folders: number;
  /** Folder shown under the name: the last part of the path of the main one. */
  folder?: string;
  openTasks: number;
  running: number;
  blocked: number;
  waiting: number;
  /** Checks of its folders whose last run failed or took too long. */
  failedChecks: number;
  /** Profile ids with an open task, the ones at work first. */
  agents: { id: string; name: string; open: number; running: number }[];
  topAgent?: string;
  lastRunAt?: number;
  spend: ProjectMoney[];
  priceUnknown: boolean;
  budget?: {
    limit: number;
    spent: number;
    /** What is left of the limit, never below zero. */
    left: number;
    currency: string;
    state: "ok" | "warning" | "hard-stop";
    /** Percentage of the limit that raises the alert (80 for a threshold of 0.8). */
    alertAt: number;
  };
  health: ProjectHealth;
  reasons: ProjectHealthReason[];
}

/**
 * @description The reading of every project and the totals of the page
 * @summary Date and time: `totals` is always of the month with no agent filter;
 * `days` and `agentId` change only the period of `running`, `blocked`, `spend`,
 * `topAgent` and `lastRunAt` of each line.
 * @interface ProjectsOverview
 * @category Projects
 */
export interface ProjectsOverview {
  totals: {
    active: number;
    paused: number;
    archived: number;
    openTasks: number;
    running: number;
    blocked: number;
    /** The total of the view `attention` of the tasks, with no project chosen. */
    attention: number;
    spend: ProjectMoney[];
    priceUnknown: boolean;
    /** What is left of the budgets, one amount for each currency. */
    budgetLeft: ProjectMoney[];
    budgeted: number;
  };
  projects: ProjectLine[];
}

/**
 * @description One project with its folders, last tasks, last conversations and integrations
 * @interface ProjectDetail
 * @category Projects
 */
export interface ProjectDetail extends ProjectLine {
  branch?: string;
  folderList: {
    id: string;
    title: string;
    path?: string;
    main: boolean;
    missing: boolean;
  }[];
  tasks: ProjectTaskRow[];
  conversations: {
    id: string;
    title: string;
    folderId: string;
    updatedAt: number;
    running: boolean;
  }[];
  integrations: { provider: string }[];
}

/**
 * @description One task row of the lists of the Projects page
 * @interface ProjectTaskRow
 * @category Projects
 */
export interface ProjectTaskRow {
  id: string;
  title: string;
  status: string;
  priority: string;
  projectId?: string;
  projectName?: string;
  folderId?: string;
  /** Name of the agent profile of the task, or its id when the profile is gone. */
  agent?: string;
  waiting?: { on: string; why: string };
  updatedAt: number;
}

/**
 * @description The fields of a task that decide whether it waits for the person
 * @summary A `TaskView` fits this shape.
 * @interface ProjectTaskNeed
 * @category Projects
 */
export interface ProjectTaskNeed {
  status: string;
  waiting?: { who?: string };
}

/**
 * @description Whether a task needs the person
 * @summary One rule: a `blocked` task, or one `in_review` whose waiting is the
 * person. A review that waits for the checks or for the reviewer goes on by
 * itself and is not there.
 * @param {ProjectTaskNeed} task - the task to judge; a `TaskView` is accepted.
 * @return {boolean} true when the task needs the person.
 * @function needsPerson
 * @category Projects
 */
export function needsPerson(task: ProjectTaskNeed): boolean {
  return (
    task.status === "blocked" ||
    (task.status === "in_review" && task.waiting?.who === "person")
  );
}
