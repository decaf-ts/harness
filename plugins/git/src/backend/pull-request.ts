/**
 * @module harness-git/backend/pull-request
 * @description Pure pull-request rules.
 * @summary Framework-free helpers of the pull-request routes: the remote
 * address parser, the order of the blocking codes, the proposed title and
 * description, the validation of a confirmation, the split of a suggested
 * text and the tables that map the words of a git or `gh` error onto a stable
 * code. No command runs here.
 */
import {
  GIT_PR_DESCRIPTION_MAX,
  GIT_PR_TITLE_MAX,
  GIT_PULL_REQUEST_BLOCKING_CODES,
  isGitHash,
  type GitPullRequestCode,
  type GitPullRequestRequest,
} from "../shared/contracts.js";
import { validateBranchName } from "../shared/branch-name.js";
import { GitValidationError } from "../shared/errors.js";

/** Host of the GitHub site and its SSH endpoint over port 443. */
const GITHUB_HOST = "github.com";
const GITHUB_SSH_HOST = "ssh.github.com";

/** Hosts are letters, digits, dots and hyphens; a `;` and the like are refused. */
const HOST_PATTERN = /^[A-Za-z0-9.-]+$/;

/** One `owner` or `name` segment of a repository path. */
const SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;

/** A remote name git can take as an argument without looking like an option; a slash is allowed. */
const REMOTE_NAME_PATTERN = /^[A-Za-z0-9._][A-Za-z0-9._/-]*$/;

/** One parsed remote address. */
export interface PullRequestRemote {
  /** API host of GitHub (`github.com` or an enterprise host). */
  host: string;
  /** `owner/name`. */
  repository: string;
}

/**
 * @description Parse one git remote address into the GitHub host and repository
 * @summary Accepts the short `git@host:owner/name` form, `ssh://` (with an
 * optional port) and `https://` (with an optional user and password), each
 * with or without a trailing `.git`. `ssh.github.com` on port 443 is the SSH
 * endpoint of `github.com`, so it reads as `github.com`. A local path, an
 * address with two path segments too many and a host with any character
 * outside letters, digits, dots and hyphens are refused.
 * @param {string} address - one push address as `git remote get-url` prints it.
 * @return {PullRequestRemote | null} host and `owner/name`, or null when refused.
 * @function parseRemoteAddress
 */
export function parseRemoteAddress(address: string): PullRequestRemote | null {
  const raw = typeof address === "string" ? address.trim() : "";
  if (raw === "") return null;
  let host: string | undefined;
  let path: string | undefined;
  let port: number | undefined;
  if (raw.includes("://")) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }
    if (url.protocol !== "ssh:" && url.protocol !== "https:") return null;
    if (url.search !== "" || url.hash !== "") return null;
    host = url.hostname;
    path = url.pathname;
    port = url.port === "" ? undefined : Number(url.port);
  } else {
    const match = /^(?:[A-Za-z0-9._-]+@)?([A-Za-z0-9.-]+):(.+)$/.exec(raw);
    if (!match) return null;
    host = match[1]!;
    path = match[2]!;
  }
  host = host.toLowerCase();
  if (
    !HOST_PATTERN.test(host) ||
    host.startsWith(".") ||
    host.endsWith(".") ||
    host.includes("..")
  ) {
    return null;
  }
  const clean = path.replace(/^\/+/, "").replace(/\/+$/, "");
  const withoutGit = clean.endsWith(".git") ? clean.slice(0, -4) : clean;
  const parts = withoutGit.split("/");
  if (parts.length !== 2) return null;
  const [owner, name] = parts as [string, string];
  if (!SEGMENT_PATTERN.test(owner) || !SEGMENT_PATTERN.test(name)) return null;
  if (owner === "." || owner === ".." || name === "." || name === "..") {
    return null;
  }
  if (host === GITHUB_SSH_HOST && port === 443) host = GITHUB_HOST;
  return { host, repository: `${owner}/${name}` };
}

