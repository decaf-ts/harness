import {
  controlError,
  type ControlRegistry,
  type ControlSurfaceDescriptor,
  type ControlSurfaceHandlers,
} from "@decaf-ts/integrations/control";
import {
  cloneSurfaceDescriptor,
  cloneSurfaceHandlers,
  composeSurfaceLayers,
  inferredLayers,
  type ExplicitSurfaceLayer,
  type InferredSurfaceLayer,
  type SurfaceLayers,
} from "./controlSupport.js";

export class ControlSurfaceLayers {
  private readonly surfaceLayers = new Map<string, SurfaceLayers>();

  constructor(private readonly registry: ControlRegistry) {}

  registerSurface(
    descriptor: ControlSurfaceDescriptor,
    handlers: ControlSurfaceHandlers = {}
  ): () => void {
    const id =
      descriptor && typeof descriptor === "object"
        ? (descriptor as ControlSurfaceDescriptor).id
        : undefined;
    if (typeof id !== "string" || !id.trim().length) {
      return this.registry.registerSurface(descriptor, handlers);
    }
    const layers = this.surfaceLayers.get(id);
    if (layers?.explicit) {
      throw controlError("CONFLICT", `surface ${id} is already registered`, {
        surface: id,
      });
    }
    const explicit: ExplicitSurfaceLayer = {
      descriptor: cloneSurfaceDescriptor(descriptor),
      handlers: cloneSurfaceHandlers(handlers),
    };
    if (!layers) {
      this.registry.registerSurface(descriptor, handlers);
      const created: SurfaceLayers = { explicit };
      this.surfaceLayers.set(id, created);
      let disposed = false;
      return () => {
        if (disposed) return;
        disposed = true;
        const current = this.surfaceLayers.get(id);
        if (!current || current.explicit !== explicit) return;
        current.explicit = undefined;
        if (inferredLayers(current).length) {
          this.replaceRegistrySurface(
            id,
            composeSurfaceLayers(inferredLayers(current), undefined)
          );
        } else {
          this.surfaceLayers.delete(id);
          this.registry.unregisterSurface(id);
        }
      };
    }
    const previous = this.registry.getSurface(id);
    const nextLayers: SurfaceLayers = { ...layers, explicit };
    const composed = composeSurfaceLayers(inferredLayers(nextLayers), explicit)!;
    try {
      this.replaceRegistrySurface(id, composed);
    } catch (error) {
      if (previous) {
        this.replaceRegistrySurface(id, {
          descriptor: previous.descriptor,
          handlers: previous.handlers,
        });
      }
      throw error;
    }
    this.surfaceLayers.set(id, nextLayers);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      const current = this.surfaceLayers.get(id);
      if (!current || current.explicit !== explicit) return;
      current.explicit = undefined;
      if (inferredLayers(current).length) {
        this.replaceRegistrySurface(
          id,
          composeSurfaceLayers(inferredLayers(current), undefined)
        );
      } else {
        this.surfaceLayers.delete(id);
        this.registry.unregisterSurface(id);
      }
    };
  }

  registerInferredSurface(
    pluginId: string,
    descriptor: ControlSurfaceDescriptor,
    handlers: ControlSurfaceHandlers = {}
  ): () => void {
    const id = descriptor?.id;
    if (typeof id !== "string" || !id.trim().length) {
      throw controlError("VALIDATION", "inferred surface requires a non-empty id");
    }
    const inferred: InferredSurfaceLayer = {
      pluginId,
      descriptor: cloneSurfaceDescriptor(descriptor),
      handlers: cloneSurfaceHandlers(handlers),
    };
    const existing = this.surfaceLayers.get(id);
    const nextInferred = new Map(existing?.inferred ?? []);
    nextInferred.set(pluginId, inferred);
    const nextLayers: SurfaceLayers = {
      ...(existing ?? {}),
      inferred: nextInferred,
    };
    const composed = composeSurfaceLayers(
      inferredLayers(nextLayers),
      nextLayers.explicit
    )!;
    if (!existing) {
      this.registry.registerSurface(composed.descriptor, composed.handlers);
      this.surfaceLayers.set(id, nextLayers);
    } else {
      const previous = this.registry.getSurface(id);
      try {
        this.replaceRegistrySurface(id, composed);
      } catch (error) {
        if (previous) {
          this.replaceRegistrySurface(id, {
            descriptor: previous.descriptor,
            handlers: previous.handlers,
          });
        }
        throw error;
      }
      this.surfaceLayers.set(id, nextLayers);
    }
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      const current = this.surfaceLayers.get(id);
      if (!current || current.inferred?.get(pluginId) !== inferred) return;
      current.inferred!.delete(pluginId);
      if (current.inferred!.size === 0) current.inferred = undefined;
      if (inferredLayers(current).length) {
        this.replaceRegistrySurface(
          id,
          composeSurfaceLayers(inferredLayers(current), current.explicit)
        );
      } else if (current.explicit) {
        this.replaceRegistrySurface(
          id,
          composeSurfaceLayers(undefined, current.explicit)
        );
      } else {
        this.surfaceLayers.delete(id);
        this.registry.unregisterSurface(id);
      }
    };
  }

  private replaceRegistrySurface(
    id: string,
    next:
      | {
          descriptor: ControlSurfaceDescriptor;
          handlers: ControlSurfaceHandlers;
        }
      | undefined
  ): void {
    if (this.registry.hasSurface(id)) {
      this.registry.unregisterSurface(id);
    }
    if (!next) return;
    this.registry.registerSurface(next.descriptor, next.handlers);
  }

  unregisterSurface(surfaceId: string): boolean {
    const layers = this.surfaceLayers.get(surfaceId);
    this.surfaceLayers.delete(surfaceId);
    const removed = this.registry.unregisterSurface(surfaceId);
    return removed || Boolean(layers);
  }

  hasSurface(surfaceId: string): boolean {
    return this.registry.hasSurface(surfaceId);
  }

  listSurfaces(): string[] {
    return this.registry.listSurfaces().map((entry) => entry.descriptor.id);
  }

  surfaceOf(surfaceId: string): ControlSurfaceDescriptor | undefined {
    return this.registry.getSurface(surfaceId)?.descriptor;
  }
}
