import { Component, inject, provideZoneChangeDetection, signal } from "@angular/core";
import { provideHttpClient } from "@angular/common/http";
import { bootstrapApplication } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { NgxMediaService, provideDecafDarkMode, provideDecafI18nConfig } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent, DcfHarnessNewWorkspaceDialogComponent, DcfHarnessPathInputComponent, HarnessUiApi } from "@harness/ui";
import type { IPathInputEntry } from "@harness/ui";
import { delay, mergeMap, of, throwError, timer } from "rxjs";
import type { Observable } from "rxjs";

const LONG = "a-very-long-folder-name-that-does-not-fit-in-a-narrow-window-and-has-to-be-truncated-somewhere-near-its-end";
const tree: Record<string, IPathInputEntry[]> = {
  "/": [{ name: "projeto", type: "directory" }, { name: "srv", type: "directory" }],
  "/srv": [],
  "/projeto": [
    { name: "README.md", type: "file" },
    { name: "docs", type: "directory" },
    { name: "empty", type: "directory" },
    { name: "locked", type: "directory" },
    { name: LONG, type: "directory" },
    { name: "socket", type: "other" },
  ],
  "/projeto/docs": [{ name: "leia.md", type: "file" }, { name: "wiki", type: "directory" }],
  "/projeto/docs/wiki": [{ name: "index.md", type: "file" }],
  "/projeto/empty": [],
  [`/projeto/${LONG}`]: [],
};
const list = (path = "/projeto"): Observable<{ path: string; entries: IPathInputEntry[]; truncated: boolean }> => {
  const key = path.replace(/(.)\/+$/, "$1");
  return tree[key]
    ? of({ path: key, entries: [...tree[key]], truncated: false }).pipe(delay(300))
    : timer(300).pipe(mergeMap(() => throwError(() => new Error(`Directory "${key}" cannot be read`))));
};
const create = (path: string, name: string): Observable<string> => {
  const next = `${path === "/" ? "" : path}/${name}`;
  tree[path].push({ name, type: "directory" });
  tree[next] = [];
  return of(next).pipe(delay(300));
};

@Component({
  selector: "ngx-harness-root",
  standalone: true,
  imports: [DcfHarnessModalComponent, DcfHarnessPathInputComponent, DcfHarnessNewWorkspaceDialogComponent],
  template: `
    <main class="flex flex-col gap-6 bg-white p-6 dark:bg-gray-900" style="min-height: 100vh">
      <ngx-decaf-harness-path-input id="folder" label="Project folder" placeholder="/path/to/folder" [(value)]="folder" [listEntries]="list" [createFolder]="create" [pickPath]="pick" />
      <output data-testid="folder-value" class="text-gray-700 dark:text-gray-300">{{ folder() }}</output>
      <ngx-decaf-harness-path-input id="file" label="Wiki page" target="file" pickMode="relative" startDir="/projeto/docs" [(value)]="file" [listEntries]="list" />
      <output data-testid="file-value" class="text-gray-700 dark:text-gray-300">{{ file() }}</output>
      <div>
        <ngx-decaf-harness-path-input id="invalid" label="Required folder" [required]="true" [error]="true" ariaDescribedBy="invalid-message" [listEntries]="list" />
        <p id="invalid-message" class="m-0 text-sm text-error-500 dark:text-error-400">Choose a folder.</p>
      </div>
      <ngx-decaf-harness-path-input id="disabled" label="Disabled folder" value="/projeto" [disabled]="true" [listEntries]="list" />
      @if (shown()) {
        <ngx-decaf-harness-path-input id="prefilled" label="Prefilled" [(value)]="prefilled" [listEntries]="list" />
      }
      <output data-testid="prefilled-value" class="text-gray-700 dark:text-gray-300">{{ prefilled() }}</output>
      <button type="button" data-testid="probe-toggle" (click)="shown.set(!shown())">toggle</button>
      
      <button type="button" data-testid="probe-modal" (click)="modal.set(true)">modal</button>
      <button type="button" data-testid="probe-analog" (click)="analog.set(true)">analog</button>
    </main>
    <ngx-decaf-harness-modal [(open)]="modal" title="Move the project">
      <ngx-decaf-harness-path-input id="inmodal" label="New folder" [listEntries]="list" />
      <input data-testid="plain" aria-label="Plain" class="mt-3 border" />
    </ngx-decaf-harness-modal>
    <ngx-decaf-harness-new-workspace-dialog [(open)]="analog" />
  `,
})
class ProbeComponent {
  readonly folder = signal("");
  readonly file = signal("");
  readonly prefilled = signal("/projeto");
  readonly shown = signal(true);
  readonly modal = signal(false);
  readonly analog = signal(false);
  readonly list = list;
  readonly create = create;
  readonly pick = (): Promise<string | null> => Promise.resolve("/projeto/docs");
  constructor() {
    (window as unknown as Record<string, unknown>)["probeMedia"] = inject(NgxMediaService);
  }
}

bootstrapApplication(ProbeComponent, {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideHttpClient(),
    provideRouter([]),
    provideDecafDarkMode(),
    ...provideDecafI18nConfig({ fallbackLang: "en", lang: "en" }, [{ prefix: "./assets/i18n/", suffix: ".json" }]),
    { provide: HarnessUiApi, useValue: { projects: () => of([]), workspacePickerList: list, workspacePickerCreate: create } },
  ],
});
