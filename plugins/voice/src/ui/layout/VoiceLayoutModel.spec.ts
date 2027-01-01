/**
 * @module harness-voice/ui/layout/VoiceLayoutModel.spec
 * @summary The voice screen drawn for real from its layout model, on a fake server and a fake browser.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { Router, provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsStateService } from "@decaf-ts/harness-core/ui";
import { DcfHarnessComposerInsertService, HARNESS_UI_API_BASE, workspaceComposerMicExpanded } from "@decaf-ts/harness-core/ui/common";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VoiceHealthRow } from "../../shared/health";
import { VOICE_OPTION_ENGINES } from "../../shared/models/VoiceSettings";
import { DcfHarnessVoiceMicButtonComponent } from "../components/mic-button/mic-button.component";
import { fakeBrowser, model, server, type FakeBrowser } from "../helpers/fakes";
import en from "../i18n/en.json";
import pt from "../i18n/pt.json";
import { VoicePlugin } from "../plugin";
import { VOICE_CONFIRM } from "../services/confirm";
import { DcfHarnessVoiceSettingsService } from "../services/settings.service";
import { VOICE_SETTINGS_TRANSPORT, VOICE_TRANSPORT, VoiceClient } from "../transport/voice.client";

/** Stands for the confirmation of a removal. */
const confirm = vi.fn<(title: string, message: string) => Promise<boolean>>();
let fixture: ComponentFixture<DcfRendererComponent> | undefined;
let browser: FakeBrowser;

const all = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T[] => [
  ...root.querySelectorAll<T>(selector),
];
const find = <T extends Element = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const id = <T extends Element = HTMLElement>(testid: string): T | null => find<T>(`[data-testid="${testid}"]`);
const text = (selector: string): string => find(selector)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const button = (testid: string, root: ParentNode = document): HTMLButtonElement =>
  root.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!.querySelector("button") ??
  root.querySelector<HTMLButtonElement>(`[data-testid="${testid}"]`)!;
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture!.detectChanges();
    check();
  }, 4000);
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) {
    fixture!.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
};

async function draw(api = server(), language = "pt") {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      DcfHarnessSettingsStateService,
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      // Any address: the section is left by going to another one.
      provideRouter([{ path: "**", children: [] }]),
      { provide: VOICE_SETTINGS_TRANSPORT, useValue: api },
      { provide: VOICE_TRANSPORT, useValue: api },
      { provide: VOICE_CONFIRM, useValue: confirm },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("pt", pt);
  translate.setTranslation("en", en);
  translate.use(language);
  const Layout = await new VoicePlugin().layout!();
  // The engine keeps the injector of the first screen it drew: a later one needs a live one.
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new Layout());
  document.body.appendChild(fixture.nativeElement);
  return api;
}

async function open(api = server(), language = "pt") {
  await draw(api, language);
  await until(() => expect(id("voice-health")).not.toBeNull());
  await settle();
  return api;
}

const close = (): void => {
  fixture?.destroy();
  fixture = undefined;
  document.body.replaceChildren();
};

beforeEach(() => {
  browser = fakeBrowser();
});

afterEach(() => {
  close();
  delete (document as unknown as { hidden?: boolean }).hidden;
  vi.unstubAllGlobals();
});

const titles = (): string[] => all('[data-testid="settings-card-title"]').map((title) => title.textContent!.trim());
const labels = (card: string): string[] =>
  all('[data-testid="settings-item-label"]', id(card)!).map((label) => label.textContent!.trim());
const input = (name: string): HTMLInputElement => find<HTMLInputElement>(`input[name="voice-${name}"]`)!;
const type = (name: string, value: string): void => {
  input(name).value = value;
  input(name).dispatchEvent(new Event("input", { bubbles: true }));
  input(name).dispatchEvent(new Event("change", { bubbles: true }));
  fixture!.detectChanges();
};
const REMOTE = ["Endpoint compatível com OpenAI", "Referência da credencial", "Modelo remoto"];

const combo = (name: string): HTMLElement => find<HTMLElement>(`ngx-decaf-select[name="voice-${name}"] [role="combobox"]`)!;
async function optionsOf(name: string): Promise<HTMLElement[]> {
  combo(name).click();
  await until(() => expect(all('[role="option"]').length).toBeGreaterThan(0));
  return all('[role="option"]');
}
async function pick(name: string, label: string): Promise<void> {
  const option = (await optionsOf(name)).find((item) => item.textContent!.trim() === label)!;
  option.click();
  await settle();
}
/** The native control of a switch or of the slider. */
const inner = (testid: string): HTMLInputElement => find<HTMLInputElement>(`[data-testid="${testid}"] input`)!;
const gpuSwitch = (): HTMLInputElement => inner("voice-gpu-switch");
const isOn = (): boolean => gpuSwitch().checked;
const click = async (element: HTMLElement): Promise<void> => {
  element.click();
  await settle();
};
const restart = async (api: ReturnType<typeof server>, patch: object): Promise<void> => {
  api.set(patch);
  close();
  await open(api);
};

