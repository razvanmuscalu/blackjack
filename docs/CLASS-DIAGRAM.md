# Class diagram

A visual map of `src/` on `backlog-exploration`, and what it added to the frozen `main` submission.
`DESIGN.md` carries the long arguments; this file is the one to talk through.

Conventions, because TypeScript has shapes UML does not:

- **Record types are not drawn** — §2.1 tables them instead. `<<module>>` is a file of exported
  functions with no state.
- **An arrow that repeats a member already printed in its box is not drawn.** What survives is what
  a box cannot say: union membership, realization, decoration, private state.
- A **dashed** realization (`..|>`) is "implements this interface" *or* "is a member of this union".
  TypeScript unions are not inheritance; the arrow is the closest UML has.
- **Parentheses mean method; no parentheses means property** — a field or a getter, which read
  identically from outside.

---

## 1. What this branch added to `main`

`main` is 6 modules and one `playRound(deck, playerName): RoundResult`. This branch is 12 modules
and a round that is two classes, a table and an interface.

### 1.1 Features

| # | Feature | What it changes |
|---|---|---|
| **F1** | Soft aces | An Ace drops 11 → 1 while the hand would bust. `A,A` is 12, not 22 |
| **F2** | Player agency | `hit` / `stand` per turn, prompted on **stderr**, replacing R10's hardcoded *draw to 17* |
| **F3** | Dealer stands on 17 | The dealer no longer plays to beat a score they can see |
| **F4** | Push | A tie is now reachable, and pays nothing |
| **F5** | Alternating deal | One card round the table, then one to the dealer, twice |
| **F6** | Chips and rounds | 100 chips, 10 a hand; the table closes when a seat cannot cover the stake |
| **F8** | Many players | One seat per CLI name |
| **F10** | Fetch resilience | 5s timeout, 3 attempts, retried only when the failure is transient |
| — | Repeatable runs | `deck:[…]` in place of a URL plays a literal deck with no network call |

Still deferred: **F7** (split, double down), **F9** (several rounds from one deck).
**F11** (naturals settled at the deal) was built in X3, verified, and reverted — the type work it
was meant to justify already justified itself, and F11 was where all the reading cost sat.

**The output format changed**, because F8 broke R15's single winner:

```
main                                 backlog-exploration
────────────────────────             ─────────────────────────────
Winner: Dealer                       Dealer | 21 | C4,DA,HK,D6
                                     Razvan | 15 | C7,H8 | lose
Dealer | 27 | S7,S10,CJ
Razvan | 19 | H9,DK                  Razvan | 90
```

With several seats the dealer can be ahead of one player and behind another at once, so the
`Winner:` line is gone and each player's line carries its own outcome. The last line is chips.

### 1.2 Design changes

| Change | Why | Outcome |
|---|---|---|
| `readonly` throughout **(X1)** | Three comments asked callers not to mutate arrays handed to them | Copy-defence comments deleted; the only `let`s left are loop locals |
| `noUncheckedIndexedAccess` **(X2)** | `xs[i]` was typed `T` while being `undefined` at runtime, so the `??` defaults were branches the compiler thought were dead | Every bounds check is one the compiler reads. No `!` in `src/`, and that is the point |
| `satisfies` + `as const` **(X6)** | `Record<Rank, number>` widened the lookup tables to `number` and left them mutable | `RANK_VALUES.A = 1` no longer compiles — the last mutable state in `src/` closed |
| No comments in `src/` **(X6)** | 2176 lines of TypeScript, most of it prose that drifts from the code | 799 lines. Reasoning moved to `DESIGN.md`; locality is the stated cost, and `main` keeps every comment |
| `game.ts` split five ways **(Y1)** | 216 lines, named for *everything not yet placed* | `round` / `dealer` / `deck` / `outcome` / `hand`, each named for one thing |
| Settle by identity, not index **(Y2)** | `Table.settle` paired seats to players by array position and paid zero on a miss | A `symbol` id survives reordering — and a player *does* move between `#acted` and `#remaining` mid-round |
| Retry asks the error, not its type **(Y3)** | `RetryingDeckSource` did `instanceof DeckFetchError`, so it was not actually generic over `DeckSource` | A `transient` flag on the error; the decorator names no error class |
| Accessors given a rule **(Y3)** | `Hand.score` was a field while `isBust()` was a method, for no reason | Getters are projections; methods are questions and transitions |

