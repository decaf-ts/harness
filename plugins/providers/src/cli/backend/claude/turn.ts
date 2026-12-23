import type { CliChunk, CliRequest } from "../CliDriver";
import { claudeSdk } from "./control";
import {
  ClaudeProcess,
  claudeQuery,
  type ClaudeFailure,
  type ClaudeQuery,
  type ClaudeSdkLoader,
} from "./live";

export type { ClaudeSdkLoader } from "./live";

/** One run of the program. A failure is returned, so that the caller may send the message again. */
async function* attempt(
  request: CliRequest,
  query: ClaudeQuery,
  why: string
): AsyncGenerator<CliChunk, ClaudeFailure | undefined> {
  const run = new ClaudeProcess(request, query, why);
  let reason = "the turn failed";
  try {
    const failure = yield* run.answer(request, true);
    if (!failure) reason = "it answered";
    return failure;
  } finally {
    await run.close(reason);
  }
}

/**
 * @description Answer one message with a process of its own
 * @summary Drives the installed `claude` through the Agent SDK, never the program the SDK ships. A
 * conversation resumes its session and sends only the new message; a session that cannot be resumed
 * is replaced once, with the earlier conversation, when nothing was shown yet. Isolated, the program
 * takes nothing of Claude Code and every tool of it is decided by the `gate`; otherwise it loads the
 * configuration of the computer, whose rules decide first. A request without a conversation has no
 * tool and keeps no session. The process and what it started are gone when this settles.
 * @param {CliRequest} request - the message.
 * @param {ClaudeSdkLoader} [sdk] - gives the Agent SDK.
 * @return {AsyncGenerator<CliChunk>} the parts of the answer, the last one its tokens.
 * @throws {ProvidersError} (503) without the package of the Agent SDK, (502) when the program fails,
 * is stopped or passes its time limit.
 * @function claudeTurn
 * @category Providers
 */
export async function* claudeTurn(
  request: CliRequest,
  sdk: ClaudeSdkLoader = claudeSdk
): AsyncGenerator<CliChunk> {
  const query = await claudeQuery(sdk);
  const { resume, conversation } = request;
  const why = conversation ? "message of a conversation" : "request without a conversation";
  let failure = yield* attempt(request, query, why);
  if (failure && resume && !failure.shown && !failure.stopped) {
    failure = yield* attempt(
      { ...request, resume: undefined },
      query,
      "the session could not be resumed"
    );
  }
  if (failure) throw failure.error;
}
