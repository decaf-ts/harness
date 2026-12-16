export interface WorkflowEventLike {
  seq: number;
  type: string;
  payload?: Record<string, any>;
  ts?: number;
}

export interface SubmittedPlan {
  callId: string;
  title: string;
  markdown: string;
  seq: number;
}

export interface PlanSurfaceState {
  active: boolean;
  entered: boolean;
  pendingReview: boolean;
  plans: SubmittedPlan[];
}

export type GoalPhaseLike = "active" | "paused" | "blocked" | "complete";

export interface GoalBlockReasonLike {
  code: string;
  message: string;
}

export interface GoalSnapshotLike {
  id: string;
  revision: number;
  objective: string;
  phase: GoalPhaseLike;
  maxGoalRounds: number;
  blockedReason?: GoalBlockReasonLike;
}

export interface GoalSurfaceState {
  goal: GoalSnapshotLike | null;
  roundsStarted: number;
  createdAt?: number;
  updatedAt?: number;
}

export interface ScheduleTimingView {
  kind: string;
  time?: string;
  timeZone?: string;
  weekdays?: number[];
  expression?: string;
  everySeconds?: number;
  at?: number;
  startAt?: number;
}

export interface ScheduleEntry {
  id: string;
  title: string;
  prompt?: string;
  status: string;
  active: boolean;
  timing?: ScheduleTimingView;
  nextRunAt?: number;
  deliveredCount: number;
  lastDeliveredAt?: number;
  lastError?: string;
  revision?: number;
  updatedAt?: number;
}

export interface ScheduleDeliveryEntry {
  scheduleId: string;
  occurrenceAt: number;
  content?: string;
  seq: number;
}

export interface ScheduleSurfaceState {
  schedules: ScheduleEntry[];
  deliveries: ScheduleDeliveryEntry[];
}

export interface PermissionSurfaceState {
  preset: string | null;
  sandbox?: string;
  approval?: string;
  updatedAt?: number;
}

export interface JobEntry {
  id: string;
  kind?: string;
  label: string;
  status: string;
  progress?: string;
  detail?: string;
  startedAt?: number;
  finishedAt?: number;
  exitCode?: number;
}

export interface JobsSurfaceState {
  jobs: JobEntry[];
}

export interface TeamTaskEntry {
  id: string;
  teamId: string;
  revision: number;
  subject: string;
  description: string;
  status: string;
  ownerId?: string;
  ownerName?: string;
  blockedBy: string[];
  writeScopes: string[];
  ready: boolean;
  updatedAt?: number;
}

export interface TeamEntry {
  teamId: string;
  tasks: TeamTaskEntry[];
}

export interface TeamSurfaceState {
  teams: TeamEntry[];
}

export type InteractionKindLike = "question" | "approval";

export interface InteractionQuestionOptionLike {
  label: string;
  description?: string;
}

export interface InteractionQuestionLike {
  id?: string;
  question: string;
  header?: string;
  options?: InteractionQuestionOptionLike[];
  multiSelect?: boolean;
  secret?: boolean;
}

export interface InteractionSnapshotLike {
  id: string;
  sessionId: string;
  kind: InteractionKindLike;
  status: string;
  payload?: Record<string, any>;
  answer?: Record<string, any>;
  reason?: string;
  createdAt: number;
  updatedAt: number;
  expiresAt?: number;
}

export interface InteractionCard extends InteractionSnapshotLike {
  questions: InteractionQuestionLike[];
  expired: boolean;
  planReview: boolean;
}

export interface WorkflowState {
  plan: PlanSurfaceState;
  goal: GoalSurfaceState;
  schedule: ScheduleSurfaceState;
  permission: PermissionSurfaceState;
  jobs: JobsSurfaceState;
  team: TeamSurfaceState;
  interactions: InteractionCard[];
}

export interface WorkflowFoldOptions {
  now?: number;
  interactions?: readonly InteractionSnapshotLike[];
  jobs?: readonly JobEntry[];
}

export const PLAN_APPROVE_LABEL = "Approve";
export const PLAN_KEEP_PLANNING_LABEL = "Keep planning";

function record(value: unknown): Record<string, any> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, any>)
    : undefined;
}