/**
 * @description Tell whether a host is one `gh` knows as GitHub
 * @summary `github.com` and the enterprise hosts under `.ghe.com`; any other
 * host is asked through `gh auth status --hostname <host>` first.
 * @param {string} host - lower-case host name.
 * @return {boolean} true when `gh` is expected to know the host.
 * @function isGitHubHost
 */
export function isGitHubHost(host: string): boolean {
  return host === GITHUB_HOST || host.endsWith(".ghe.com");
}

/**
 * @description Pick the first blocking code that holds
 * @summary The table of the plan decides: the first row that holds wins, so
 * a detached branch without a remote answers `detached`.
 * @param {Partial<Record<GitPullRequestCode, boolean>>} signals - true for every condition that holds.
 * @return {GitPullRequestCode | undefined} the blocking code, or undefined when ready.
 * @function firstBlockingCode
 */
export function firstBlockingCode(
  signals: Partial<Record<GitPullRequestCode, boolean>>
): GitPullRequestCode | undefined {
  return GIT_PULL_REQUEST_BLOCKING_CODES.find((code) => signals[code] === true);
}

/**
 * @description Turn a branch name into words for a title
 * @summary Separators become spaces and the first letter is capitalized.
 * @param {string} branch - short branch name.
 * @return {string} the words, or an empty string for an empty name.
 * @function branchInWords
 */
