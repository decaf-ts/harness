/**
 * @module harness-voice/backend/install/gpu
 * @description The part of `ctx.gpu` of the host this plugin uses, as types only
 * @summary A built plugin cannot import the core by value: it receives the drivers. The voice
 * unit tests hand the real service to the plugin, so a difference fails them.
 */
import type { MaybeContextualArg } from "@decaf-ts/core";
import type { VoiceGpuCard, VoiceGpuVariant, VoiceGpuView } from "../../shared/catalog.js";
import type { VoiceInstallPlan } from "./installer.js";

/** What the settings keep about the acceleration. */
export interface VoiceGpuChoice {
  enabled: boolean;
  variant: VoiceGpuVariant | "";
}

/** The acceleration of this plugin, as the host runs it. */
export interface VoiceAcceleration {
  active(...args: MaybeContextualArg<any>): Promise<{ variant: VoiceGpuVariant; root: string } | undefined>;
  view(...args: MaybeContextualArg<any>): Promise<VoiceGpuView>;
  enable(...args: MaybeContextualArg<any>): Promise<VoiceGpuView | undefined>;
  disable(...args: MaybeContextualArg<any>): Promise<VoiceGpuView>;
  /** Turns the acceleration off and removes the driver packs from the disk. */
  remove(...args: MaybeContextualArg<any>): Promise<VoiceGpuView>;
  missingLibrary(): { plan: string; command: string } | undefined;
  dispose(): void;
}

/** The graphics drivers of the host. */
export interface VoiceGpuDrivers {
  card(): Promise<VoiceGpuCard | null>;
  attach(consumer: {
    id: string;
    plans: Partial<Record<VoiceGpuVariant, Extract<VoiceInstallPlan, { downloads: unknown }>>>;
    read(...args: MaybeContextualArg<any>): Promise<VoiceGpuChoice | undefined>;
    write(choice: VoiceGpuChoice, ...args: MaybeContextualArg<any>): Promise<void>;
  }): VoiceAcceleration;
}
