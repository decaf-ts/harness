/**
 * @module harness-commands/ui/layout/CommandsLayoutModel.spec
 * @description The commands section as the settings page draws it.
 */
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { describe, expect, it, vi } from "vitest";
import en from "../i18n/en.json";
import { CommandsPlugin } from "../plugin";
import { COMMANDS_TRANSPORT } from "../transport/token";

describe("commands section of the settings", () => {
  it("draws the title over one card, and the rows inside it", async () => {
    const row = {
      id: "global:alpha", name: "alpha", scope: "global", origin: "created",
      description: "Does alpha.", argumentHint: "", enabled: true,
    };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        provideRouter([]),
        {
          provide: COMMANDS_TRANSPORT,
          useValue: {
            projects: vi.fn().mockResolvedValue([]),
            list: vi.fn().mockResolvedValue({ commands: [row], diagnostics: [] }),
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.use("en");
    const Layout = await new CommandsPlugin().layout();
    expect((Layout as unknown as { ownCard: boolean }).ownCard).toBe(true);
    const fixture = TestBed.createComponent(DcfRendererComponent);
    fixture.componentRef.setInput("model", new Layout());
    const host = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelectorAll('[data-testid="commands-row"]')).toHaveLength(1);
    });
    const cards = host.querySelectorAll("ngx-decaf-card");
    expect(cards).toHaveLength(1);
    expect(cards[0].querySelector('[data-testid="commands-row"]')).not.toBeNull();
    for (const id of ["commands-title", "commands-installed", "commands-new"]) {
      expect(host.querySelector(`[data-testid="${id}"]`), id).not.toBeNull();
      expect(cards[0].querySelector(`[data-testid="${id}"]`), id).toBeNull();
    }
    expect(host.querySelector('[data-testid="commands-title"]')?.textContent).toContain("Commands");
    fixture.destroy();
  });
});