export function branchInWords(branch: string): string {
  const words = branch
    .replace(/[-_/]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  if (words === "") return "";
  return words[0]!.toUpperCase() + words.slice(1);
}

/** One commit offered to the proposed texts. */
export interface PullRequestCommitText {
  hash: string;
  subject: string;
  body?: string;
}

/**
 * @description Propose the title and description of a pull request
 * @summary The first template of the repository, when present, is the
 * description. Otherwise one commit gives its subject and body, and more
 * commits give the branch name in words and the list of subjects.
 * @param {{ branch?: string; commits: readonly PullRequestCommitText[]; template?: string }} input - branch, commits and template.
 * @return {{ title: string; description: string }} the proposed texts.
 * @function suggestPullRequestTexts
 */
export function suggestPullRequestTexts(input: {
  branch?: string;
  commits: readonly PullRequestCommitText[];
  template?: string;
}): { title: string; description: string } {
  const commits = input.commits;
  const template = (input.template ?? "").trim();
  const title =
    commits.length === 1
      ? (commits[0]?.subject ?? "").trim()
      : branchInWords(input.branch ?? "");
  let description: string;
  if (template !== "") description = template;
  else if (commits.length === 1) description = (commits[0]?.body ?? "").trim();
  else if (commits.length > 1) {
    description = commits.map((commit) => `- ${commit.subject}`).join("\n");
  } else description = "";
  return {
    title: title.slice(0, GIT_PR_TITLE_MAX),
    description: description.slice(0, GIT_PR_DESCRIPTION_MAX),
  };
}

function fieldString(
  record: Record<string, unknown>,
  field: string
): string {
  const value = record[field];
  if (typeof value !== "string") {
    throw new GitValidationError(`${field} must be a string`);
  }
  return value;
}

/**
 * @description Validate one confirmation against the limits before any command
 * @summary Refuses a missing or mistyped field, a host outside letters,
 * digits, dots and hyphens, an empty title, a title with a line break or past
 * {@link GIT_PR_TITLE_MAX}, a description past {@link GIT_PR_DESCRIPTION_MAX},
 * a non-boolean draft, a remote or branch name that starts with `-` and
 * anything but a commit hash for `head` or `remoteHead` (`null` when the
 * branch is not on GitHub).
 * @param {unknown} body - the request body.
 * @return {GitPullRequestRequest} the validated request, as typed.
 * @throws {GitValidationError} (400) for the first refused field.
 * @function validatePullRequestRequest
 */
export function validatePullRequestRequest(
  body: unknown
): GitPullRequestRequest {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw new GitValidationError("The request body must be a JSON object");
  }
  const record = body as Record<string, unknown>;
  const host = fieldString(record, "host");
  if (
    !HOST_PATTERN.test(host) ||
    host.startsWith(".") ||
    host.endsWith(".") ||
    host.includes("..")
  ) {
    throw new GitValidationError(
      "host must be a host of letters, digits, dots and hyphens"
    );
  }
  const remote = fieldString(record, "remote");
  if (!REMOTE_NAME_PATTERN.test(remote)) {
    throw new GitValidationError("remote must be a configured remote name");
  }
  const repository = fieldString(record, "repository");
  const baseRepository = fieldString(record, "baseRepository");
  for (const [field, value] of [
    ["repository", repository],
    ["baseRepository", baseRepository],
  ] as const) {
    const parts = value.split("/");
    if (
      parts.length !== 2 ||
      !SEGMENT_PATTERN.test(parts[0]!) ||
      !SEGMENT_PATTERN.test(parts[1]!)
    ) {
      throw new GitValidationError(`${field} must be owner/name`);
    }
  }
  const branch = fieldString(record, "branch");
  const branchProblem = validateBranchName(branch);
  if (branchProblem !== null) {
    throw new GitValidationError(`branch is not a valid branch name (${branchProblem})`);
  }
  const base = fieldString(record, "base");
  const baseProblem = validateBranchName(base);
  if (baseProblem !== null) {
    throw new GitValidationError(`base is not a valid branch name (${baseProblem})`);
  }
  const head = fieldString(record, "head");
  if (!isGitHash(head)) {
    throw new GitValidationError("head must be a commit hash");
  }
  const remoteHeadRaw = record["remoteHead"];
  let remoteHead: string | null;
  if (remoteHeadRaw === null) remoteHead = null;
  else if (typeof remoteHeadRaw === "string" && isGitHash(remoteHeadRaw)) {
    remoteHead = remoteHeadRaw;
  } else {
    throw new GitValidationError("remoteHead must be a commit hash or null");
  }
  const title = fieldString(record, "title");
  if (title.trim() === "") throw new GitValidationError("title is required");
  if (/[\r\n]/.test(title)) {
    throw new GitValidationError("title must be one line");
  }
  if (title.length > GIT_PR_TITLE_MAX) {
    throw new GitValidationError(
      `title must be at most ${GIT_PR_TITLE_MAX} characters`
    );
  }
  const description = fieldString(record, "description");
  if (description.length > GIT_PR_DESCRIPTION_MAX) {
    throw new GitValidationError(
      `description must be at most ${GIT_PR_DESCRIPTION_MAX} characters`
    );
  }
  const draft = record["draft"];
  if (typeof draft !== "boolean") {
    throw new GitValidationError("draft must be a boolean");
  }
  return {
    host,
    remote,
    repository,
    baseRepository,
    branch,
    base,
    head,
    remoteHead,
    title,
    description,
    draft,
  };
}

/** One pattern that maps the words of an error onto a stable code. */
interface CodePattern<C extends GitPullRequestCode> {
  code: C;
  pattern: RegExp;
}

/** Words of a refused push, in the order they are tried. */
const PUSH_FAILURE_PATTERNS: readonly CodePattern<
  "behind" | "push-signed-out" | "push-refused"
>[] = [
  {
    code: "behind",
    pattern:
      /non-fast-forward|fetch first|Updates were rejected because/i,
  },
  {
    code: "push-signed-out",
    pattern:
      /Authentication failed|could not read (?:Username|Password)|terminal prompts disabled|Permission denied|Permission to .* denied|Invalid username or password|Support for password authentication|not authorized|HTTP Basic: Access denied/i,
  },
  { code: "push-refused", pattern: /.*/ },
];

/** Words of a refused creation, in the order they are tried. */
const CREATE_FAILURE_PATTERNS: readonly CodePattern<
  "not-allowed" | "draft-unsupported" | "create-failed"
>[] = [
  {
    code: "not-allowed",
    pattern:
      /HTTP 403|forbidden|Resource not accessible|not have permission|must have (?:admin|write|push)|not allowed/i,
  },
  {
    code: "draft-unsupported",
    pattern: /draft[^\n]*(?:not supported|not available|not allowed|disabled)|(?:not supported|not available)[^\n]*draft/i,
  },
  { code: "create-failed", pattern: /.*/ },
];

