import { randomUUID } from "node:crypto";
import {
  link,
  readdir,
  readFile,
  rm,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";

/**
 * @description Ownership of one kind of periodic work of a data root, the scheduler by default
 * @summary The owner is the highest `<prefix><n>` file, `scheduler-lease-<n>` by default. It is dead when
 * its process is gone or it has not renewed the file for `staleMs`; a successor
 * takes number `n + 1`, which `link` gives to one contender only. Process ids
 * are local: a data root shared between hosts is not covered.
 * @class SchedulerLease
 * @category Schedule
 */
export class SchedulerLease {
  private readonly token = randomUUID();

  constructor(
    private readonly directory: string,
    private readonly staleMs: number,
    private readonly prefix = "scheduler-lease-"
  ) {}

  /**
   * @description Take or renew the ownership
   * @return {Promise<boolean>} whether this instance is the owner.
   */
  async acquire(): Promise<boolean> {
    // Concurrent calls race to link the same next number; the loser re-reads
    // and sees either another owner or its own token.
    for (let attempt = 0; attempt < 5; attempt++) {
      const numbers = await this.numbers();
      const top = numbers.length ? Math.max(...numbers) : 0;
      if (top) {
        const owner = await this.read(top);
        if (owner?.token === this.token) {
          const now = new Date();
          await utimes(this.file(top), now, now);
          return true;
        }
        if (owner && this.alive(owner)) return false;
      }
      const draft = join(
        this.directory,
        `.${this.prefix}${this.token}-${randomUUID()}`
      );
      await writeFile(
        draft,
        JSON.stringify({ pid: process.pid, token: this.token })
      );
      try {
        await link(draft, this.file(top + 1));
      } catch (error: unknown) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "EEXIST") continue;
        if (code === "ENOENT") continue;
        throw error;
      } finally {
        await rm(draft, { force: true });
      }
      for (const old of numbers) await rm(this.file(old), { force: true });
      return true;
    }
    return false;
  }

  /** Give the ownership up, so another process can take it at once. */
  async release(): Promise<void> {
    for (const number of await this.numbers()) {
      if ((await this.read(number))?.token === this.token) {
        await rm(this.file(number), { force: true });
      }
    }
  }

  private file(number: number): string {
    return join(this.directory, `${this.prefix}${number}`);
  }

  private async numbers(): Promise<number[]> {
    const names = await readdir(this.directory).catch(() => [] as string[]);
    return names
      .filter((name) => name.startsWith(this.prefix))
      .map((name) => Number(name.slice(this.prefix.length)))
      .filter(Number.isSafeInteger);
  }

  private async read(
    number: number
  ): Promise<{ pid: number; token: string; renewedAt: number } | undefined> {
    try {
      const file = this.file(number);
      const { mtimeMs } = await stat(file);
      return {
        ...JSON.parse(await readFile(file, "utf8")),
        renewedAt: mtimeMs,
      };
    } catch {
      return undefined;
    }
  }

  private alive(owner: { pid: number; renewedAt: number }): boolean {
    if (Date.now() - owner.renewedAt > this.staleMs) return false;
    try {
      process.kill(owner.pid, 0);
      return true;
    } catch (error: unknown) {
      return (error as NodeJS.ErrnoException).code === "EPERM";
    }
  }
}
