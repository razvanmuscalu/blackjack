# Class diagram

A visual map of `src/`. [`DESIGN.md`](DESIGN.md) carries the long arguments and
[`AUDIT.md`](AUDIT.md) says where each rule is proven; this file is the one to talk through.

Conventions, because TypeScript has shapes UML does not:

- **`<<module>>` is a file of exported functions with no state.** Six of the seven modules are
  exactly that. There are three classes in the whole program and all three are errors.
- **Record types are not drawn** — §2 tables them instead. A `type` in TypeScript is erased at
  runtime, so a box implies an object that does not exist.
- **A dashed arrow is a type-only import**, erased by the compiler and gone from the running
  program. Two of the ten import edges are dashed, and which two is the point of §4.
- **Parentheses mean a function, no parentheses a property.**

---

## 1. The organising idea

**The whole game is a pure function of the deck.**

```ts
playRound(deck: Card[], playerName: string): RoundResult
```

No I/O, no clock, no randomness. The deck arrives already shuffled from the endpoint (R1–R3), which
means the one source of non-determinism a card game normally has is *someone else's problem*. Every
rule in the brief then becomes a total function over an array.

This is the direct answer to the brief's *"we'd like to see tests for your logic"*. Testing a winner
branch needs no mocks, no fixtures, no network and no test doubles — construct an array, call the
function, assert the result. It is also why the module layout pushes I/O to the very edges: the
further out the two impure modules sit, the more of the program is trivially testable.

Five of seven modules are pure. `deck-source.ts` makes one `fetch`; `main.ts` touches `process`.
Nothing else does either.

---

## 2. The data

| Type | Shape | In |
|---|---|---|
| `Suit` | `"HEARTS" \| "CLUBS" \| "SPADES" \| "DIAMONDS"` | `card.ts` |
| `Rank` | `"2" \| … \| "10" \| "J" \| "Q" \| "K" \| "A"` | `card.ts` |
| `Card` | `{ suit: Suit; value: Rank }` | `card.ts` |
| `Participant` | `{ name: string; hand: Card[]; score: number }` | `game.ts` |
| `RoundResult` | `{ winner: string; dealer: Participant; player: Participant }` | `game.ts` |
| `CommandLine` | `{ deckUrl: string; playerName: string }` | `cli.ts` |
| `DeckParseFailure` | `"not-an-array" \| "not-an-object" \| "invalid-suit" \| "invalid-value"` | `card.ts` |
| `DeckFetchFailure` | `"request-failed" \| "unexpected-status" \| "malformed-json"` | `deck-source.ts` |

**The card types are derived from the schema that validates them.** `Suit`, `Rank` and `Card` are
`z.infer<typeof …>` over the zod schemas, not declarations sitting beside them. TypeScript types are
erased, so a validator has to exist as runtime data anyway — deriving the types *from* that data is
what stops the two drifting apart. The property is proved rather than asserted: `RANK_VALUES` is
typed `Record<Rank, number>`, so adding a rank to `RankSchema` fails `npm run typecheck` until
someone chooses a value for it.

**`RoundResult` carries a derived `score` on purpose.** It is recomputable from `hand`, and it is
carried anyway so that `render.ts` contains no arithmetic. Two modules scoring the same hand
independently is exactly how a printed total and a decided winner drift apart. `render.test.ts` pins
this with a `Participant` whose score disagrees with its cards — that test fails the moment someone
adds `score(hand)` inside the renderer.

**`Participant` and `RoundResult` live in `game.ts`, not a shared `types.ts`.** They live with the
function that constructs them; `render.ts` and `main.ts` importing them is the honest direction of
the dependency.

---

## 3. The modules, and the three classes

```mermaid
classDiagram
    direction LR

    class main_ts {
        <<module>>
    }

    class cli_ts {
        <<module>>
        +parseArgs(string[]) CommandLine
    }

    class deck_source_ts {
        <<module>>
        +fetchDeck(string) Promise~Card[]~
    }

    class game_ts {
        <<module>>
        +playRound(Card[], string) RoundResult
    }

    class hand_ts {
        <<module>>
        +score(Card[]) number
        +isBlackjack(Card[]) boolean
        +isBust(Card[]) boolean
    }

    class card_ts {
        <<module>>
        +cardValue(Card) number
        +formatCard(Card) string
        +parseDeck(unknown) Card[]
    }

    class render_ts {
        <<module>>
        +renderResult(RoundResult) string
    }

    class DeckFetchError {
        +DeckFetchFailure reason
        +number status
    }

    class DeckParseError {
        +DeckParseFailure reason
        +number index
    }

    class DeckExhaustedError {
        +number deckSize
    }

    main_ts ..> cli_ts : reads argv
    main_ts ..> deck_source_ts : asks for a deck
    main_ts ..> game_ts : plays the round
    main_ts ..> render_ts : writes the output

    deck_source_ts ..> card_ts : parseDeck
    game_ts ..> hand_ts : score, isBlackjack, isBust
    hand_ts ..> card_ts : cardValue
    render_ts ..> card_ts : formatCard

    Error <|-- DeckFetchError
    Error <|-- DeckParseError
    Error <|-- DeckExhaustedError

    deck_source_ts ..> DeckFetchError : throws
    card_ts ..> DeckParseError : throws
    game_ts ..> DeckExhaustedError : throws
```

