/**
 * @module harness-core/ui/slots/layout-model.spec
 * @summary What `@uislot` makes the engine draw, in a layout and in a routed page.
 */
import { Component } from '@angular/core';
import { Model, model } from '@decaf-ts/decorator-validation';
import { uielement, uilayout } from '@decaf-ts/ui-decorators';
import { NgxRenderingEngine } from '@decaf-ts/for-angular';
import { describe, expect, it } from 'vitest';
import { HarnessLayoutModel, HarnessPageModel, getModelUiSlots, uislot } from './layout-model';

@Component({ selector: 'dcf-probe-part', standalone: true, template: '' })
class PartComponent {}

@uilayout('ngx-decaf-section', 3, 1, { framed: true, gap: 'small' })
@model()
class InnerModel extends Model {
  @uielement('ngx-decaf-card-title', {})
  top!: string;
}

@model()
class BareModel extends Model {}

const POSITIONS = ['top', 'left', 'main', 'right', 'bottom', 'footer'];

interface INode {
  tag: string;
  props: Record<string, unknown>;
  children?: INode[];
}

const childrenOf = (layout: object): INode[] =>
  (NgxRenderingEngine.instance() as unknown as { toFieldDefinition(value: object, globals: object): INode }).toFieldDefinition(
    new (layout as new () => object)(),
    {}
  ).children ?? [];

@uilayout('ngx-decaf-section', 1)
@model()
class ComponentsLayout extends HarnessLayoutModel {
  @uislot(PartComponent) override top!: string;
  @uislot(PartComponent) override left!: string;
  @uislot(PartComponent) override main!: string;
  @uislot(PartComponent) override right!: string;
  @uislot(PartComponent) override bottom!: string;
  @uislot(PartComponent) override footer!: string;
}

@uilayout('ngx-decaf-section', 1)
@model()
class ModelsLayout extends HarnessLayoutModel {
  @uislot(InnerModel) override top!: string;
  @uislot(InnerModel) override left!: string;
  @uislot(InnerModel) override main!: string;
  @uislot(InnerModel) override right!: string;
  @uislot(InnerModel) override bottom!: string;
  @uislot(InnerModel) override footer!: string;
}

@uilayout('ngx-decaf-section', 1)
@model()
class PropsLayout extends HarnessLayoutModel {
  @uislot(InnerModel, { gap: 'large', breakpoint: 'medium' }) override top!: string;
  @uislot(InnerModel, {}, { layout: 2 }) override left!: string;
  @uislot(PartComponent, 'main', { part: 'a' }) override right!: string;
  @uislot(PartComponent, 'main', undefined, { layout: 1 }) override bottom!: string;
  @uislot(PartComponent, { part: 'b' }, { layout: 2 }) override footer!: string;
}

/** Drawn under a `main`, with a part before its own `main`. */
@uilayout('ngx-decaf-section', 4)
@model()
class MiddleModel extends Model {
  @uislot(PartComponent, {}, { layout: 1 }) left!: string;
  @uislot(InnerModel, {}, { layout: 3 }) main!: string;
}

@uilayout('ngx-decaf-section', 4)
@model()
class MiddleComponentModel extends Model {
  @uislot(PartComponent, {}, { layout: 1 }) left!: string;
  @uislot(PartComponent, {}, { layout: 3 }) main!: string;
}

@uilayout('ngx-decaf-section', 1)
@model()
class NestedLayout extends HarnessLayoutModel {
  @uislot(MiddleModel) override main!: string;
  @uislot(MiddleComponentModel) override bottom!: string;
}

@uilayout('ngx-decaf-section', 1)
@model()
class OuterLayout extends HarnessLayoutModel {
  @uislot(NestedLayout) override main!: string;
}

@uilayout('ngx-decaf-section', 1)
@model()
class SiblingLayout extends HarnessLayoutModel {
  @uislot(PartComponent) override footer!: string;
}

@uilayout('ngx-decaf-section', 1)
@model()
class PageProbe extends HarnessPageModel {
  @uislot(PartComponent) override top!: string;
  @uislot(PartComponent) override main!: string;
  @uislot(PartComponent, 'right', { a: 1 }, { id: 'x' }) override right!: string;
}

@uilayout('ngx-decaf-section', 1)
@model()
class BasePageModel extends HarnessPageModel {
  @uislot(PartComponent, 'top', { label: 'base' }) override top!: string;
}

@uilayout('ngx-decaf-section', 1)
@model()
class ChildPageModel extends BasePageModel {
  @uislot(PartComponent, 'bottom', { label: 'child' }) override bottom!: string;
}

describe('@uislot', () => {
  it.each([
    ['component', ComponentsLayout, 'dcf-probe-part'],
    ['model', ModelsLayout, 'ngx-decaf-section'],
  ] as const)('draws a %s in each of the six positions of a layout', (_kind, layout, tag) => {
    const children = childrenOf(layout);
    expect(children.map((child) => child.tag)).toEqual(POSITIONS.map(() => tag));
    expect(getModelUiSlots(layout)).toEqual([]);
  });

  it('keeps the props of the @uilayout of a model, and the given ones win', () => {
    const [top, left, right, bottom, footer] = childrenOf(PropsLayout);
    expect(top!.props).toMatchObject({ cols: 3, framed: true, gap: 'large', breakpoint: 'medium' });
    expect(top!.children?.map((child) => child.tag)).toEqual(['ngx-decaf-card-title']);
    expect(left!.props).toMatchObject({ cols: 3, gap: 'small', col: 2, row: 1 });
    expect(right!.props).toMatchObject({ part: 'a', col: 'full' });
    expect(bottom!.props).toMatchObject({ col: 1 });
    expect(footer!.props).toMatchObject({ part: 'b', col: 2 });
  });

  it('gives the width of a main under a main to that main, not to the first part', () => {
    for (const section of childrenOf(NestedLayout)) {
      expect(section.children?.map((child) => child.props['col'])).toEqual([1, 3]);
    }
  });

  it('draws a layout inside a layout, and adds nothing to a sibling', () => {
    expect(childrenOf(OuterLayout)[0]!.children).toHaveLength(2);
    expect(childrenOf(SiblingLayout).map((child) => child.props['name'])).toEqual(['footer']);
    expect(childrenOf(ComponentsLayout)).toHaveLength(6);
  });

  it('records the regions of a routed page and draws its main', () => {
    expect(childrenOf(PageProbe).map((child) => child.props['name'])).toEqual(['main']);
    expect(getModelUiSlots(PageProbe)).toEqual([
      { property: 'top', slot: 'top', component: PartComponent },
      { property: 'right', slot: 'right', component: PartComponent, props: { a: 1 }, id: 'x' },
    ]);
  });

  it('records the regions of a @model() base and of its @model() subclass, base first', () => {
    expect(getModelUiSlots(ChildPageModel).map(({ slot }) => slot)).toEqual(['top', 'bottom']);
  });

  it('refuses a model for a region, and a model with no @uilayout', () => {
    expect(() => {
      class RegionModel extends HarnessPageModel {
        @uislot(InnerModel) override top!: string;
      }
      return RegionModel;
    }).toThrow('@uislot: no selector found for the component of "top"');
    expect(() => {
      class NoLayout extends HarnessLayoutModel {
        @uislot(BareModel) override top!: string;
      }
      return NoLayout;
    }).toThrow('@uislot: no @uilayout found on the model of "top"');
  });
});
