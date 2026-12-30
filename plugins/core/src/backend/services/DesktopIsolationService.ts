/**
 * @module harness-core/backend/services/DesktopIsolationService
 * @description Tells whether the confined modes of this computer can really isolate commands.
 */
import "reflect-metadata";
import { tmpdir } from "node:os";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { DESKTOP_ISOLATION_REFUSED_MESSAGE } from "../../shared/desktop.js";

/** The part of the sandbox policy service this probe asks for a confined command. */
interface SandboxPolicyProbe {
  confine(
    argv: readonly string[],
    request?: Record<string, unknown>,
    options?: { record?: boolean },
    ...args: unknown[]
  ): Promise<unknown>;
}

/** Whether an error is the sandbox runner failing to create its namespace. */
function isNamespaceRefusal(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /namespace/i.test(message);
}

/**
 * @description Whether the desktop app can isolate commands
 * @summary Probes the active OS sandbox runner with a confined `true` command in a
 * read-only profile. A confirmed `true` is kept for the life of the process; a
 * refusal is asked again on the next call, but the sandbox runner keeps its own
 * failed availability probe until the process restarts, so the notice says to
 * restart the app after loading the rule. Only a namespace refusal writes the
 * refused notice to the log once per process; another failure (for example the
 * sandbox plugin turned off) is logged with its own reason and thrown. The
 * application shows the notice through its notices service.
 * @class DesktopIsolationService
 * @extends Service
 * @category Plugins
 */
@service("harness-desktop-isolation")
export class DesktopIsolationService extends Service {
  private answer?: Promise<boolean>;
  private refusedNoticeLogged = false;

  /**
   * @description Whether the confined modes can isolate commands on this computer
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<boolean>} `true` when the sandbox runner can create its namespace;
   * `false` when the namespace cannot be created, which is also logged once.
   * @throws {unknown} another failure of the sandbox runner other than a namespace refusal; it
   * is not reported as the isolation notice.
   * @method isolated
   */
  async isolated(...args: MaybeContextualArg<any>): Promise<boolean> {
    const { log } = (await this.logCtx(args, "isolated", true)).for(this.isolated);
    if (this.answer) return this.answer;
    const pending = (async () => {
      try {
        const policy = Service.get("harness-sandbox-policy") as unknown as SandboxPolicyProbe;
        await policy.confine(
          ["true"],
          { mode: "read-only", workspaceRoot: tmpdir() },
          { record: false },
          ...args
        );
        return true;
      } catch (error: unknown) {
        if (isNamespaceRefusal(error)) {
          if (!this.refusedNoticeLogged) {
            this.refusedNoticeLogged = true;
            log.warn(DESKTOP_ISOLATION_REFUSED_MESSAGE);
          }
          return false;
        }
        const reason = error instanceof Error ? error.message : String(error ?? "");
        log.warn(`The desktop isolation check failed: ${reason}`);
        throw error;
      }
    })();
    this.answer = pending;
    try {
      const isolated = await pending;
      if (!isolated) this.answer = undefined;
      return isolated;
    } catch (error) {
      this.answer = undefined;
      throw error;
    }
  }
}
