import { ElementRef, signal } from "@angular/core";
import type { ComponentFixture } from "@angular/core/testing";
import { TestBed } from "@angular/core/testing";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { provideTranslateService } from "@ngx-translate/core";
import { GENUI_ENGINES } from "../../../shared/engines";
import type {
  GenuiEngineId,
  GenuiEngineJob,
  GenuiEngineSummary,
  IGenuiEnginesTransport,
} from "../../../shared/engines";
import { GENUI_ENGINES_TRANSPORT } from "../../transport/engines.transport";
import { DcfHarnessGenuiEnginesComponent } from "./engines.component";

function summary(id: string, state: GenuiEngineSummary["state"]): GenuiEngineSummary {
  const engine = GENUI_ENGINES.find((entry) => entry.id === id)!;
  return {
    id: engine.id,
    version: engine.version,
    state,
    bytes: engine.bytes,
    host: engine.host,
    licence: engine.licence,
    files: [],
  };
}

class FakeTransport implements IGenuiEnginesTransport {
  listStates: GenuiEngineSummary[] = GENUI_ENGINES.map((engine) => summary(engine.id, "absent"));
  job: GenuiEngineJob = { id: null, state: "idle" };
  onJob?: (job: GenuiEngineJob) => void;
  list = vi.fn(async () => this.listStates);
  events = vi.fn((onJob: (job: GenuiEngineJob) => void) => {
    this.onJob = onJob;
    onJob(this.job);
    return new Promise<void>(() => undefined);
  });
  install = vi.fn(async (id: GenuiEngineId) => {
    this.job = { id, state: "downloading", progress: 0.25 };
    this.onJob?.(this.job);
    return this.job;
  });
  cancel = vi.fn(async () => {
    this.job = { id: null, state: "idle" };
    return this.job;
  });
  remove = vi.fn(async (id: GenuiEngineId) => ({ id, state: "absent" as const }));
}

describe("DcfHarnessGenuiEnginesComponent", () => {
  let transport: FakeTransport;
  let fixture: ComponentFixture<DcfHarnessGenuiEnginesComponent>;

  beforeEach(() => {
    transport = new FakeTransport();
    TestBed.configureTestingModule({
      imports: [DcfHarnessGenuiEnginesComponent],
      providers: [
        provideTranslateService(),
        { provide: GENUI_ENGINES_TRANSPORT, useValue: transport },
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: signal(false),
            toggleClass: (_host: ElementRef<HTMLElement>, _name: string, _on: boolean) => undefined,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(DcfHarnessGenuiEnginesComponent);
    fixture.detectChanges();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const row = (id: string): HTMLElement => root().querySelector(`[data-testid="genui-engine-${id}"]`)!;

  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
  };

  it("draws the three engines with their state and actions", async () => {
    await settle();
    expect(root().querySelectorAll("li").length).toBe(3);
    expect(row("mermaid").textContent).toContain("settings.genui.engines.state.absent");
    expect(row("mermaid").querySelector('[data-testid="genui-engine-install-mermaid"]')).not.toBeNull();
    expect(row("three").textContent).toContain("settings.genui.engines.item.three.name");
  });

  it("starts an install and shows its progress, then cancels it", async () => {
    await settle();
    (row("maplibre").querySelector('[data-testid="genui-engine-install-maplibre"]') as HTMLElement).click();
    await settle();
    expect(transport.install).toHaveBeenCalledWith("maplibre", expect.any(AbortSignal));
    expect(row("maplibre").querySelector('[data-testid="genui-engine-progress-maplibre"]')).not.toBeNull();
    (row("maplibre").querySelector('[data-testid="genui-engine-cancel-maplibre"]') as HTMLElement).click();
    await settle();
    expect(transport.cancel).toHaveBeenCalledWith("maplibre", expect.any(AbortSignal));
  });

  it("shows an installed engine with Remove and a failed job with its reason", async () => {
    transport.listStates = GENUI_ENGINES.map((engine) => summary(engine.id, engine.id === "three" ? "installed" : "absent"));
    fixture = TestBed.createComponent(DcfHarnessGenuiEnginesComponent);
    fixture.detectChanges();
    await settle();
    expect(row("three").querySelector('[data-testid="genui-engine-remove-three"]')).not.toBeNull();
    transport.job = { id: "mermaid", state: "failed", code: "integrity" };
    transport.onJob?.(transport.job);
    await settle();
    expect(row("mermaid").querySelector('[data-testid="genui-engine-failure"]')?.textContent).toContain(
      "settings.genui.engines.failure.integrity"
    );
  });
});
