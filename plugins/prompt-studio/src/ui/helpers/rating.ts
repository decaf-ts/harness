/**
 * @module harness-prompt-studio/ui/helpers/rating
 * @description Share arithmetic of the four-level rating bar shown under a variant or item chip.
 * @summary One owner turns the counts of a ref id into the rated total and the segments of the
 * bar: one segment per grade with a share above zero, in the grade order.
 */
import {
  PROMPT_STUDIO_RATINGS,
  type PromptStudioRating,
  type PromptStudioRatingCount,
} from "../../shared/contracts";

/** One segment of a rating bar. */
export interface IPromptStudioRatingSegment {
  readonly grade: PromptStudioRating;
  readonly count: number;
  /** Share of the rated total, in percent (0 to 100). */
  readonly share: number;
}

/** Counts of a ref id with zeroes for any missing grade. */
export function promptStudioRatingCount(
  counts: PromptStudioRatingCount | undefined
): PromptStudioRatingCount {
  return {
    great: counts?.great ?? 0,
    good: counts?.good ?? 0,
    neutral: counts?.neutral ?? 0,
    bad: counts?.bad ?? 0,
  };
}

/** Number of rated completions of a ref id. */
export function promptStudioRatingTotal(counts: PromptStudioRatingCount | undefined): number {
  const safe = promptStudioRatingCount(counts);
  return safe.great + safe.good + safe.neutral + safe.bad;
}

/** Bar segments of a ref id; empty when no completion of it is rated. */
export function promptStudioRatingSegments(
  counts: PromptStudioRatingCount | undefined
): IPromptStudioRatingSegment[] {
  const total = promptStudioRatingTotal(counts);
  if (total <= 0) return [];
  const safe = promptStudioRatingCount(counts);
  return PROMPT_STUDIO_RATINGS.filter((grade) => safe[grade] > 0).map((grade) => ({
    grade,
    count: safe[grade],
    share: (safe[grade] / total) * 100,
  }));
}