**Every failure is a class carrying a `reason` from a small union, not a message to match on.** The
alternative — a plain `Error` per failure, told apart by its text — was implemented first and
replaced. No *caller* distinguishes these: under A9 they all become a stderr line and a non-zero
exit. The **tests** are what need to tell them apart, and asserting on a message substring couples
the suite to prose. A union member is a fact about the code; a sentence fragment is not.

`DeckExhaustedError` is the exception that carries no `reason`, and it looks inconsistent until you
say why: there is exactly one way to run out of cards, so the class is its own discriminator and a
union of one member would be noise.

**No zod type appears in any exported signature.** Even the internal helper that picks a reason takes
`PropertyKey[]` — a TypeScript built-in — rather than zod's issue type. The library validates;
replacing it would change no other file.

---

## 4. Module dependencies

All seven modules, their ten internal import edges, and the one external dependency. The claim the
diagram exists to check: **the core is pure, I/O sits at the edges, no arrow points up, and there
are no cycles.**

```mermaid
graph TD
    subgraph entry [" "]
        main["main.ts"]
    end

    subgraph boundary ["translation and I/O"]
        cli["cli.ts"]
        render["render.ts"]
        decksource["deck-source.ts"]
    end

    subgraph rules ["the rules"]
        game["game.ts"]
        hand["hand.ts"]
    end

    subgraph vocabulary ["vocabulary"]
        card["card.ts"]
        zod["zod"]
    end

    main --> cli
    main --> render
    main --> game
    main --> decksource

    decksource --> card
    render --> card
    render -.-> game
    game --> hand
    game -.-> card
    hand --> card
    card --> zod

    classDef io fill:#fde2e2,stroke:#c0392b,color:#000
    class main,decksource io
    classDef band fill:none,stroke:#bbb,color:#666
    class entry,boundary,rules,vocabulary band
```

The two dashed edges are the ones worth pointing at. **`render.ts` imports only *types* from
`game.ts`** — it needs the shape of a `RoundResult` and no behaviour, so nothing of `game.ts`
survives into the running renderer. `render.test.ts` is built the same way: it hand-writes a
`RoundResult` rather than playing a round, so a scoring bug cannot fail a formatting test. The
stated cost is that nothing in that file proves the printed `27` is a total the rules would ever
reach; the e2e tier makes that claim instead, on a deck nobody arranged.

Read as a pipeline it is one line, and it never loops back:

```
argv → parseArgs → fetchDeck → parseDeck → playRound → renderResult → stdout
       (cli)      (deck-source) (card)      (game)      (render)      (main)
```

**`parseDeck` is the only function in the program that accepts `unknown`.** One gate, not defensive
checks scattered through. Past it a `Card` is well-formed by its type, so the rules never re-check
their input. That is also why `fetchDeck` returns `Card[]` rather than a decoded body: `Response.json()`
is typed `any`, and handing it straight into a parameter typed `unknown` is what stops that `any`
travelling any further.

---

## 5. The round, as it plays

```mermaid
stateDiagram-v2
    direction TB

    [*] --> Deal
    Deal: deal two to the player, then two to the dealer (R6)

    Deal --> Blackjack: either hand is 21 from two cards (R7)
    Blackjack --> [*]: the dealer's blackjack wins (R8, A4)

    Deal --> PlayerTurn: neither has blackjack (R9)
    PlayerTurn: draw while the total is under 17 (R10)

    PlayerTurn --> PlayerTurn: still under 17
    PlayerTurn --> [*]: bust — the dealer never plays (R11, R12, A7)
    PlayerTurn --> DealerTurn: standing on 17 or more

    DealerTurn: draw while not strictly ahead (R13)
    DealerTurn --> DealerTurn: still level or behind
    DealerTurn --> [*]: strictly ahead, or bust
```

**A tie is unreachable by construction (A5).** The dealer draws until *strictly* higher, so the loop
can only exit ahead-or-bust. `RoundResult.winner` is a plain name with no way to express "nobody" —
the rules cannot produce a state the type cannot hold, which is the version of that guarantee worth
having.

