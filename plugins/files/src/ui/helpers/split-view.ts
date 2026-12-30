/**
 * @module harness-files/ui/helpers/split-view
 * @description Whether a file clicked in the tree opens beside it.
 * @summary The `splitView` setting as the page knows it: one owner for every files tab, set when a
 * tab reads the settings and when its split button is used.
 */
import { signal } from "@angular/core";

/** On by default, as the setting. */
export const filesSplitView = signal(true);
