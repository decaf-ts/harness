import type { StoryboardAdapter } from "../../shared/index.js";
import type { ControlSettingsCatalog } from "./ControlSettings.js";
import { isRecord, type RevisionInfo } from "./controlSupport.js";

export class ControlRevisions {
  private readonly revisions = new Map<string, number>();
  private readonly settingRevs = new Map<string, { rev: number; value?: unknown }>();

  constructor(
    private readonly deps: {
      settings: () => ControlSettingsCatalog;
      storyboard: () => StoryboardAdapter;
    }
  ) {}

  recordSettingRevision(key: string, rev: number, value?: unknown): void {
    this.settingRevs.set(key, { rev, value });
  }

  private revisionKey(
    surfaceId: string,
    opName: string,
    target: string | undefined,
    args: Record<string, unknown>
  ): string {
    const id =
      target ??
      (typeof args.key === "string" ? args.key : undefined) ??
      (typeof args.id === "string" ? args.id : undefined) ??
      (typeof args.run === "string" ? args.run : undefined) ??
      (typeof args.session === "string" ? args.session : undefined) ??
      "default";
    return `${surfaceId}.${opName}:${id}`;
  }

  private settingRevisionKey(args: Record<string, unknown>, target?: string): string {
    if (typeof args.key === "string") return args.key;
    if (typeof target === "string") return target;
    return "default";
  }

  async resolveRevisionInfo(
    surfaceId: string,
    opName: string,
    kind: "op" | "query",
    target: string | undefined,
    args: Record<string, unknown>,
    context: { session?: string } = {}
  ): Promise<RevisionInfo> {
    if (surfaceId === "settings" && (opName === "settings.set" || opName === "set")) {
      const key = this.settingRevisionKey(args, target);
      const existing = this.settingRevs.get(key);
      if (existing) {
        return { rev: existing.rev, current: { key, value: existing.value } };
      }
      let current: unknown;
      try {
        const resolved = await this.deps.settings().resolve(key);
        current = await this.deps.settings().currentValue(resolved);
      } catch {
        current = undefined;
      }
      return {
        rev: 1,
        current: {
          key,
          rev: 1,
          ...(current !== undefined ? { value: current } : {}),
        },
      };
    }
    if (surfaceId === "storyboard") {
      const runId =
        typeof args.run === "string"
          ? args.run
          : typeof target === "string"
            ? target
            : undefined;
      if (runId) {
        try {
          const state = await this.deps.storyboard().state(
            { run: runId },
            { controlSession: context.session }
          );
          return { rev: state.run.rev, current: state.run };
        } catch {
          return { rev: 0 };
        }
      }
    }
    if (surfaceId === "workflow") {
      const id =
        typeof args.id === "string" ? args.id : typeof target === "string" ? target : undefined;
      if (id && (kind === "op" || kind === "query")) {
        const key = `${surfaceId}:${id}`;
        return { rev: this.revisions.get(key) ?? 0, current: { id, rev: this.revisions.get(key) ?? 0 } };
      }
    }
    const key = this.revisionKey(surfaceId, opName, target, args);
    const rev = this.revisions.get(key) ?? 0;
    return { rev, current: { rev } };
  }

  async updateRevisionAfter(
    surfaceId: string,
    opName: string,
    target: string | undefined,
    args: Record<string, unknown>,
    result: unknown,
    risk: string | undefined
  ): Promise<void> {
    if (surfaceId === "storyboard") return;
    if (surfaceId === "settings" && opName === "settings.set") {
      const key = this.settingRevisionKey(args, target);
      const previous = this.settingRevs.get(key)?.rev ?? 1;
      const nextRev =
        isRecord(result) && typeof result.rev === "number"
          ? result.rev
          : previous + 1;
      this.settingRevs.set(key, {
        rev: nextRev,
        value: isRecord(result) ? result.value : undefined,
      });
      return;
    }
    const mutating =
      risk === "write" ||
      risk === "guarded" ||
      risk === "ui" ||
      risk === "os" ||
      risk === "admin";
    if (!mutating) return;
    const key = this.revisionKey(surfaceId, opName, target, args);
    const resultRev =
      isRecord(result) && typeof result.rev === "number" ? result.rev : undefined;
    const previous = this.revisions.get(key) ?? 0;
    this.revisions.set(key, resultRev !== undefined ? resultRev : previous + 1);
  }
}
