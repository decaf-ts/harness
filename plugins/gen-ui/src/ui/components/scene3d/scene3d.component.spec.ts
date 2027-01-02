import type { Mock } from 'vitest';

import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { NgxMediaService, NgxRenderingEngine } from '@decaf-ts/for-angular';
import { GenuiAssetLoaderService } from '../../services/genui-asset-loader.service';
import { GenuiI18nService } from '../../services/genui-i18n';
import { GENUI_LIMITS } from '../../../shared/genui/runtime/limits';
import type { GenuiNode } from '../../helpers/types/node';
import type { GenuiScene3D } from '../../helpers/types/diagrams';
import { DcfHarnessGenUiScene3dComponent } from './scene3d.component';
import { genuiScene3dTheme } from './theme';

interface StubVector {
  x: number;
  y: number;
  z: number;
  set(x: number, y: number, z: number): void;
}

interface StubMeshInstance {
  geometry: { kind: string };
  position: StubVector;
  rotation: StubVector;
  scale: StubVector;
}

interface ThreeRecord {
  colors: unknown[];
  ambient: Array<[number, number]>;
  directional: Array<[number, number]>;
  geometries: string[];
  geometryArgs: number[][];
  materials: number[];
  meshes: StubMeshInstance[];
  scenes: unknown[];
  cameras: unknown[];
  renderArgs: unknown[];
  rendered: number;
  disposed: number;
  size: [number, number];
}

let record: ThreeRecord;

function resetRecord(): void {
  record = {
    colors: [],
    ambient: [],
    directional: [],
    geometries: [],
    geometryArgs: [],
    materials: [],
    meshes: [],
    scenes: [],
    cameras: [],
    renderArgs: [],
    rendered: 0,
    disposed: 0,
    size: [0, 0],
  };
}

resetRecord();

function stubVector(): StubVector {
  return {
    x: 0,
    y: 0,
    z: 0,
    set(x: number, y: number, z: number): void {
      this.x = x;
      this.y = y;
      this.z = z;
    },
  };
}

/** Deterministic geometry stub; records the kind and the constructor arguments. */
function geometry(kind: string) {
  return class {
    readonly kind = kind;
    constructor(...sizes: number[]) {
      record.geometries.push(kind);
      record.geometryArgs.push(sizes);
    }
  };
}

/** Deterministic Three.js API stub; no engine is loaded and nothing renders. */
const THREE = {
  Scene: class {
    background: unknown = null;
    children: unknown[] = [];
    constructor() {
      record.scenes.push(this);
    }
    add(object: unknown): void {
      this.children.push(object);
    }
  },
  PerspectiveCamera: class {
    position = stubVector();
    constructor(fov: number, aspect: number, near: number, far: number) {
      void [fov, aspect, near, far];
      record.cameras.push(this);
    }
    lookAt(x: number, y: number, z: number): void {
      void [x, y, z];
    }
  },
  WebGLRenderer: class {
    domElement = document.createElement('canvas');
    constructor(options: { antialias: boolean; alpha: boolean }) {
      void options;
    }
    setSize(width: number, height: number): void {
      record.size = [width, height];
      this.domElement.width = width;
      this.domElement.height = height;
    }
    render(scene: unknown, camera: unknown): void {
      record.rendered += 1;
      record.renderArgs = [scene, camera];
    }
    dispose(): void {
      record.disposed += 1;
    }
  },
  Color: class {
    constructor(value: string | number) {
      record.colors.push(value);
    }
  },
  AmbientLight: class {
    constructor(color: number, intensity: number) {
      record.ambient.push([color, intensity]);
    }
  },
  DirectionalLight: class {
    position = stubVector();
    constructor(color: number, intensity: number) {
      record.directional.push([color, intensity]);
    }
  },
  BoxGeometry: geometry('box'),
  SphereGeometry: geometry('sphere'),
  ConeGeometry: geometry('cone'),
  CylinderGeometry: geometry('cylinder'),
  TorusGeometry: geometry('torus'),
  MeshStandardMaterial: class {
    constructor(options: { color: number }) {
      record.materials.push(options.color);
    }
  },
  Mesh: class {
    position = stubVector();
    rotation = stubVector();
    scale = stubVector();
    geometry: { kind: string };
    constructor(geometry: { kind: string }, material: unknown) {
      void material;
      this.geometry = geometry;
      record.meshes.push(this);
    }
  },
};

let mediaDark: WritableSignal<boolean>;
let loadSpy: Mock;