/**
 * @description Classify a failed push from the words git printed
 * @param {string} output - standard error and standard output of the push.
 * @return {"behind" | "push-signed-out" | "push-refused"} the stable code.
 * @function classifyPushFailure
 */
export function classifyPushFailure(
  output: string
): "behind" | "push-signed-out" | "push-refused" {
  for (const entry of PUSH_FAILURE_PATTERNS) {
    if (entry.pattern.test(output)) return entry.code;
  }
  return "push-refused";
}

/**
 * @description Classify a failed creation from the words of `gh`
 * @param {string} output - the answer or error text of the create call.
 * @return {"not-allowed" | "draft-unsupported" | "create-failed"} the stable code.
 * @function classifyCreateFailure
 */
export function classifyCreateFailure(
  output: string
): "not-allowed" | "draft-unsupported" | "create-failed" {
  for (const entry of CREATE_FAILURE_PATTERNS) {
    if (entry.pattern.test(output)) return entry.code;
  }
  return "create-failed";
}

/**
 * @description Tell whether a creation refusal says the pull request exists
 * @param {string} output - the answer or error text of the create call.
 * @return {boolean} true when GitHub says a pull request already exists.
 * @function saysAlreadyExists
 */
export function saysAlreadyExists(output: string): boolean {
  return /pull request already exists|already exists>/i.test(output);
}

/**
 * @description Tell whether an address of a pull request may be offered
 * @param {unknown} url - address GitHub answered.
 * @param {string} [host] - host the address must belong to; absent accepts any `https://` address.
 * @return {url is string} true only for an `https://` address, on `host` when given.
 * @function isPullRequestUrl
 */
export function isPullRequestUrl(url: unknown, host?: string): url is string {
  if (typeof url !== "string" || !/^https:\/\/[^\s]+$/.test(url)) return false;
  if (host === undefined) return true;
  try {
    return new URL(url).hostname.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

/**
 * @description Split the model answer into a title of one line and a description
 * @summary The first line is the title; the rest, after the empty lines that
 * follow, is the description. Fences and wrapping quotes are removed first.
 * @param {string} text - raw model text.
 * @return {{ title: string; description: string }} the split texts, title empty when nothing usable was answered.
 * @function splitPullRequestSuggestion
 */
export function splitPullRequestSuggestion(text: string): {
  title: string;
  description: string;
} {
  const cleaned = text
    .trim()
    .replace(/^```[a-z]*\n?|\n?```$/g, "")
    .trim();
  if (cleaned === "") return { title: "", description: "" };
  const lines = cleaned.split(/\r?\n/);
  const title = (lines[0] ?? "").replace(/^["'`]+|["'`]+$/g, "").trim();
  const description = lines
    .slice(1)
    .join("\n")
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim();
  return { title, description };
}

/**
 * @description Build the prompt that asks the model for a pull request text
 * @param {readonly string[]} subjects - commit subjects between base and branch.
 * @param {string} diff - unified diff between base and branch, already cut.
 * @param {string} description - present description to fill in.
 * @return {string} the prompt text.
 * @function buildPullRequestPrompt
 */
export function buildPullRequestPrompt(
  subjects: readonly string[],
  diff: string,
  description: string
): string {
  return [
    "Write a pull request title and description for the change below.",
    "Rules: the first line is the title, one line of at most 120 characters; then a blank line; then the description in Markdown.",
    "Reply with those texts ONLY, no quotes, no code fences, no commentary.",
    "",
    `Commits (${subjects.length}):`,
    ...subjects.slice(0, 50).map((subject) => `- ${subject}`),
    "",
    "Description to fill:",
    description.trim() === "" ? "(empty)" : description,
    "",
    "Diff:",
    diff === "" ? "(no textual diff: new or binary files only)" : diff,
  ].join("\n");
}
