/**
 * One whole escape sequence: CSI, a string sequence (OSC, DCS, PM, APC) with its
 * terminator, or a short escape.
 */
const ESCAPE_SEQUENCE =
  // eslint-disable-next-line no-control-regex -- terminal output is made of them.
  /\x1b(?:\[[0-?]*[ -/]*[@-~]|[\]PX^_][^\x07\x1b]*(?:\x07|\x1b\\)|[ -/]*[0-~])/y;

/** How far back the start of a cut sequence is looked for. */
const SEQUENCE_LOOKBACK = 4096;

/**
 * @description Keep the newest part of a terminal transcript
 * @summary Cuts to `limit` code units, then moves the start forward so it does
 * not fall inside a surrogate pair or an escape sequence.
 * @param {string} text - raw transcript.
 * @param {number} limit - maximum code units kept.
 * @returns {string} the kept end of the transcript.
 * @function trimTranscript
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function trimTranscript(text: string, limit: number): string {
  if (text.length <= limit) return text;
  let cut = text.length - limit;
  const escape = text.lastIndexOf("\x1b", cut - 1);
  if (escape !== -1 && cut - escape <= SEQUENCE_LOOKBACK) {
    ESCAPE_SEQUENCE.lastIndex = escape;
    if (ESCAPE_SEQUENCE.test(text)) cut = Math.max(cut, ESCAPE_SEQUENCE.lastIndex);
  }
  const unit = text.charCodeAt(cut);
  if (unit >= 0xdc00 && unit <= 0xdfff) cut += 1;
  return text.slice(cut);
}