### 1.3 Types and classes introduced

| Introduced | Kind | On `main` | Why |
|---|---|---|---|
| `Hand` **(X4)** | class | free `score`/`isBlackjack`/`isBust` over `Card[]`, plus a `score` field on `Participant` kept in step by hand | A derived field that cannot drift — `score` is computed in the constructor. Also makes F7 cheap: a player holding *hands* is `Hand[]` and nothing else changes shape |
| `DeckCursor` **(X1)** | class | a `let drawn` closure inside `playRound` | A position in a deck that can be passed and returned. `draw()` yields the card *and* the moved cursor, so nothing mutates |
| `Dealer` **(Y1)** | class | a bare `Card[]` | The only thing in the game with something to **withhold**. `#hand` is private, `upcard` publishes one card and a count, and `playOut` is the only way to obtain the hand — which is exactly when R6's concealment ends |
| `LiveRound`, `SettledRound`, `Round` **(X3, X7)** | classes + union | one `playRound()` call | The two states are different *types*: no `isFinished` flag, and no way to ask a settled round for its active player. Both have a `private constructor`, so no caller can assemble an impossible round |
| `Table`, `Seat`, `House` **(X7)** | class + records | — | Chips across rounds (F6), kept out of the rules. No rule of blackjack reads a chip count |
| `Outcome`, `decideOutcome` **(Y1)** | union + function | `winner: string` | With several players there is no single winner. Each player carries `win` / `lose` / `push` |
| `PlayerId`, `Identity` **(Y2)** | `symbol` + record | positional pairing | Reference identity: two players called Ivar are still two seats, and the pairing survives reordering |
| `Player`, `SettledPlayer` **(X3)** | intersections | `Participant` | `SettledPlayer = Player & { outcome }` — the type says *a player that has been settled*. Deliberately records, not classes: nothing to defend |
| `DeckSource` + 3 classes **(X5)** | interface | a `fetchDeck()` function | The program's one outward edge. HTTP, fixed-deck, and a retry **decorator** that wraps either — so retry policy stays out of `HttpDeckSource` |
| `NonEmptyArray<T>` **(X2)** | generic | — | `readonly [T, ...T[]]`. `LiveRound.active` returns `Player`, not `Player \| undefined`, and a table always has a seat |
| `DeckFetchFailure`, `DeckParseFailure` | string unions | stringly errors | Switched over with **no `default`**, so a fifth failure mode is a compile error until someone decides whether it is worth retrying |

**Built and rejected** — the more useful half of the list:

| Tried | Rejected because |
|---|---|
| `Participant` promoted to a class **(Y1)** | It has nothing to defend, and a TS class with no `#` field is structurally typed anyway — a pass-through layer buying no nominal identity |
| Abstract base / extended interface for `DeckSource` **(Y3)** | `implements` in TypeScript checks a declaration; it does not confer identity. One interface and three classes say the same thing |
| An `enum` for suits and ranks | `erasableSyntaxOnly` — Node would have to *synthesise* code. Union of string literals instead |
| Matching seats by name **(Y2)** | Cheaper and needs no new type, but two players can share a name |
| `Object.freeze` **(X1)** | `readonly` is the same guarantee as a compile-time check, at no runtime cost |
| F11, naturals at the deal **(X3)** | Worked, but concentrated all of the session's reading cost in one rule |

---

## 2. The whole picture

Three views, split on the codebase's own line: data that is only data, the rules that have something
to defend, and the shell around them. Everything below is `readonly`.

### 2.1 The data

