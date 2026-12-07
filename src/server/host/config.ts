import { existsSync, statSync } from "node:fs";
import { join } from "node:path";

export type HostMode = "web" | "desktop";

export interface HostConfig {
  mode: HostMode;
  token: string;
  desktopSecret: string;
  staticRoot?: string;
  staticIndex: string;
  openDryRun: boolean;
}

export type HostEnvironment = Readonly<Record<string, string | undefined>>;

function firstNonEmpty(...values: Array<string | undefined>): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return "";
}

function isTruthy(value: string | undefined): boolean {
  if (typeof value !== "string") return false;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function resolveStaticRoot(
  source: HostEnvironment,
  cwd: string
): string | undefined {
  const explicit = firstNonEmpty(source.HARNESS__HOST__STATIC_ROOT);
  if (explicit.length > 0) return explicit;
  const candidates = [
    join(cwd, "dist"),
    join(cwd, "apps", "web", "dist"),
    join(cwd, "apps", "desktop", "dist"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate) && isDirectory(candidate)) return candidate;
  }
  return undefined;
}

export function resolveHostMode(value: string | undefined): HostMode {
  const normalized = (value ?? "").trim().toLowerCase();
  return normalized === "desktop" ? "desktop" : "web";
}

export function resolveHostConfig(
  source: HostEnvironment = process.env,
  cwd: string = process.cwd()
): HostConfig {
  const mode = resolveHostMode(source.HARNESS__HOST__MODE);
  const token = firstNonEmpty(
    source.HARNESS__HOST__TOKEN,
    source.HARNESS__AUTH__TOKEN
  );
  const desktopSecret = firstNonEmpty(
    source.HARNESS__HOST__DESKTOP_SECRET,
    source.HARNESS__HOST__DESKTOP__SECRET
  );
  const staticIndex =
    firstNonEmpty(source.HARNESS__HOST__STATIC_INDEX) || "index.html";
  const openDryRun = isTruthy(
    source.HARNESS__HOST__OPEN__DRY_RUN ??
      source.HARNESS__HOST__OPEN_DRY_RUN
  );
  return {
    mode,
    token,
    desktopSecret,
    staticRoot: resolveStaticRoot(source, cwd),
    staticIndex,
    openDryRun,
  };
}
