/**
 * @module harness-git/backend/pull-request-state
 * @description Pure reading of one pull request of the site.
 * @summary Holds the GraphQL query that reads one pull request by number and
 * `readPullRequestState`, which turns the JSON answer of `gh api graphql`
 * into one `PullRequestState`. No command runs here and no text of the site
 * is trusted: every field is checked before it is kept.
 */
import type {
  PullRequestCheck,
  PullRequestComment,
  PullRequestReview,
  PullRequestState,
} from "../shared/contracts.js";
import { isPullRequestUrl } from "./pull-request.js";

/** Longest summary kept from a check. */
const SUMMARY_MAX = 1000;

/** Query of one pull request by number, with its checks, comments, reviews and threads. */
export const PULL_REQUEST_STATE_QUERY = `query PullRequest($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      number url state mergeable reviewDecision headRefOid baseRefName
      author { login } mergeCommit { oid }
      reviews(last: 100) { nodes { id state body url authorAssociation author { __typename login } } }
      comments(last: 100) { nodes { id body url isMinimized authorAssociation author { __typename login } } }
      reviewThreads(last: 100) { nodes { id isResolved path line originalLine
        comments(last: 50) { nodes { id body url isMinimized authorAssociation replyTo { id } author { __typename login } } } } }
      commits(last: 1) { nodes { commit { statusCheckRollup { contexts(first: 100, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { __typename
          ... on CheckRun { databaseId name status conclusion startedAt detailsUrl title summary checkSuite { app { slug } } workflowRun { workflow { name } } }
          ... on StatusContext { context state targetUrl description createdAt } } } } } } }
    }
  }
}`;