| Type | Shape | In |
|---|---|---|
| `Suit`, `Rank` | string-literal unions, inferred from the zod schema | `card.ts` |
| `Card` | `{ suit: Suit; value: Rank }` | `card.ts` |
| `DeckParseFailure` | `"not-an-array" \| "not-an-object" \| "invalid-suit" \| "invalid-value"` | `card.ts` |
| `DealerUpcard` | `{ name: string; shown: Card[]; hidden: number }` | `dealer.ts` |
| `Outcome` | `"win" \| "lose" \| "push"` | `outcome.ts` |
| `PlayerId` | `symbol` | `round.ts` |
| `Identity` | `{ id: PlayerId; name: string }` | `round.ts` |
| `Player` | `Identity & { hand: Hand }` | `round.ts` |
| `SettledPlayer` | `Player & { outcome: Outcome }` | `round.ts` |
| `RoundResult` | `{ dealerHand: Hand; players: SettledPlayer[] }` | `round.ts` |
| `PlayerAction` | `"hit" \| "stand"` | `round.ts` |
| `Round` | `LiveRound \| SettledRound` | `round.ts` |
| `Seat` | `{ id: PlayerId; name: string; chips: number }` | `table.ts` |
| `House` | `{ stake: number; startingChips: number }` | `table.ts` |
| `NonEmptyArray<T>` | `readonly [T, ...T[]]` | `non-empty.ts` |
| `CommandLine` | `{ deckUrl: string; playerNames: NonEmptyArray<string> }` | `cli.ts` |
| `LiveTable` | `{ dealerUpcard: DealerUpcard; players: Player[]; active: Player }` | `render.ts` |
| `DeckFetchFailure` | `"request-failed" \| "timed-out" \| "unexpected-status" \| "malformed-json"` | `deck-source.ts` |

Two rows carry the argument. `Player` and `SettledPlayer` are **intersections** — there is no
inheritance in `src/`. And `Seat` is *not* declared as `Identity & { chips }` even though it would
typecheck: it satisfies `Identity` structurally, which is what lets
`LiveRound.deal(deck, table.seats)` compile without `round.ts` and `table.ts` knowing about each
other.

### 2.2 The rules

```mermaid
classDiagram
    direction LR

    class Round {
        <<union>>
    }

    class LiveRound {
        +deal(Card[], Identity[])$ Round
        +apply(PlayerAction) Round
        +DealerUpcard dealerUpcard
        +Player active
        +Player[] players
    }

    class SettledRound {
        +RoundResult result
    }

    class Dealer {
        +seated()$ Dealer
        +draw(DeckCursor) Dealer and next cursor
        +DealerUpcard upcard
        +isBlackjack() boolean
        +playOut(DeckCursor) Hand and next cursor
    }

    class Hand {
        +number score
        +Card[] cards
        +add(Card) Hand
        +isBust() boolean
        +isBlackjack() boolean
    }

    class DeckCursor {
        +draw() Card and next cursor
    }

    class outcome_ts {
        <<module>>
        +decideOutcome(Hand, Hand) Outcome
    }

    class card_ts {
        <<module>>
        +cardValue(Card) number
        +formatCard(Card) string
        +parseDeck(unknown) Card[]
    }

    Round <|.. LiveRound : union member
    Round <|.. SettledRound : union member

    LiveRound *-- Dealer : holds while concealed
    LiveRound *-- DeckCursor : draws through
    LiveRound ..> SettledRound : creates on settle
    LiveRound ..> outcome_ts : settles each player

    Dealer *-- Hand : private, concealed
    Hand ..> card_ts : cardValue
```

The two `*--` are private fields — `LiveRound` holds a `Dealer` and a `DeckCursor` no caller can
reach, and `Dealer` holds a `Hand` no caller can reach. That last one is the whole reason `Dealer`
is a class.

### 2.3 The shell