function list(value: unknown): any[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function number(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function boolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function ordered(events: readonly WorkflowEventLike[]): WorkflowEventLike[] {
  return [...events].sort((left, right) => left.seq - right.seq);
}

function resolveCallArgs(
  call: Record<string, any>,
  payload: Record<string, any>
): Record<string, any> | undefined {
  const args = record(call["args"]);
  if (args !== undefined) return args;
  const raw = payload["arguments"];
  if (typeof raw !== "string") return undefined;
  try {
    return record(JSON.parse(raw));
  } catch {
    return undefined;
  }
}

function emptyInteraction(
  snapshot: InteractionSnapshotLike,
  now: number
): InteractionCard {
  const payload = record(snapshot.payload) ?? {};
  const questions: InteractionQuestionLike[] = list(payload["questions"])
    .map((entry) => record(entry))
    .filter((entry): entry is Record<string, any> => entry !== undefined)
    .map((entry) => ({
      ...(text(entry["id"]) === undefined ? {} : { id: String(entry["id"]) }),
      question: text(entry["question"]) ?? "",
      ...(text(entry["header"]) === undefined
        ? {}
        : { header: String(entry["header"]) }),
      ...(list(entry["options"]).length === 0
        ? {}
        : {
            options: list(entry["options"])
              .map((option) => record(option))
              .filter((option): option is Record<string, any> => option !== undefined)
              .map((option) => ({
                label: text(option["label"]) ?? "",
                ...(text(option["description"]) === undefined
                  ? {}
                  : { description: String(option["description"]) }),
              })),
          }),
      ...(boolean(entry["multiSelect"]) === undefined
        ? {}
        : { multiSelect: Boolean(entry["multiSelect"]) }),
      ...(boolean(entry["secret"]) === undefined
        ? {}
        : { secret: Boolean(entry["secret"]) }),
    }));
  const expiresAt = number(snapshot.expiresAt);
  const expired =
    snapshot.status === "pending" &&
    expiresAt !== undefined &&
    expiresAt > 0 &&
    now >= expiresAt;
  const planReview =
    snapshot.kind === "question" &&
    questions.some(
      (question) =>
        question.id === "plan-review" ||
        /plan\s*review/i.test(question.header ?? "") ||
        /approve this plan/i.test(question.question)
    );
  return {
    id: snapshot.id,
    sessionId: snapshot.sessionId,
    kind: snapshot.kind,
    status: snapshot.status,
    payload,
    ...(snapshot.answer === undefined ? {} : { answer: snapshot.answer }),
    ...(snapshot.reason === undefined ? {} : { reason: snapshot.reason }),
    createdAt: snapshot.createdAt,
    updatedAt: snapshot.updatedAt,
    ...(expiresAt === undefined ? {} : { expiresAt }),
    questions,
    expired,
    planReview,
  };
}

export function isInteractionActionable(card: InteractionCard): boolean {
  return card.status === "pending" && !card.expired;
}

export function interactionAnswerBody(
  card: InteractionCard,
  answers: ReadonlyArray<{ id?: string; selected: string[]; custom?: string }>
): Record<string, any> {
  if (card.kind === "approval") {
    const approved = answers.some((entry) =>
      entry.selected.includes(PLAN_APPROVE_LABEL)
    );
    const reason = answers.find((entry) => text(entry.custom) !== undefined)?.custom;
    return { approved, ...(reason ? { reason } : {}) };
  }
  return { answers: answers.map((entry) => ({ ...entry })) };
}

export function planReviewAnswer(
  card: InteractionCard,
  approve: boolean,
  feedback?: string
): Array<{ id?: string; selected: string[]; custom?: string }> {
  const question = card.questions[0];
  return [
    {
      ...(question?.id === undefined ? {} : { id: question.id }),
      selected: [approve ? PLAN_APPROVE_LABEL : PLAN_KEEP_PLANNING_LABEL],
      ...(feedback && feedback.trim().length > 0 ? { custom: feedback } : {}),
    },
  ];
}

export function foldWorkflowState(
  events: readonly WorkflowEventLike[],
  options: WorkflowFoldOptions = {}
): WorkflowState {
  const now = options.now ?? Date.now();
  const plan: PlanSurfaceState = {
    active: false,
    entered: false,
    pendingReview: false,
    plans: [],
  };
  const goal: GoalSurfaceState = { goal: null, roundsStarted: 0 };
  const schedules = new Map<string, ScheduleEntry>();
  const deliveries: ScheduleDeliveryEntry[] = [];
  const permission: PermissionSurfaceState = { preset: null };
  const jobs = new Map<string, JobEntry>();
  const teams = new Map<string, Map<string, TeamTaskEntry>>();
  const cards = new Map<string, InteractionCard>();
  const calls = new Map<string, Record<string, any>>();

  for (const event of ordered(events)) {
    const payload = record(event.payload) ?? {};
    if (event.type === "plan/mode") {
      const active = boolean(payload["active"]);
      if (active !== undefined) {
        plan.active = active;
        plan.entered = plan.entered || active;
      }
      continue;
    }
    if (event.type === "tool/call") {
      const call = record(payload["call"]);
      if (!call) continue;
      const callId = text(call["id"]);
      const callArgs = resolveCallArgs(call, payload);
      if (callId !== undefined) calls.set(callId, callArgs ?? {});
      if (call["name"] === "exit_plan_mode") {
        const markdown = callArgs ? text(callArgs["plan"]) : undefined;
        if (callId !== undefined && markdown !== undefined) {
          const heading = /^#\s+(\S[^\r\n]*)/.exec(markdown.trim());
          plan.plans.push({
            callId,
            title: heading ? heading[1].trim() : "Plan",
            markdown,
            seq: event.seq,
          });
        }
      }
      continue;
    }
    if (event.type === "tool/result") {
      const result = record(payload["result"]);
      const meta = result ? record(result["meta"]) : undefined;
      if (!result || !meta) continue;
      const callId = text(record(payload["call"])?.["id"]) ?? text(result["callId"]);
      const args = callId === undefined ? undefined : calls.get(callId);
      applyScheduleResult(schedules, meta);
      applyJobResult(jobs, meta, args);
      applyTeamResult(teams, meta, result, args);
      continue;
    }
    if (event.type === "user/message") {
      const source = record(payload["source"]);
      if (source?.["kind"] === "schedule") {
        const scheduleId = text(source["scheduleId"]);
        const occurrenceAt = number(source["occurrenceAt"]);
        if (scheduleId !== undefined && occurrenceAt !== undefined) {
          deliveries.push({
            scheduleId,
            occurrenceAt,
            ...(text(payload["content"]) === undefined
              ? {}
              : { content: String(payload["content"]) }),
            seq: event.seq,
          });
        }
      }
      continue;
    }
    if (event.type === "goal/change") {
      const operation = text(payload["operation"]);
      if (operation === "clear") {
        goal.goal = null;
        goal.roundsStarted = 0;
        delete goal.createdAt;
        delete goal.updatedAt;
      } else {
        const snapshot = record(payload["goal"]);
        const decoded = snapshot ? goalSnapshot(snapshot) : undefined;
        if (decoded !== undefined) {
          goal.goal = decoded;
          goal.roundsStarted = number(payload["roundsStarted"]) ?? 0;
          const createdAt = number(payload["createdAt"]);
          const updatedAt = number(payload["updatedAt"]);
          if (createdAt === undefined) delete goal.createdAt;
          else goal.createdAt = createdAt;
          if (updatedAt === undefined) delete goal.updatedAt;
          else goal.updatedAt = updatedAt;
        }
      }
      continue;
    }
    if (event.type === "permission/preset") {
      const preset = text(payload["preset"]);
      if (preset !== undefined) {
        permission.preset = preset;
        const sandbox = text(payload["sandbox"]);
        const approval = text(payload["approval"]);
        if (sandbox === undefined) delete permission.sandbox;
        else permission.sandbox = sandbox;
        if (approval === undefined) delete permission.approval;
        else permission.approval = approval;
        permission.updatedAt = event.ts ?? now;
      }
      continue;
    }
    if (event.type.startsWith("interaction/")) {
      const snapshot = record(payload["interaction"]);
      if (snapshot) {
        const card = emptyInteraction(snapshot as unknown as InteractionSnapshotLike, now);
        const existing = cards.get(card.id);
        if (existing === undefined || card.updatedAt >= existing.updatedAt) {
          cards.set(card.id, card);
        }
      }
    }
  }

  for (const snapshot of options.interactions ?? []) {
    const card = emptyInteraction(snapshot, now);
    const existing = cards.get(card.id);
    if (
      existing === undefined ||
      card.updatedAt >= existing.updatedAt ||
      (card.status !== "pending" && existing.status === "pending")
    ) {
      cards.set(card.id, card);
    }
  }

  for (const job of options.jobs ?? []) {
    const existing = jobs.get(job.id);
    jobs.set(job.id, mergeJob(existing, job));
  }

  const interactionCards = [...cards.values()].sort(
    (left, right) => left.createdAt - right.createdAt
  );
  plan.pendingReview = interactionCards.some(
    (card) => card.planReview && isInteractionActionable(card)
  );

  return {
    plan,
    goal,
    schedule: {
      schedules: [...schedules.values()].sort(scheduleSort),
      deliveries: deliveries.sort((left, right) => right.seq - left.seq),
    },
    permission,
    jobs: {
      jobs: [...jobs.values()].sort(jobSort),
    },
    team: {
      teams: [...teams.entries()]
        .map(([teamId, taskMap]) => ({
          teamId,
          tasks: [...taskMap.values()].sort((left, right) =>
            left.id.localeCompare(right.id, undefined, { numeric: true })
          ),
        }))
        .sort((left, right) => left.teamId.localeCompare(right.teamId)),
    },
    interactions: interactionCards,
  };
}

function goalSnapshot(value: Record<string, any>): GoalSnapshotLike | undefined {
  const id = text(value["id"]);
  const objective = text(value["objective"]);
  const phase = text(value["phase"]);
  const revision = number(value["revision"]);
  const maxGoalRounds = number(value["maxGoalRounds"]);
  if (
    id === undefined ||
    objective === undefined ||
    revision === undefined ||
    maxGoalRounds === undefined ||
    (phase !== "active" && phase !== "paused" && phase !== "blocked" && phase !== "complete")
  ) {
    return undefined;
  }
  const blockedReason = record(value["blockedReason"]);
  const code = blockedReason ? text(blockedReason["code"]) : undefined;
  const message = blockedReason ? text(blockedReason["message"]) : undefined;
  return {
    id,
    revision,
    objective,
    phase,
    maxGoalRounds,
    ...(code !== undefined && message !== undefined
      ? { blockedReason: { code, message } }
      : {}),
  };
}

function applyScheduleResult(
  schedules: Map<string, ScheduleEntry>,
  meta: Record<string, any>
): void {
  if (meta["deleted"] === true) {
    const id = text(meta["id"]);
    if (id !== undefined) schedules.delete(id);
    return;
  }
  const single = record(meta["schedule"]);
  if (single) mergeSchedule(schedules, single);
  for (const entry of list(meta["schedules"])) {
    const schedule = record(entry);
    if (schedule) mergeSchedule(schedules, schedule);
  }
}

function mergeSchedule(
  schedules: Map<string, ScheduleEntry>,
  value: Record<string, any>
): void {
  const id = text(value["id"]);
  if (id === undefined) return;
  const timing = record(value["timing"]);
  const entry: ScheduleEntry = {
    id,
    title: text(value["title"]) ?? id,
    ...(text(value["prompt"]) === undefined ? {} : { prompt: String(value["prompt"]) }),
    status: text(value["status"]) ?? "active",
    active: value["active"] === true,
    ...(timing === undefined ? {} : { timing: timing as unknown as ScheduleTimingView }),
    ...(number(value["nextRunAt"]) === undefined
      ? {}
      : { nextRunAt: Number(value["nextRunAt"]) }),
    deliveredCount: number(value["deliveredCount"]) ?? 0,
    ...(number(value["lastDeliveredAt"]) === undefined
      ? {}
      : { lastDeliveredAt: Number(value["lastDeliveredAt"]) }),
    ...(text(value["lastError"]) === undefined
      ? {}
      : { lastError: String(value["lastError"]) }),
    ...(number(value["revision"]) === undefined
      ? {}
      : { revision: Number(value["revision"]) }),
    ...(number(value["updatedAt"]) === undefined
      ? {}
      : { updatedAt: Number(value["updatedAt"]) }),
  };
  const existing = schedules.get(id);
  if (
    existing === undefined ||
    (entry.revision ?? 0) >= (existing.revision ?? 0)
  ) {
    schedules.set(id, entry);
  }
}

function applyJobResult(
  jobs: Map<string, JobEntry>,
  meta: Record<string, any>,
  args: Record<string, any> | undefined
): void {
  const id = text(meta["jobId"]);
  if (id === undefined) return;
  const status = text(meta["status"]);
  const label = text(meta["label"]) ?? text(args?.["label"]);
  const job: JobEntry = {
    id,
    ...(text(meta["kind"]) === undefined ? {} : { kind: String(meta["kind"]) }),
    label: label ?? id,
    status: status ?? "running",
  };
  const existing = jobs.get(id);
  if (existing !== undefined) jobs.set(id, mergeJob(existing, job));
  else jobs.set(id, job);
}

function mergeJob(existing: JobEntry | undefined, incoming: JobEntry): JobEntry {
  if (existing === undefined) return { ...incoming };
  return {
    ...existing,
    ...incoming,
    label: incoming.label || existing.label,
    status: incoming.status || existing.status,
  };
}

function applyTeamResult(
  teams: Map<string, Map<string, TeamTaskEntry>>,
  meta: Record<string, any>,
  result: Record<string, any>,
  args: Record<string, any> | undefined
): void {
  const teamIdMeta = text(meta["teamId"]);
  const content = text(result["content"]);
  if (teamIdMeta !== undefined && content !== undefined) {
    const parsed = (() => {
      try {
        return record(JSON.parse(content));
      } catch {
        return undefined;
      }
    })();
    for (const entry of list(parsed?.["tasks"])) {
      const task = record(entry);
      if (task) mergeTeamTask(teams, teamIdMeta, task);
    }
  }
  const taskId = text(meta["taskId"]);
  const teamId = teamIdMeta ?? text(args?.["teamId"]);
  if (taskId === undefined || teamId === undefined) return;
  const existing = teams.get(teamId)?.get(taskId);
  const merged: Record<string, any> = {
    ...(existing === undefined
      ? {
          revision: number(meta["revision"]) ?? 1,
          subject: text(args?.["subject"]) ?? taskId,
          description: text(args?.["description"]) ?? "",
          blockedBy: list(args?.["blockedBy"]).map((item) => String(item)),
          writeScopes: list(args?.["writeScopes"]).map((item) => String(item)),
          status: text(meta["status"]) ?? "pending",
        }
      : existing),
    id: taskId,
    teamId,
    ...(number(meta["revision"]) === undefined
      ? {}
      : { revision: Number(meta["revision"]) }),
    ...(text(meta["status"]) === undefined ? {} : { status: String(meta["status"]) }),
    ...(boolean(meta["ready"]) === undefined
      ? {}
      : { ready: Boolean(meta["ready"]) }),
    ...(text(args?.["subject"]) === undefined
      ? {}
      : { subject: String(args?.["subject"]) }),
    ...(text(args?.["description"]) === undefined
      ? {}
      : { description: String(args?.["description"]) }),
    ...(Array.isArray(args?.["blockedBy"])
      ? { blockedBy: list(args?.["blockedBy"]).map((item) => String(item)) }
      : {}),
    ...(Array.isArray(args?.["writeScopes"])
      ? { writeScopes: list(args?.["writeScopes"]).map((item) => String(item)) }
      : {}),
    ...(text(args?.["ownerId"]) === undefined
      ? {}
      : { ownerId: String(args?.["ownerId"]) }),
    ...(text(args?.["ownerName"]) === undefined
      ? {}
      : { ownerName: String(args?.["ownerName"]) }),
  };
  mergeTeamTask(teams, teamId, merged);
}

function mergeTeamTask(
  teams: Map<string, Map<string, TeamTaskEntry>>,
  teamId: string,
  value: Record<string, any>
): void {
  const id = text(value["id"]);
  if (id === undefined) return;
  let tasks = teams.get(teamId);
  if (tasks === undefined) {
    tasks = new Map<string, TeamTaskEntry>();
    teams.set(teamId, tasks);
  }
  const existing = tasks.get(id);
  const revision = number(value["revision"]) ?? existing?.revision ?? 0;
  if (existing !== undefined && revision < existing.revision) return;
  const status = text(value["status"]) ?? existing?.status ?? "pending";
  const blockedBy = list(value["blockedBy"]).length > 0
    ? list(value["blockedBy"]).map((item) => String(item))
    : (existing?.blockedBy ?? []);
  const task: TeamTaskEntry = {
    id,
    teamId,
    revision,
    subject: text(value["subject"]) ?? existing?.subject ?? id,
    description: text(value["description"]) ?? existing?.description ?? "",
    status,
    ...(text(value["ownerId"]) === undefined
      ? existing?.ownerId === undefined
        ? {}
        : { ownerId: existing.ownerId }
      : { ownerId: String(value["ownerId"]) }),
    ...(text(value["ownerName"]) === undefined
      ? existing?.ownerName === undefined
        ? {}
        : { ownerName: existing.ownerName }
      : { ownerName: String(value["ownerName"]) }),
    blockedBy,
    writeScopes:
      list(value["writeScopes"]).length > 0
        ? list(value["writeScopes"]).map((item) => String(item))
        : (existing?.writeScopes ?? []),
    ready: value["ready"] === true,
    ...(number(value["updatedAt"]) === undefined
      ? existing?.updatedAt === undefined
        ? {}
        : { updatedAt: existing.updatedAt }
      : { updatedAt: Number(value["updatedAt"]) }),
  };
  tasks.set(id, task);
  for (const candidate of tasks.values()) {
    candidate.ready =
      candidate.status === "pending" &&
      candidate.blockedBy.every(
        (blockerId) => tasks.get(blockerId)?.status === "completed"
      );
  }
}

function scheduleSort(left: ScheduleEntry, right: ScheduleEntry): number {
  const leftNext = left.nextRunAt ?? Number.MAX_SAFE_INTEGER;
  const rightNext = right.nextRunAt ?? Number.MAX_SAFE_INTEGER;
  if (leftNext !== rightNext) return leftNext - rightNext;
  return left.title.localeCompare(right.title);
}

function jobSort(left: JobEntry, right: JobEntry): number {
  const rank = (job: JobEntry): number =>
    job.status === "running" || job.status === "stopping" ? 0 : 1;
  if (rank(left) !== rank(right)) return rank(left) - rank(right);
  return (right.startedAt ?? 0) - (left.startedAt ?? 0);
}

export function formatScheduleTiming(timing: ScheduleTimingView | undefined): string {
  if (!timing) return "Unschedule";
  switch (timing.kind) {
    case "at":
      return timing.at === undefined
        ? "Once"
        : `Once at ${formatInstant(timing.at)}`;
    case "every":
      return timing.everySeconds === undefined
        ? "Repeating"
        : `Every ${formatInterval(timing.everySeconds)}`;
    case "daily":
      return `Daily at ${timing.time ?? "—"}${
        timing.timeZone ? ` (${timing.timeZone})` : ""
      }`;
    case "weekly": {
      const days = (timing.weekdays ?? []).map(weekdayName).join(", ");
      return `Weekly ${days || "—"} at ${timing.time ?? "—"}${
        timing.timeZone ? ` (${timing.timeZone})` : ""
      }`;
    }
    case "cron":
      return `Cron ${timing.expression ?? "—"}${
        timing.timeZone ? ` (${timing.timeZone})` : ""
      }`;
    default:
      return timing.kind;
  }
}

export function formatInstant(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");
}

export function formatInterval(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";
  if (seconds % 3600 === 0) {
    const hours = seconds / 3600;
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  if (seconds % 60 === 0) {
    const minutes = seconds / 60;
    return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  return `${seconds} second${seconds === 1 ? "" : "s"}`;
}

function weekdayName(day: number): string {
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][day - 1] ?? String(day);
}

export function goalPhaseKey(phase: GoalPhaseLike): string {
  return `harness.workflow.goal.phase.${phase}`;
}

export function goalPhaseFallback(phase: GoalPhaseLike): string {
  switch (phase) {
    case "active":
      return "Active";
    case "paused":
      return "Paused";
    case "blocked":
      return "Blocked";
    case "complete":
      return "Complete";
    default:
      return String(phase);
  }
}

export function jobStatusFallback(status: string): string {
  if (status.length === 0) return "Unknown";
  return status.charAt(0).toUpperCase() + status.slice(1);
}
