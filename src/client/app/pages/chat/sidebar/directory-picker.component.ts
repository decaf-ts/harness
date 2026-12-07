import { Component, effect, inject, input, output, signal } from "@angular/core";
import { Logging } from "@decaf-ts/logging";
import { AgentTranslateFallbackPipe } from "@decaf-ts/for-angular/agent";
import { HarnessWorkspaceClient } from "./workspace-client";
import { directoryBaseName, parentDirectory } from "./workspace-path";
import type { DirectoryEntry } from "./workspace.types";

let directoryPickerSequence = 0;

@Component({
  selector: "ngx-harness-directory-picker",
  templateUrl: "./directory-picker.component.html",
  styleUrls: ["./directory-picker.component.scss"],
  imports: [AgentTranslateFallbackPipe],
  standalone: true,
})
export class HarnessDirectoryPickerComponent {
  private readonly client = inject(HarnessWorkspaceClient);
  private readonly log = Logging.for("HarnessDirectoryPicker");

  readonly open = input<boolean>(false);
  readonly startPath = input<string | undefined>(undefined);
  readonly busy = input<boolean>(false);

  readonly picked = output<string>();
  readonly closed = output<void>();

  readonly titleId = `harness-directory-picker-${++directoryPickerSequence}`;
  readonly path = signal<string>("");
  readonly entries = signal<DirectoryEntry[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly newFolderName = signal("");
  readonly creating = signal(false);

  constructor() {
    effect(() => {
      if (this.open()) void this.load(this.startPath());
    });
  }

  get baseName(): string {
    return directoryBaseName(this.path());
  }

  hasParent(): boolean {
    return this.path() !== "/";
  }

  async goUp(): Promise<void> {
    if (!this.hasParent()) return;
    await this.load(parentDirectory(this.path()));
  }

  async enter(entry: DirectoryEntry): Promise<void> {
    if (entry.type !== "directory") return;
    await this.load(`${this.path().replace(/\/+$/, "")}/${entry.name}`);
  }

  onFolderName(event: Event): void {
    this.newFolderName.set((event.target as HTMLInputElement).value);
  }

  async createFolder(): Promise<void> {
    const name = this.newFolderName().trim();
    if (name.length === 0 || this.creating()) return;
    this.creating.set(true);
    this.error.set(null);
    try {
      const created = await this.client.pickerCreate(this.path(), name);
      this.newFolderName.set("");
      await this.load(created);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.creating.set(false);
    }
  }

  choose(): void {
    if (this.path().length === 0 || this.busy()) return;
    this.picked.emit(this.path());
  }

  cancel(): void {
    this.closed.emit();
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      this.cancel();
    }
  }

  private async load(path?: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const listing = await this.client.pickerList(path);
      this.path.set(listing.path);
      this.entries.set(listing.entries.filter((entry) => entry.type === "directory"));
    } catch (error) {
      this.error.set(messageOf(error));
      this.log.debug("Directory listing failed", { error: messageOf(error) });
    } finally {
      this.loading.set(false);
    }
  }
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  return String(error);
}