```mermaid
classDiagram
    direction LR

    class main_ts {
        <<module>>
        +main() Promise~void~
    }

    class cli_ts {
        <<module>>
        +parseArgs(string[]) CommandLine
        +parsePlayerAction(string) PlayerAction
        +parseAnotherRound(string) boolean
    }

    class render_ts {
        <<module>>
        +renderLiveRound(LiveTable) string
        +renderResult(RoundResult) string
        +renderStandings(Seat[]) string
    }

    class Table {
        +NonEmptyArray~Seat~ seats
        +open(NonEmptyArray~string~, House)$ Table
        +settle(RoundResult) Table
        +isOpen() boolean
    }

    class DeckSource {
        <<interface>>
        +nextDeck() Promise~Card[]~
    }

    class HttpDeckSource
    class FixedDeckSource
    class RetryingDeckSource

    class LiveRound {
        <<from the rules>>
    }

    main_ts ..> cli_ts : reads argv and answers
    main_ts ..> DeckSource : asks for a deck
    main_ts ..> LiveRound : deals, applies actions
    main_ts ..> Table : settles, checks isOpen
    main_ts ..> render_ts : writes the output

    DeckSource <|.. HttpDeckSource
    DeckSource <|.. FixedDeckSource
    DeckSource <|.. RetryingDeckSource
    RetryingDeckSource o-- DeckSource : decorates

    render_ts ..> LiveRound : structurally, as LiveTable
```

`main_ts` is the composition root, which is why it is the only box with five arrows out of it. The
one arrow that is not a call is `render_ts ..> LiveRound`: `render.ts` imports no runtime value from
`round.ts`, and a `LiveRound` satisfies its `LiveTable` without either file saying so.

The three error classes — `DeckParseError`, `DeckFetchError`, `DeckExhaustedError` — are left off:
every arrow to them would be a throw edge. Since Y1 each lives in the module that throws it.

---

## 3. Module dependencies

All twelve modules and all twenty-eight import edges — the graph to check the claim "the core is
pure and I/O sits at the edges" against. **Boxes are grouped by responsibility and no arrow points
up.** A **dotted** arrow is a type-only import, erased by `verbatimModuleSyntax`: thirteen of the
twenty-eight edges are not in the running program.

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

    subgraph wagering ["wagering"]
        table["table.ts"]
    end

    subgraph rules ["the rules"]
        round["round.ts"]
        dealer["dealer.ts"]
        outcome["outcome.ts"]
        deck["deck.ts"]
        hand["hand.ts"]
    end

    subgraph vocabulary ["vocabulary"]
        card["card.ts"]
        nonempty["non-empty.ts"]
    end

    main --> cli
    main --> render
    main --> table
    main --> round
    main --> decksource

    render --> card
    render --> dealer
    render -.-> hand
    render -.-> round
    render -.-> table

    decksource --> card

    table --> nonempty
    table -.-> outcome
    table -.-> round

    round --> dealer
    round --> deck
    round --> hand
    round --> outcome
    round -.-> card
    round -.-> nonempty

    dealer --> hand
    dealer -.-> card
    dealer -.-> deck

    outcome -.-> hand
    deck -.-> card
    hand --> card

    cli -.-> round
    cli -.-> nonempty

    classDef io fill:#fde2e2,stroke:#c0392b,color:#000
    class main,decksource io
    classDef band fill:none,stroke:#bbb,color:#666
    class entry,boundary,wagering,rules,vocabulary band
