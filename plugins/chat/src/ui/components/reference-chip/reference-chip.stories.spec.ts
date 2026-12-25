import { DcfHarnessChatReferenceChipComponent } from './reference-chip.component';
import stories, {
  DarkMode,
  Default,
  Kinds,
} from './reference-chip.stories';

describe('reference-chip.stories — Storybook contract', () => {
  it('exposes the Reference Chip meta and every story', () => {
    expect(stories.title).toBe('Libraries/Harness/Reference Chip');
    expect(stories.component).toBe(DcfHarnessChatReferenceChipComponent);
    expect(Default).toBeDefined();
    expect(Kinds).toBeDefined();
    expect(DarkMode).toBeDefined();
  });

  it('wires the default chip args and the kinds template', () => {
    const metaArgs = (stories.args ?? {}) as Record<string, unknown>;
    expect(metaArgs['label']).toBe('2 elements');
    expect(metaArgs['icon']).toBe('pointer');
    expect(Array.isArray(metaArgs['rows'])).toBe(true);
    const template = String((Kinds as { render?: () => { template?: string } }).render?.().template ?? '');
    expect(template).toContain('label="src/app.ts" icon="file"');
    expect(template).toContain('label="src/components" icon="folder"');
    expect(template).toContain('icon="quote"');
    expect(template).toContain('icon="pointer"');
    expect(typeof (DarkMode as { render?: unknown }).render).toBe('function');
  });
});
