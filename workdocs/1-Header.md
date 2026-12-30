[![Banner](./workdocs/assets/decaf-logo.svg)](https://github.com/decaf-ts/harness)

# Decaf TS — AI Harness Package

`@decaf-ts/harness` is a client-server AI harness built on the decaf-ts stack: a `for-nest` backend, a `for-angular` frontend, and a framework-free, back-end-only core runtime (both sides share only `src/shared`). It reproduces the DeepSeek harness experience — session sidebar, conversation/chat with tool and reasoning rendering, composer, and settings — implemented with decaf services, decorated models, and injectable registries. LLM access goes through a pluggable provider seam (`deepseek`, an OpenAI-compatible `custom`, or a deterministic `mock`), durable sessions are an append-only event log over decaf persistence (filesystem or RAM), and the runtime is extended through bundles, profiles, and npm plugin packages.
