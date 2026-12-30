/** Phrases Whisper is known to invent for silence. Words a user may dictate alone (tchau, bye) stay off. */
const INVENTED_IN_SILENCE = new Set([
  "thank you", "thank you so much", "thank you for watching", "thanks for watching", "thank you very much",
  "see you", "see you in the next video", "see you in the next lecture",
  "legendas pela comunidade amara.org", "amara.org", "subtitles by the amara.org community",
  "ouvindo", "uh", "um", "hmm", "mmm", "mhm",
]);

/**
 * @description Empties a text that an engine made out of silence
 * @summary The whole text has to be a known phrase, a hesitation, dots, a sound description in
 * brackets or parentheses, or a timestamp. A phrase inside a longer sentence stays.
 * @param {string} text - the text of one piece.
 * @return {string} an empty string for an invented text, the text as received otherwise.
 * @example
 * ```typescript
 * dropSilenceArtifact("[Music]"); // ""
 * dropSilenceArtifact("tchau"); // "tchau"
 * ```
 */
export function dropSilenceArtifact(text: string): string {
  const normalized = text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[.!,;:]+$/, "")
    .trim();
  const invented =
    !normalized ||
    INVENTED_IN_SILENCE.has(normalized) ||
    /^[.\s]+$/.test(normalized) ||
    /^(u?h+|u?m+|h+m+|m+h+)$/.test(normalized) ||
    /^\[[^\]]*\]$|^\([^)]*\)$/.test(normalized) ||
    /^<\|[0-9.:]+\|>$/.test(normalized);
  return invented ? "" : text;
}
