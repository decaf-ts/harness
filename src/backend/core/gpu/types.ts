/**
 * @module harness/core/gpu/types
 * @description The graphics card drivers a plugin or a model uses
 * @summary A consumer declares its packs (install plans whose `verify` is its load check)
 * and where its switch is kept; the host holds none of its names.
 */
import type { MaybeContextualArg } from "@decaf-ts/core";
import type { InstallState } from "../../../shared/externals";
import type { InstallPlan } from "../externals/types";

/** Drivers of the graphics card, the packs a consumer may bring. */
export type GpuVariant = "cuda" | "vulkan";

/** Card of the machine, as detected. */
export type GpuCard =
  | { vendor: "nvidia"; name: string; computeCapability: number }
  | { vendor: "amd" | "intel"; name: string };

/** What a consumer keeps about its acceleration; an empty variant is none installed. */
export interface GpuChoice {
  enabled: boolean;
  variant: GpuVariant | "";
}

/** A plugin or model that needs the graphics card. */
export interface GpuConsumer {
  /** Names the plans of the system libraries: `<id>.libs.<library>`. */
  id: string;
  /** Its pack of each driver; `verify` loads it once and rejects with why it cannot. */
  plans: Partial<Record<GpuVariant, Extract<InstallPlan, { downloads: unknown }>>>;
  read(...args: MaybeContextualArg<any>): Promise<GpuChoice | undefined>;
  write(choice: GpuChoice, ...args: MaybeContextualArg<any>): Promise<void>;
}

/** The card, the drivers it takes and the install of one consumer. */
export interface GpuView extends GpuChoice {
  card: GpuCard | null;
  /** Drivers the card takes, the preferred one first. */
  variants: GpuVariant[];
  state: InstallState["state"];
  /** Share of the running install, 0 to 1. */
  progress?: number;
  /** Drivers that did not install or load, and why. */
  failures: { variant: GpuVariant; reason: string }[];
}

/** A system library a pack misses, and how it is installed. */
export interface GpuMissingLibrary {
  /** Id of the registered install plan. */
  plan: string;
  /** The same install, to type by hand. */
  command: string;
}

/** The acceleration of one consumer. */
export interface GpuAcceleration {
  /** The installed pack the choice turns on, or `undefined` for the processor. */
  active(...args: MaybeContextualArg<any>): Promise<{ variant: GpuVariant; root: string } | undefined>;
  view(...args: MaybeContextualArg<any>): Promise<GpuView>;
  /** Installs the first driver that installs and loads; `undefined` when there is none to try. */
  enable(...args: MaybeContextualArg<any>): Promise<GpuView | undefined>;
  /** Turns it off; the installed packs stay on the disk until {@link remove} deletes them. */
  disable(...args: MaybeContextualArg<any>): Promise<GpuView>;
  /** Turns the acceleration off and removes the installed packs from the disk. */
  remove(...args: MaybeContextualArg<any>): Promise<GpuView>;
  /** The library the last failures name. */
  missingLibrary(): GpuMissingLibrary | undefined;
  /** Stops the install and removes the plans. */
  dispose(): void;
}

/**
 * @description The graphics drivers a plugin receives as `ctx.gpu`
 * @interface GpuDrivers
 */
export interface GpuDrivers {
  /** The card of the machine, asked once. */
  card(): Promise<GpuCard | null>;
  attach(consumer: GpuConsumer): GpuAcceleration;
}
