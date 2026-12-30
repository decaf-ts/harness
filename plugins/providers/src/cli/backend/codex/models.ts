import type { ProviderModelRecord } from "../../../shared/models/CustomProviderModel";
import type { CliConfig } from "../CliDriver";
import { askCodex } from "./server";

/** Longest id or name kept of what the program says. */
const MAX_TEXT = 200;

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, MAX_TEXT) : undefined;
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * @description Ask the program for the models of the login
 * @summary Reads every page of `model/list`, leaves the `hidden` ones out and puts the `isDefault`
 * one first. A model has the reasoning levels the program announces for it, and none when it
 * announces none; it reads images only when its `inputModalities` names `image`. Sends no message
 * to a model and reads no login file.
 * @param {CliConfig} config - how to run the program.
 * @return {Promise<ProviderModelRecord[]>} the models, with the reasoning levels of each.
 * @throws {CodexRequestError} (503) when the program cannot be asked.
 * @function codexModels
 * @category Providers
 */
export async function codexModels(config: CliConfig): Promise<ProviderModelRecord[]> {
  const listed = await askCodex(config, "models", async (server) => {
    const entries: Record<string, unknown>[] = [];
    const seen = new Set<string>();
    let cursor: string | undefined;
    do {
      const answer = object(await server.request("model/list", cursor ? { cursor } : {}));
      entries.push(...(Array.isArray(answer.data) ? answer.data : []).map(object));
      const next = text(answer.nextCursor);
      if (next && seen.has(next)) break;
      if (next) seen.add(next);
      cursor = next;
    } while (cursor);
    return entries;
  });
  const models = new Map<string, ProviderModelRecord>();
  const defaults = new Set<string>();
  for (const entry of listed) {
    if (entry.hidden === true) continue;
    const id = text(entry.id);
    if (!id) continue;
    if (entry.isDefault === true) defaults.add(id);
    const name = text(entry.displayName);
    const efforts = (Array.isArray(entry.supportedReasoningEfforts)
      ? entry.supportedReasoningEfforts
      : []
    )
      .map((option) => text(object(option).reasoningEffort))
      .filter((level): level is string => !!level);
    const modalities = Array.isArray(entry.inputModalities) ? entry.inputModalities : [];
    models.set(id, {
      id,
      ...(name ? { name } : {}),
      vision: modalities.includes("image"),
      ...(efforts.length ? { reasoningEfforts: efforts } : {}),
    });
  }
  const all = [...models.values()];
  return [
    ...all.filter(({ id }) => defaults.has(id)),
    ...all.filter(({ id }) => !defaults.has(id)),
  ];
}
