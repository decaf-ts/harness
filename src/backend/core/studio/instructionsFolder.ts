/**
 * @module harness/core/studio/instructionsFolder
 * @description Reads the instructions of an agent from a folder of the computer.
 * @summary Reads only `SOUL.md` and the named file of the folder, both as UTF-8,
 * each a regular file whose real path stays inside the real folder and outside
 * the forbidden places of the workspace rules. Composes them with the persona
 * text of the form, in order, cut at the persona limit.
 */
import { readFile, realpath, stat } from "node:fs/promises";
import { basename, isAbsolute, resolve } from "node:path";
import {
  isForbiddenWorkspaceRoot,
  isSameOrInside,
} from "../workspace/paths";
import { AgentProfileError } from "./errors";

/** Name of the file read before the persona text. */
export const INSTRUCTIONS_SOUL_FILE = "SOUL.md";

/** File of the folder read after the persona when the agent names none. */
export const DEFAULT_INSTRUCTIONS_FILE = "AGENTS.md";

/** Most characters of the composed instructions text of an agent. */
export const INSTRUCTIONS_MAX_CHARACTERS = 50_000;

/**
 * @description Texts read from the instructions folder of an agent
 * @summary `soul` is `SOUL.md` and `entry` the named file (or `AGENTS.md`);
 * each is absent when it was not read. Both are trimmed.
 * @interface InstructionsFolderContent
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export interface InstructionsFolderContent {
  soul?: string;
  entry?: string;
}

/**
 * @description Cut a text at the limit without splitting a pair of code units
 * @param {string} text - the text to cut.
 * @param {number} max - the most characters kept.
 * @return {string} the text, cut when longer.
 * @function cutInstructionsText
 * @category Studio
 */
export function cutInstructionsText(
  text: string,
  max: number = INSTRUCTIONS_MAX_CHARACTERS
): string {
  if (text.length <= max) return text;
  let cut = text.slice(0, max);
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return cut;
}

/**
 * @description Compose the instructions text of an agent
 * @summary Joins, separated by an empty line, the text of `SOUL.md`, the
 * persona text of the form and the text of the file, leaving empty parts out,
 * and cuts the whole at {@link INSTRUCTIONS_MAX_CHARACTERS} characters at the
 * end, never in the middle of a pair of code units.
 * @param {string} [soul] - text read from `SOUL.md`.
 * @param {string} [form] - persona text of the form.
 * @param {string} [entry] - text read from the file of the folder.
 * @return {string} the composed text, empty when every part is empty.
 * @function composeInstructions
 * @category Studio
 */
export function composeInstructions(
  soul?: string,
  form?: string,
  entry?: string
): string {
  const parts = [soul, form, entry]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter(Boolean);
  return cutInstructionsText(parts.join("\n\n"));
}

/**
 * @description Read one regular file of the real folder, staying inside it
 * @summary Reads the file only when its name is relative and stays inside the
 * folder, its real path stays inside the real folder (a link that leaves it is
 * refused) and neither the folder nor the file is in a forbidden place. An
 * unreadable file returns `undefined`.
 * @param {string} realFolder - real path of the instructions folder.
 * @param {string} name - relative name of the file inside the folder.
 * @return {Promise<string | undefined>} the trimmed text, or `undefined`.
 * @function readFolderFile
 * @category Studio
 */
async function readFolderFile(
  realFolder: string,
  name: string
): Promise<string | undefined> {
  if (!name || isAbsolute(name) || name.includes("\u0000")) return undefined;
  const candidate = resolve(realFolder, name);
  if (!isSameOrInside(realFolder, candidate)) return undefined;
  let real: string;
  try {
    real = await realpath(candidate);
  } catch {
    return undefined;
  }
  if (!isSameOrInside(realFolder, real)) return undefined;
  if (isForbiddenWorkspaceRoot(real)) return undefined;
  try {
    const info = await stat(real);
    if (!info.isFile()) return undefined;
    const text = (await readFile(real, "utf8")).trim();
    return text.length ? text : undefined;
  } catch {
    return undefined;
  }
}

/**
 * @description Read the instructions of an agent from a folder
 * @summary Reads `SOUL.md` and the named file (absent is `AGENTS.md`) from the
 * folder, each only when it is a regular file whose real path stays inside the
 * real folder and outside the forbidden places of the workspace rules. With
 * neither, throws {@link AgentProfileError} naming the agent and the file,
 * never a path of the computer.
 * @param {string} folder - absolute path of the instructions folder.
 * @param {string} [file] - name of the file read after the persona; absent is `AGENTS.md`.
 * @param {string} [agent] - name of the agent for the error text.
 * @return {Promise<InstructionsFolderContent>} the texts read.
 * @throws {AgentProfileError} when neither `SOUL.md` nor the file can be read.
 * @function readInstructionsFolder
 * @category Studio
 */
export async function readInstructionsFolder(
  folder: string,
  file?: string,
  agent?: string
): Promise<InstructionsFolderContent> {
  const who = agent && agent.trim() ? agent.trim() : "the agent";
  const wanted = file && file.trim() ? file.trim() : DEFAULT_INSTRUCTIONS_FILE;
  let realFolder: string | undefined;
  if (typeof folder === "string" && folder.trim() && isAbsolute(folder)) {
    try {
      const real = await realpath(folder);
      if (!isForbiddenWorkspaceRoot(real)) realFolder = real;
    } catch {
      realFolder = undefined;
    }
  }
  const soul = realFolder
    ? await readFolderFile(realFolder, INSTRUCTIONS_SOUL_FILE)
    : undefined;
  const entry = realFolder
    ? await readFolderFile(realFolder, wanted)
    : undefined;
  if (soul === undefined && entry === undefined) {
    const shown =
      isAbsolute(wanted) || wanted.split(/[\\/]/).includes("..")
        ? basename(wanted) || DEFAULT_INSTRUCTIONS_FILE
        : wanted;
    throw new AgentProfileError(
      `The instructions folder of "${who}" has neither SOUL.md nor ${shown}`
    );
  }
  return {
    ...(soul !== undefined ? { soul } : {}),
    ...(entry !== undefined ? { entry } : {}),
  };
}
