# Blackjack

[![CI](https://github.com/razvanmuscalu/blackjack/actions/workflows/ci.yml/badge.svg)](https://github.com/razvanmuscalu/blackjack/actions/workflows/ci.yml)

## Razvan's Notes

I enjoyed doing this challenge, learning some TypeScript along the way too.

I worked in a full AI native way by making use of Claude Code, so everything else in this repo, other than this paragraph, was written by AI. I was, however, involved in all decision making along the way, and I reviewed at each stage, so I _should_ be able to defend all choices in this project, although please be mindful I have no commercial experience with JS/TS. This is also a main reason why I was explicit early in the project's planning phase to use vanilla TS as much as possible.

The entire conversation history is in AI_CONVERSATION.md with further files under docs/conversation. Each entry under docs/conversation was a different Claude Code session. I used plan mode throughout the sessions; I did not make use of bigger tools like OpenSpec as I thought it's overkill for this challenge.

I started by setting up the project and have it ready for TS coding, by installing a few plugins and skills.

I then refined the spec, closed gaps, documented necessary assumptions and was explicit about what is left out of MVP and can be done as follow-ups (as per the backlog). DESIGN.md, REQUIREMENTS.md, TASKS.md, SPEC.md came into existence here. This is where, I would say, I spent most of my time in this project. It was definitely the longest session.

TASKS.MD formed a strong base for the rest of the overall project development lifecycle and I was able to follow through tasks T1-T6 without any major deviations. I adjusted a few minor things along the way, as per the AI conversation shows.

Thank you in advance for taking the time to review my submission! (There is a fair bit of AI dense documentation - please let me know if you'd like me to trim it down :smile: Looking forward to getting your feedback! :raised_hands:

### Edit

After reflecting on the exercise and the game of Blackjack. I realised that most likely the very next step would be to evolve the Blackjack MVP (as per the given spec) into a more complete Blackjack game (e.g. player choices, multiple rounds, etc.)

This sort of extensibility is something that could/should be baked into design of the code from the get-go. To allow for future extensibility, a proposed design, based on a state machine, lives under scratchpad folder.

I did not go down this route as the given spec is quite explicit on the rules of the game, but I would be happy to chat further about this in the interview.

## Overview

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
that works offline — including the HTTP client's tests and the program's own, both of which use a
local server, the latter by spawning the CLI at it — so a network outage can never look like a broken
game. `npm run test:e2e` is the tier that checks the program against the live endpoint.
[`docs/DESIGN.md`](docs/DESIGN.md) sets out why the split falls there, and
[`docs/AUDIT.md`](docs/AUDIT.md) maps each requirement to the test that covers it.

That same split decides what CI does. [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs all
three commands on every push and pull request, but in two jobs: `npm run typecheck` and `npm test`
are the gate, and they are what the badge above reports. The end-to-end tier runs beside them and is
marked `continue-on-error`, so it reports its result without being able to fail the build — an
outage at someone else's endpoint is not a broken game, and should not turn the badge red.
