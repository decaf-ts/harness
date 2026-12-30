/**
 * @module harness-creator/tests/unit/creator-console-exposure.test
 * @summary F1 regression for SAA-3353: the creator console models are
 * registered for persistence but must stay off the generated for-nest CRUD
 * surface, so requests can only advance through the approval-gated pipeline.
 *
 * The harness server module factory is imported with only `getModuleFor`
 * replaced, so the real `controllerExposure` defaults it builds are the thing
 * under test. No server is booted.
 */

import { describe, expect, vi } from "vitest";
const state = vi.hoisted(() => ({ options: undefined as Record<string, any> | undefined }));

vi.mock("@nestjs/common", () => {
  const methodDecorator = () => (
    _target: unknown,
    _property?: string,
    descriptor?: PropertyDescriptor
  ) => descriptor ?? _target;
  const classDecorator = () => (target: unknown) => target;
  const paramDecorator = () => () => undefined;
  return {
    Module: classDecorator,
    Controller: classDecorator,
    Injectable: classDecorator,
    Catch: () => classDecorator,
    UseGuards: () => methodDecorator,
    Get: methodDecorator,
    Post: methodDecorator,
    Put: methodDecorator,
    Patch: methodDecorator,
    Delete: methodDecorator,
    Sse: methodDecorator,
    HttpCode: () => paramDecorator,
    Body: paramDecorator,
    Inject: paramDecorator,
    Param: paramDecorator,
    Query: paramDecorator,
    Headers: paramDecorator,
    Req: paramDecorator,
    Res: paramDecorator,
    ArgumentsHost: class {},
    ExecutionContext: class {},
    CanActivate: class {},
    NotFoundException: class extends Error {},
    StreamableFile: class {
      constructor(readonly buffer?: unknown) {}
    },
  };
});

vi.mock("@decaf-ts/for-nest", () => {
  function Service(...args: any[]) {
    void args;
    return (target: unknown, key?: string, index?: number) => {
      void target;
      void key;
      void index;
      return undefined;
    };
  }
  (Service as any).get = () => undefined;
  return {
    // server models reached by the module import use it as a decorator
    expose: () => () => undefined,
    DecafCoreModule: {
      forRoot: () => ({}),
    },
    getModuleFor: () => ({
      forRoot: (_flavour: string, options: Record<string, any>) => {
        state.options = options;
        return {};
      },
    }),
    DecafRequestContext: class DecafRequestContext {},
    // the updates entry of the server module extends and configures these
    EventsController: class {},
    EventsSubscriptionController: class {},
    ObserverSubscriptionRegistry: class {},
    DecafStreamModule: { forFlavours: () => ({ module: class {} }) },
    OBSERVER_EVENTS_OPTIONS: "observer-events-options",
    Service,
  };
});

import "reflect-metadata";
import { createHarnessServerModule } from "../../../../src/backend/server/module.js";

describe("creator console generated-route exposure", () => {
  it("keeps CreatorRequest and CreatorAuditEvent off the generated CRUD routes", () => {
    state.options = undefined;

    createHarnessServerModule({
      decaf: {} as any,
      flavour: "test",
    });

    expect(state.options).toBeDefined();
    expect(state.options?.controllerExposure).toMatchObject({
      CreatorRequest: false,
      CreatorAuditEvent: false,
    });
  });
});
