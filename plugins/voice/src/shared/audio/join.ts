/*!
 * The removal of the words repeated at a seam is ported from OpenWhispr
 * (`src/helpers/meetingLocalChunk.js`), through SKT Voice.
 *
 * MIT License
 *
 * Copyright (c) 2024 OpenWhispr Team
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

const MAX_REPEATED_WORDS = 10;
const EDGE_PUNCTUATION = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/**
 * @description Joins the texts of the pieces of one recording
 * @summary Keeps the order, puts one space between pieces and adds nothing for an empty one.
 * Where a piece overlaps the one before (`overlapMs` above 0), the words said twice are removed,
 * and so is the full stop invented at that seam.
 * @param {object[]} pieces - the text of each piece with the `overlapMs` of its audio, in order.
 * @return {string} the text of the recording.
 * @example
 * ```typescript
 * joinPieces([
 *   { text: "eu quero abrir.", overlapMs: 0 },
 *   { text: "abrir a porta", overlapMs: 1000 },
 * ]); // "eu quero abrir a porta"
 * ```
 */
export function joinPieces(
  pieces: readonly { text: string; overlapMs: number }[]
): string {
  let joined = "";
  let previousHadText = false;
  for (const piece of pieces) {
    let words = piece.text.split(/\s+/).filter(Boolean);
    // An empty piece in between means the overlap is not with the text joined so far.
    if (piece.overlapMs > 0 && previousHadText && words.length) {
      words = words.slice(repeatedWords(joined.split(" "), words));
      if (words.length) joined = joined.replace(/(?:\.|…)+$/, "");
    }
    previousHadText = piece.text.trim() !== "";
    if (words.length) joined = [joined, ...words].filter(Boolean).join(" ");
  }
  return joined;
}

/** How many of the first words of `next` repeat the last words of `previous`. */
function repeatedWords(previous: string[], next: string[]): number {
  const bare = (word: string) => word.replace(EDGE_PUNCTUATION, "").toLowerCase();
  const before = previous.map(bare).filter(Boolean);
  const after = next
    .map((word, index) => ({ word: bare(word), index }))
    .filter(({ word }) => word);
  for (let size = Math.min(before.length, after.length, MAX_REPEATED_WORDS); size > 0; size--) {
    const tail = before.slice(-size);
    if (!tail.every((word, i) => word === after[i].word)) continue;
    // One short word ("a", "é") matches by chance too often to be removed.
    if (size === 1 && after[0].word.length < 3 && !/\d/.test(after[0].word)) continue;
    return size === after.length ? next.length : after[size].index;
  }
  return 0;
}
