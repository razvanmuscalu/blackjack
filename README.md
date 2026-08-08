# Blackjack

A command-line blackjack game in TypeScript, written as a take-home exercise.

It takes a deck URL as an argument, fetches a pre-shuffled deck over HTTP, plays one round between
the player and the dealer, and prints the result. The HTTP is *outbound* only — this is not a
server.

## Documentation

| Doc | What it holds |
|---|---|
| [`docs/SPEC.md`](docs/SPEC.md) | The exercise brief, transcribed verbatim |
| [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) | Requirements taken from the brief, and the assumptions made where it was silent |
| [`docs/DESIGN.md`](docs/DESIGN.md) | Module layout, types, testing strategy, and the decisions behind them |
| [`docs/TASKS.md`](docs/TASKS.md) | The remaining work, split into tasks |
| [`docs/BACKLOG.md`](docs/BACKLOG.md) | Work considered and consciously deferred |

[`AI_CONVERSATION.md`](AI_CONVERSATION.md) indexes the AI conversation history, with per-session
transcripts in [`docs/conversation/`](docs/conversation/).

## Prerequisites

Node 24, installed here via [nvm](https://github.com/nvm-sh/nvm):

```bash
nvm install --lts
```

No build step — Node 24 runs the TypeScript sources directly. **Zero runtime dependencies**; the
dev dependencies are TypeScript, its Node types, and `undici` for faking the network in tests.

## Commands

```bash
npm run typecheck   # type check — required, see below
```

`npm run typecheck` is not optional. Node strips type annotations at load time **without checking
them**, so running the code proves nothing about its types. `tsc` is configured with `noEmit` and
used purely as a checker.

Test commands (`npm test` for the hermetic suite, `npm run test:e2e` against the live endpoint)
arrive with the tasks that introduce them.