**The dealer's loop has one condition, not two.** R13 names two ways to stop, but only one can fire:
the player-bust exit above guarantees the player is ≤ 21, so any dealer total over 21 is already
strictly higher. Writing `&& !isBust(dealerHand)` would mirror the brief's wording and add a branch
no deck can cover. The honest argument for it — that it fails safe if someone deletes the
player-bust return three lines up — was stated and rejected: *"this clause is unreachable, and here
is the invariant"* is the better answer out loud than a defensive check bought with dead code.

**Both loops test before drawing (A13).** Under A1 an Ace is always 11, so `A,A` is 22 and a hand can
already be bust from the deal. A `do…while` would draw a card the rules never intended. This was
found on paper rather than in a debugger, and it is the clearest example of an assumption having
teeth.

---

## 6. Decisions and trade-offs

| Decision | Why | What it costs |
|---|---|---|
| **Build the spec literally.** Departures go to `BACKLOG.md`, not into the code | The grader has a reference implementation; being *unverifiably more correct* is worse than being *verifiably faithful* | The program is visibly wrong *as blackjack* and right *as an implementation of the brief* |
| **A1 — an Ace is always 11** | R5 states one value and never mentions 1 | `A,A` = 22 and busts on the deal. Forces A13 on both loops. Real rule is **F1** |
| **One runtime dependency: `zod`** | Types derived from the validator cannot drift from it; zero transitive deps; it deleted more code than it added | `npm install` is now needed to *run*, not only to test |
| **A real `node:http` server, not a mocked one** | On Node 24 `undici`'s `MockAgent` registers its dispatcher under `Symbol(…globalDispatcher.2)` while the built-in `fetch` reads `.1` — the mock is never consulted and **the test silently makes a real network call and passes** | ~20 lines of server lifecycle, in exchange for a genuine `ECONNREFUSED` |
| **Typed errors with a `reason` union** | Tests assert on facts, not on prose | Three error types to carry, and one of them justifiably shaped differently |
| **Tiers split on network egress, not test style** | That is the distinction CI acts on; *unit versus integration* is a taxonomy nothing consumes | No unit/integration script split — run one file by hand if you want the tier alone |
| **`process.exitCode = 1`, not `process.exit(1)`** | Writes to stdout are async when piped; `process.exit()` tears down before they flush | Exit waits for the event loop. Measured: ~0.3 s against the live endpoint |
| **`renderResult` owns its trailing newline** | The module that owns the format emits it | `main.ts` must use `process.stdout.write`; `console.log` would append a second |
| **No coverage tool** | A threshold on a suite this small measures less than reading `AUDIT.md` | No number to quote. Every gap session 10 closed was found by reading the audit table |
| **E2E is `continue-on-error` in CI** | A third party's uptime should not decide whether the build is green | The tier that checks the real contract cannot gate a merge |
| **No comments in `src/`** | Every one restated something already in `REQUIREMENTS.md`, `DESIGN.md` or `AUDIT.md`; the density read as bulk rather than as code someone wrote | The R/A citations are no longer at the cursor. They are in the test names and in `AUDIT.md` instead |

---

## 7. How it would scale

### 7.1 The seams that already exist

Each backlog item names the one file it lands in. That is the evidence the module split is real
rather than decorative:

| # | Change | Where it lands |
|---|---|---|
| **F1** | Soft aces | `score()` in `hand.ts`, ~4 lines, nowhere else |
| **F2** | Player agency (hit/stand) | `playRound` takes a decision function — the caller supplies the impurity, the core stays pure |
| **F3 + F4** | Dealer stands on 17, and push | Ties become reachable, so `winner: string` has to become an outcome per participant. They land together or not at all |
| **F5** | Alternating deal | Two lines, and every `game.test.ts` fixture |
| **F6** | Multiple rounds and betting | A layer *above* `playRound`, which is unchanged — the point of it being a pure function |
| **F8** | More than two players | "higher than the player" stops meaning anything, so F3 becomes an effective prerequisite |
| **F10** | Timeout and bounded retry | `deck-source.ts` only, ~12 lines |

`hand.ts` existing as its own module — for three functions, one of them a one-liner — is this
argument in miniature. Naming a seam before it is needed costs one file; extracting it afterwards
costs a refactor across every call site.

**The state-machine sketch** in [`scratchpad/state-machine.ts`](../scratchpad/state-machine.ts) is
the answer to "how would you add player choices". The round becomes a discriminated union on
`phase`, `step` is a total function from state to state, and `playRound` becomes a driver loop with
an unchanged public signature. F2 is then `step(state, action)` — a parameter, not a redesign — and
F6 is a fold over rounds of the same machine. A free `states()` tracer falls out, which buys a
`--verbose` mode and regression fixtures that pin the whole trajectory rather than the endpoint.

