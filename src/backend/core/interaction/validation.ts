import { InteractionValidationError } from "./errors";
import type {
  InteractionAnswer,
  InteractionQuestion,
  InteractionQuestionOption,
} from "./types";

function isRecord(value: unknown): value is Record<string, any> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function normalizeOptions(
  raw: unknown,
  index: number
): InteractionQuestionOption[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new InteractionValidationError(
      `question ${index} options must be a non-empty array`
    );
  }
  return raw.map((option, optionIndex) => {
    if (!isRecord(option)) {
      throw new InteractionValidationError(
        `question ${index} option ${optionIndex} must be an object`
      );
    }
    const label = option.label;
    if (typeof label !== "string" || label.trim().length === 0) {
      throw new InteractionValidationError(
        `question ${index} option ${optionIndex} requires a non-empty label`
      );
    }
    if (
      option.description !== undefined &&
      typeof option.description !== "string"
    ) {
      throw new InteractionValidationError(
        `question ${index} option ${optionIndex} description must be a string`
      );
    }
    return {
      label,
      ...(option.description !== undefined
        ? { description: option.description }
        : {}),
    };
  });
}

export function normalizeQuestions(raw: unknown): InteractionQuestion[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new InteractionValidationError(
      "questions must be a non-empty array"
    );
  }
  const ids = new Set<string>();
  return raw.map((item, index) => {
    if (!isRecord(item)) {
      throw new InteractionValidationError(`question ${index} must be an object`);
    }
    if (typeof item.question !== "string" || item.question.trim().length === 0) {
      throw new InteractionValidationError(
        `question ${index} requires a non-empty question string`
      );
    }
    if (item.id !== undefined) {
      if (typeof item.id !== "string" || item.id.trim().length === 0) {
        throw new InteractionValidationError(
          `question ${index} id must be a non-empty string`
        );
      }
      if (ids.has(item.id)) {
        throw new InteractionValidationError(
          `question id "${item.id}" must be unique within a request`
        );
      }
      ids.add(item.id);
    }
    if (item.header !== undefined && typeof item.header !== "string") {
      throw new InteractionValidationError(
        `question ${index} header must be a string`
      );
    }
    const multiSelect = item.multiSelect ?? item.multi_select;
    if (multiSelect !== undefined && typeof multiSelect !== "boolean") {
      throw new InteractionValidationError(
        `question ${index} multiSelect must be a boolean`
      );
    }
    if (item.secret !== undefined && typeof item.secret !== "boolean") {
      throw new InteractionValidationError(
        `question ${index} secret must be a boolean`
      );
    }
    const options = normalizeOptions(item.options, index);
    if (item.secret && options) {
      throw new InteractionValidationError(
        `question ${index} cannot be secret and have options: you already know the labels. Ask for the secret as free text, without options`
      );
    }
    return {
      ...(item.id !== undefined ? { id: item.id } : {}),
      question: item.question,
      ...(item.header !== undefined ? { header: item.header } : {}),
      ...(options !== undefined ? { options } : {}),
      ...(multiSelect !== undefined ? { multiSelect } : {}),
      ...(item.secret !== undefined ? { secret: item.secret } : {}),
    };
  });
}

export function validateQuestionAnswers(
  questions: InteractionQuestion[],
  raw: unknown
): InteractionAnswer[] {
  if (!Array.isArray(raw)) {
    throw new InteractionValidationError(
      "question answers must be an array"
    );
  }
  if (raw.length !== questions.length) {
    throw new InteractionValidationError(
      `question answers must contain one entry per question (expected ${questions.length}, got ${raw.length})`
    );
  }
  return raw.map((item, index) => {
    const question = questions[index];
    if (!isRecord(item)) {
      throw new InteractionValidationError(
        `answer ${index} must be an object`
      );
    }
    if (
      item.id !== undefined &&
      question.id !== undefined &&
      item.id !== question.id
    ) {
      throw new InteractionValidationError(
        `answer ${index} id "${item.id}" does not match question id "${question.id}"`
      );
    }
    if (!Array.isArray(item.selected)) {
      throw new InteractionValidationError(
        `answer ${index} selected must be an array of strings`
      );
    }
    if (!item.selected.every((value: unknown) => typeof value === "string")) {
      throw new InteractionValidationError(
        `answer ${index} selected must be an array of strings`
      );
    }
    if (item.custom !== undefined && typeof item.custom !== "string") {
      throw new InteractionValidationError(
        `answer ${index} custom must be a string`
      );
    }
    if (!question.multiSelect && item.selected.length > 1) {
      throw new InteractionValidationError(
        `answer ${index} selects more than one option but the question is single-select`
      );
    }
    if (question.options && question.options.length > 0) {
      const labels = new Set(question.options.map((option) => option.label));
      for (const value of item.selected as string[]) {
        if (!labels.has(value)) {
          throw new InteractionValidationError(
            `answer ${index} selected "${value}" is not a valid option`
          );
        }
      }
    }
    return {
      ...(item.id !== undefined ? { id: item.id } : {}),
      selected: [...(item.selected as string[])],
      ...(item.custom !== undefined ? { custom: item.custom } : {}),
    };
  });
}
