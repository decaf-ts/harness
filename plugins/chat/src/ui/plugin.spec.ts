import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { getPluginContributions } from '@decaf-ts/ui-decorators/plugin';
import { provideHarnessPlugins } from '@decaf-ts/harness-core/ui/shell';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import type { SkillTransport } from '@decaf-ts/harness/shared';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { DcfHarnessChatReferenceTextComponent } from './components/reference-text/reference-text.component';
import en from './i18n/en.json';
import pt from './i18n/pt.json';
import { ChatPlugin } from './plugin';
import { AGENT_SKILL_PREVIEW_OPENER, AGENT_SKILL_TRANSPORT } from './tokens/agent-skill.tokens';

describe('the skill source preview of the chat', () => {
  it('C14 the skill chip opens skill.source', async () => {
    const catalog = [
      {
        name: 'review-pr',
        description: 'Review a pull request',
        source: 'project' as const,
        path: '/skills/review-pr/SKILL.md',
        invocation: { modelInvocable: true, userInvocable: true },
      },
    ];
    const transport: SkillTransport = {
      catalog: vi.fn(async () => catalog),
      source: vi.fn(async () => ({ name: 'review-pr', content: '', truncated: false })),
    };
    const opener = vi.fn();
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatReferenceTextComponent],
      providers: [
        provideTranslateService(),
        { provide: NgxMediaService, useValue: { isDarkModeSignal: signal(false), toggleClass: vi.fn() } },
        { provide: AGENT_SKILL_TRANSPORT, useValue: transport },
        { provide: AGENT_SKILL_PREVIEW_OPENER, useValue: opener },
      ],
    });
    const fixture = TestBed.createComponent(DcfHarnessChatReferenceTextComponent);
    fixture.componentRef.setInput('text', 'run /review-pr');
    fixture.detectChanges();

    const chip = await vi.waitFor(() => {
      fixture.detectChanges();
      const button = (fixture.nativeElement as HTMLElement).querySelector('button');
      expect(button).not.toBeNull();
      return button as HTMLButtonElement;
    });
    chip.click();

    expect(opener).toHaveBeenCalledWith('review-pr');
  });

  it('C14 the chat plugin contributes skill.source hidden from the launcher', () => {
    const panels = new ChatPlugin().panels.flatMap((type) => getPluginContributions(type, 'panel'));

    expect(panels).toEqual([
      expect.objectContaining({
        id: 'skill.source',
        pluginId: 'chat',
        slot: 'sidebar.right.pane.tab',
        props: expect.objectContaining({ showInLauncher: false }),
      }),
    ]);
  });
});

describe('the texts of the chat', () => {
  it.each([
    ['en', en],
    ['pt', pt],
  ])('are there on the first screen with no other catalogue: %s', async (language, texts) => {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideHarnessPlugins([new ChatPlugin()], true)] });
    const translate = TestBed.inject(TranslateService);
    await firstValueFrom(translate.use(language));

    expect(translate.instant('component.agent.composer.send')).toBe(texts.component.agent.composer.send);
  });
});