Its costs are equally real, and it is why the sketch stayed a sketch: the spec-ordered read is lost
(today's `game.ts` can be laid beside `SPEC.md` line for line), the termination argument leaves the
function for a driver that trusts `step` to make progress, and transition fixtures carry the whole
context whether the rule under test needs it or not — a state machine's fixtures drift toward
*construct the universe* as the context grows.

> *"A state machine's payoff is optionality at the transition — player choices, multiple rounds,
> replay. The brief forecloses all three, so I'd be paying indirection for extensibility the spec
> explicitly rules out. It's my answer to 'how would you add hit/stand', not my answer to 'how
> should this be built today'."*

### 7.2 What actually happened when the backlog was built

The `backlog-exploration` branch burned the backlog down — F1–F6, F8 and F10 — and then spent a
second pass on the design. Six modules became twelve. This is evidence rather than speculation:

| Abstraction | The problem it solved |
|---|---|
| `Hand` class | A derived `score` field can drift from its cards. Computed in the constructor instead, and `add` returns a fresh hand |
| `DeckCursor` | The `let drawn` closure trapped inside `playRound` becomes a value that can be passed and returned |
| `Dealer` with a `#hand` | The one thing in the game with something to *withhold*. `upcard` publishes one card; `playOut` is the only way to obtain the hand, which is exactly when concealment legitimately ends |
| `LiveRound` / `SettledRound` union | Two states as two types with private constructors. No `isFinished` flag, and `result` cannot be read without an `instanceof` narrowing |
| `Outcome` + `decideOutcome` | `winner: string` breaks the moment there is more than one player |
| `Table` / `Seat` / `House` | Chips across rounds kept *out of* the rules — no rule of blackjack reads a chip count |
| `PlayerId` as a `symbol` | Pairing seats to players by array position silently paid zero on a miss, and a player does move position mid-round |
| `DeckSource` interface + retry decorator | Retry policy out of `HttpDeckSource`; a `FixedDeckSource` makes runs repeatable with no network at all |
| `NonEmptyArray<T>` | `active` returns `Player`, not `Player \| undefined` |

**Built and rejected, which is the more useful half of the list.** Promoting `Participant` to a
class — nothing to defend, and a TypeScript class with no `#` field is structurally typed anyway, so
the encapsulation would be a comment. An interface hierarchy for `DeckSource` — `implements` checks
a declaration, it does not confer identity. Naturals settled at the deal — built, verified, and
reverted, because it concentrated all the reading cost in one rule.

**The weak point that branch names about itself:** `round.ts` ends up fan-in 4 *and* fan-out 6,
because it holds both the turn-order machine and the vocabulary. Splitting a `player.ts` out would
fix the metric and create a file owning no behaviour. Three of the four inbound edges are type-only,
which is the mitigation rather than the fix.

---

## 8. Notes for talking it through

- **An Ace of 11 is right here and wrong as blackjack.** A1 is the deliberate one, and F1 is the
  evidence the gap was seen rather than missed.
- **There is no tie branch, and that is a property of R13's strict inequality** — not an omission.
  Adding F3 makes ties reachable the same afternoon, which is why F3 and F4 are paired.
- **`render.ts` does no arithmetic.** It prints the scores it is handed. A printed total that
  disagrees with the decided winner is the exact bug the arrangement prevents.
- **The `undici` reversal is the sharpest story in the repo.** `DESIGN.md` recorded `MockAgent` as
  the choice until T5 tried to use it and measured a mocked one-card deck coming back as a real
  52-card deck. All four A9 cases would have passed while testing nothing, in a suite whose whole
  point is that it runs offline.
- **Session 10 overruled three documents that all said the entry point belonged to e2e alone.** The
  fix was not to refactor `main.ts` for testability — that changes production code to suit a test
  and leaves the module-scope shim untested, which is where the interesting bugs live. It spawns the
  real program against a loopback deck server instead. **Spawning is not faking:** real argv, real
  exit code, real bytes; the only substitution is where the deck comes from.
- **`AUDIT.md` exists instead of a coverage percentage.** A line-coverage number would have called
  `main.ts` covered the moment the first spawned test ran.
- **Every code session ended with mutation testing** — break a rule on a throwaway copy and prove
  the suite goes red. It caught three bad fixtures in `render.test.ts` that no assertion had.
- **The comments came out; the reasoning did not.** It was already in `REQUIREMENTS.md`,
  `DESIGN.md` and `AUDIT.md`, which is where it can be cited from rather than repeated.
