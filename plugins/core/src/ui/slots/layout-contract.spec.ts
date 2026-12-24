/**
 * @module harness-core/ui/slots/layout-contract.spec
 * @summary What a layout may declare, one rule for each test, drawn by the real engine. It says what happens today: a test marked
 * `QUIRK` proves a behaviour that is wrong, and its comment says what it should be. The reasons and the proposed contract are in
 * `workdocs/ai/analisys/settings-layout-contract.md`.
 */
import { Component, EnvironmentInjector, input } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Model, model, type ModelArg } from '@decaf-ts/decorator-validation';
import { hidden, uichild, uielement, uilayout, uilayoutprop, uimodel, uionclick } from '@decaf-ts/ui-decorators';
import { DcfButtonComponent, DcfCrudFieldComponent, DcfCrudFormComponent, DcfRendererComponent, DcfSectionComponent, Dynamic, NgxEventHandler, NgxRenderingEngine } from '@decaf-ts/for-angular';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HarnessLayoutModel, HarnessPageModel, getModelUiSlots, uislot } from './layout-model';

@Dynamic()
@Component({ selector: 'contract-first', standalone: true, template: '1 {{ label() }} {{ size() }}' })
class FirstComponent {
  readonly label = input('');
  readonly size = input('');
}

@Dynamic()
@Component({ selector: 'contract-second', standalone: true, template: '2 {{ label() }}' })
class SecondComponent {
  readonly label = input('');
}

/** A component with an input named `model`, as the renderer of the library. */
@Dynamic()
@Component({ selector: 'contract-model', standalone: true, template: '{{ name() }}' })
class ModelComponent {
  readonly model = input<Model>();
  protected readonly name = (): string => this.model()?.constructor.name ?? 'none';
}

/** Used by name only: the list keeps them registered. */
const REGISTERED = [DcfButtonComponent, DcfCrudFieldComponent, DcfCrudFormComponent, DcfSectionComponent];

@uimodel('ngx-decaf-crud-form')
@model()
class ContractForm extends Model {
  constructor(args: ModelArg<ContractForm> = {}) {
    super(args);
  }

  @uielement('ngx-decaf-crud-field', { label: 'word', type: 'text' }) word!: string;
}

@uilayout('ngx-decaf-section', 2, 1, { framed: true, gap: 'large' })
@model()
class PairModel extends Model {
  @uislot(FirstComponent, { label: 'in left' }) left!: string;
  @uislot(SecondComponent, { label: 'in main' }) main!: string;
}

@uilayout('ngx-decaf-section', 1)
@model()
class SingleModel extends Model {
  @uislot(SecondComponent, { label: 'single' }) main!: string;
}

/** The constructor of `Model` is protected: a layout that writes none is made through `create`. */
type Layout = { readonly name: string; readonly prototype: Model };
const create = (layout: Layout): Model => new (layout as unknown as new () => Model)();
interface INode {
  tag: string;
  props: Record<string, unknown>;
  children?: INode[];
}

const definitionOf = (layout: Layout): INode =>
  (NgxRenderingEngine.instance() as unknown as { toFieldDefinition(value: object, globals: object): INode }).toFieldDefinition(create(layout), {});
const partsOf = (layout: Layout): INode[] => definitionOf(layout).children ?? [];

