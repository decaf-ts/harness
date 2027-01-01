/**
 * @module harness-prompt-studio/shared/template
 * @description Scanner, validator and substitution of `{{name}}` variables in prompt text.
 * @summary One scanner serves highlight, variable-name extraction and substitution so the three
 * never disagree. Variable syntax: `{{name}}` with `name` matching `[A-Za-z_][A-Za-z0-9_]{0,63}`
 * (one-way door 1). A backslash before `{{` (`\{{name}}`) keeps the group as the literal text
 * `{{name}}`; an open group ends at a newline; an empty or invalid name stays literal text;
 * single braces are literal.
 *
 * Adapted from ChainForge `chainforge/react-server/src/backend/template.ts`
 * (https://github.com/ianarawjo/ChainForge), MIT, Copyright (c) 2023 Ian Arawjo.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 * and associated documentation files (the "Software"), to deal in the Software without
 * restriction, including without limitation the rights to use, copy, modify, merge, publish,
 * distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 * Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
 * BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 *
 * Differences from the source: `{{name}}` instead of `{name}`; substitution runs in one pass and
 * a value is never scanned again; unescaping runs on the template parts only, so braces inside
 * a value stay as written; lookup checks own properties only, so `{{constructor}}` composes like
 * any variable without a value.
 */

/** Valid variable name (one-way door 1). */
const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

/** One `{{name}}` variable found in a text, with its positions in the source. */
export interface TemplateVarSpan {
  /** Variable name, without braces. */
  readonly name: string;
  /** Index of the opening `{{` in the source. */
  readonly start: number;
  /** Index just after the closing `}}` in the source. */
  readonly end: number;
  /** The exact `{{name}}` text of the source. */
  readonly raw: string;
}

/**
 * @description Whether a variable name follows the syntax
 * @param {string} name - the candidate name, without braces.
 * @return {boolean} true when it matches `[A-Za-z_][A-Za-z0-9_]{0,63}`.
 * @function isTemplateVarName
 */
export function isTemplateVarName(name: string): boolean {
  return typeof name === "string" && NAME.test(name);
}

/** Index just after the `}}` closing a group that opens at `from`, or `-1` before a newline or the end. */
function closingAt(text: string, from: number): number {
  for (let i = from; i < text.length - 1; i += 1) {
    const char = text[i];
    if (char === "\n" || char === "\r") return -1;
    if (char === "}" && text[i + 1] === "}") return i + 2;
  }
  return -1;
}

/** Whether a backslash escape for a literal `{{` starts at `index`. */
function escapeAt(text: string, index: number): boolean {
  return text[index] === "\\" && text[index + 1] === "{" && text[index + 2] === "{";
}

/**
 * @description Extract every valid `{{name}}` variable span of a text
 * @summary Escaped `\{{...`, invalid or empty names, single braces and groups left open at a
 * newline are not variables and yield no span. Spans never overlap and appear in text order.
 * @param {string} text - the template text.
 * @return {TemplateVarSpan[]} the variable spans.
 * @function extractTemplateVarSpans
 */
export function extractTemplateVarSpans(text: string): TemplateVarSpan[] {
  const source = text ?? "";
  const spans: TemplateVarSpan[] = [];
  let i = 0;
  while (i < source.length) {
    if (escapeAt(source, i)) {
      i += 3;
      continue;
    }
    if (source[i] === "{" && source[i + 1] === "{") {
      const end = closingAt(source, i + 2);
      if (end > 0) {
        const name = source.slice(i + 2, end - 2);
        if (isTemplateVarName(name)) {
          spans.push({ name, start: i, end, raw: source.slice(i, end) });
          i = end;
          continue;
        }
      }
    }
    i += 1;
  }
  return spans;
}

/**
 * @description Names of the variables a text uses
 * @param {string} text - the template text.
 * @return {string[]} unique names in order of first appearance.
 * @function templateVarNames
 */
export function templateVarNames(text: string): string[] {
  const names: string[] = [];
  for (const span of extractTemplateVarSpans(text)) {
    if (!names.includes(span.name)) names.push(span.name);
  }
  return names;
}

/**
 * @description Substitute every variable of a template in one pass
 * @summary A known own variable whose value is a string is inserted as written and never scanned
 * again; any other variable (unset, inherited such as `constructor`) becomes an empty string.
 * `\{{` becomes the literal `{{`; a backslash anywhere else is kept, so `\{` stays `\{`.
 * @param {string} text - the template text.
 * @param {Readonly<Record<string, string>>} values - resolved values, prompt winning over project.
 * @return {string} the composed text.
 * @function substituteTemplate
 */
/** One run of a composed template: literal text or an inserted variable value. */
export interface TemplateTextPart {
  /** Text of the run. */
  readonly text: string;
  /** Name of the variable inserted here, when the run is a known variable value. */
  readonly variable?: string;
}

/**
 * @description Substitute a template and keep the composed positions of every variable value
 * @summary Uses the exact substitution rules of {@link substituteTemplate}: escapes unescape to
 * `{{`, unknown, unset or inherited names become empty, inserted values are never scanned again,
 * and a variable whose value is empty leaves no part. Plain runs merge into one part.
 * @param {string} text - the template text.
 * @param {Readonly<Record<string, string>>} values - resolved values, prompt winning over project.
 * @return {TemplateTextPart[]} plain and variable runs in composed order.
 * @function substituteTemplateParts
 */
export function substituteTemplateParts(
  text: string,
  values: Readonly<Record<string, string>>
): TemplateTextPart[] {
  const source = text ?? "";
  const spans = extractTemplateVarSpans(source);
  const parts: TemplateTextPart[] = [];
  let plain = "";
  const pushPlain = (): void => {
    if (plain.length) {
      parts.push({ text: plain });
      plain = "";
    }
  };
  const appendLiteral = (chunk: string): void => {
    let i = 0;
    while (i < chunk.length) {
      if (escapeAt(chunk, i)) {
        plain += "{{";
        i += 3;
        continue;
      }
      plain += chunk[i];
      i += 1;
    }
  };
  let cursor = 0;
  for (const span of spans) {
    appendLiteral(source.slice(cursor, span.start));
    cursor = span.end;
    const value = Object.prototype.hasOwnProperty.call(values, span.name)
      ? values[span.name]
      : undefined;
    if (value === undefined || value === null) continue;
    const inserted = String(value);
    if (!inserted.length) continue;
    pushPlain();
    parts.push({ text: inserted, variable: span.name });
  }
  appendLiteral(source.slice(cursor));
  pushPlain();
  return parts;
}

export function substituteTemplate(
  text: string,
  values: Readonly<Record<string, string>>
): string {
  const source = text ?? "";
  let out = "";
  let i = 0;
  while (i < source.length) {
    if (escapeAt(source, i)) {
      out += "{{";
      i += 3;
      continue;
    }
    if (source[i] === "{" && source[i + 1] === "{") {
      const end = closingAt(source, i + 2);
      if (end > 0) {
        const name = source.slice(i + 2, end - 2);
        if (isTemplateVarName(name)) {
          const value = Object.prototype.hasOwnProperty.call(values, name)
            ? values[name]
            : undefined;
          out += value === undefined || value === null ? "" : String(value);
          i = end;
          continue;
        }
      }
    }
    out += source[i];
    i += 1;
  }
  return out;
}
