# Blackjack

[![CI](https://github.com/razvanmuscalu/blackjack/actions/workflows/ci.yml/badge.svg)](https://github.com/razvanmuscalu/blackjack/actions/workflows/ci.yml)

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
| [`docs/TASKS.md`](docs/TASKS.md) | The work, split into tasks |
| [`docs/BACKLOG.md`](docs/BACKLOG.md) | Work considered and consciously deferred |
| [`docs/AUDIT.md`](docs/AUDIT.md) | Every requirement and assumption, and the test that proves it |

[`AI_CONVERSATION.md`](AI_CONVERSATION.md) indexes the AI conversation history, with per-session
transcripts in [`docs/conversation/`](docs/conversation/).

## Prerequisites

Node 24, installed here via [nvm](https://github.com/nvm-sh/nvm):

```bash
nvm install 24
npm install
```

The version is pinned rather than left as `--lts`, which moves. There is no build step — Node 24
runs the TypeScript sources directly.

**One runtime dependency**, `zod`, which validates the deck the endpoint returns; it has no
dependencies of its own. The dev dependencies are TypeScript and its Node types — the tests need
nothing beyond the standard library, including the one that exercises the HTTP call. See
[`docs/DESIGN.md`](docs/DESIGN.md) for why the one dependency earns its place.

## Running it

```bash
# the sandbox deck, played as Razvan
node src/main.ts

# an explicit deck URL
node src/main.ts https://sandbox.getunleash.io/blackjack/shuffle

# …and a player name
node src/main.ts https://sandbox.getunleash.io/blackjack/shuffle Ivar
```

Both arguments are positional and optional: the first is the deck URL, defaulting to the sandbox
endpoint above; the second is the player's name, defaulting to `Razvan`. A name cannot be given
without a URL — a lone argument is read as the URL.

One round is played and the result printed:

```
Winner: Ivar

Dealer | 24 | CQ,H6,D8
Ivar | 19 | C8,CA
```

The deck is reshuffled by the endpoint on every call, so the outcome differs each run. If the deck
cannot be fetched, the program explains why on stderr, writes nothing to stdout, and exits non-zero.

## Commands

```bash
npm test            # the hermetic test suite — no network, passes offline
npm run test:e2e    # the end-to-end suite — needs the internet, hits the live endpoint
npm run typecheck   # type check — required, see below
```

`npm run typecheck` is not optional. Node strips type annotations at load time **without checking
them**, so running the code proves nothing about its types. `tsc` is configured with `noEmit` and
used purely as a checker.

The two test commands are split by **network egress**, not by test style: `npm test` runs everything
that works offline — including the HTTP client's tests, which use a local server — so a network
outage can never look like a broken game. `npm run test:e2e` is the tier that checks the program
against the live endpoint and the real command line. [`docs/DESIGN.md`](docs/DESIGN.md) sets out why
the split falls there, and [`docs/AUDIT.md`](docs/AUDIT.md) maps each requirement to the test that
covers it.

That same split decides what CI does. [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs all
three commands on every push and pull request, but in two jobs: `npm run typecheck` and `npm test`
are the gate, and they are what the badge above reports. The end-to-end tier runs beside them and is
marked `continue-on-error`, so it reports its result without being able to fail the build — an
outage at someone else's endpoint is not a broken game, and should not turn the badge red.