```

Shaded modules touch the outside world; nothing points into them. `card.ts` and `non-empty.ts`
import nothing from `src/`. No arrow points at `main.ts`, and there are no cycles.

*Layer* is the longest path from a leaf; *instability* is `out / (in + out)`.

| Module | Layer | In | Out | Instability |
|---|---|---|---|---|
| `card.ts` | 0 | 6 | 0 | 0.00 |
| `non-empty.ts` | 0 | 3 | 0 | 0.00 |
| `hand.ts` | 1 | 4 | 1 | 0.20 |
| `deck.ts` | 1 | 2 | 1 | 0.33 |
| `deck-source.ts` | 1 | 1 | 1 | 0.50 |
| `outcome.ts` | 2 | 2 | 1 | 0.33 |
| `dealer.ts` | 2 | 2 | 3 | 0.60 |
| `round.ts` | 3 | 4 | 6 | 0.60 |
| `table.ts` | 4 | 2 | 3 | 0.60 |
| `cli.ts` | 4 | 1 | 2 | 0.67 |
| `render.ts` | 5 | 1 | 5 | 0.83 |
| `main.ts` | 6 | 0 | 5 | 1.00 |

The shape to point at: what everything depends on changes least, and what changes most is depended
on by nothing.

**`round.ts` is the row to defend.** Fan-in 4 *and* fan-out 6 — the only module that is both widely
depended upon and widely dependent, because it still holds two things: the turn-order machine and
the vocabulary (`Player`, `RoundResult`, `PlayerId`, `PlayerAction`). Y1 already cut it once, 216
lines to 167. Splitting the vocabulary into a `player.ts` would fix the metric and cost a file that
owns no behaviour; F7 is the argument against, since split and double-down change the machine *and*
the vocabulary in the same edit. The mitigation is that three of the four inbound edges are dotted.

**Y2 changed the members but not a single arrow**, which is the check that the seat identity landed
on the right side of the seam. `PlayerId` is declared in `round.ts` and `table.ts` imports it along
an edge that already existed; declared in `table.ts`, the round would have had to import back and
the first cycle would have appeared here. The same constraint killed the dealer's `Identity` in Y2's
first pass, and Y1 declined two settling helpers in `outcome.ts` and `dealer.ts` for it.

---

## 4. `Round` as a state machine

```mermaid
stateDiagram-v2
    [*] --> Dealing : LiveRound.deal(deck, seats)

    Dealing --> SettledRound : dealer has blackjack, everyone loses
    Dealing --> LiveRound : otherwise

    state LiveRound {
        [*] --> Asking
        Asking --> Asking : hit, not bust, same player asked again
        Asking --> NextPlayer : stand, or hit into a bust
        NextPlayer --> Asking : another player still to act
    }

    LiveRound --> DealerPlays : last player has acted
    DealerPlays --> DealerPlays : dealer score below 17, draw
    DealerPlays --> SettledRound : dealer stands or busts, outcomes decided
    SettledRound --> [*] : Table.settle pays the seats
```

There is no `isFinished` flag. The compiler will not let you read `result` until you have narrowed
with `instanceof SettledRound`, which happens in exactly two places, both in `main.ts`.

---

## 5. Notes for talking it through

- **Immutable throughout.** `Hand.add`, `DeckCursor.draw`, `Dealer.draw`, `LiveRound.apply` and
  `Table.settle` all return a fresh instance. That is why `draw()` returns a pair — the card and the
  cursor past it.
- **`#` not `private`.** `#cards` is inaccessible at runtime; `private cards` is a convention Node
  erases. `private constructor` is the exception: a type-level modifier with nothing to synthesise.
- **What earns a class is something to defend.** `Dealer` has `#hand`, so it is a class. `Player`
  wraps a `Hand` too and has nothing to hide, so it stayed a record.
- **The dealer has no accessor for its hand.** `playOut` is the only member that returns one, and it
  is the dealer's turn.
- **Errors are typed by reason, not by class explosion.** Three classes, each carrying a string
  union. `transientFor` switches with no `default`, so a new failure mode does not compile until
  someone has an opinion about retrying it. Y2 added two throws to `table.ts` and no fourth class —
  nothing branches on them.
- **Unreachable branches are handled, not asserted.** `noUncheckedIndexedAccess` is on and there is
  no `!` in `src/`; where an index cannot be out of range, the check is written and the branch
  throws.
- **`render.ts` states what it needs, not who from.** `LiveTable` is its own shape, satisfied
  structurally — TypeScript doing what a Go interface does at the consumer side.
