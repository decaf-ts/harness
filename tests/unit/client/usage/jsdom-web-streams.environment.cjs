// jsdom environment for client surfaces that transitively import the harness
// streaming helpers. The bundled `eventsource-parser` expects the Node web
// stream globals, which jsdom's sandbox does not expose to the module graph.
// Re-use the standard harness jsdom environment and add those globals.
const { TestEnvironment: BaseEnvironment } = require("jest-environment-jsdom");
const { TransformStream, ReadableStream, WritableStream } = require("node:stream/web");
const { TextDecoder, TextEncoder } = require("node:util");

class UsageJsdomEnvironment extends BaseEnvironment {
  constructor(config, context) {
    super(config, context);
    const globals = this.global;
    globals.TransformStream = globals.TransformStream ?? TransformStream;
    globals.ReadableStream = globals.ReadableStream ?? ReadableStream;
    globals.WritableStream = globals.WritableStream ?? WritableStream;
    globals.TextDecoder = globals.TextDecoder ?? TextDecoder;
    globals.TextEncoder = globals.TextEncoder ?? TextEncoder;
  }
}

module.exports = UsageJsdomEnvironment;
