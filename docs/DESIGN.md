# Design

Requirement and assumption IDs (R*, A*) refer to [`REQUIREMENTS.md`](REQUIREMENTS.md); backlog IDs
(F*) to [`BACKLOG.md`](BACKLOG.md).

## The organising idea

**The whole game is a pure function of the deck.**

```ts
playRound(deck: Card[], playerName: string): RoundResult
```

No I/O, no randomness, no clock. The deck arrives already shuffled from the endpoint (R1–R3), which
means the one source of non-determinism a card game normally has is *someone else's problem*. Every
rule in the brief is then a total function over an array.

This is the direct answer to *"we'd like to see tests for your logic"*. Testing a winner
branch needs no mocks, no fixtures, no network and no test doubles — construct an array, call the
function, assert the result. It is also why the module layout below pushes I/O to the very edges:
the further out the two impure modules sit, the more of the program is trivially testable.

## Modules

| Module | Responsibility | Purity |
|---|---|---|
| `src/card.ts` | `Card`/`Suit`/`Rank` types, `parseDeck`, `formatCard` | pure |
| `src/hand.ts` | `score`, `isBlackjack`, `isBust` | pure |
| `src/game.ts` | `playRound` | pure |
| `src/render.ts` | `renderResult` | pure |
| `src/cli.ts` | `parseArgs` | pure |
| `src/deck-source.ts` | `fetchDeck` — the one network call | **I/O** |
| `src/main.ts` | wiring, stderr, exit codes | **I/O** |

Five of seven modules are pure. Data flows one way and never loops back:

```
argv → parseArgs → fetchDeck → parseDeck → playRound → renderResult → stdout
       (cli)       (deck-source) (card)     (game)      (render)      (main)
```

## Types

```ts
type Suit = "HEARTS" | "CLUBS" | "SPADES" | "DIAMONDS";
type Rank = "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "J" | "Q" | "K" | "A";

type Card = { suit: Suit; value: Rank };
type Participant = { name: string; hand: Card[]; score: number };
type RoundResult = { winner: string; dealer: Participant; player: Participant };
```

`RoundResult` deliberately carries the finished score alongside the hand, even though the score is
derivable from the cards. That keeps `render.ts` free of arithmetic — it formats, and does nothing
else. Two modules computing the same score independently is exactly how the printed total and the
decided winner drift apart.

`Suit` and `Rank` are string union types rather than enums. Unions are erasable, which
`erasableSyntaxOnly` in `tsconfig.json` requires; TypeScript `enum` emits a runtime object and Node
cannot strip it.

## Decisions worth defending

**Zero runtime dependencies.** Node 24 ships `fetch` and `node:test`. There is nothing the program
itself needs that a library does better than twenty lines of standard library.

Dev dependencies are justified individually. Alongside `typescript` and `@types/node`, the testing
strategy adds one:

- **`undici`** — dev-only, for faking the network in integration tests. It is the library Node's
  own `fetch` is built on, so its `MockAgent` intercepts at the HTTP layer and the code under test
  makes a genuine `fetch` call.

  *Alternative considered and rejected:* injecting a `fetchImpl` parameter into `fetchDeck`, which
  needs no dependency at all. Rejected because it tests a stub rather than the real call — the
  URL construction, the response handling and the error paths would all be exercised against
  something that is not HTTP. A seam that exists only for tests also has to be justified in review,
  and this one buys less than it costs.

**Validation at the boundary.** `parseDeck` is the only place that accepts `unknown` and the only
place that can reject it (R4, A9). Past that line, a `Card` is guaranteed well-formed by its type,
so the pure core never re-checks input. One gate, not defensive checks scattered through the rules.

**`hand.ts` split from `card.ts`.** Under A1, `score` is a one-line sum — arguably too small to
deserve a module. It gets one anyway, because it is the seam F1 (soft aces) would be implemented
behind. Naming a seam before it is needed costs one file; extracting it afterwards costs a
refactor across the call sites.

**The rules read like the brief.** `playRound` follows the spec's ordering — deal player, deal
dealer, check blackjack, player draws, dealer draws — so the function can be read side by side with
[`SPEC.md`](SPEC.md). That traceability is worth more than a cleverer factoring.

**Drawing is explicit, not clever.** The deck is consumed via an index into the array rather than by
mutation or destructuring. A `drawn` counter makes A8 (exhaustion) a single bounds check and keeps
the input array untouched, so a test can reuse a deck fixture across cases.

## Testing strategy

Node's built-in runner (`node --test`) throughout. Test names cite the R or A they cover, so a
failure names the rule it broke.

Three tiers, split by what each can prove and what each costs to run:

| Tier | Location | Command | Network |
|---|---|---|---|
| Unit | `src/*.test.ts` | `npm test` | none |
| Integration | `src/*.test.ts` | `npm test` | faked |
| E2E | `e2e/*.test.ts` | `npm run test:e2e` | real |

`npm test` stays hermetic — it passes offline, on a plane, in CI without egress. E2E is a separate
command precisely so a network outage never looks like a broken game.

### Unit — the pure core

The bulk of the suite, and where the rules are actually proven. No I/O, no mocks, no fixtures beyond
plain arrays.

| Module | What is tested |
|---|---|
| `card.ts` | Value of every rank (R5, A1). Suit and rank formatting (R14, A11). `parseDeck` rejecting bad JSON, unknown suits, unknown values, non-arrays (R4, A9). |
| `hand.ts` | Scoring including the `A,A` = 22 case (A1). Blackjack only on two cards (R7). Bust boundary at exactly 21 versus 22. |
| `game.ts` | Every winner branch: both blackjack → dealer (R8), each one-sided blackjack (A4), player bust (R11), dealer bust (R13), dealer exceeding the player (R13). Player standing at 17+ without drawing (R10). Dealer not playing after a player bust (R12, A7). The A13 already-bust-at-two-cards cases. Deck exhaustion raising (A8). |
| `render.ts` | **The golden test**: reproduce the spec's example output byte-for-byte from a constructed deck. Plus the busted-score-uncapped case (A6) and `Winner: Dealer` (A12). |
| `cli.ts` | Default URL with no arguments (R2). Supplied URL (R1). Supplied name, default name (A3). |

The golden test is the one that matters most. Asserting *"the output contains the winner"* passes
against a dozen wrong formats; asserting the exact bytes of their published example is the only
check that proves R14 and R15 compliance.

### Integration — `deck-source.ts` against a faked network

`undici`'s `MockAgent`, installed as a global dispatcher for the test. `fetchDeck` makes a real
`fetch` call; the interception happens beneath it, so URL construction, response handling and error
paths are all exercised as written.

Covers: a well-formed deck returning parsed cards; a non-200 status; a malformed body; an
unreachable host. All four are A9 paths, and none of them is reachable from a unit test.

### E2E — against the live sandbox endpoint

Hits `https://sandbox.getunleash.io/blackjack/shuffle` for real. The deck is randomised per call, so
these assert what is *stable* rather than a specific outcome:

- **`parseDeck` accepts the real response.** The highest-value assertion in the repo: it proves the
  card schema in R4 matches what the endpoint actually sends, rather than matching my reading of
  the spec. Every unit test in the suite is built on fixtures I wrote myself — this is the only
  check that those fixtures resemble reality.
- **The CLI end to end produces R15's exact shape** — `Winner:` line, blank line, two participant
  lines, trailing newline — verified by regex against the real process output.

These are the tests that would catch the endpoint returning jokers, lowercase suits, numeric values
instead of strings, or a deck of a different size. No amount of unit testing can.