function root(fixture: ComponentFixture<DcfHarnessGenUiScene3dComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function hasSlot(node: Element | null, slot: string): boolean {
  const tokens = slot.split(' ').filter(Boolean);
  return tokens.length > 0 && tokens.every((token) => node?.classList.contains(token));
}

function host(fixture: ComponentFixture<DcfHarnessGenUiScene3dComponent>): HTMLElement | null {
  return root(fixture).querySelector(`div[data-slot="root"]`);
}

function caption(fixture: ComponentFixture<DcfHarnessGenUiScene3dComponent>): HTMLElement | null {
  return root(fixture).querySelector(`[data-slot="title"]`);
}

function failure(fixture: ComponentFixture<DcfHarnessGenUiScene3dComponent>): HTMLElement | null {
  return root(fixture).querySelector(`p[data-slot="empty"]`);
}

/** What the two kit classes of the theme compute to in these specs. */
const MESH = 'rgb(9, 8, 7)';
const LIGHT = 'rgb(6, 5, 4)';
beforeAll(() => {
  const style = document.head.appendChild(document.createElement('style'));
  style.textContent = `.${genuiScene3dTheme.meshColor}{color:${MESH}}.${genuiScene3dTheme.lightColor}{color:${LIGHT}}`;
});

function scene(overrides: Partial<GenuiScene3D> = {}): GenuiScene3D {
  return { type: 'scene3d', meshes: [], ...overrides };
}

function mount(node: GenuiScene3D): ComponentFixture<DcfHarnessGenUiScene3dComponent> {
  const fixture = TestBed.createComponent(DcfHarnessGenUiScene3dComponent);
  fixture.componentRef.setInput('node', node as GenuiNode);
  fixture.detectChanges();
  return fixture;
}

async function rendered(fixture: ComponentFixture<DcfHarnessGenUiScene3dComponent>, frames = 1): Promise<void> {
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(record.rendered).toBe(frames);
  });
}