let fixture: ComponentFixture<DcfRendererComponent> | undefined;
/** Draws a layout on the page and gives the text of every part drawn, in its order; a field of a form is `[name]`. */
async function draw(layout: Layout): Promise<string[]> {
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput('model', create(layout));
  document.body.appendChild(fixture.nativeElement);
  // A layout inside a layout is drawn one turn later for each level.
  for (let turn = 0; turn < 6; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
  return [...document.querySelectorAll<HTMLElement>('contract-first, contract-second, contract-model, input')].map((part) =>
    part instanceof HTMLInputElement ? `[${part.name}]` : part.textContent!.trim()
  );
}

let made = 0;
/** A layout with the decorators of `top` in the order they are written. The metadata is kept by name and source, so each has its own name. */
function withTop(base: Layout, ...written: PropertyDecorator[]): Layout {
  const name = `ContractTop${++made}`;
  const layout = { [name]: class extends (base as unknown as new () => Model) {} }[name]!;
  // What the compiler writes for a decorated property.
  Reflect.defineMetadata('design:type', String, layout.prototype, 'top');
  for (const decorate of written.reverse()) decorate(layout.prototype, 'top');
  uilayout('ngx-decaf-section', 1)(layout as never);
  model()(layout as never);
  return layout;
}

const component = (): PropertyDecorator => uislot(FirstComponent, { label: 'slot' });
const layoutModel = (): PropertyDecorator => uislot(SingleModel);
const element = (): PropertyDecorator => uielement('contract-second', { label: 'element' });
const child = (): PropertyDecorator => uichild(SingleModel.name, 'ngx-decaf-section');
const ONE_KIND = 'Only one type of decoration is allowed';

let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  consoleError = vi.spyOn(console, 'error');
  TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
});
afterEach(() => {
  fixture?.destroy();
  fixture = undefined;
  document.body.replaceChildren();
  expect(consoleError).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe('what fills a position', () => {
  it.each([
    ['@uislot(Component)', component, ['1 slot']],
    ['@uislot(LayoutModel)', layoutModel, ['2 single']],
    ['@uielement', element, ['2 element']],
    ['@uichild(LayoutModel)', child, ['2 single']],
    ['@uichild(FormModel)', () => uichild(ContractForm.name, 'ngx-decaf-crud-form'), ['[word]']],
  ])('%s is drawn once', async (_name, decorator, drawn) => {
    expect(REGISTERED).toHaveLength(4);
    expect(await draw(withTop(HarnessLayoutModel, decorator()))).toEqual(drawn);
  });

  // Should be: the form in the card of fields of the core.
  it('QUIRK: @uislot(FormModel) throws when the file of the layout is read', () => {
    expect(() => withTop(HarnessLayoutModel, uislot(ContractForm))).toThrow('@uislot: no @uilayout found on the model of "top"');
  });

  // Should be: nothing, since `ui/` has no reason to write it. `@uislot(Model)` keeps them.
  it('QUIRK: @uichild(LayoutModel) loses the columns, the gap and the frame of the @uilayout of the model', () => {
    const [byChild] = partsOf(withTop(HarnessLayoutModel, uichild(PairModel.name, 'ngx-decaf-section')));
    const [bySlot] = partsOf(withTop(HarnessLayoutModel, uislot(PairModel)));
    expect([byChild!.props['cols'], byChild!.props['gap'], byChild!.props['framed']]).toEqual([undefined, undefined, undefined]);
    expect(bySlot!.props).toMatchObject({ cols: 2, gap: 'large', framed: true });
  });

  it('a click handler works on a component of @uislot, once for each click', async () => {
    const clicked = vi.fn();
    class ClickHandler extends NgxEventHandler {
      override async handleClick(): Promise<void> {
        clicked();
      }
    }
    await draw(withTop(HarnessLayoutModel, uislot(DcfButtonComponent, { label: 'add', type: 'button' }), uionclick(() => ClickHandler) as PropertyDecorator));
    document.querySelector('button')!.click();
    await vi.waitFor(() => expect(clicked).toHaveBeenCalledTimes(1));
  });
});

describe('two decorators on one property', () => {
  it.each([
    ['@uislot(Component)', '@uislot(Model)', component, layoutModel],
    ['@uislot(Component)', '@uichild', component, child],
    ['@uielement', '@uislot(Model)', element, layoutModel],
    ['@uielement', '@uichild', element, child],
  ])('%s with %s throws when drawn, in both orders', (_a, _b, first, second) => {
    expect(() => partsOf(withTop(HarnessLayoutModel, first(), second()))).toThrow(ONE_KIND);
    expect(() => partsOf(withTop(HarnessLayoutModel, second(), first()))).toThrow(ONE_KIND);
  });

  // Should be: refused, as the others. The second line is lost and nothing says so.
  it.each([
    ['@uislot(Component) over @uielement', component, element, ['1 slot']],
    ['@uielement over @uislot(Component)', element, component, ['2 element']],
    ['@uislot(Component) over another', component, () => uislot(SecondComponent, { size: 'lost' }), ['1 slot']],
    ['@uislot(Model) over another', layoutModel, () => uislot(PairModel), ['2 single']],
    ['@uichild over @uislot(Model)', child, () => uislot(PairModel), ['2 single']],
    ['@uislot(Model) over @uichild', layoutModel, () => uichild(PairModel.name, 'ngx-decaf-section'), ['2 single']],
  ])('QUIRK: %s draws only the one written first, once', async (_name, first, second, drawn) => {
    expect(await draw(withTop(HarnessLayoutModel, first(), second()))).toEqual(drawn);
  });
});

@uilayout('ngx-decaf-section', 2, 3, { gap: 'medium', body: 'blank', breakpoint: 'medium' })
@model()
class ContractBase extends HarnessLayoutModel {
  @uislot(FirstComponent, { label: 'base', row: 2, col: 1, theme: { a: 1, b: 1 }, tabs: ['x', 'y'] }) override top!: string;
  @uislot(SecondComponent, { label: 'base main', row: 3 }) override main!: string;
}

describe('a base class that fills a position', () => {
  it('gives it to a child that says nothing, which needs only @model()', async () => {
    @model()
    class SilentChild extends ContractBase {}
    expect(await draw(SilentChild)).toEqual(['1 base', '2 base main']);
    expect(definitionOf(SilentChild).props).toMatchObject({ cols: 2, rows: 3, gap: 'medium', body: 'blank', breakpoint: 'medium' });
  });

  it('is not changed by a child, and a child does not change another', async () => {
    @model()
    class ChangingChild extends ContractBase {
      @uislot(FirstComponent, { label: 'child' }) override top!: string;
    }
    expect((await draw(ChangingChild))[0]).toBe('1 child');
    expect(partsOf(ContractBase)[0]!.props).toMatchObject({ label: 'base', row: 2, col: 1 });
  });

  it('merges the props of the child over its own: an object by key, a list as a whole', () => {
    @model()
    class PropsChild extends ContractBase {
      @uislot(FirstComponent, { size: 'big', theme: { b: 2 }, tabs: ['z'] }) override top!: string;
    }
    expect(partsOf(PropsChild)[0]!.props).toMatchObject({ label: 'base', size: 'big', theme: { a: 1, b: 2 }, tabs: ['z'] });
  });

  // Should be: the row and the width of the base stay until the child gives others.
  it('QUIRK: loses its row and its width when the child changes only props', () => {
    @model()
    class RowChild extends ContractBase {
      @uislot(FirstComponent, { size: 'big' }) override top!: string;
    }
    expect(partsOf(RowChild)[0]!.props).toMatchObject({ row: 1, col: 'full' });
  });

  // Should be: another component starts with its own props only.
  it('QUIRK: leaves the props of its component in the other component the child puts', async () => {
    @model()
    class SwapChild extends ContractBase {
      @uislot(SecondComponent) override top!: string;
    }
    expect(await draw(SwapChild)).toEqual(['2 base', '2 base main']);
  });

  // Should be: the child wins, whatever the base had.
  it('QUIRK: cannot change from a component to a model, nor the reverse', () => {
    const [ofComponent, ofModel] = [withTop(HarnessLayoutModel, component()), withTop(HarnessLayoutModel, layoutModel())];
    expect(() => partsOf(withTop(ofComponent, layoutModel()))).toThrow(ONE_KIND);
    expect(() => partsOf(withTop(ofComponent, child()))).toThrow(ONE_KIND);
    expect(() => partsOf(withTop(ofModel, component()))).toThrow(ONE_KIND);
    expect(() => partsOf(withTop(ofModel, element()))).toThrow(ONE_KIND);
  });

  it('is emptied by @hidden(), and not by declaring the property again', async () => {
    @model()
    class PlainChild extends ContractBase {
      override top!: string;
    }
    @model()
    class HiddenChild extends ContractBase {
      @hidden() override top!: string;
    }
    expect(partsOf(PlainChild).map(({ props }) => props['label'])).toEqual(['base', 'base main']);
    expect(await draw(HiddenChild)).toEqual(['2 base main']);
  });

  // Should be: what fills a position shows it.
  it('QUIRK: emptied by @hidden(), stays empty in a class below that fills it', async () => {
    @model()
    class EmptyChild extends ContractBase {
      @hidden() override top!: string;
    }
    @model()
    class RefilledChild extends EmptyChild {
      @uislot(SecondComponent, { label: 'back' }) override top!: string;
    }
    expect(await draw(RefilledChild)).toEqual(['2 base main']);
  });

  // Should be: the place comes from the name of the position.
  it('QUIRK: draws its positions before those the child adds, even a top', async () => {
    @uilayout('ngx-decaf-section', 1)
    @model()
    class MainBase extends HarnessLayoutModel {
      @uislot(FirstComponent, { label: 'main' }) override main!: string;
    }
    @model()
    class TopChild extends MainBase {
      @uislot(FirstComponent, { label: 'top' }) override top!: string;
    }
    expect(await draw(TopChild)).toEqual(['1 main', '1 top']);
  });
});

describe('@uilayout on the base and on the child', () => {
  it('merges the options of both, and the child wins', () => {
    @uilayout('ngx-decaf-section', 1, 1, { gap: 'none' })
    @model()
    class BothLayouts extends ContractBase {}
    expect(definitionOf(BothLayouts).props).toMatchObject({ gap: 'none', body: 'blank' });
  });

  // Should be: only what the child writes changes.
  it('QUIRK: puts the columns, the rows and the breakpoint back to their defaults when the child writes none', () => {
    @uilayout('ngx-decaf-section')
    @model()
    class BareLayout extends ContractBase {}
    expect(definitionOf(BareLayout).props).toMatchObject({ cols: 1, rows: 1, breakpoint: 'large', gap: 'medium' });
  });

  it('on neither, the layout throws when drawn', () => {
    @model()
    class NoLayout extends HarnessLayoutModel {
      @uislot(FirstComponent) override top!: string;
    }
    expect(() => partsOf(NoLayout)).toThrow('No ui definitions set for model');
  });
});

describe('the place of a position', () => {
  // Should be: top, left, main, right, bottom, footer, whatever the order of the lines.
  it('QUIRK: is the order of the lines, not the name', async () => {
    @uilayout('ngx-decaf-section', 1)
    @model()
    class UpsideDown extends HarnessLayoutModel {
      @uislot(FirstComponent, { label: 'footer' }) override footer!: string;
      @uislot(FirstComponent, { label: 'main' }) override main!: string;
      @uislot(FirstComponent, { label: 'top' }) override top!: string;
    }
    expect(await draw(UpsideDown)).toEqual(['1 footer', '1 main', '1 top']);
  });

  it('follows `order` when it is given', async () => {
    @uilayout('ngx-decaf-section', 1)
    @model()
    class Ordered extends HarnessLayoutModel {
      @uislot(FirstComponent, { label: 'main' }) override main!: string;
      @uislot(FirstComponent, { label: 'top', order: -1 }) override top!: string;
    }
    expect(await draw(Ordered)).toEqual(['1 top', '1 main']);
  });

  const gridsOf = (): number[] => [...document.querySelectorAll('ngx-decaf-grid')].map((grid) => grid.querySelectorAll('contract-first').length);

  // Should be: one row for each position, or the gap of the layout is not the space between them (12px instead of 24px in the browser).
  it('QUIRK: is the first row for all of them, unless each one says its own', async () => {
    @uilayout('ngx-decaf-section', 1, 3, { gap: 'medium' })
    @model()
    class OneRow extends HarnessLayoutModel {
      @uislot(FirstComponent) override top!: string;
      @uislot(FirstComponent) override main!: string;
      @uislot(FirstComponent) override bottom!: string;
    }
    await draw(OneRow);
    expect(gridsOf()).toEqual([3]);
  });

  it('is its own row with `row`, and an empty row takes no place', async () => {
    @uilayout('ngx-decaf-section', 1, 6, { gap: 'medium' })
    @model()
    class OwnRows extends HarnessLayoutModel {
      @uislot(FirstComponent, { row: 1 }) override top!: string;
      @uislot(FirstComponent, { row: 4 }) override bottom!: string;
    }
    await draw(OwnRows);
    expect(gridsOf()).toEqual([1, 1]);
  });

  // Should be: the row it asks for, or a refusal.
  it('QUIRK: is the last row there is when `row` is over the rows of @uilayout', async () => {
    @uilayout('ngx-decaf-section', 1)
    @model()
    class FewRows extends HarnessLayoutModel {
      @uislot(FirstComponent, { row: 1 }) override top!: string;
      @uislot(FirstComponent, { row: 2 }) override main!: string;
    }
    await draw(FewRows);
    expect(gridsOf()).toEqual([2]);
  });

  // Should be: a third for each one of `left`, `main` and `right` in three columns.
  it('QUIRK: takes the whole width in a layout of columns, unless it has `layout`', async () => {
    @uilayout('ngx-decaf-section', 3)
    @model()
    class Columns extends HarnessLayoutModel {
      @uislot(FirstComponent) override left!: string;
      @uislot(FirstComponent, {}, { layout: 1 }) override main!: string;
    }
    await draw(Columns);
    const widths = [...document.querySelectorAll('contract-first')].map((part) => /dcf-width-(\d-\d)/.exec(part.closest('ngx-decaf-col')!.className)?.[1]);
    expect(widths).toEqual(['1-1', '1-3']);
  });

  // Should be: an error, or the same effect it has on @uielement.
  it('QUIRK: ignores @uilayoutprop on a component of @uislot', () => {
    expect(partsOf(withTop(HarnessLayoutModel, uilayoutprop(2, 2), component()))[0]!.props).toMatchObject({ row: 1, col: 'full' });
    expect(partsOf(withTop(HarnessLayoutModel, uilayoutprop(2, 2), element()))[0]!.props).toMatchObject({ row: 2, col: 2 });
  });
});

describe('models inside models', () => {
  it('may repeat the name of a position at any depth', async () => {
    @uilayout('ngx-decaf-section', 1)
    @model()
    class DeepMiddle extends Model {
      @uislot(PairModel) main!: string;
    }
    @uilayout('ngx-decaf-section', 1)
    @model()
    class DeepLayout extends HarnessLayoutModel {
      @uislot(FirstComponent, { label: 'outer' }) override top!: string;
      @uislot(DeepMiddle) override main!: string;
    }
    expect(await draw(DeepLayout)).toEqual(['1 outer', '1 in left', '2 in main']);
  });

  it('may repeat a component or a layout model: each position has its own', async () => {
    @uilayout('ngx-decaf-section', 1)
    @model()
    class Repeated extends HarnessLayoutModel {
      @uislot(FirstComponent, { label: 'a' }) override top!: string;
      @uislot(FirstComponent, { label: 'b' }) override left!: string;
      @uislot(SingleModel) override main!: string;
      @uislot(SingleModel) override bottom!: string;
    }
    expect(await draw(Repeated)).toEqual(['1 a', '1 b', '2 single', '2 single']);
  });

  it('do not share the values of a form model that is in two positions', async () => {
    @uilayout('ngx-decaf-section', 1)
    @model()
    class TwoForms extends HarnessLayoutModel {
      @uichild(ContractForm.name, 'ngx-decaf-crud-form') override top!: string;
      @uichild(ContractForm.name, 'ngx-decaf-crud-form') override main!: string;
    }
    expect(await draw(TwoForms)).toEqual(['[word]', '[word]']);
    const [first, second] = document.querySelectorAll('input');
    first!.value = 'typed';
    for (const event of ['input', 'change']) first!.dispatchEvent(new Event(event, { bubbles: true }));
    fixture!.detectChanges();
    expect(second!.value).toBe('');
  });

  // Should be: the model it was given. The engine writes the model of the layout over a prop named `model`.
  it('QUIRK: replace a prop named `model` of their parts by themselves; in the layout itself it stays', async () => {
    @uilayout('ngx-decaf-section', 1)
    @model()
    class HoldsModel extends Model {
      @uislot(ModelComponent, { model: new ContractForm() }) main!: string;
    }
    @uilayout('ngx-decaf-section', 1)
    @model()
    class ModelProps extends HarnessLayoutModel {
      @uislot(ModelComponent, { model: new ContractForm() }) override top!: string;
      @uislot(HoldsModel) override main!: string;
    }
    expect(await draw(ModelProps)).toEqual([ContractForm.name, HoldsModel.name]);
  });

  // Should be: once. By the quirk above, the renderer inside the model draws that whole model again; there the prop is right.
  it('QUIRK: are drawn twice, with every part beside it, when they hold a renderer with a model', async () => {
    @uilayout('ngx-decaf-section', 1)
    @model()
    class HoldsRenderer extends Model {
      @uislot(FirstComponent, { label: 'before' }) top!: string;
      @uislot(DcfRendererComponent, { model: new ContractForm() }) main!: string;
      @uislot(FirstComponent, { label: 'after' }) bottom!: string;
    }
    @uilayout('ngx-decaf-section', 1)
    @model()
    class RendererInside extends HarnessLayoutModel {
      @uislot(HoldsRenderer) override main!: string;
    }
    expect(await draw(RendererInside)).toEqual(['1 before', '1 before', '[word]', '1 after', '1 after']);
    // Alone in its model nothing seems wrong, but the section of the model is there twice.
    @uilayout('ngx-decaf-section', 1)
    @model()
    class HoldsOnlyRenderer extends Model {
      @uislot(DcfRendererComponent, { model: new ContractForm() }) main!: string;
    }
    @uilayout('ngx-decaf-section', 1)
    @model()
    class RendererAlone extends HarnessLayoutModel {
      @uislot(HoldsOnlyRenderer) override main!: string;
    }
    fixture!.destroy();
    document.body.replaceChildren();
    expect(await draw(RendererAlone)).toEqual(['[word]']);
    expect(document.querySelectorAll('ngx-decaf-section')).toHaveLength(3);
  });

  it('may hold a renderer with a model once, when it is in a position of the layout itself', async () => {
    @uilayout('ngx-decaf-section', 1)
    @model()
    class RendererOutside extends HarnessLayoutModel {
      @uislot(FirstComponent, { label: 'before' }) override top!: string;
      @uislot(DcfRendererComponent, { model: new ContractForm() }) override main!: string;
      @uislot(FirstComponent, { label: 'after' }) override bottom!: string;
    }
    expect(await draw(RendererOutside)).toEqual(['1 before', '[word]', '1 after']);
  });

  // Should be: the class that was given. The metadata is kept by the name and the source of the class, where no decorator is left:
  // two plugins with a `HeadingModel` each are enough.
  it('QUIRK: are known by the name of the class, so two with one name become one with the parts of both', async () => {
    const one = (): Layout => {
      @uilayout('ngx-decaf-section', 1)
      @model()
      class ContractHeading extends Model {
        @uislot(FirstComponent, { label: 'of plugin one' }) main!: string;
      }
      return ContractHeading;
    };
    const two = (): Layout => {
      @uilayout('ngx-decaf-section', 1)
      @model()
      class ContractHeading extends Model {
        @uislot(SecondComponent, { label: 'of plugin two' }) top!: string;
      }
      return ContractHeading;
    };
    const [first, second] = [one(), two()];
    expect(first.name).toBe(second.name);
    expect(await draw(withTop(HarnessLayoutModel, uislot(first)))).toEqual(['1 of plugin one', '2 of plugin two']);
  });
});

describe('a layout is not a page', () => {
  @uilayout('ngx-decaf-section', 1)
  @model()
  class ContractPage extends HarnessPageModel {
    @uislot(FirstComponent, { label: 'region' }) override top!: string;
    @uislot(FirstComponent, { label: 'body' }) override main!: string;
  }

  it('in a page only `main` is drawn in the body, the others are given to the application', async () => {
    expect(await draw(ContractPage)).toEqual(['1 body']);
    expect(getModelUiSlots(ContractPage).map(({ slot }) => slot)).toEqual(['top']);
  });

  // Should be: refused. A section of the settings that extends the page loses its title and says nothing.
  it('QUIRK: a page model inside a layout loses every position but `main`', async () => {
    expect(await draw(withTop(HarnessLayoutModel, uislot(ContractPage)))).toEqual(['1 body']);
  });

  // Should be: refused, as two kinds are in a layout.
  it.each([
    ['over', (): PropertyDecorator[] => [component(), element()]],
    ['under', (): PropertyDecorator[] => [element(), component()]],
  ])('QUIRK: in a page @uislot %s @uielement gives two things: a region and a part of the body', async (_name, written) => {
    const page = withTop(HarnessPageModel, ...written());
    expect(await draw(page)).toEqual(['2 element']);
    expect(getModelUiSlots(page).map((entry) => entry.component)).toEqual([FirstComponent]);
  });

  // Should be: only the one of the child. `page-slots.service.contract.spec.ts` shows what the application does with the two.
  it('QUIRK: a child page adds its region to the one of the base instead of taking its place', () => {
    const base = withTop(HarnessPageModel, component());
    expect(getModelUiSlots(withTop(base, uislot(SecondComponent))).map((entry) => entry.component)).toEqual([FirstComponent, SecondComponent]);
  });
});
