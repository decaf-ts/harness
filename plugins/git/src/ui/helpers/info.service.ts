/**
 * @module harness-git/ui/helpers/info.service
 * @description One read of the git status for the branch line and the changes of the session info box.
 */
import { Injectable, inject, signal } from "@angular/core";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { GIT_WORKSPACE_UPDATES, type GitStatusResult } from "../../shared/index";
import { GitClient } from "../transport/git.client";
import { GIT_TRANSPORT, type IGitTransport } from "../transport/git.transport";

/**
 * @description The status of the workspace the box shows
 * @summary Read while something watches it, and again each time git says the workspace changed. A late answer for a
 * workspace no longer watched is dropped.
 * @class DcfHarnessGitInfoService
 */
@Injectable()
export class DcfHarnessGitInfoService {
  private readonly updates = inject(HARNESS_UPDATES);
  private readonly transport: IGitTransport =
    inject(GIT_TRANSPORT, { optional: true }) ??
    new GitClient(inject(HARNESS_UI_API_BASE), { token: inject(HARNESS_UI_API_TOKEN, { optional: true })?.() });

  private readonly current = signal<GitStatusResult | null>(null);
  private readonly broken = signal(false);
  /** The last status read, or `null` before the first answer. */
  readonly status = this.current.asReadonly();
  /** Whether the last read failed. */
  readonly failed = this.broken.asReadonly();

  private workspaceId: string | null = null;
  private watchers = 0;
  private stop: (() => void) | undefined;
  private reading = 0;

  /**
   * @description Follows a workspace; the first watcher reads it, the others share the answer
   * @param {string} workspaceId - the workspace.
   * @returns {function(): void} stops; the last one forgets the status.
   */
  watch(workspaceId: string): () => void {
    if (this.workspaceId !== workspaceId) {
      this.release();
      this.workspaceId = workspaceId;
      this.stop = this.updates.observe(GIT_WORKSPACE_UPDATES, workspaceId, () => void this.reload());
    }
    this.watchers++;
    return () => {
      if (this.workspaceId !== workspaceId || --this.watchers > 0) return;
      this.release();
    };
  }

  /** Reads the status again. */
  async reload(): Promise<void> {
    const workspaceId = this.workspaceId;
    if (!workspaceId) return;
    const reading = ++this.reading;
    this.broken.set(false);
    try {
      const status = await this.transport.status(workspaceId);
      if (reading === this.reading) this.current.set(status);
    } catch {
      if (reading === this.reading) this.broken.set(true);
    }
  }

  private release(): void {
    this.stop?.();
    this.stop = undefined;
    this.workspaceId = null;
    this.watchers = 0;
    this.reading++;
    this.current.set(null);
    this.broken.set(false);
  }
}
