/**
 * @module harness-usage/backend/readers
 * @description One reader for each provider whose account can be read, chosen by the host.
 */
import { deepseek, moonshot, openrouter, orcarouter } from "./balance";
import type { AccountReader } from "./common";
import { kimi, ollama, opencodeGo, zai } from "./windows";

export type { AccountReader, Reading } from "./common";

const READERS: readonly AccountReader[] = [zai, deepseek, openrouter, moonshot, kimi, opencodeGo, ollama, orcarouter];

/**
 * @description The reader of a provider
 * @param {string} host - host of its address, with the port when it is not the one of the scheme.
 * @return {AccountReader | undefined} none for a host that only resembles a known one.
 * @function readerFor
 */
export function readerFor(host: string): AccountReader | undefined {
  return READERS.find((reader) => reader.hosts.includes(host));
}