describe('DcfHarnessGenUiScene3dComponent', () => {
  beforeEach(() => {
    resetRecord();
    mediaDark = signal(false);
    loadSpy = vi.fn(async () => THREE);
    TestBed.configureTestingModule({
      imports: [DcfHarnessGenUiScene3dComponent],
      providers: [
        provideTranslateService(),
        { provide: GenuiAssetLoaderService, useValue: { load: loadSpy } },
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: mediaDark,
            toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
              host.nativeElement.classList.toggle(name, enabled),
          },
        },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  describe('render pipeline', () => {
    /** A one pixel canvas: it ignores a colour it does not know, as the real one does. */
    function stubCanvas(pixels: Record<string, number[]>): string[] {
      const painted: string[] = [];
      let style = 'transparent';
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        set fillStyle(color: string) {
          painted.push(color);
          if (color in pixels) style = color;
        },
        fillRect: () => undefined,
        getImageData: () => ({ data: pixels[style] }),
      } as unknown as ReturnType<HTMLCanvasElement['getContext']>);
      return painted;
    }

    it('hands the engine an sRGB number when the computed colour is one it cannot parse', async () => {
      const computed = 'oklch(0.24 0 0)';
      const real = window.getComputedStyle.bind(window);
      vi.spyOn(window, 'getComputedStyle').mockImplementation((element) =>
        (element as Element).classList.contains(genuiScene3dTheme.meshColor) ? ({ color: computed } as CSSStyleDeclaration) : real(element)
      );
      const painted = stubCanvas({ transparent: [0, 0, 0, 0], [computed]: [31, 32, 33, 255], [LIGHT]: [6, 5, 4, 255] });

      await rendered(mount(scene({ meshes: [{ shape: 'box' }] })));

      expect(painted).toContain(computed);
      expect(record.materials).toEqual([0x1f2021]);
      expect([record.ambient[0]![0], record.directional[0]![0]]).toEqual([0x060504, 0x060504]);
    });

    it.each(['not-a-colour', 'transparent'])('keeps the background of the engine for %s', async (background) => {
      stubCanvas({ transparent: [0, 0, 0, 0], [MESH]: [9, 8, 7, 255], [LIGHT]: [6, 5, 4, 255] });

      await rendered(mount(scene({ background })));

      expect(record.colors).toEqual([]);
      expect((record.scenes[0] as { background: unknown }).background).toBeNull();
    });

    it('attaches the engine canvas to the themed host and renders one frame', async () => {
      const fixture = mount(scene({ title: 'Primitive showcase', meshes: [{ shape: 'box' }] }));

      await rendered(fixture);

      const element = host(fixture);
      expect(element).not.toBeNull();
      expect(hasSlot(element, genuiScene3dTheme.root)).toBe(true);
      expect(element!.querySelector('canvas')).not.toBeNull();
      expect(record.rendered).toBe(1);
      expect(record.renderArgs[0]).toBe(record.scenes[0]);
      expect(record.renderArgs[1]).toBe(record.cameras[0]);
      expect(record.size).toEqual([320, 280]);
    });

    it('gives the engine the colours of two kit classes', async () => {
      await rendered(mount(scene({ meshes: [{ shape: 'box' }] })));

      expect(record.materials).toEqual([MESH]);
      expect([record.ambient[0]![0], record.directional[0]![0]]).toEqual([LIGHT, LIGHT]);
    });

    it('sets a string background through the engine Color and skips an absent one', async () => {
      const withBackground = mount(scene({ background: '#eef2ff' }));
      await rendered(withBackground);
      expect(record.colors).toEqual(['#eef2ff']);

      const withoutBackground = mount(scene());
      await rendered(withoutBackground, 2);
      expect(record.colors).toEqual(['#eef2ff']);
    });

    it.each([
      ['above the ceiling', 5, 2],
      ['below zero', -1, 0],
      ['absent, defaulting to 0.8', undefined, 0.8],
    ])('clamps the ambient light %s', async (_label, ambient, expected) => {
      const fixture = mount(scene({ ambient }));

      await rendered(fixture);

      expect(record.ambient).toEqual([[LIGHT, expected]]);
      expect(record.directional).toEqual([[LIGHT, 1.1]]);
    });

    it('caps the mesh count at GENUI_LIMITS.maxMeshes', async () => {
      const meshes = Array.from({ length: GENUI_LIMITS.maxMeshes + 3 }, () => ({ shape: 'box' as const }));
      const fixture = mount(scene({ meshes }));

      await rendered(fixture);

      expect(record.meshes).toHaveLength(GENUI_LIMITS.maxMeshes);
    });

    it('builds the five geometry kinds with default sizing, transforms and material', async () => {
      const fixture = mount(
        scene({
          meshes: [
            { shape: 'box' },
            { shape: 'sphere' },
            { shape: 'cone' },
            { shape: 'cylinder' },
            { shape: 'torus' },
          ],
        })
      );

      await rendered(fixture);

      expect(record.geometries).toEqual(['box', 'sphere', 'cone', 'cylinder', 'torus']);
      expect(record.geometryArgs).toEqual([
        [1, 1, 1],
        [1, 24, 16],
        [1, 1, 24],
        [1, 1, 1, 24],
        [1, 0.25, 16, 48],
      ]);
      expect(record.materials).toEqual([MESH, MESH, MESH, MESH, MESH]);
      const first = record.meshes[0]!;
      expect([first.position.x, first.position.y, first.position.z]).toEqual([-3.2, 0, 0]);
      expect(record.meshes[1]!.position.x).toBe(-1.6);
      expect([first.rotation.x, first.rotation.y, first.rotation.z]).toEqual([0, 0, 0]);
      expect([first.scale.x, first.scale.y, first.scale.z]).toEqual([1, 1, 1]);
    });

    it('honours explicit size tuples and transforms', async () => {
      const fixture = mount(
        scene({
          meshes: [
            {
              shape: 'box',
              size: [2, 3, 4],
              position: [1, 2, 3],
              rotation: [0.1, 0.2, 0.3],
              scale: [2, 2, 2],
            },
          ],
        })
      );

      await rendered(fixture);

      expect(record.geometryArgs[0]).toEqual([2, 3, 4]);
      const mesh = record.meshes[0]!;
      expect([mesh.position.x, mesh.position.y, mesh.position.z]).toEqual([1, 2, 3]);
      expect([mesh.rotation.x, mesh.rotation.y, mesh.rotation.z]).toEqual([0.1, 0.2, 0.3]);
      expect([mesh.scale.x, mesh.scale.y, mesh.scale.z]).toEqual([2, 2, 2]);
    });
  });

  describe('failure and lifecycle', () => {
    it('shows the localized failure and no canvas when the load rejects', async () => {
      loadSpy.mockRejectedValue(new Error('Three.js asset unavailable'));
      const fixture = mount(scene());

      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(fixture.componentInstance.failed()).toBe(true);
      });

      expect(host(fixture)).toBeNull();
      expect(failure(fixture)?.textContent?.trim()).toBe(
        TestBed.inject(GenuiI18nService).t('scene3d.failed')
      );
    });

    it('localizes the failure into Portuguese', async () => {
      TestBed.inject(GenuiI18nService).setLocale('pt');
      loadSpy.mockRejectedValue(new Error('boom'));
      const fixture = mount(scene());

      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(fixture.componentInstance.failed()).toBe(true);
      });

      expect(failure(fixture)?.textContent?.trim()).toBe('Não foi possível desenhar a cena 3D');
    });

    it('shows the preparing text while loading and retries an unavailable engine', async () => {
      let pending!: (value: unknown) => void;
      loadSpy.mockImplementationOnce(
        () => new Promise((resolve) => (pending = resolve))
      );
      const fixture = mount(scene());
      expect(root(fixture).querySelector('[data-slot="loading"]')?.textContent?.trim()).toBe(
        fixture.componentInstance.loadingText
      );
      pending(THREE);
      await rendered(fixture);

      loadSpy.mockRejectedValueOnce(new Error('engine offline')).mockResolvedValueOnce(THREE);
      const retried = mount(scene({ meshes: [{ shape: 'box' }] }));
      await vi.waitFor(() => {
        retried.detectChanges();
        expect(retried.componentInstance.failed()).toBe(true);
      });
      expect(retried.componentInstance.unavailable()).toBe(true);
      (root(retried).querySelector('[data-testid="genui-scene3d-retry"]') as HTMLElement).click();
      await rendered(retried, 2);
      expect(retried.componentInstance.failed()).toBe(false);
      expect(host(retried)?.querySelector('canvas')).not.toBeNull();
    });

    it('disposes the renderer on destroy', async () => {
      const fixture = mount(scene({ meshes: [{ shape: 'box' }] }));
      await rendered(fixture);

      expect(record.disposed).toBe(0);
      fixture.destroy();
      expect(record.disposed).toBe(1);
    });

    it('re-renders when the node changes', async () => {
      const fixture = mount(scene({ meshes: [{ shape: 'box' }] }));
      await rendered(fixture);
      expect(record.meshes).toHaveLength(1);

      fixture.componentRef.setInput(
        'node',
        scene({ meshes: [{ shape: 'sphere' }, { shape: 'torus' }] }) as GenuiNode
      );
      await rendered(fixture, 2);

      expect(record.meshes).toHaveLength(3);
      expect(host(fixture)?.querySelectorAll('canvas')).toHaveLength(1);
    });
  });

  describe('title, locale and theme', () => {
    it('renders the title caption and the 3D scene aria fallback', async () => {
      const titled = mount(scene({ title: 'Primitive showcase' }));
      await rendered(titled);
      expect(caption(titled)?.textContent?.trim()).toBe('Primitive showcase');
      expect(host(titled)?.getAttribute('aria-label')).toBe('Primitive showcase');

      const untitled = mount(scene());
      await rendered(untitled, 2);
      expect(caption(untitled)).toBeNull();
      expect(host(untitled)?.getAttribute('aria-label')).toBe('3D scene');
    });

    it('renders every theme slot through the DOM from the theme constant', async () => {
      const fixture = mount(scene({ title: 'Slot walk' }));
      await rendered(fixture);

      expect(hasSlot(host(fixture), genuiScene3dTheme.root), `root ${genuiScene3dTheme.root}`).toBe(
        true
      );
      expect(
        hasSlot(caption(fixture), genuiScene3dTheme.title),
        `title ${genuiScene3dTheme.title}`
      ).toBe(true);
      const canvas = host(fixture)?.querySelector('canvas');
      expect(hasSlot(canvas ?? null, genuiScene3dTheme.canvas), `canvas ${genuiScene3dTheme.canvas}`).toBe(true);

      loadSpy.mockRejectedValue(new Error('boom'));
      const failedFixture = mount(scene());
      await vi.waitFor(() => {
        failedFixture.detectChanges();
        expect(failedFixture.componentInstance.failed()).toBe(true);
      });
      expect(
        hasSlot(failure(failedFixture), genuiScene3dTheme.empty),
        `empty ${genuiScene3dTheme.empty}`
      ).toBe(true);
    });
  });

  describe('component contract', () => {
    it('exposes the IDecafComponent surface, merges caller classes and toggles the dark palette', async () => {
      const fixture = mount(scene());
      const component = fixture.componentInstance;

      for (const name of ['className', 'uid', 'locale', 'refreshing', 'enableDarkMode'] as const) {
        expect(isSignal(component[name]), name).toBe(true);
      }
      expect(isSignal(component.elementClass)).toBe(true);
      expect(component.uid()).toMatch(/^dcf-genui-scene3d-/);
      expect(component.elementClass()).toContain(genuiScene3dTheme.root);

      await rendered(fixture);
      fixture.componentRef.setInput('className', 'caller-class');
      fixture.detectChanges();
      expect(host(fixture)?.classList.contains('caller-class')).toBe(true);

      const hostElement = root(fixture);
      expect(hostElement.classList.contains('dcf-palette-dark')).toBe(false);
      mediaDark.set(true);
      fixture.detectChanges();
      expect(hostElement.classList.contains('dcf-palette-dark')).toBe(true);
      fixture.componentRef.setInput('enableDarkMode', false);
      fixture.detectChanges();
      expect(hostElement.classList.contains('dcf-palette-dark')).toBe(false);
    });

    it('registers under its selector in the dynamic engine registry', () => {
      expect(NgxRenderingEngine.components('ngx-decaf-harness-gen-ui-scene3d').constructor).toBe(
        DcfHarnessGenUiScene3dComponent
      );
    });
  });
});