/** A JSON object, or undefined for any other value. */
function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** An array, or an empty one for any other value. */
function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** A non-empty string, trimmed, or undefined. */
function text(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

/** A finite number, or undefined. */
function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Host of an `https` address, in lower case, or undefined. */
function httpsHost(url: string | undefined): string | undefined {
  if (url === undefined || !/^https:\/\//i.test(url)) return undefined;
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

/** Login of an author, `ghost` when it is gone, and whether it is an application. */
function authorOf(value: unknown): { login: string; app: boolean } {
  const author = record(value);
  return {
    login: text(author?.["login"]) ?? "ghost",
    app: typeof author?.["__typename"] === "string" && author["__typename"] === "Bot",
  };
}

/** Owner, member, collaborator or application. */
function trustedOf(association: unknown, app: boolean): boolean {
  if (app) return true;
  return (
    association === "OWNER" ||
    association === "MEMBER" ||
    association === "COLLABORATOR"
  );
}

/** One check read from a context node, with the key of its workflow and name and its time. */
interface CheckEntry {
  key: string;
  check: PullRequestCheck;
  time?: number;
}

/** Time of an ISO date, or undefined. */
function timeOf(value: unknown): number | undefined {
  if (typeof value !== "string" || value.trim() === "") return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Result and conclusion word of a check run. */
function checkRunResult(
  status: string,
  conclusion: string
): { result: PullRequestCheck["result"]; conclusion: string } {
  if (status !== "COMPLETED") {
    return {
      result: "pending",
      conclusion: status === "" ? "pending" : status.toLowerCase(),
    };
  }
  const word = conclusion === "" ? "PENDING" : conclusion;
  if (word === "SUCCESS" || word === "NEUTRAL" || word === "SKIPPED") {
    return { result: "pass", conclusion: word.toLowerCase() };
  }
  if (
    word === "FAILURE" ||
    word === "TIMED_OUT" ||
    word === "CANCELLED" ||
    word === "STARTUP_FAILURE"
  ) {
    return { result: "fail", conclusion: word.toLowerCase() };
  }
  return { result: "pending", conclusion: word.toLowerCase() };
}

/** Result of a status context. */
function statusContextResult(state: string): PullRequestCheck["result"] {
  if (state === "SUCCESS") return "pass";
  if (state === "FAILURE" || state === "ERROR") return "fail";
  return "pending";
}

/** Reads one context node of `statusCheckRollup`. */
function readContext(value: unknown): CheckEntry | undefined {
  const node = record(value);
  if (node === undefined) return undefined;
  if (node["__typename"] === "StatusContext") {
    const name = text(node["context"]);
    if (name === undefined) return undefined;
    const state = typeof node["state"] === "string" ? node["state"] : "";
    const target = node["targetUrl"];
    const check: PullRequestCheck = {
      name,
      result: statusContextResult(state),
      conclusion: state === "" ? "pending" : state.toLowerCase(),
    };
    if (isPullRequestUrl(target)) check.url = target;
    const summary = text(node["description"]);
    if (summary !== undefined) check.summary = summary.slice(0, SUMMARY_MAX);
    const time = timeOf(node["createdAt"]);
    return {
      key: `${name}`,
      check,
      ...(time !== undefined ? { time } : {}),
    };
  }
  const name = text(node["name"]);
  if (name === undefined) return undefined;
  const workflow = text(
    record(record(record(node["workflowRun"])?.["workflow"]))?.["name"]
  );
  const status = typeof node["status"] === "string" ? node["status"] : "";
  const conclusion = typeof node["conclusion"] === "string" ? node["conclusion"] : "";
  const verdict = checkRunResult(status, conclusion);
  const check: PullRequestCheck = {
    name,
    result: verdict.result,
    conclusion: verdict.conclusion,
  };
  if (workflow !== undefined) check.workflow = workflow;
  const url = node["detailsUrl"];
  if (isPullRequestUrl(url)) check.url = url;
  const summary = text(node["summary"]) ?? text(node["title"]);
  if (summary !== undefined) check.summary = summary.slice(0, SUMMARY_MAX);
  const slug = record(record(record(node["checkSuite"])?.["app"]))?.["slug"];
  const databaseId = node["databaseId"];
  if (
    slug === "github-actions" &&
    typeof databaseId === "number" &&
    Number.isFinite(databaseId)
  ) {
    check.job = String(databaseId);
  }
  const time = timeOf(node["startedAt"]);
  const key = workflow === undefined ? name : `${workflow}\u0000${name}`;
  return { key, check, ...(time !== undefined ? { time } : {}) };
}

/** Whether a later check replaces the one kept: a date beats no date, equal dates keep the later. */
function checkReplaces(incoming: CheckEntry, kept: CheckEntry): boolean {
  if (incoming.time !== undefined && kept.time === undefined) return true;
  if (incoming.time === undefined && kept.time !== undefined) return false;
  if (incoming.time !== undefined && kept.time !== undefined) {
    return incoming.time >= kept.time;
  }
  return true;
}

/**
 * @description Read one pull request from the answer of the GraphQL query
 * @summary Keeps open, merged or closed, head, base, conflict and review
 * decision, one check for each pair of workflow and name (the one that
 * started last; a status context by its creation date), its reviews and its
 * comments. Comments of a solved thread and hidden ones are left out; a
 * solved thread is not read. An author that is gone is `ghost`. An address
 * that is not `https` on the host of the pull request is left out of a
 * comment or a review; the address of a check may be any `https` address.
 * @param {unknown} answer - the JSON answer of `gh api graphql` (`{ data }`).
 * @return {{ state?: PullRequestState; next?: string }} the reading, and the cursor of the next page of checks when there is one.
 * @function readPullRequestState
 */
export function readPullRequestState(answer: unknown): {
  state?: PullRequestState;
  next?: string;
} {
  const data = record(record(answer)?.["data"]);
  const repository = record(data?.["repository"]);
  const node = record(repository?.["pullRequest"]);
  if (node === undefined) return {};

  const url = typeof node["url"] === "string" ? node["url"] : "";
  const host = httpsHost(url);
  const number = numberValue(node["number"]) ?? 0;
  const stateWord =
    typeof node["state"] === "string" ? node["state"].toLowerCase() : "";
  const state: PullRequestState["state"] =
    stateWord === "merged" || stateWord === "closed" ? stateWord : "open";
  const mergeable = node["mergeable"];
  const conflict: PullRequestState["conflict"] =
    mergeable === "CONFLICTING" ? "yes" : mergeable === "MERGEABLE" ? "no" : "unknown";
  const reviewDecision = node["reviewDecision"];
  const decision: PullRequestState["decision"] | undefined =
    reviewDecision === "APPROVED"
      ? "approved"
      : reviewDecision === "CHANGES_REQUESTED"
        ? "changes"
        : undefined;
  const mergedCommit = text(record(node["mergeCommit"])?.["oid"]);
  const author = authorOf(node["author"]);

  const commits = record(node["commits"]);
  const commit = record(record(list(commits?.["nodes"])[0])?.["commit"]);
  const rollup = record(commit?.["statusCheckRollup"]);
  const contexts = record(rollup?.["contexts"]);
  const winners = new Map<string, CheckEntry>();
  for (const raw of list(contexts?.["nodes"])) {
    const entry = readContext(raw);
    if (entry === undefined) continue;
    const kept = winners.get(entry.key);
    if (kept === undefined || checkReplaces(entry, kept)) {
      winners.set(entry.key, entry);
    }
  }
  const checks = [...winners.values()].map((entry) => entry.check);
  const pageInfo = record(contexts?.["pageInfo"]);
  const next =
    pageInfo?.["hasNextPage"] === true ? text(pageInfo?.["endCursor"]) : undefined;

  const comments: PullRequestComment[] = [];
  const threads = record(node["reviewThreads"]);
  for (const rawThread of list(threads?.["nodes"])) {
    const thread = record(rawThread);
    if (thread === undefined) continue;
    if (thread["isResolved"] === true) continue;
    const threadId = text(thread["id"]);
    const file = text(thread["path"]);
    const line = numberValue(thread["line"]) ?? numberValue(thread["originalLine"]);
    const threadComments = record(thread["comments"]);
    for (const rawComment of list(threadComments?.["nodes"])) {
      const comment = record(rawComment);
      if (comment === undefined) continue;
      if (comment["isMinimized"] === true) continue;
      const commentUrl = comment["url"];
      if (!isPullRequestUrl(commentUrl, host)) continue;
      const who = authorOf(comment["author"]);
      const entry: PullRequestComment = {
        id: typeof comment["id"] === "string" ? comment["id"] : "",
        kind: "line",
        author: who.login,
        trusted: trustedOf(comment["authorAssociation"], who.app),
        app: who.app,
        byAuthor: author.login.toLowerCase() === who.login.toLowerCase(),
        opens: comment["replyTo"] === null || comment["replyTo"] === undefined,
        text: typeof comment["body"] === "string" ? comment["body"] : "",
        url: commentUrl,
      };
      if (threadId !== undefined) entry.thread = threadId;
      if (file !== undefined) entry.file = file;
      if (line !== undefined) entry.line = line;
      comments.push(entry);
    }
  }
  const general = record(node["comments"]);
  for (const rawComment of list(general?.["nodes"])) {
    const comment = record(rawComment);
    if (comment === undefined) continue;
    if (comment["isMinimized"] === true) continue;
    const commentUrl = comment["url"];
    if (!isPullRequestUrl(commentUrl, host)) continue;
    const who = authorOf(comment["author"]);
    comments.push({
      id: typeof comment["id"] === "string" ? comment["id"] : "",
      kind: "general",
      author: who.login,
      trusted: trustedOf(comment["authorAssociation"], who.app),
      app: who.app,
      byAuthor: author.login.toLowerCase() === who.login.toLowerCase(),
      opens: false,
      text: typeof comment["body"] === "string" ? comment["body"] : "",
      url: commentUrl,
    });
  }

  const reviews: PullRequestReview[] = [];
  const reviewNodes = record(node["reviews"]);
  for (const rawReview of list(reviewNodes?.["nodes"])) {
    const review = record(rawReview);
    if (review === undefined) continue;
    const reviewState = review["state"];
    if (reviewState !== "CHANGES_REQUESTED" && reviewState !== "COMMENTED") {
      continue;
    }
    const body = typeof review["body"] === "string" ? review["body"] : "";
    if (body.trim() === "") continue;
    const reviewUrl = review["url"];
    if (!isPullRequestUrl(reviewUrl, host)) continue;
    const who = authorOf(review["author"]);
    reviews.push({
      id: typeof review["id"] === "string" ? review["id"] : "",
      author: who.login,
      trusted: trustedOf(review["authorAssociation"], who.app),
      state: reviewState === "CHANGES_REQUESTED" ? "changes" : "comment",
      text: body,
      url: reviewUrl,
    });
  }

  const result: PullRequestState = {
    number,
    url,
    state,
    head: typeof node["headRefOid"] === "string" ? node["headRefOid"] : "",
    base: typeof node["baseRefName"] === "string" ? node["baseRefName"] : "",
    conflict,
    checks,
    reviews,
    comments,
  };
  if (mergedCommit !== undefined) result.mergedCommit = mergedCommit;
  if (decision !== undefined) result.decision = decision;
  return { state: result, ...(next !== undefined ? { next } : {}) };
}
