import { StringDecoder } from "node:string_decoder";

/** Mark that takes the place of a secret in the output of a command. */
export const SECRET_MASK = "***";

/** Shortest secret that is kept: a shorter one shows up by chance in any output. */
export const SECRET_MIN_CHARS = 4;

/** Longest secret whose {@link cutForms} are looked for. */
const CUT_FORMS_MAX_BYTES = 256;

/**
 * What is left of a value when a chunk boundary falls inside one of its characters and each chunk
 * was decoded alone, as the packaged job runner does.
 */
function cutForms(value: string): string[] {
  const bytes = Buffer.from(value, "utf8");
  if (bytes.length === value.length || bytes.length > CUT_FORMS_MAX_BYTES) return [];
  const forms: string[] = [];
  for (let at = 1; at < bytes.length; at += 1) {
    if ((bytes[at] & 0xc0) === 0x80) {
      forms.push(bytes.subarray(0, at).toString("utf8") + bytes.subarray(at).toString("utf8"));
    }
  }
  return forms;
}

/** The forms of a text that a command prints by accident. */
function textForms(value: string): string[] {
  const forms = [
    value,
    value.replace(/\r?\n/g, "\r\n"),
    JSON.stringify(value).slice(1, -1),
    // `export -p` and `set -x`.
    value.replace(/[\\"$`]/g, "\\$&"),
    value.replace(/'/g, "'\\''"),
    ...cutForms(value),
  ];
  try {
    const url = encodeURIComponent(value);
    forms.push(url, url.replace(/%20/g, "+"));
  } catch {
    // A lone surrogate has no URL form.
  }
  return forms;
}

/** The base64 of a value, alone and inside a longer text, as in a Basic header. */
function base64Forms(value: string): string[] {
  const bytes = Buffer.from(value, "utf8");
  const forms = [bytes, Buffer.concat([bytes, Buffer.from("\n")])].flatMap((text) => {
    // Without padding, so that the padded form matches too.
    const base64 = text.toString("base64").replace(/=+$/, "");
    // The `base64` command wraps its lines.
    return [
      base64,
      base64.replace(/.{76}(?=.)/g, "$&\n"),
      base64.replace(/.{76}(?=.)/g, "$&\r\n"),
    ];
  });
  for (const before of [0, 1, 2]) {
    // Only the characters that hold no bit of what surrounds the value.
    forms.push(
      Buffer.concat([Buffer.alloc(before), bytes])
        .toString("base64")
        .slice(before && before + 1, Math.floor(((before + bytes.length) * 4) / 3))
    );
  }
  return forms.flatMap((form) => [form, form.replace(/\+/g, "-").replace(/\//g, "_")]);
}

/** Shortest line of a secret of several lines that is hidden alone. */
const LINE_MIN_CHARS = 8;

function formsOf(secret: string): string[] {
  const lines = secret
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length >= LINE_MIN_CHARS && !/^-----(BEGIN|END)\b/.test(line));
  return [
    ...[secret, secret.trim()].flatMap((value) => [...textForms(value), ...base64Forms(value)]),
    ...lines.flatMap(textForms),
  ].filter((form) => form.length >= SECRET_MIN_CHARS);
}

/** Values hidden for one family of sessions; the oldest one leaves first. */
const MAX_MASKED = 100;

/**
 * @description The values to hide for one family of sessions, and the forms they are looked for in
 * @summary A scrubber reads it at every piece, so a process that is running hides also what is
 * added after it started.
 * @class SecretNeedles
 * @category Interaction
 */
export class SecretNeedles {
  private readonly values = new Map<string, string[]>();
  /** Forms by their first {@link SECRET_MIN_CHARS} characters, longest first. */
  private index = new Map<string, string[]>();
  private starts = new Set<string>();
  /** Length of the longest form. */
  longest = 0;

  /** @param {string} secret - a value to hide from now on. */
  add(secret: string): void {
    this.values.delete(secret);
    this.values.set(secret, formsOf(secret));
    if (this.values.size > MAX_MASKED) {
      this.values.delete(this.values.keys().next().value as string);
    }
    this.index = new Map();
    for (const form of new Set([...this.values.values()].flat())) {
      const key = form.slice(0, SECRET_MIN_CHARS);
      const same = this.index.get(key);
      if (same) same.push(form);
      else this.index.set(key, [form]);
    }
    this.longest = 0;
    for (const forms of this.index.values()) {
      forms.sort((left, right) => right.length - left.length);
      this.longest = Math.max(this.longest, forms[0].length);
    }
    this.starts = new Set([...this.index.keys()].map((key) => key[0]));
  }

  /** The longest form that is whole at `at`. */
  at(text: string, at: number): string | undefined {
    if (!this.starts.has(text[at])) return undefined;
    return this.index
      .get(text.slice(at, at + SECRET_MIN_CHARS))
      ?.find((form) => text.startsWith(form, at));
  }

  /** Whether a form starts at `at` and goes past the end of the text. */
  cutAt(text: string, at: number): boolean {
    if (!this.starts.has(text[at])) return false;
    const rest = text.slice(at);
    if (rest.length < SECRET_MIN_CHARS) {
      return [...this.index.keys()].some((key) => key.startsWith(rest));
    }
    return !!this.index
      .get(rest.slice(0, SECRET_MIN_CHARS))
      ?.some((form) => form.length > rest.length && form.startsWith(rest));
  }
}

/**
 * @description Replaces secrets in text that arrives in pieces
 * @summary Holds back the end of a piece while it can still be the start of a secret, so a value cut
 * by a chunk boundary is found. Protects against accidents: a command that transforms the value in
 * any other way defeats it.
 * @class SecretScrubber
 * @category Interaction
 */
export class SecretScrubber {
  private held = "";
  /** Whether a secret was found so far. */
  found = false;

  /** @param {SecretNeedles} needles - the values to hide. */
  constructor(private readonly needles: SecretNeedles) {}

  /**
   * @description Scrub the next piece
   * @param {string} text - the piece.
   * @returns {string} what can be shown now.
   */
  push(text: string): string {
    return this.scan(text, false);
  }

  /**
   * @description Release what was held back, at the end of the output
   * @returns {string} the rest.
   */
  flush(): string {
    return this.scan("", true);
  }

  private scan(text: string, last: boolean): string {
    const input = this.held + text;
    this.held = "";
    if (this.needles.longest === 0) return input;
    let output = "";
    let from = 0;
    let at = 0;
    while (at < input.length) {
      if (
        !last &&
        input.length - at < this.needles.longest &&
        this.needles.cutAt(input, at)
      ) {
        this.held = input.slice(at);
        return output + input.slice(from, at);
      }
      const needle = this.needles.at(input, at);
      if (needle === undefined) {
        at += 1;
        continue;
      }
      this.found = true;
      output += input.slice(from, at) + SECRET_MASK;
      at += needle.length;
      from = at;
    }
    return output + input.slice(from);
  }
}

/**
 * @description Scrub an output stream in place, before any of its listeners reads it
 * @param {NodeJS.ReadableStream | null} stream - standard output or error of a process.
 * @param {SecretScrubber} scrubber - one for this stream alone.
 * @returns {void}
 * @function scrubStream
 * @category Interaction
 */
export function scrubStream(
  stream: NodeJS.ReadableStream | null,
  scrubber: SecretScrubber
): void {
  if (!stream) return;
  const decoder = new StringDecoder("utf8");
  const emit = stream.emit.bind(stream);
  const send = (text: string): void => {
    if (text.length > 0) emit("data", Buffer.from(text, "utf8"));
  };
  // Not a pipe: its data could arrive after the process reported its end.
  stream.emit = (event: string | symbol, ...args: any[]): boolean => {
    if (event === "data") {
      send(scrubber.push(typeof args[0] === "string" ? args[0] : decoder.write(args[0])));
      return true;
    }
    if (event === "end") send(scrubber.push(decoder.end()) + scrubber.flush());
    return emit(event, ...args);
  };
}
