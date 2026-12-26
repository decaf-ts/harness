/**
 * @description Metadata key of the `@ComputerOnly()` mark on a controller or handler
 * @type {string}
 * @const COMPUTER_ONLY_METADATA
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export const COMPUTER_ONLY_METADATA = "decaf.harness.computer-only";

/**
 * @description Options of the `@ComputerOnly()` mark
 * @interface ComputerOnlyOptions
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export interface ComputerOnlyOptions {
  /**
   * Route kind a remote visitor may still call. `"terminal"` lets the route
   * through only while the owner turned on "Terminal on devices".
   */
  readonly unless?: "terminal";
}

function attach(
  target: object,
  options: ComputerOnlyOptions,
  propertyKey?: string | symbol
): void {
  const store = Reflect as unknown as {
    defineMetadata?: (
      key: string,
      value: unknown,
      target: object,
      propertyKey?: string | symbol
    ) => void;
  };
  if (typeof store.defineMetadata !== "function") return;
  store.defineMetadata(
    COMPUTER_ONLY_METADATA,
    { ...options },
    target,
    propertyKey as never
  );
}

/**
 * @description Mark a controller or one route as only for this computer
 * @summary `RemotePolicy` refuses it to every remote visitor with `403`
 * `ComputerOnlyError`. `@ComputerOnly({ unless: "terminal" })` lets a device
 * admitted with the terminal switch on call the route.
 * @param {ComputerOnlyOptions} [options] Options of the mark.
 * @return {ClassDecorator & MethodDecorator} the decorator.
 * @function ComputerOnly
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 * @example
 * ```typescript
 * @Controller("remote")
 * @ComputerOnly()
 * export class RemoteController {}
 * ```
 */
export function ComputerOnly(
  options: ComputerOnlyOptions = {}
): ClassDecorator & MethodDecorator {
  return ((
    target: object,
    propertyKey?: string | symbol,
    descriptor?: PropertyDescriptor
  ): void => {
    if (descriptor && typeof descriptor.value === "function") {
      attach(descriptor.value, options);
      return;
    }
    attach(target, options);
  }) as ClassDecorator & MethodDecorator;
}

function read(target: unknown): ComputerOnlyOptions | undefined {
  if (!target || (typeof target !== "function" && typeof target !== "object")) {
    return undefined;
  }
  const store = Reflect as unknown as {
    getOwnMetadata?: (key: string, target: object) => unknown;
  };
  if (typeof store.getOwnMetadata !== "function") return undefined;
  const found = store.getOwnMetadata(COMPUTER_ONLY_METADATA, target as object);
  return found && typeof found === "object"
    ? (found as ComputerOnlyOptions)
    : undefined;
}

/**
 * @description Read the `@ComputerOnly()` mark of a handler or a controller
 * @summary The more specific mark wins: the handler first, then the class.
 * @param {unknown} handler The handler function (Nest handler or controller method).
 * @param {unknown} [controller] The controller class, when the mark may be on it.
 * @return {ComputerOnlyOptions | undefined} the mark, when present.
 * @function computerOnlyOf
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export function computerOnlyOf(
  handler: unknown,
  controller?: unknown
): ComputerOnlyOptions | undefined {
  return read(handler) ?? read(controller);
}