describe("voice section of the settings", () => {
  const nvidia = { vendor: "nvidia", name: "RTX", computeCapability: 8 };
  /** Every row the server may send. */
  const everyRow = (): VoiceHealthRow[] =>
    ["ffmpeg", "for-os", "whisper-engine", "parakeet-engine", "model", "gpu"].map((row) => ({
      id: row,
      ok: true,
      level: "error",
      detail: "d",
    }));

  it("S1 draws health first", async () => {
    const api = server();
    api.card = nvidia;
    api.set({ backend: "whisper" });
    await open(api);
    await until(() => expect(titles()).toHaveLength(6));
    expect(titles()).toEqual(["Saúde", "Reconhecimento", "Modelos", "Aceleração por GPU", "Microfone", "Atalho"]);
    for (const title of all('[data-testid="settings-card-title"]')) expect(title.closest(".dcf-card")).toBeNull();
    expect(text('[role="heading"][aria-level="1"]')).toBe("Voz");
  });

  it("V1 while the plugin is off draws only the card of its switch, reads and opens nothing, and brings the cards back when it is on", async () => {
    const api = server();
    await draw(api);
    const state = TestBed.inject(DcfHarnessSettingsStateService);
    const toggle = vi.fn((on: boolean) => state.on.set(on));
    state.switch.set({ busy: false, toggle });
    state.on.set(false);
    fixture!.detectChanges();
    await settle();
    expect(titles()).toEqual([]);
    expect(id("voice-off")).not.toBeNull();
    expect(id("voice-loading")).toBeNull();
    expect(id("voice-load-error")).toBeNull();
    const row = all('[data-testid="settings-active"]');
    expect(row).toHaveLength(1);
    expect(row[0]!.closest('[data-testid="voice-off"]')).not.toBeNull();
    expect(text('[data-testid="voice-off"]')).toContain(pt.settings.off.about.voice);
    expect(find<HTMLInputElement>('input[name="enabled"]')!.checked).toBe(false);
    for (const call of [api.settings, api.status, api.health, api.models, api.gpu]) expect(call).not.toHaveBeenCalled();
    expect(browser.getUserMedia).not.toHaveBeenCalled();
    find<HTMLInputElement>('input[name="enabled"]')!.click();
    expect(toggle).toHaveBeenCalledWith(true);
    await until(() => expect(id("voice-health")).not.toBeNull());
    expect(api.settings).toHaveBeenCalledTimes(1);
    expect(api.health).toHaveBeenCalled();
    const active = all('[data-testid="settings-active"]');
    expect(active).toHaveLength(1);
    expect(active[0]!.closest('[data-testid="voice-health"]')).not.toBeNull();
    expect(find<HTMLInputElement>('input[name="enabled"]')!.checked).toBe(true);
  });

  it("V2 keeps the switch and a setting saved before it is turned off, and asks no card route while off", async () => {
    const api = server();
    await draw(api);
    const state = TestBed.inject(DcfHarnessSettingsStateService);
    state.switch.set({ busy: false, toggle: (on) => state.on.set(on) });
    fixture!.detectChanges();
    await until(() => expect(id("voice-health")).not.toBeNull());
    await settle();
    type("silenceSeconds", "3");
    await settle();
    expect(api.save).toHaveBeenLastCalledWith({ silenceSeconds: 3 });
    expect(api.stored()["silenceSeconds"]).toBe(3);
    const calls = [api.status.mock.calls.length, api.health.mock.calls.length];
    state.on.set(false);
    fixture!.detectChanges();
    await settle();
    expect(id("voice-health")).toBeNull();
    expect(id("voice-off")).not.toBeNull();
    expect(find<HTMLInputElement>('input[name="enabled"]')!.checked).toBe(false);
    expect([api.status.mock.calls.length, api.health.mock.calls.length]).toEqual(calls);
    state.on.set(true);
    fixture!.detectChanges();
    await until(() => expect(id("voice-health")).not.toBeNull());
    await settle();
    expect(input("silenceSeconds").value).toBe("3");
    expect(find<HTMLInputElement>('input[name="enabled"]')!.checked).toBe(true);
    expect(api.settings).toHaveBeenCalledTimes(1);
  });

  it("S2 shows the cards of the chosen engine", async () => {
    const api = server();
    api.card = nvidia;
    api.resolved = "";
    api.items = [...["tiny", "base", "small", "medium", "large", "turbo"].map((name) => model(name)), model("parakeet-tdt-0.6b-v3")];
    await open(api);
    const rows = (): number => all('[data-testid="voice-models"] li').length;
    const microphone = id("voice-microphone");
    for (const [label, models, gpu] of [
      ["Whisper local", 6, true],
      ["Parakeet local", 1, false],
      ["Reconhecimento do navegador", 0, false],
      ["Compatível com OpenAI", 0, false],
      ["Modelo leve (for-os, sem português)", 0, false],
    ] as const) {
      await pick("backend", label);
      await until(() => expect([label, rows(), id("voice-gpu") !== null]).toEqual([label, models, gpu]));
      expect(id("voice-models") !== null).toBe(models > 0);
    }
    // A card that stays is not drawn again.
    expect(id("voice-microphone")).toBe(microphone);
    await pick("backend", "Whisper local");
    await until(() => expect(titles().slice(1, 3)).toEqual(["Reconhecimento", "Modelos"]));
    api.card = null;
    await restart(api, {});
    await until(() => expect(rows()).toBe(6));
    expect(id("voice-gpu")).toBeNull();
  });

  it("S3 shows the health of the chosen engine", async () => {
    const api = server();
    api.rows = everyRow();
    const shown = (): string[] =>
      all('[data-testid="voice-health"] li').map((row) => row.dataset["testid"]!.replace("voice-health-", ""));
    await open(api);
    for (const [patch, rows] of [
      [{ backend: "native" }, ["ffmpeg", "for-os"]],
      [{ backend: "whisper", gpuEnabled: false }, ["whisper-engine", "model"]],
      [{ backend: "whisper", gpuEnabled: true }, ["whisper-engine", "model", "gpu"]],
      [{ backend: "parakeet" }, ["parakeet-engine", "model"]],
      [{ backend: "browser" }, []],
      [{ backend: "remote" }, []],
    ] as const) {
      await restart(api, patch);
      expect([patch, shown()]).toEqual([patch, rows]);
      expect(text('[data-testid="voice-health-nothing"]')).toBe(
        rows.length ? "" : "Nada precisa ser instalado para este mecanismo."
      );
    }
  });

  it("S4 leaves no space for a hidden card", async () => {
    const api = server();
    api.set({ backend: "browser" });
    await open(api);
    const column = find("ngx-decaf-harness-voice-section")!;
    expect(column.classList).toContain("flex-col");
    expect(column.classList).toContain("gap-6");
    const drawn = (): string[] => [...column.children].map((child) => child.tagName.toLowerCase().replace("ngx-decaf-harness-voice-", ""));
    expect(drawn()).toEqual(["health", "recognition", "microphone", "shortcut"]);
    // Whisper on a machine without a card: its host is there and takes no space.
    await restart(api, { backend: "whisper" });
    expect(find("ngx-decaf-harness-voice-acceleration")!.classList).toContain("hidden");
    api.card = nvidia;
    await restart(api, {});
    await until(() => expect(id("voice-gpu")).not.toBeNull());
    expect(find("ngx-decaf-harness-voice-acceleration")!.classList).not.toContain("hidden");
  });

  it("C3 shows the remote fields only for the remote engine", async () => {
    const api = await open();
    for (const [backend, shown] of [["browser", false], ["whisper", false], ["parakeet", false], ["native", false], ["remote", true]] as const) {
      await restart(api, { backend });
      expect(labels("voice-recognition").filter((label) => REMOTE.includes(label))).toEqual(shown ? REMOTE : []);
    }
    await restart(api, { backend: "whisper" });
    await pick("backend", "Compatível com OpenAI");
    expect(api.save).toHaveBeenLastCalledWith({ backend: "remote" });
    expect(labels("voice-recognition")).toEqual(expect.arrayContaining(REMOTE));
  });

  it("C4 keeps the limits for every engine", async () => {
    const api = await open();
    for (const backend of ["browser", "whisper", "parakeet", "native", "remote"]) {
      await restart(api, { backend });
      expect(labels("voice-recognition")).toEqual(
        expect.arrayContaining([
          "Parar após silêncio (segundos)",
          "Limiar de ruído (nível do microfone)",
        ])
      );
    }
  });

  it("C5 saves the field that changed", async () => {
    const api = await open();
    type("silenceSeconds", "3");
    await settle();
    expect(api.save.mock.calls).toEqual([[{ silenceSeconds: 3 }]]);
    type("noiseGate", "");
    await settle();
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(input("noiseGate").value).toBe("0.01");
    api.save.mockRejectedValueOnce(new Error("[VoiceClientError][400] silenceSeconds must be a number from 0 to 30"));
    type("silenceSeconds", "99");
    await until(() => expect(text('[data-testid="voice-recognition"] [role="alert"]')).toBe("silenceSeconds must be a number from 0 to 30"));
    expect(input("silenceSeconds").value).toBe("99");
    // Emptied after the refusal: the saved value and no reason.
    type("silenceSeconds", "");
    await settle();
    expect(input("silenceSeconds").value).toBe("3");
    expect(all('[data-testid="voice-recognition"] [role="alert"]')).toHaveLength(0);
    expect(api.save).toHaveBeenCalledTimes(2);
  });

  it("C6 restores one card", async () => {
    const api = server();
    api.set({ silenceSeconds: 5, shortcut: "F2", gain: 3 });
    await open(api);
    await click(button("voice-recognition-restore"));
    expect(api.save).toHaveBeenLastCalledWith({
      backend: "native",
      endpoint: "",
      credential: "",
      model: "whisper-1",
      language: "auto",
      keywords: "",
      silenceSeconds: 1.5,
      noiseGate: 0.01,
    });
    await click(button("voice-shortcut-restore"));
    expect(api.save).toHaveBeenLastCalledWith({ shortcut: "F8", shortcutMode: "toggle" });
    expect(api.stored()["gain"]).toBe(3);
  });

  it("C7 takes a function key", async () => {
    const api = await open();
    const press = (key: string): boolean => {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      input("shortcut").dispatchEvent(event);
      fixture!.detectChanges();
      return event.defaultPrevented;
    };
    expect(press("F9")).toBe(true);
    await settle();
    expect(api.save.mock.calls).toEqual([[{ shortcut: "F9" }]]);
    expect(press("a")).toBe(true);
    expect(text('[data-testid="voice-shortcut"] [role="alert"]')).toBe("Só as teclas de F1 a F24 podem ser o atalho.");
    expect(press("Tab")).toBe(false);
    expect(press("Shift")).toBe(false);
    expect(api.save).toHaveBeenCalledOnce();
  });

  it("S5 says that it is reading and that it failed", async () => {
    const api = server();
    let fail: (error: Error) => void = () => undefined;
    api.settings.mockImplementationOnce(() => new Promise((_resolve, reject) => (fail = reject)));
    await draw(api);
    await until(() => expect(id("voice-loading")).not.toBeNull());
    expect(titles()).toEqual([]);
    fail(new Error("boom"));
    await until(() => expect(text('[data-testid="voice-load-error"]')).toContain("boom"));
    expect(id("voice-load-error")!.matches('[role="alert"]') || id("voice-load-error")!.querySelector('[role="alert"]')).toBeTruthy();
    await click(button("voice-retry"));
    await until(() => expect(id("voice-health")).not.toBeNull());
    await settle();
  });

  it("C9 has every text in the two languages", async () => {
    const keys = (value: object, path = ""): string[] =>
      Object.entries(value).flatMap(([key, item]) =>
        typeof item === "object" ? keys(item, `${path}${key}.`) : [`${path}${key}`]
      );
    expect(keys(en).sort()).toEqual(keys(pt).sort());
    const api = server();
    api.card = { vendor: "nvidia", name: "RTX", computeCapability: 8 };
    api.set({ backend: "whisper" });
    api.rows = [{ id: "for-os", ok: true, level: "error", detail: "voice.health.forOs.present" }];
    for (const language of ["pt", "en"]) {
      await open(api, language);
      await until(() => expect(titles()).toHaveLength(6));
      expect(document.body.textContent).not.toMatch(/voice\.[a-z]/i);
      close();
    }
    const values = Object.values(keys(pt)).map((key) =>
      key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], pt)
    );
    for (const label of [
      "Mecanismo de reconhecimento",
      "Endpoint compatível com OpenAI",
      "Referência da credencial",
      "Parar após silêncio (segundos)",
      "Limiar de ruído (nível do microfone)",
      "Restaurar padrões",
      "Aceleração por GPU",
      "Acelera a transcrição local do Whisper com uma GPU NVIDIA CUDA ou Vulkan. O Parakeet sempre roda no processador.",
      "Dispositivo de entrada",
      "Padrão do sistema",
      "Cancelamento de eco",
      "Redução de ruído",
      "Controle automático de ganho",
      "Normalizar volume",
      "O microfone, o volume e os filtros não mudam o reconhecimento do navegador, que ouve o microfone padrão por conta própria.",
      "Testar captura",
      "Grava uma amostra e mostra a transcrição aqui. A barra se move com sua voz quando o mecanismo é local.",
      "Gravar teste",
      "Atalho",
      "Atalho de teclado para iniciar e parar o ditado.",
    ])
      expect(values).toContain(label);
    expect(pt.voice.microphone.volume).toBe("Volume do microfone · {percent}%");
  });

  it("C10 draws the card only when there is one", async () => {
    const api = server();
    api.set({ backend: "whisper" });
    await open(api);
    expect(id("voice-gpu")).toBeNull();
    api.card = { vendor: "nvidia", name: "NVIDIA GeForce RTX 5060 Ti", computeCapability: 8 };
    api.gpuView = { ...api.gpuView, sizeBytes: 100_000_000 };
    await restart(api, {});
    await until(() => expect(labels("voice-gpu")).toEqual(["NVIDIA GeForce RTX 5060 Ti · 100 MB"]));
    expect(isOn()).toBe(false);
    expect(gpuSwitch().getAttribute("role")).toBe("switch");
  });

  it("C11 shows the driver being installed", async () => {
    const api = server();
    api.set({ backend: "whisper" });
    api.card = { vendor: "nvidia", name: "RTX", computeCapability: 8 };
    await open(api);
    await until(() => expect(id("voice-gpu")).not.toBeNull());
    api.setGpu.mockImplementationOnce(async () => {
      api.gpuView = { ...api.gpuView, enabled: true, state: "downloading", progress: 0.4 };
      return {};
    });
    await click(gpuSwitch());
    expect(api.setGpu).toHaveBeenCalledWith(true);
    expect(text('[data-testid="voice-gpu"] [role="status"]')).toContain("40%");
    await until(() => expect(isOn()).toBe(false));
    api.gpuView = {
      variants: ["cuda", "vulkan"],
      enabled: true,
      variant: "vulkan",
      state: "ready",
      failures: [{ variant: "cuda", reason: "libcudart.so is missing" }],
    };
    await until(() => expect(isOn()).toBe(true));
    const card = text('[data-testid="voice-gpu"]');
    expect(card).toContain("NVIDIA CUDA falhou: libcudart.so is missing");
    expect(card).toContain("Em uso: Vulkan");
  });

  it("C12 downloads, activates and removes a model", async () => {
    const api = server();
    api.set({ backend: "whisper" });
    await open(api);
    const row = () => id("voice-model-small")!;
    const to = (state: string, progress?: number) => async () => {
      api.items = [model("small", state, { state: { id: "small", state, progress } })];
      return {};
    };
    api.installModel.mockImplementationOnce(to("downloading", 0.4));
    await click(button("voice-model-download", row()));
    expect(api.installModel).toHaveBeenCalledWith("small");
    expect(row().textContent).toContain("40%");
    // The button used is gone: the keyboard stays in the row.
    await until(() => expect(document.activeElement).toBe(button("voice-model-cancel", row())));
    api.cancelModel.mockImplementationOnce(to("absent"));
    await click(button("voice-model-cancel", row()));
    expect(api.cancelModel).toHaveBeenCalledWith("small");
    api.installModel.mockImplementationOnce(to("ready"));
    await click(button("voice-model-download", row()));
    await click(button("voice-model-activate", row()));
    expect(api.save).toHaveBeenCalledWith({ whisperModel: "small", backend: "whisper" });

    expect(api.removeModel).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(false);
    await click(button("voice-model-remove", row()));
    expect(api.removeModel).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(true);
    await click(button("voice-model-remove", row()));
    expect(confirm).toHaveBeenLastCalledWith("Remover", expect.stringContaining("Whisper Pequeno"));
    expect(api.removeModel).toHaveBeenCalledWith("small");
  });

  it("C12b shows the model as active while it downloads and offers the OpenWhispr import", async () => {
    const api = server();
    api.set({ backend: "whisper" });
    api.items = [model("turbo", "absent", { importable: true })];
    await open(api);
    const row = () => id("voice-model-turbo")!;
    expect(button("voice-model-import", row())!.textContent!.trim()).toBe("Importar do OpenWhispr");
    api.installModel.mockImplementationOnce(async () => {
      api.set({ backend: "whisper", whisperModel: "turbo" });
      api.items = [model("turbo", "downloading", { state: { id: "turbo", state: "downloading", progress: 0.3 } })];
      return {};
    });
    await click(button("voice-model-download", row()));
    // Selected at the click, the active badge shows while it downloads.
    await until(() => expect(row().querySelector('[data-testid="voice-model-active-now"]')).not.toBeNull());
    expect(row().textContent).toContain("Ativo");
    expect(api.installModel).toHaveBeenCalledWith("turbo");
    close();
    api.items = [model("turbo", "absent", { importable: true })];
    await open(api);
    await click(button("voice-model-import", id("voice-model-turbo")!));
    await until(() => expect(api.importModel).toHaveBeenCalledWith("turbo"));
  });

  const whisper = (ready: string[], language = "pt", backend = "whisper") => {
    const api = server();
    api.set({ backend });
    api.items = ["tiny", "small", "turbo", "parakeet-tdt-0.6b-v3"].map((name) =>
      model(name, ready.includes(name) ? "ready" : "absent")
    );
    return open(api, language);
  };
  const dialog = (): HTMLElement | null => find('[role="dialog"]');
  /** Presses "Baixar" of a row as a user does, with the focus on it. */
  const download = async (name: string): Promise<void> => {
    const trigger = button("voice-model-download", id(`voice-model-${name}`)!);
    trigger.focus();
    await click(trigger);
  };

  it("R1 asks before it downloads another Whisper model", async () => {
    let api = await whisper(["small", "parakeet-tdt-0.6b-v3"]);
    await download("turbo");
    expect(dialog()!.getAttribute("aria-label")).toBe("Substituir modelos do Whisper?");
    expect(dialog()!.textContent).toContain(
      "Você já tem o modelo Whisper Pequeno instalado. Deseja removê-lo quando o novo terminar de baixar?"
    );
    expect(dialog()!.textContent).toContain("Se o download falhar, nada é removido.");
    expect(api.installModel).not.toHaveBeenCalled();

    close();
    await whisper(["tiny", "small"]);
    await download("turbo");
    expect(dialog()!.textContent).toContain(
      "Você já tem outros modelos do Whisper instalados: Whisper Minúsculo, Whisper Pequeno. Deseja removê-los quando o novo terminar de baixar?"
    );

    for (const [ready, name] of [[["parakeet-tdt-0.6b-v3"], "turbo"], [["small"], "parakeet-tdt-0.6b-v3"]] as const) {
      close();
      api = await whisper([...ready], "pt", name === "turbo" ? "whisper" : "parakeet");
      await download(name);
      expect(dialog()).toBeNull();
      expect(api.installModel).toHaveBeenLastCalledWith(name);
    }
  });

  it("R2 downloads with the answer of the user", async () => {
    const api = await whisper(["tiny", "small"]);
    const trigger = () => button("voice-model-download", id("voice-model-turbo")!);
    for (const shut of [
      () => button("dialog-close").click(),
      () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
      () => dialog()!.parentElement!.click(),
    ]) {
      await download("turbo");
      shut();
      await settle();
      expect(dialog()).toBeNull();
      expect(document.activeElement).toBe(trigger());
    }
    expect(api.installModel).not.toHaveBeenCalled();

    await download("turbo");
    expect(button("voice-replace-remove").textContent!.trim()).toBe("Baixar e remover (975 MB)");
    expect(button("voice-replace-keep").textContent!.trim()).toBe("Baixar e manter");
    await click(button("voice-replace-keep"));
    expect(api.installModel).toHaveBeenLastCalledWith("turbo", undefined);
    expect(dialog()).toBeNull();

    api.installModel.mockImplementationOnce(async () => {
      api.items = [model("tiny", "ready"), model("small", "ready"), model("turbo", "downloading")];
      return {};
    });
    await download("turbo");
    await click(button("voice-replace-remove"));
    expect(api.installModel).toHaveBeenLastCalledWith("turbo", ["tiny", "small"]);
    await until(() => expect(document.activeElement).toBe(button("voice-model-cancel", id("voice-model-turbo")!)));
    // The server ends: the old rows offer the download again and the new one took the place.
    api.set({ backend: "whisper", whisperModel: "turbo" });
    api.items = [model("tiny"), model("small"), model("turbo", "ready")];
    await until(() => {
      expect(id("voice-model-small")!.querySelector('[data-testid="voice-model-download"]')).not.toBeNull();
      expect(id("voice-model-turbo")!.textContent).toContain("Ativo");
    });
  });

  it("R6 reads the models until a removal that waits ends", async () => {
    const api = await whisper([]);
    close();
    api.items = [model("small", "ready", { removing: true }), model("turbo", "ready")];
    await open(api);
    api.items = [model("small"), model("turbo", "ready")];
    await until(() => expect(id("voice-model-small")!.querySelector('[data-testid="voice-model-download"]')).not.toBeNull());
    await settle();
    const reads = api.models.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 1300));
    expect(api.models).toHaveBeenCalledTimes(reads);
  });

  it("C13 activates a Whisper model; the Parakeet one is active with its engine", async () => {
    const api = server();
    api.set({ backend: "whisper" });
    api.items = [model("small", "ready"), model("parakeet-tdt-0.6b-v3", "ready")];
    await open(api);
    await click(button("voice-model-activate", id("voice-model-small")!));
    expect(api.save).toHaveBeenLastCalledWith({ whisperModel: "small", backend: "whisper" });
    expect(id("voice-model-small")!.querySelector('[data-testid="voice-model-activate"]')).toBeNull();

    await restart(api, { backend: "parakeet" });
    const row = id("voice-model-parakeet-tdt-0.6b-v3")!;
    expect(row.textContent).toContain("Ativo");
    expect(row.querySelector('[data-testid="voice-model-activate"]')).toBeNull();
  });

  it("C14 draws the health rows", async () => {
    const api = server();
    api.rows = [
      { id: "for-os", ok: true, level: "error", detail: "voice.health.forOs.present" },
      { id: "whisper-engine", ok: false, level: "warn", detail: "voice.health.engine.missing", fix: { kind: "install" } },
      { id: "gpu", ok: false, level: "warn", detail: "voice.health.gpu.missingLibrary", fix: { kind: "admin", command: "sudo apt-get install -y libvulkan1" } },
      { id: "ffmpeg", ok: false, level: "error", detail: "voice.health.ffmpeg.missing", fix: { kind: "manual", command: "brew install ffmpeg" } },
    ];
    api.set({ backend: "whisper", gpuEnabled: true });
    await open(api);
    const row = (name: string) => id(`voice-health-${name}`)!;
    const state = (name: string) => row(name).querySelector('[data-testid="voice-health-state"]')!.textContent!.trim();
    expect(["whisper-engine", "gpu"].map(state)).toEqual(["Atenção", "Atenção"]);
    expect(button("voice-health-fix", row("whisper-engine")).textContent!.trim()).toBe("Instalar");
    expect(button("voice-health-fix", row("gpu")).textContent!.trim()).toBe("Rodar com direitos de administrador");
    await click(button("voice-health-fix", row("whisper-engine")));
    expect(api.fix).toHaveBeenCalledWith("whisper-engine");
    await restart(api, { backend: "native" });
    expect(["for-os", "ffmpeg"].map(state)).toEqual(["Ok", "Falta"]);
    expect(row("for-os").querySelector("button")).toBeNull();
    expect(row("ffmpeg").querySelector("code")!.textContent).toBe("brew install ffmpeg");
    expect(button("voice-health-copy", row("ffmpeg")).textContent!.trim()).toBe("Copiar comando");
  });

  it("C15 gives the command when the password was not given", async () => {
    for (const [code, reason] of [["declined", "A senha de administrador não foi informada."], ["unavailable", "Não foi possível pedir a senha de administrador nesta máquina."]] as const) {
      const api = server();
      api.set({ backend: "whisper" });
      api.rows = [
        {
          id: "gpu",
          ok: false,
          level: "warn",
          detail: "voice.health.gpu.missingLibrary",
          fix: { kind: "admin", command: "sudo apt-get install -y libvulkan1" },
          install: { id: "voice.libs.vulkan", state: "failed", code, manualCommand: "sudo apt-get install libvulkan1" },
        },
      ];
      await open(api);
      expect(text('[data-testid="voice-health-gpu"] [role="alert"]')).toBe(reason);
      expect(id("voice-health-gpu")!.querySelector("code")!.textContent).toBe("sudo apt-get install libvulkan1");
      await click(button("voice-health-copy"));
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith("sudo apt-get install libvulkan1");
      expect(button("voice-health-copy").textContent!.trim()).toBe("Copiado");
      close();
    }
  });

  it("C16 asks only while something runs", async () => {
    const running: VoiceHealthRow = { id: "whisper-engine", ok: false, level: "warn", detail: "d", install: { id: "x", state: "downloading", progress: 0.1 } };
    for (const end of ["ends", "closes"]) {
      const api = server();
      api.set({ backend: "whisper" });
      api.rows = [running];
      await draw(api);
      vi.useFakeTimers();
      try {
        for (let turn = 0; turn < 20; turn += 1) {
          fixture!.detectChanges();
          await vi.advanceTimersByTimeAsync(1);
        }
        const asked = api.health.mock.calls.length;
        await vi.advanceTimersByTimeAsync(2000);
        expect(api.health.mock.calls.length).toBe(asked + 2);
        if (end === "ends") api.rows = [{ ...running, ok: true, install: undefined }];
        else close();
        await vi.advanceTimersByTimeAsync(1500);
        const after = api.health.mock.calls.length;
        await vi.advanceTimersByTimeAsync(5000);
        expect(api.health.mock.calls.length).toBe(after);
      } finally {
        vi.useRealTimers();
      }
      if (end === "ends") {
        await settle();
        close();
      }
    }
  });

  it("C17 lists the microphones", async () => {
    const api = server();
    api.set({ device: "Old mic" });
    await open(api);
    expect((await optionsOf("device")).map((option) => option.textContent!.trim())).toEqual([
      "Padrão do sistema",
      "USB mic",
      "Webcam mic",
      "Old mic — indisponível",
    ]);
  });

  it("C17 saves each control of the microphone", async () => {
    const api = await open();
    await pick("device", "USB mic");
    expect(api.save).toHaveBeenLastCalledWith({ device: "USB mic" });
    for (const [field, on] of [["echoCancellation", true], ["noiseSuppression", true], ["autoGainControl", false], ["normalize", false]] as const) {
      await click(inner(`voice-${field}`));
      expect(api.save).toHaveBeenLastCalledWith({ [field]: on });
    }
    const slider = inner("voice-gain");
    slider.value = "250";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    slider.dispatchEvent(new Event("change", { bubbles: true }));
    await settle();
    expect(api.save).toHaveBeenLastCalledWith({ gain: 2.5 });
    expect(labels("voice-microphone")).toContain("Volume do microfone · 250%");
  });

  it("C19 opens the microphone only for the card of the microphone", async () => {
    await open();
    expect(browser.getUserMedia).toHaveBeenCalledOnce();
    expect(browser.recorders).toBe(0);
  });

  it("C20 tests the chosen engine", async () => {
    const api = await open();
    let answer: (value: { text: string; engine: string }) => void = () => undefined;
    api.transcribe.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    browser.level = 0.05;
    await click(button("voice-test-start"));
    await until(() => expect(text('[data-testid="voice-test-status"]')).toBe("Gravando · Whisper local"));
    const bar = () => id("voice-test-level")!.querySelector('[role="progressbar"]') ?? id("voice-test-level")!;
    await until(() => expect(bar().getAttribute("aria-valuenow")).toBe("40"));
    button("voice-test-stop").click();
    await until(() => expect(text('[data-testid="voice-test-status"]')).toBe("Processando áudio…"));
    await until(() => expect(api.transcribe).toHaveBeenCalled());
    answer({ text: "olá mundo", engine: "whisper" });
    await until(() => expect(find<HTMLTextAreaElement>('[data-testid="voice-test-result"]')?.value).toBe("olá mundo"));
    expect(text('[data-testid="voice-test-status"]')).toBe("Mecanismo: Whisper local");
  });

  it("C21 tests the recognition of the browser", async () => {
    const api = server();
    api.resolved = "browser";
    await open(api);
    browser.getUserMedia.mockClear();
    await click(button("voice-test-start"));
    browser.speeches.at(-1)!.say("bom", "dia");
    await until(() => expect(text('[data-testid="voice-test-live"]')).toBe("Ouvindo agora: bom dia"));
    await click(button("voice-test-stop"));
    await until(() => expect(find<HTMLTextAreaElement>('[data-testid="voice-test-result"]')?.value).toBe("bom dia"));
    // The language of the application, and one microphone for the level only, on the system default.
    expect(browser.speeches.at(-1)!.lang).toBe("pt");
    expect(browser.getUserMedia).toHaveBeenCalledOnce();
    expect(browser.recorders).toBe(0);
    expect(api.transcribe).not.toHaveBeenCalled();
  });

  it("C23 says what is wrong with the microphone", async () => {
    const api = await open();
    const shown: string[] = [];
    const attempt = async (arrange: () => void, after: () => Promise<void> = async () => undefined) => {
      close();
      vi.unstubAllGlobals();
      browser = fakeBrowser();
      api.resolved = "whisper";
      arrange();
      await open(api);
      await click(button("voice-test-start"));
      await after();
      await until(() => expect(id("voice-test-error")).not.toBeNull());
      shown.push(text('[data-testid="voice-test-error"]'));
    };
    const named = (name: string) => Object.assign(new Error(name), { name });
    await attempt(() => browser.getUserMedia.mockRejectedValue(named("NotAllowedError")));
    await attempt(() => browser.getUserMedia.mockRejectedValue(named("NotFoundError")));
    await attempt(() => undefined, async () => browser.tracks.at(-1)!.end());
    await attempt(() => vi.stubGlobal("isSecureContext", false));
    await attempt(() => {
      api.resolved = "browser";
      vi.stubGlobal("SpeechRecognition", undefined);
    });
    await attempt(
      () => api.transcribe.mockRejectedValue(new Error("no model")),
      async () => click(button("voice-test-stop"))
    );
    const catalogue = pt.voice.capture;
    expect(shown).toEqual([
      catalogue.denied,
      catalogue.missing,
      catalogue.interrupted,
      catalogue.notSecure,
      catalogue.noRecognition,
      "O servidor recusou a transcrição: no model",
    ]);
  });

  it("C25 releases the microphone on Escape and when the section closes", async () => {
    const api = await open();
    await click(button("voice-test-start"));
    await until(() => expect(id("voice-test-stop")).not.toBeNull());
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await settle();
    expect(browser.tracks.at(-1)!.stop).toHaveBeenCalled();
    expect(id("voice-test-start")).not.toBeNull();
    await click(button("voice-test-start"));
    await until(() => expect(id("voice-test-stop")).not.toBeNull());
    const track = browser.tracks.at(-1)!;
    close();
    expect(track.stop).toHaveBeenCalled();
    expect(api.transcribe).not.toHaveBeenCalled();
  });

  it("C26 never writes in the chat", async () => {
    await open();
    const insert = vi.spyOn(TestBed.inject(DcfHarnessComposerInsertService), "insert");
    await click(button("voice-test-start"));
    await until(() => expect(id("voice-test-stop")).not.toBeNull());
    await click(button("voice-test-stop"));
    await until(() => expect(id("voice-test-result")).not.toBeNull());
    expect(insert).not.toHaveBeenCalled();
  });

  const status = (): string => text('[data-testid="voice-test-status"]');

  it("C20 names the engine that answered", async () => {
    const api = await open();
    api.resolved = "parakeet";
    await click(button("voice-test-start"));
    await until(() => expect(status()).toBe("Gravando · Parakeet local"));
    await click(button("voice-test-stop"));
    await until(() => expect(id("voice-test-result")).not.toBeNull());
    expect(status()).toBe("Mecanismo: Whisper local");
  });

  it("C20 waits for the choice just made to be saved", async () => {
    const api = await open();
    api.status.mockClear();
    let saved: () => void = () => undefined;
    api.save.mockImplementationOnce(async (patch) => {
      await new Promise<void>((resolve) => (saved = resolve));
      api.set(patch);
      api.resolved = "parakeet";
      return { ...api.stored() };
    });
    await pick("backend", "Parakeet local");
    await click(button("voice-test-start"));
    expect(api.status).not.toHaveBeenCalled();
    saved();
    await until(() => expect(status()).toBe("Gravando · Parakeet local"));
  });

  it("C23 does not test a refused choice, and says why", async () => {
    const api = await open();
    api.save.mockRejectedValueOnce(new Error("A remote backend requires a transcription endpoint"));
    await pick("backend", "Compatível com OpenAI");
    api.status.mockClear();
    browser.getUserMedia.mockClear();
    await click(button("voice-test-start"));
    await until(() =>
      expect(text('[data-testid="voice-test-error"]')).toBe(
        "O teste usa o que está salvo, e uma escolha foi recusada: A remote backend requires a transcription endpoint"
      )
    );
    expect(browser.getUserMedia).not.toHaveBeenCalled();
    expect(api.status).not.toHaveBeenCalled();
  });

  it("C23 translates the reason inside a refusal of the server", async () => {
    const api = await open();
    api.transcribe.mockRejectedValue(new Error("The engine Whisper is not usable: voice.engine.noModel"));
    await click(button("voice-test-start"));
    await until(() => expect(id("voice-test-stop")).not.toBeNull());
    await click(button("voice-test-stop"));
    await until(() => expect(text('[data-testid="voice-test-error"]')).toContain("not usable: O modelo não está instalado."));
  });

  it("C25 keeps the keyboard in the card after Escape", async () => {
    await open();
    await click(button("voice-test-start"));
    await until(() => expect(id("voice-test-stop")).not.toBeNull());
    button("voice-test-stop").focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await settle();
    await until(() => expect(document.activeElement).toBe(button("voice-test-start")));
  });

  const devices = async (): Promise<string[]> => (await optionsOf("device")).map((option) => option.textContent!.trim());
  const lit = (): number => all('[data-testid="voice-device-level"] [data-active="true"]').length;
  const live = () => browser.tracks.filter((track) => !track.stop.mock.calls.length);
  const opened = async (count: number): Promise<void> => {
    await until(() => expect(browser.getUserMedia).toHaveBeenCalledTimes(count));
    await settle();
  };
  const listed = (...labels: string[]) =>
    browser.enumerateDevices.mockImplementation(async () =>
      labels.map((label, at) => ({ kind: "audioinput", deviceId: `id-${at}`, label }))
    );
  const hide = async (hidden: boolean): Promise<void> => {
    Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
  };
  const go = async (url: string): Promise<void> => {
    await TestBed.inject(Router).navigateByUrl(url);
    await settle();
  };

  it("M1 opens the chosen microphone when the card is drawn and lists again", async () => {
    await open();
    await opened(1);
    expect(browser.getUserMedia.mock.calls[0][0].audio).not.toHaveProperty("deviceId");
    expect(browser.recorders).toBe(0);
    expect(browser.enumerateDevices.mock.invocationCallOrder.at(-1)!).toBeGreaterThan(
      browser.getUserMedia.mock.invocationCallOrder[0]
    );
    close();
    browser.getUserMedia.mockClear();
    const api = server();
    api.set({ device: "USB mic" });
    await open(api);
    await until(() =>
      expect(browser.getUserMedia).toHaveBeenLastCalledWith({
        audio: expect.objectContaining({ deviceId: { exact: "usb" } }),
        video: false,
      })
    );
    await settle();
    expect(live()).toHaveLength(1);
  });

  it("M2 lists the microphones by name", async () => {
    browser.enumerateDevices.mockImplementation(async () => [
      { kind: "audioinput", deviceId: "default", label: "Default - USB mic" },
      { kind: "audioinput", deviceId: "communications", label: "Communications - USB mic" },
      { kind: "audioinput", deviceId: "", label: "" },
      { kind: "audioinput", deviceId: "usb", label: "USB mic" },
      { kind: "audioinput", deviceId: "other", label: "" },
    ]);
    await open();
    expect(await devices()).toEqual(["Padrão do sistema", "USB mic", "Microfone sem nome"]);
    close();
    listed();
    await open();
    expect(await devices()).toEqual(["Padrão do sistema — indisponível"]);
  });

  it("M3 lights the bars by the level", async () => {
    const every = vi.spyOn(globalThis, "setInterval");
    browser.level = 0;
    await open();
    expect(every.mock.calls.some(([, ms]) => ms === 50)).toBe(true);
    const meter = find('[data-testid="voice-device-level"]')!;
    expect([meter.getAttribute("role"), meter.getAttribute("aria-label"), meter.children.length]).toEqual([
      "img",
      "Nível de entrada",
      8,
    ]);
    for (const [level, bars] of [
      [0, 0],
      [0.05, 2],
      [0.2, 8],
      [1, 8],
    ]) {
      browser.level = level;
      await new Promise((resolve) => setTimeout(resolve, 120));
      fixture!.detectChanges();
      expect(lit()).toBe(bars);
    }
    every.mockRestore();
  });

  it("M4 changes the microphone and opens nothing for another field", async () => {
    const api = await open();
    await opened(1);
    const first = browser.tracks.at(-1)!;
    await pick("device", "USB mic");
    expect(api.save).toHaveBeenLastCalledWith({ device: "USB mic" });
    await until(() => expect(first.stop).toHaveBeenCalled());
    await until(() =>
      expect(browser.getUserMedia).toHaveBeenLastCalledWith({
        audio: expect.objectContaining({ deviceId: { exact: "usb" } }),
        video: false,
      })
    );
    await settle();
    expect(live()).toHaveLength(1);
    const calls = browser.getUserMedia.mock.calls.length;
    await click(inner("voice-echoCancellation"));
    expect(api.save).toHaveBeenLastCalledWith({ echoCancellation: true });
    expect(browser.getUserMedia).toHaveBeenCalledTimes(calls);
  });

  it("M5 follows the volume while it is open", async () => {
    const api = await open();
    await opened(1);
    const slider = inner("voice-gain");
    slider.value = "250";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    slider.dispatchEvent(new Event("change", { bubbles: true }));
    await settle();
    expect(api.save).toHaveBeenLastCalledWith({ gain: 2.5 });
    expect(browser.gains.at(-1)!.value).toBe(2.5);
    expect(browser.getUserMedia).toHaveBeenCalledOnce();
  });

  it("M6 follows the devices that come and go", async () => {
    const api = server();
    api.set({ device: "USB mic" });
    await open(api);
    expect(await devices()).toEqual(["Padrão do sistema", "USB mic", "Webcam mic"]);
    combo("device").click();
    await settle();
    listed("Webcam mic", "New mic");
    browser.deviceChange();
    await settle();
    expect(await devices()).toEqual(["Padrão do sistema", "Webcam mic", "New mic", "USB mic — indisponível"]);
  });

  it("M7 releases the microphone when nobody looks", async () => {
    try {
      await open();
      await opened(1);
      await hide(true);
      expect(live()).toHaveLength(0);
      await hide(false);
      await opened(2);
      expect(live()).toHaveLength(1);
      // At once, with no change detection: the page left behind is detached from it.
      await TestBed.inject(Router).navigateByUrl("/another");
      expect(live()).toHaveLength(0);
      await settle();
      await go("/");
      await opened(3);
      expect(live()).toHaveLength(1);

      // A permission given after the page was hidden, or the section left.
      for (const leave of [() => hide(true), () => go("/another"), async () => close()]) {
        close();
        Object.defineProperty(document, "hidden", { value: false, configurable: true });
        const give = browser.holdPermission();
        await open();
        await leave();
        give();
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(live()).toHaveLength(0);
      }
    } finally {
      await new Promise((resolve) => setTimeout(resolve));
      Object.defineProperty(document, "hidden", { value: false, configurable: true });
    }
  });

  it("M8 says what is wrong in the card", async () => {
    const named = (name: string) => Object.assign(new Error(name), { name });
    for (const [arrange, key] of [
      [() => browser.getUserMedia.mockRejectedValue(named("NotAllowedError")), "denied"],
      [() => browser.getUserMedia.mockRejectedValue(named("NotFoundError")), "missing"],
      [() => vi.stubGlobal("isSecureContext", false), "notSecure"],
    ] as const) {
      close();
      vi.unstubAllGlobals();
      browser = fakeBrowser();
      arrange();
      const api = await open();
      await until(() => expect(text('[data-testid="voice-microphone"] [role="alert"]')).toBe(pt.voice.capture[key]));
      await click(inner("voice-echoCancellation"));
      expect(api.save).toHaveBeenLastCalledWith({ echoCancellation: true });
    }
  });

  it("M9 says when the filters do not apply", async () => {
    const note = () => text('[data-testid="voice-microphone"]').includes(pt.voice.microphone.note);
    const api = server();
    for (const [backend, resolved, shown] of [
      ["browser", "browser", true],
      ["native", "browser", true],
      ["native", "whisper", false],
      ["whisper", "whisper", false],
    ] as const) {
      api.resolved = resolved;
      close();
      api.set({ backend });
      await open(api);
      await settle();
      expect(note()).toBe(shown);
    }
  });

  it("M21 chooses the way of the shortcut", async () => {
    const api = await open();
    expect(labels("voice-shortcut")).toContain("Modo do atalho");
    const options = await optionsOf("shortcutMode");
    expect(options.map((option) => option.textContent!.trim())).toEqual(["Tocar para iniciar e parar", "Segurar para falar"]);
    combo("shortcutMode").click();
    await settle();

    // The button of the chat, drawn before the choice is made.
    const chat = TestBed.createComponent(DcfHarnessVoiceMicButtonComponent);
    document.body.appendChild(chat.nativeElement);
    const key = async (type: "keydown" | "keyup") => {
      document.dispatchEvent(new KeyboardEvent(type, { code: "F8", cancelable: true }));
      await settle();
      chat.detectChanges();
    };
    const recording = () => chat.nativeElement.querySelector('[data-testid="voice-capture-bar"]') !== null;
    try {
      await settle();
      await pick("shortcutMode", "Segurar para falar");
      expect(api.save).toHaveBeenLastCalledWith({ shortcutMode: "hold" });
      await key("keydown");
      expect(recording()).toBe(true);
      await key("keyup");
      expect(recording()).toBe(false);

      await click(button("voice-shortcut-restore"));
      expect(api.save).toHaveBeenLastCalledWith({ shortcut: "F8", shortcutMode: "toggle" });
      await key("keydown");
      await key("keyup");
      expect(recording()).toBe(true);
    } finally {
      chat.destroy();
      workspaceComposerMicExpanded.set(false);
    }
  });

  /** The settings row with this label. */
  const row = (label: string): HTMLElement =>
    all('[data-testid="settings-item"]').find(
      (item) => item.querySelector('[data-testid="settings-item-label"]')!.textContent!.trim() === label
    )!;
  const badges = (label: string): string[] => all("[data-engine]", row(label)).map((badge) => badge.textContent!.trim());

  it("N9 tests the capture under the language", async () => {
    await open();
    const shown = labels("voice-recognition");
    const at = shown.indexOf("Idioma");
    expect(shown.slice(at, at + 3)).toEqual(["Idioma", "Testar captura", "Palavras-chave"]);
    expect(id("voice-recognition")!.querySelector('[data-testid="voice-test"]')).not.toBeNull();
    expect(id("voice-test")!.querySelector('[data-testid="settings-card-title"], .dcf-card')).toBeNull();
    expect(titles()).not.toContain("Testar captura");
    expect(button("voice-test-start")).not.toBeNull();
  });

  it("N10 names the engine as soon as it is chosen", async () => {
    const api = server();
    api.resolved = "";
    api.set({ backend: "parakeet" });
    await open(api);
    await until(() => expect(status()).toBe("Mecanismo: Parakeet local"));

    await pick("backend", "Whisper local");
    expect(status()).toBe("Mecanismo: Whisper local");
    // The server answers that the browser takes its place.
    api.resolved = "browser";
    await pick("backend", "Compatível com OpenAI");
    await until(() => expect(status()).toBe("Mecanismo: Reconhecimento do navegador"));
    api.resolved = "";

    // A test that is recording is cancelled.
    await click(button("voice-test-start"));
    await until(() => expect(id("voice-test-stop")).not.toBeNull());
    const track = browser.tracks.at(-1)!;
    await pick("backend", "Parakeet local");
    expect(track.stop).toHaveBeenCalled();
    expect(id("voice-test-stop")).toBeNull();
    expect(status()).toBe("Mecanismo: Parakeet local");
    expect(api.transcribe).not.toHaveBeenCalled();

    // And the text of the engine before goes away.
    await click(button("voice-test-start"));
    await until(() => expect(id("voice-test-stop")).not.toBeNull());
    await click(button("voice-test-stop"));
    await until(() => expect(id("voice-test-result")).not.toBeNull());
    await pick("backend", "Whisper local");
    expect(id("voice-test-result")).toBeNull();
    expect(status()).toBe("Mecanismo: Whisper local");

    // The server resolves another engine after a test: the engine of that test is not named any more.
    await click(button("voice-test-start"));
    await until(() => expect(id("voice-test-stop")).not.toBeNull());
    await click(button("voice-test-stop"));
    await until(() => expect(id("voice-test-result")).not.toBeNull());
    api.resolved = "browser";
    await TestBed.inject(DcfHarnessVoiceSettingsService).save({ whisperModel: "small" });
    await until(() => expect(status()).toBe("Mecanismo: Reconhecimento do navegador"));
  });

  it("N11 shows the engines of each option", async () => {
    await open();
    const recorded = ["for-os", "Whisper", "Parakeet", "OpenAI"];
    expect(VOICE_OPTION_ENGINES["keywords"]).toEqual(["native"]);
    for (const label of [
      "Dispositivo de entrada",
      "Volume do microfone · 100%",
      "Cancelamento de eco",
      "Redução de ruído",
      "Controle automático de ganho",
      "Normalizar volume",
      "Limiar de ruído (nível do microfone)",
    ])
      expect([label, badges(label)]).toEqual([label, recorded]);
    expect(badges("Palavras-chave")).toEqual(["for-os"]);
    expect(badges("Idioma")).toEqual(["for-os", "Navegador", "Whisper", "OpenAI"]);
    expect(badges("Mecanismo de reconhecimento")).toEqual([]);
    expect(badges("Parar após silêncio (segundos)")).toEqual([]);
    // Under the text of the row, not beside the control.
    const helper = row("Idioma").querySelector('[data-testid="settings-item-helper"]')!;
    expect(helper.nextElementSibling!.tagName.toLowerCase()).toBe("ngx-decaf-harness-voice-engine-badges");
  });

  it("N12 says the engines in words", async () => {
    for (const [language, label, phrase] of [
      ["pt", "Idioma", "Vale para: for-os, Navegador, Whisper, OpenAI"],
      ["en", "Language", "Applies to: for-os, Browser, Whisper, OpenAI"],
    ] as const) {
      await open(server(), language);
      const host = row(label).querySelector<HTMLElement>("ngx-decaf-harness-voice-engine-badges")!;
      expect(host.querySelector(".sr-only")!.textContent!.trim()).toBe(phrase);
      for (const badge of all("[data-engine]", host)) expect(badge.closest('[aria-hidden="true"]')).not.toBeNull();
      close();
    }
  });

  const composed = (reason: string): string => `${reason} Usando o reconhecimento do navegador.`;
  const NO_PORTUGUESE = "O for-os não reconhece português.";
  /** The server says that the browser takes the place of the chosen engine. */
  const replaced = (backend = "native", key = "voice.engine.noLanguage") => {
    const api = server();
    api.set({ backend });
    api.resolved = "browser";
    api.fallback = key;
    return api;
  };
  const drawMic = async () => {
    const chat = TestBed.createComponent(DcfHarnessVoiceMicButtonComponent);
    document.body.appendChild(chat.nativeElement);
    const refresh = async () => {
      await settle();
      chat.detectChanges();
    };
    await refresh();
    const host = chat.nativeElement as HTMLElement;
    return {
      chat,
      refresh,
      tooltip: () => {
        host.querySelector('.dcf-tooltip-parent')!.dispatchEvent(new MouseEvent('mouseenter'));
        return host.querySelector('.dcf-tooltip')!.textContent!.trim();
      },
      press: async () => {
        host.querySelector<HTMLButtonElement>('[data-testid="chat-mic-button"] button')!.click();
        await refresh();
      },
      stop: async () => {
        host.querySelector<HTMLButtonElement>('[data-testid="voice-capture-stop"] button')!.click();
        await refresh();
      },
      recording: () => host.querySelector('[data-testid="voice-capture-bar"]') !== null,
    };
  };

  it("P6 tells the language of the application", async () => {
    const asked: string[] = [];
    const answer = vi.fn(async (url: string) => {
      asked.push(url);
      return { ok: true, status: 200, json: async () => ({ enabled: true, resolved: "native", engines: [], text: "x" }) };
    });
    let locale: string | undefined = "pt-BR";
    const client = new VoiceClient({ baseUrl: "http://h", fetchImpl: answer as never, locale: () => locale });
    await client.status();
    await client.transcribe(new Int16Array(2));
    await client.settings();
    locale = "en";
    await client.status();
    locale = undefined;
    await client.status();
    expect(asked).toEqual([
      "http://h/voice/status?locale=pt-BR",
      "http://h/voice/transcriptions?locale=pt-BR",
      "http://h/voice/settings",
      "http://h/voice/status?locale=en",
      "http://h/voice/status",
    ]);

    // Both clients the screen builds: the one of the section and the one of the microphone.
    asked.length = 0;
    vi.stubGlobal("fetch", answer);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: HARNESS_UI_API_BASE, useValue: "http://h" },
      ],
    });
    TestBed.inject(TranslateService).use("pt");
    await TestBed.inject(VOICE_SETTINGS_TRANSPORT).status();
    const chat = TestBed.createComponent(DcfHarnessVoiceMicButtonComponent);
    chat.componentRef.setInput("apiBaseUrl", "http://m");
    chat.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    chat.destroy();
    expect(asked).toEqual(["http://h/voice/status?locale=pt", "http://m/voice/status?locale=pt"]);

    // Asked again when the language changes.
    const api = await open();
    const mic = await drawMic();
    try {
      api.status.mockClear();
      TestBed.inject(TranslateService).use("en");
      await mic.refresh();
      // One question of the section and one of the button.
      expect(api.status).toHaveBeenCalledTimes(2);
    } finally {
      mic.chat.destroy();
    }
  });

  it("P7 lists five engines", async () => {
    await open();
    expect((await optionsOf("backend")).map((option) => option.textContent!.trim())).toEqual([
      "Modelo leve (for-os, sem português)",
      "Reconhecimento do navegador",
      "Whisper local",
      "Parakeet local",
      "Compatível com OpenAI",
    ]);
  });

  it("D2 hides the browser engine in the desktop app and explains a stored choice", async () => {
    (globalThis as unknown as { __TAURI__?: object }).__TAURI__ = {};
    try {
      const api = server();
      api.set({ backend: "browser" });
      api.resolved = "browser";
      api.fallback = "voice.engine.noBrowser";
      await open(api);
      expect((await optionsOf("backend")).map((option) => option.textContent!.trim())).not.toContain(
        "Reconhecimento do navegador"
      );
      expect(text('[data-testid="voice-backend-desktop"]')).toContain("não está disponível no aplicativo desktop");
      expect(text('[data-testid="voice-backend-fallback"]')).toContain("O navegador não reconhece fala");
    } finally {
      delete (globalThis as unknown as { __TAURI__?: object }).__TAURI__;
    }
  });

  it("P8 says why the browser is used", async () => {
    const api = await open(replaced());
    const mic = await drawMic();
    try {
      await until(() => expect(text('[data-testid="voice-backend-fallback"]')).toBe(composed(NO_PORTUGUESE)));
      expect(text('[data-testid="voice-test-fallback"]')).toBe(composed(NO_PORTUGUESE));
      expect(mic.tooltip()).toContain(composed(NO_PORTUGUESE));

      // The engine can be used again.
      api.resolved = "";
      api.fallback = "";
      await pick("backend", "Whisper local");
      mic.chat.detectChanges();
      await mic.refresh();
      expect(id("voice-backend-fallback")).toBeNull();
      expect(id("voice-test-fallback")).toBeNull();
      expect(mic.tooltip()).not.toContain("Usando o reconhecimento do navegador");

      // A recording that fails leaves the engine out: the reason shows without another change.
      api.transcribe.mockImplementation(async () => {
        api.resolved = "browser";
        api.fallback = "voice.engine.unavailable";
        throw new Error("The engine Whisper failed: no library");
      });
      await click(button("voice-test-start"));
      await until(() => expect(id("voice-test-stop")).not.toBeNull());
      await click(button("voice-test-stop"));
      await until(() =>
        expect(text('[data-testid="voice-backend-fallback"]')).toBe(composed("O mecanismo não funciona nesta máquina."))
      );

      // The same after a recording of the chat fails: the tooltip has the error and the reason.
      api.resolved = "";
      api.fallback = "";
      await pick("backend", "Parakeet local");
      await mic.refresh();
      await mic.press();
      await mic.stop();
      await until(() => {
        mic.chat.detectChanges();
        expect(mic.tooltip()).toContain("no library");
        expect(mic.tooltip()).toContain(composed("O mecanismo não funciona nesta máquina."));
      });
    } finally {
      mic.chat.destroy();
    }
  });

  it("P8 reads the health again after the engine or the Whisper model is saved", async () => {
    const api = server();
    api.health.mockImplementation(async () => ({
      os: "linux",
      items:
        api.stored()["backend"] === "whisper" && !api.stored()["whisperModel"]
          ? [{ id: "model", ok: false, level: "warn" as const, detail: "voice.health.model.none" }]
          : [],
    }));
    await open(api);
    expect(id("voice-health-model")).toBeNull();

    // Not before the save is done.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const save = api.save.getMockImplementation()!;
    api.save.mockImplementationOnce(async (patch) => {
      await held;
      return save(patch);
    });
    const before = api.health.mock.calls.length;
    await pick("backend", "Whisper local");
    expect(api.health.mock.calls.length).toBe(before);
    release();
    await until(() => expect(id("voice-health-model")).not.toBeNull());

    const store = TestBed.inject(DcfHarnessVoiceSettingsService);
    await store.save({ whisperModel: "small" });
    await until(() => expect(id("voice-health-model")).toBeNull());
    await store.save({ backend: "native" });
    await settle();

    // Any other field reads nothing.
    const after = api.health.mock.calls.length;
    await store.save({ keywords: "again" });
    await settle();
    expect(api.health.mock.calls.length).toBe(after);
    expect(after).toBe(before + 3);
  });

  const warning = (): string => text('[data-testid="voice-language-warning"]');

  it("S6 warns that the engine does not know the language", async () => {
    const api = server();
    api.resolved = "";
    api.set({ backend: "native" });
    await open(api);
    expect(warning()).toBe("Não funciona em português");
    const badge = id("voice-language-warning")!;
    expect(badge.closest('[data-testid="settings-item"]')!.querySelector('[data-testid="voice-backend"]')).not.toBeNull();
    await pick("backend", "Whisper local");
    expect(id("voice-language-warning")).toBeNull();
    await pick("backend", "Modelo leve (for-os, sem português)");
    expect(warning()).toBe("Não funciona em português");
    await pick("language", "en");
    expect(id("voice-language-warning")).toBeNull();
    close();

    // The application in Chinese: the name is the Chinese one.
    api.set({ language: "auto" });
    await draw(api, "en");
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("zh", en);
    translate.use("zh");
    await until(() => expect(warning()).toBe("Does not work in 中文"));
  });

  it("S7 names the language in the sentence", async () => {
    const api = await open(replaced());
    const mic = await drawMic();
    try {
      const said = composed(NO_PORTUGUESE);
      await until(() => expect(text('[data-testid="voice-backend-fallback"]')).toBe(said));
      expect(text('[data-testid="voice-test-fallback"]')).toBe(said);
      expect(mic.tooltip()).toContain(said);

      // The language of the settings, not the one of the application, when one is chosen.
      await pick("language", "pt");
      api.set({ language: "it" });
      await restart(api, {});
      expect(text('[data-testid="voice-backend-fallback"]')).toBe(composed("O for-os não reconhece italiano."));
    } finally {
      mic.chat.destroy();
    }
  });

  it("P9 dictates with the browser in its place", async () => {
    const api = await open(replaced("whisper", "voice.engine.noModel"));
    const mic = await drawMic();
    try {
      await mic.press();
      expect(mic.recording()).toBe(true);
      browser.speeches.at(-1)!.say("bom dia");
      await mic.stop();
      await click(button("voice-test-start"));
      browser.speeches.at(-1)!.say("boa noite");
      await until(() => expect(id("voice-test-stop")).not.toBeNull());
      await click(button("voice-test-stop"));
      await until(() => expect(find<HTMLTextAreaElement>('[data-testid="voice-test-result"]')?.value).toBe("boa noite"));
      expect(browser.speeches).toHaveLength(2);
      expect(browser.recorders).toBe(0);
      expect(api.transcribe).not.toHaveBeenCalled();
    } finally {
      mic.chat.destroy();
      workspaceComposerMicExpanded.set(false);
    }
  });

  it("P10 says when nothing can recognise", async () => {
    vi.stubGlobal("SpeechRecognition", undefined);
    vi.stubGlobal("webkitSpeechRecognition", undefined);
    const api = await open(replaced("whisper", "voice.engine.noModel"));
    const mic = await drawMic();
    try {
      const said = "Este navegador não reconhece fala. Escolha ou instale outro mecanismo em Reconhecimento.";
      await mic.press();
      expect(mic.tooltip()).toContain(said);
      await click(button("voice-test-start"));
      await until(() => expect(text('[data-testid="voice-test-error"]')).toBe(said));
      await click(button("voice-recognition-restore"));
      expect(api.save).toHaveBeenLastCalledWith(expect.objectContaining({ backend: "native" }));
    } finally {
      mic.chat.destroy();
    }
  });

  it("says the failure of a local engine once, in the language of the application", async () => {
    for (const [language, sentence, frame] of [
      ["pt", "O for-os falhou: no cactus. A próxima gravação usa o reconhecimento do navegador.", "Falha de voz"],
      ["en", "for-os failed: no cactus. The next recording uses the recognition of the browser.", "Voice failed"],
    ] as const) {
      close();
      const api = server();
      api.resolved = "";
      api.set({ backend: "native" });
      api.transcribe.mockImplementation(async () => {
        api.resolved = "browser";
        api.fallback = "voice.engine.unavailable";
        throw new Error("[VoiceTranscriptionError][409] voice.engine.failed:native:no cactus");
      });
      await open(api, language);
      const mic = await drawMic();
      try {
        await mic.press();
        await mic.stop();
        await until(() => {
          mic.chat.detectChanges();
          expect(mic.tooltip()).toBe(`${frame}: ${sentence}`);
        });
        api.resolved = "";
        api.fallback = "";
        await TestBed.inject(DcfHarnessVoiceSettingsService).save({ keywords: "again" });
        await settle();
        await click(button("voice-test-start"));
        await until(() => expect(id("voice-test-stop")).not.toBeNull());
        await click(button("voice-test-stop"));
        await until(() => expect(text('[data-testid="voice-test-error"]')).toBe(sentence));
      } finally {
        mic.chat.destroy();
        workspaceComposerMicExpanded.set(false);
      }
    }
  });
});
