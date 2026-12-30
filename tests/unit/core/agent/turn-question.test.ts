import { describe, expect, it } from "vitest";
import {
  decideTurnQuestion,
  questionOf,
  type TurnQuestionInput,
} from "../../../../src/backend/core/agent/turnQuestion";

describe("questionOf", () => {
  const cases: Array<{ name: string; text: string; expected: string | undefined }> = [
    {
      name: "plain question at the end",
      text: "I can do either. Do you want me to continue?",
      expected: "Do you want me to continue?",
    },
    {
      name: "full-width question mark",
      text: "進めますか？",
      expected: "進めますか？",
    },
    {
      name: "question as the last list item",
      text: "I can do two things:\n\n- Keep the layout\n- Move the sidebar to the right?",
      expected: "Move the sidebar to the right?",
    },
    {
      name: "question as the last numbered item",
      text: "Choose one:\n\n1. Red\n2. Blue?",
      expected: "Blue?",
    },
    {
      name: "statement after a question",
      text: "Can I do it? Only if you confirm.",
      expected: undefined,
    },
    {
      name: "question inside a fenced code block",
      text: "Here is the code:\n```ts\nconst ok = done?\n```",
      expected: undefined,
    },
    {
      name: "question inside inline code",
      text: "Run `echo?`",
      expected: undefined,
    },
    {
      name: "question after inline code",
      text: "What is `foo`?",
      expected: "What is `foo`?",
    },
    {
      name: "question inside a quotation",
      text: "> Do you want to continue?",
      expected: undefined,
    },
    {
      name: "question mark inside a URL",
      text: "See https://example.com/help?q=1",
      expected: undefined,
    },
    {
      name: "URL ending with a question mark",
      text: "Is it https://example.com/ok?",
      expected: undefined,
    },
    {
      name: "question wrapped in bold",
      text: "**Continue?**",
      expected: "Continue?",
    },
    {
      name: "empty text",
      text: "   \n\n",
      expected: undefined,
    },
    {
      name: "question in an earlier paragraph, last paragraph is a statement",
      text: "Do you want to continue?\n\nI wait for you.",
      expected: undefined,
    },
    {
      name: "question inside an indented code block",
      text: "Example:\n\n    const ok = done?",
      expected: undefined,
    },
    {
      name: "question mark inside a bare domain URL",
      text: "See example.com/help?",
      expected: undefined,
    },
    {
      name: "soft-wrapped question in one paragraph",
      text: "Do you want\nme to continue?",
      expected: "Do you want me to continue?",
    },
    {
      name: "soft-wrapped question in the last list item",
      text: "Choose:\n\n- Red\n- Do you want\n  me to continue?",
      expected: "Do you want me to continue?",
    },
  ];

  for (const { name, text, expected } of cases) {
    it(name, () => {
      expect(questionOf(text)).toBe(expected);
    });
  }
});

describe("decideTurnQuestion", () => {
  const base: TurnQuestionInput = {
    text: "Done. Which option do you prefer?",
    finishReason: "stop",
    toolCalls: 0,
    aborted: false,
    cancelled: false,
    steps: 1,
    maxSteps: 8,
    offeredTools: ["ping", "ask_user"],
    providerOwnTools: false,
    askable: true,
    suppressed: false,
    questionCardOnQuestion: true,
  };

  it("forces the question card for a text question with no tool call", () => {
    expect(decideTurnQuestion(base)).toEqual({
      force: true,
      question: "Which option do you prefer?",
    });
  });

  const notWhen: Array<{ name: string; change: Partial<TurnQuestionInput> }> = [
    { name: "the turn was aborted", change: { aborted: true } },
    { name: "the turn was cancelled", change: { cancelled: true } },
    { name: "a card was cancelled or unanswered in this turn", change: { suppressed: true } },
    { name: "the question card switch is off", change: { questionCardOnQuestion: false } },
    { name: "the answer hit the output token limit", change: { finishReason: "max-tokens" } },
    { name: "the answer ended with an error", change: { finishReason: "error" } },
    { name: "the answer called a tool", change: { toolCalls: 1 } },
    { name: "the turn reached its step limit", change: { steps: 8, maxSteps: 8 } },
    { name: "the provider runs its own tools", change: { providerOwnTools: true } },
    { name: "nobody can answer", change: { askable: false } },
    { name: "ask_user is not offered", change: { offeredTools: ["ping"] } },
    { name: "the last paragraph asks nothing", change: { text: "All done." } },
  ];

  for (const { name, change } of notWhen) {
    it(`does not force when ${name}`, () => {
      expect(decideTurnQuestion({ ...base, ...change })).toEqual({ force: false });
    });
  }
});
