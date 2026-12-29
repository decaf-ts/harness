import type { CliQuestion } from "../CliDriver";

/** What Codex is told when nobody in the session can answer its questions. */
export const NO_USER_TO_ASK =
  "No user is available to answer questions in this session. Proceed with your best judgment.";
/** What Codex is told when a question ended without an answer. */
export const QUESTION_NOT_ANSWERED =
  "The question was not answered. Proceed with your best judgment.";

/** One question of Codex with its id, and the same question as the gate asks people. */
export interface CodexQuestion {
  id: string;
  question: CliQuestion;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * @description The questions of an `item/tool/requestUserInput` request
 * @param {Record<string, unknown>} params - the params of the request.
 * @return {CodexQuestion[]} each question with the id Codex expects in the answer.
 * @function codexQuestions
 * @category Providers
 */
export function codexQuestions(params: Record<string, unknown>): CodexQuestion[] {
  const raw = Array.isArray(params["questions"]) ? params["questions"] : [];
  const listed: CodexQuestion[] = [];
  raw.forEach((entry, index) => {
    const bag = record(entry);
    const id = typeof bag["id"] === "string" && bag["id"] ? bag["id"] : `q${index + 1}`;
    const text = typeof bag["question"] === "string" ? bag["question"] : "";
    const header = typeof bag["header"] === "string" && bag["header"].trim() ? bag["header"] : undefined;
    const options = Array.isArray(bag["options"])
      ? bag["options"]
          .map((option) => {
            const value = record(option);
            const label = typeof value["label"] === "string" ? value["label"] : "";
            if (!label) return undefined;
            const description =
              typeof value["description"] === "string" && value["description"].trim()
                ? value["description"]
                : undefined;
            return { label, ...(description ? { description } : {}) };
          })
          .filter((option): option is { label: string; description?: string } => !!option)
      : undefined;
    listed.push({
      id: id.slice(0, 200),
      question: {
        question: text.slice(0, 2_000),
        ...(header ? { header: header.slice(0, 200) } : {}),
        ...(options?.length ? { options } : {}),
      },
    });
  });
  return listed;
}

/**
 * @description The answers of an `item/tool/requestUserInput` request, keyed by the id of each
 * question
 * @summary Each answer keeps the labels and the custom text the gate joined with `", "`; a
 * question without an answer goes back with the advice to continue with the best judgment.
 * @param {CodexQuestion[]} listed - the questions of the request.
 * @param {Record<string, string> | undefined} answers - the answers, keyed by question text.
 * @param {string} [advice] - text given for a question with no answer.
 * @return {Record<string, { answers: string[] }>} the answers map of the response.
 * @function codexAnswers
 * @category Providers
 */
export function codexAnswers(
  listed: readonly CodexQuestion[],
  answers: Record<string, string> | undefined,
  advice: string = NO_USER_TO_ASK
): Record<string, { answers: string[] }> {
  const keyed: Record<string, { answers: string[] }> = {};
  for (const { id, question } of listed) {
    const given = answers?.[question.question];
    keyed[id] = { answers: [typeof given === "string" && given.length > 0 ? given : advice] };
  }
  return keyed;
}

/**
 * @description The advice given for every question when nobody can answer
 * @param {CodexQuestion[]} listed - the questions of the request.
 * @return {Record<string, { answers: string[] }>} the answers map of the response.
 * @function codexAdviceAnswers
 * @category Providers
 */
export function codexAdviceAnswers(
  listed: readonly CodexQuestion[],
  advice: string = NO_USER_TO_ASK
): Record<string, { answers: string[] }> {
  return codexAnswers(listed, undefined, advice);
}
