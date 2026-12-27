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

/**
 * @description Whether the desktop app can isolate commands
 * @summary Probes the active OS sandbox runner once with a confined `true` command in a
 * read-only profile and keeps the answer for the life of the process. When the runner refuses the
 * probe, the refusal is written to the log once as one line; the application shows the same
 * notice through its notices service.
 * @class DesktopIsolationService
 * @extends Service
 * @category Plugins
 */
@service("harness-desktop-isolation")
export class DesktopIsolationService extends Service {
  private answer?: Promise<boolean>;

  /**
   * @description Whether the confined modes can isolate commands on this computer
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<boolean>} `true` when the sandbox runner can create its namespace;
   * `false` when it cannot, which is also logged once.
   * @method isolated
   */
  async isolated(...args: MaybeContextualArg<any>): Promise<boolean> {
    const { log } = (await this.logCtx(args, "isolated", true)).for(this.isolated);
    this.answer ??= (async () => {
      try {
        const policy = Service.get("harness-sandbox-policy") as unknown as SandboxPolicyProbe;
        await policy.confine(
          ["true"],
          { mode: "read-only", workspaceRoot: tmpdir() },
          { record: false },
          ...args
        );
        return true;
      } catch {
        log.warn(DESKTOP_ISOLATION_REFUSED_MESSAGE);
        return false;
      }
    })();
    return this.answer;
  }
}
