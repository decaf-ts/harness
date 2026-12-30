/**
 * @module harness-git/ui/helpers/session-count
 * @description Number of file operations of the session on screen, for the badge of the changes tab.
 */
import { signal } from "@angular/core";

/** Written by the changes tab while it reads its session; `0` draws no badge. */
export const gitSessionBadge = signal(0);
