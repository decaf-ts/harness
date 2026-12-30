/**
 * @module harness-core/ui/plugin/warm
 * @description The warm reads of the plugins that are on, by plugin id.
 * @summary `provideHarnessPlugins` keeps one warmer for each plugin that is on: a function that runs
 * the plugin's `warm()` inside the injector of that plugin. Turning the plugin off takes its warmer
 * away, so a plugin that is off runs none of its reads; a warmer of a plugin the statuses now report
 * as off is left out even before that turn off takes effect.
 */
import { signal } from "@angular/core";
import { isPluginActive } from "./plugin-activity";
import type { WarmRead } from "./plugin";

/** A function that runs the `warm()` of one plugin inside its injector. */
export type PluginWarmer = () => readonly WarmRead[];

/** Warmers of the plugins that are on, by plugin id. Reading it in an effect follows each turn on/off. */
const warmers = signal<ReadonlyMap<string, PluginWarmer>>(new Map());

/**
 * @description Registers the warmer of a plugin that turned on
 * @param {string} id - plugin id.
 * @param {PluginWarmer} warmer - runs the plugin's `warm()` inside its injector.
 * @returns {void}
 */
export function setPluginWarmer(id: string, warmer: PluginWarmer): void {
  warmers.update((current) => new Map(current).set(id, warmer));
}

/**
 * @description Removes the warmer of a plugin that turned off
 * @param {string} id - plugin id.
 * @param {PluginWarmer} warmer - the warmer registered for it; another one is left alone.
 * @returns {void}
 */
export function clearPluginWarmer(id: string, warmer: PluginWarmer): void {
  warmers.update((current) => {
    if (current.get(id) !== warmer) return current;
    const next = new Map(current);
    next.delete(id);
    return next;
  });
}

/**
 * @description The warmers of the plugins that are on now
 * @summary Leaves out the warmer of a plugin the last status list reports as off, while the statuses
 * are still unknown every plugin counts as active.
 * @return {readonly PluginWarmer[]} one warmer for each plugin that is on.
 */
export function activePluginWarmers(): readonly PluginWarmer[] {
  return [...warmers()].filter(([id]) => isPluginActive(id)).map(([, warmer]) => warmer);
}
