# Blackjack

[![CI](https://github.com/razvanmuscalu/blackjack/actions/workflows/ci.yml/badge.svg)](https://github.com/razvanmuscalu/blackjack/actions/workflows/ci.yml)

> **You are on `backlog-exploration`, not the submission.** `main` is the submission and is
> unchanged. This branch is a workshop: it takes the game past the brief (backlog items F1–F6, F8
> and F10 have landed) and is now being used to work through TypeScript concepts deliberately. It has
> **no tests**, no session transcripts, no task or audit documents, and since X6 **no comments in
> `src/`** — all removed on purpose, so the typecheck is the only gate and the code is read as code.
> Everything the notes below describe still exists on `main`, comments included.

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

**On this branch** the `scratchpad/` fork has been deleted; the git history keeps it. It imported
half of `src/`, so every change made here broke the fork first — and the question it existed to ask,
*how would this code have to change to become a real game?*, has been answered by `src/` itself
changing.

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
| [`docs/BACKLOG.md`](docs/BACKLOG.md) | Work considered and consciously deferred — F1–F6, F8 and F10 have since landed on this branch |
| [`docs/TASKS.md`](docs/TASKS.md) | This branch's work, as tasks X0–X7 — one TypeScript concept per session |

`main`'s version of `docs/TASKS.md` is the MVP breakdown (T1–T6); here it is the exploration plan.
The requirement-to-test audit (`docs/AUDIT.md`) and the session transcripts (`AI_CONVERSATION.md`,
`docs/conversation/`) are on `main` only — they index the tests, which this branch does not have.

## Prerequisites

Node 24, installed here via [nvm](https://github.com/nvm-sh/nvm):

```bash
nvm install 24
npm install
```

The version is pinned rather than left as `--lts`, which moves. There is no build step — Node 24
runs the TypeScript sources directly.

**One runtime dependency**, `zod`, which validates the deck the endpoint returns; it has no
dependencies of its own. The dev dependencies are TypeScript and its Node types, and nothing else.
See [`docs/DESIGN.md`](docs/DESIGN.md) for why the one dependency earns its place.

## Running it

```bash
# the sandbox deck, played as Razvan
node src/main.ts

# an explicit deck URL
node src/main.ts https://sandbox.getunleash.io/blackjack/shuffle

# …and one seat per name
node src/main.ts https://sandbox.getunleash.io/blackjack/shuffle Ivar Astrid Bjorn
```

The arguments are positional and all optional: the first is the deck URL, defaulting to the sandbox
endpoint above; everything after it is a player's name, defaulting to a single seat called `Razvan`.
A name cannot be given without a URL — a lone argument is read as the URL.

The game is interactive on this branch (F2). Each player is asked `hit or stand?` in seat order,
with the dealer's hole card withheld; that conversation happens on **stderr**, so `2>/dev/null`
leaves only results on stdout. Once every seat is done the dealer plays their own hand to 17 (F3),
the round is settled, the chips are printed (F6), and you are asked whether to deal another:

```
$ printf 'stand\nn\n' | node src/main.ts
Dealer | 21 | C4,DA,HK,D6
Razvan | 15 | C7,H8 | lose

Razvan | 90
```

R15's `Winner:` line is gone: with more than one seat (F8) the dealer can be ahead of one player and
behind another at once, so each player's line carries its own outcome instead.

The deck is reshuffled by the endpoint on every call, so the outcome differs each run. If the deck
cannot be fetched, the program explains why on stderr and exits non-zero — and since a session can
print several rounds, it never prints a partial one. X5 put a policy behind that fetch: the request
gives up after five seconds and is retried up to three times when a retry could plausibly help (F10).
Every round still fetches its own deck — playing several off one is [F9](docs/BACKLOG.md), and it is
still deferred.

### A run you can repeat

Passing `deck:` and a deck, rather than a URL, plays the cards given and makes no network call at
all. With the answers piped in, the whole run is a function of the command line and stdin, so it
prints the same bytes every time:

```bash
printf 'stand\nn\n' | node src/main.ts 'deck:[{"suit":"SPADES","value":"7"},
  {"suit":"DIAMONDS","value":"6"},{"suit":"CLUBS","value":"8"},{"suit":"HEARTS","value":"10"},
  {"suit":"HEARTS","value":"4"},{"suit":"CLUBS","value":"5"}]' Ivar
```

```
Dealer | 20 | D6,H10,H4
Ivar | 15 | S7,C8 | lose

Ivar | 90
```

The cards are written as the JSON the endpoint returns, which is verbose on a command line and keeps
`parseDeck` the only thing in the program that decides what a card is. Cards are dealt round the
table — the first card to each player in seat order, then one to the dealer, twice (F5). A fixed deck
is dealt from the top for *every* round, so a multi-round session with one repeats the same hand.

## Commands

```bash
npm run typecheck   # the only gate on this branch — required, see below
```

`npm run typecheck` is not optional. Node strips type annotations at load time **without checking
them**, so running the code proves nothing about its types. `tsc` is configured with `noEmit` and
used purely as a checker.

**There are no tests here**, and `npm test` no longer exists. `main` has three tiers, split by
network egress rather than by test style, with `docs/AUDIT.md` mapping each requirement to the test
that proves it. They were removed on this branch because the work it does is moving guarantees *into
the type system* — a session is judged by whether the compiler now catches what a comment used to
assert — which makes the typecheck a coherent gate. The trade is real and worth naming: behaviour is
verified by running the program, not by a suite.

**There are no comments here either, since X6.** All 1350-odd lines of them came out of `src/`, and
what they argued now lives in [`docs/DESIGN.md`](docs/DESIGN.md) — decisions under *Decisions worth
defending*, and the `// R7`-style tags rebuilt as a *Requirement map*. That reframes the sentence
above rather than contradicting it: the measure is still whether a construct turns prose into a
compile error, but the prose it has to beat is now a paragraph in a document. What is genuinely lost
is having the argument stand where the reader is standing, and `DESIGN.md` says so.

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) is `main`'s gate and is left alone: it runs
`npm run typecheck` and `npm test` on pushes to `main` and on pull requests, with the end-to-end
tier beside them marked `continue-on-error` so an outage at someone else's endpoint cannot turn the
badge red. It is not wired to this branch, and a pull request from it would fail on the missing
`npm test` — the correct signal, not one to silence.
