import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { HarnessBundle, BundleContext } from "../types";
import type { PermissionPresetService } from "../../core/interaction/PermissionPresetService";
import type { SandboxPolicyService } from "../../core/tools/SandboxPolicy";
import type { ApprovalBrokerService } from "../../core/tools/ApprovalBrokerService";

function approvalBrokerEnabled(
  environment: NodeJS.ProcessEnv = process.env
): boolean {
  const raw = environment.HARNESS__APPROVAL__BROKER;
  if (typeof raw !== "string" || !raw.trim().length) return true;
  const value = raw.trim().toLowerCase();
  return !(value === "false" || value === "0" || value === "no");
}

/**
 * @description Web application bundle
 * @summary Enables the server-side surfaces the browser app depends on. The
 * SSE bridge stays a generic server capability; this bundle only asks the
 * injected server surface to switch it on and adds the web prompt section.
 * @const webAppBundle
 * @category Plugins
 */
export const webAppBundle: HarnessBundle = {
  name: "web-app",
  register(ctx: BundleContext): void {
    if (ctx.enableSse) {
      ctx.effect(ctx.enableSse());
    }
    const presets = Service.get<PermissionPresetService>("harness-permissions");
    presets.humanWidening = true;
    ctx.effect(() => {
      presets.humanWidening = false;
    });
    // A web conversation can edit its workspace unless the deployment says otherwise.
    if (!process.env.HARNESS__SANDBOX__MODE) {
      Service.get<SandboxPolicyService>("harness-sandbox-policy").configure({
        defaultMode: "workspace-write",
      });
      presets.setDefaultPreset("workspace-write");
    }
    if (approvalBrokerEnabled()) {
      const broker = Service.get<ApprovalBrokerService>(
        "harness-approval-broker"
      );
      ctx.effect(broker.install(ctx.tools, ctx.context));
    }
    ctx.effect(
      ctx.prompts.section(
        {
          name: "harness:web",
          order: -850,
          text: "A browser client is attached through the harness web surface; stream progress as session events.",
        },
        ctx.context
      )
    );
  },
};
