/**
 * @module tests/unit/plugins/open-in-app/support
 * @description In-memory discovery fixtures for the open-in-app unit tests.
 * @summary `MemoryFs` implements the plugin `DiscoveryFileSystem` over a plain
 * path map so discovery, icon and service tests never touch the host machine.
 */
import { posix } from "node:path";
import type { DiscoveryFileSystem } from "../../../../plugins/open-in-app/src/backend/discovery.js";

function normalize(path: string): string {
  return posix.normalize(path).replace(/\/+$/, "") || "/";
}

/** In-memory filesystem matching the open-in-app discovery seams. */
export class MemoryFs implements DiscoveryFileSystem {
  private readonly dirs = new Map<string, Set<string>>();
  private readonly files = new Map<string, Uint8Array>();

  constructor() {
    this.dirs.set("/", new Set());
  }

  /** Register a directory and every missing ancestor. */
  addDir(path: string): void {
    const target = normalize(path);
    const parts = target.split("/").filter(Boolean);
    let current = "";
    for (const part of parts) {
      const parent = current || "/";
      current = `${current}/${part}`;
      if (!this.dirs.has(parent)) this.dirs.set(parent, new Set());
      this.dirs.get(parent)!.add(part);
      if (!this.dirs.has(current)) this.dirs.set(current, new Set());
    }
    if (!this.dirs.has(target)) this.dirs.set(target, new Set());
  }

  /** Register a file with string or byte content. */
  addFile(path: string, content: string | Uint8Array): void {
    const target = normalize(path);
    const parent = normalize(posix.dirname(target));
    this.addDir(parent);
    this.files.set(
      target,
      typeof content === "string" ? Buffer.from(content, "utf8") : new Uint8Array(content)
    );
    this.dirs.get(parent)!.add(posix.basename(target));
  }

  async listDir(path: string): Promise<string[]> {
    const entries = this.dirs.get(normalize(path));
    return entries ? [...entries].sort() : [];
  }

  async readTextFile(path: string): Promise<string | null> {
    const data = this.files.get(normalize(path));
    return data ? Buffer.from(data).toString("utf8") : null;
  }

  async readBytes(path: string): Promise<Uint8Array | null> {
    const data = this.files.get(normalize(path));
    return data ? new Uint8Array(data) : null;
  }

  async isFile(path: string): Promise<boolean> {
    return this.files.has(normalize(path));
  }

  async isDirectory(path: string): Promise<boolean> {
    return this.dirs.has(normalize(path));
  }
}

/** Builds desktop-entry text for fixtures. */
export function desktopEntry(fields: {
  name: string;
  exec?: string;
  icon?: string;
  categories?: string;
  terminal?: boolean;
  tryExec?: string;
  hidden?: boolean;
  noDisplay?: boolean;
  type?: string;
}): string {
  const lines = [
    "[Desktop Entry]",
    `Type=${fields.type ?? "Application"}`,
    `Name=${fields.name}`,
    `Exec=${fields.exec ?? "app %f"}`,
  ];
  if (fields.icon) lines.push(`Icon=${fields.icon}`);
  if (fields.categories) lines.push(`Categories=${fields.categories}`);
  if (fields.terminal) lines.push("Terminal=true");
  if (fields.tryExec) lines.push(`TryExec=${fields.tryExec}`);
  if (fields.hidden) lines.push("Hidden=true");
  if (fields.noDisplay) lines.push("NoDisplay=true");
  return `${lines.join("\n")}\n`;
}
