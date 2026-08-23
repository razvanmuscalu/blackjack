# Class diagram

A visual map of `src/` — the twelve modules on one page. Nothing here is new information: it is
`DESIGN.md`'s module layout drawn instead of described, for talking through in an interview.

Mermaid renders on GitHub, in VS Code with the Markdown Preview Mermaid extension, and at
<https://mermaid.live> if you want to pan and zoom a big one.

Three conventions, because TypeScript has shapes UML does not:

- `<<type>>` is a type alias — a shape the compiler checks, with no class behind it. `<<module>>`
  is a file of exported functions with no state at all.
- A **dashed** realization arrow (`..|>`) means either "implements this interface" or "is a member
  of this union type" — the note on each says which. TypeScript unions are not inheritance; the
  arrow is the closest UML has.
- **Members without parentheses are properties — a field or a getter, which read identically from
  outside. Members with parentheses are methods.** Y3 drew this distinction, because until it did,
  getters were drawn with parentheses like methods and this document could not be used to check the
  codebase against the accessor rule Y3 decided. Which side of field-versus-getter a property is
  implemented on is deliberately not shown: no caller can tell.

---

## 1. The whole picture

Public surface only — what one file hands to another. Private fields and helpers are left out on
purpose: they are how each class keeps its promise, not part of how the pieces fit together.

```mermaid
classDiagram
    direction TB

    class Card {
        <<type>>
        +Suit suit
        +Rank value
    }

    class Hand {
        +readonly number score
        +Card[] cards
        +add(Card) Hand
        +isBust() boolean
        +isBlackjack() boolean
    }

    class Identity {
        <<type>>
        +PlayerId id
        +string name
    }

    class Player {
        <<type>>
        +Hand hand
    }

    class SettledPlayer {
        <<type>>
        +Outcome outcome
    }

    class RoundResult {
        <<type>>
        +Hand dealerHand
        +SettledPlayer[] players
    }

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
        +readonly RoundResult result
    }

    class Dealer {
        +seated()$ Dealer
        +draw(DeckCursor) Dealer plus next DeckCursor
        +DealerUpcard upcard
        +isBlackjack() boolean
        +playOut(DeckCursor) Hand plus next DeckCursor
    }

    class DealerUpcard {
        <<type>>
        +string name
        +Card[] shown
        +number hidden
    }

    class DeckCursor {
        +draw() Card plus next DeckCursor
    }

    class outcome_ts {
        <<module>>
        +decideOutcome(Hand, Hand) Outcome
    }

    class Seat {
        <<type>>
        +PlayerId id
        +string name
        +number chips
    }

    class Table {
        +readonly NonEmptyArray~Seat~ seats
        +open(names, House)$ Table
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

    class card_ts {
        <<module>>
        +cardValue(Card) number
        +formatCard(Card) string
        +parseDeck(unknown) Card[]
    }

    class render_ts {
        <<module>>
        +renderLiveRound(LiveTable) string
        +renderResult(RoundResult) string
        +renderStandings(Seat[]) string
    }

    class cli_ts {
        <<module>>
        +parseArgs(string[]) CommandLine
        +parsePlayerAction(string) PlayerAction
        +parseAnotherRound(string) boolean
    }

    class main_ts {
        <<module>>
        +main() Promise~void~
    }

    main_ts ..> cli_ts : reads argv and answers
    main_ts ..> DeckSource : asks for a deck
    main_ts ..> LiveRound : deals, applies actions
    main_ts ..> Table : settles, checks isOpen
    main_ts ..> render_ts : writes the output

    Round <|.. LiveRound : union member
    Round <|.. SettledRound : union member
    LiveRound *-- DeckCursor : draws through
    LiveRound *-- Dealer : holds while concealed
    LiveRound --> Player : the players
    LiveRound ..> Identity : dealt the seats, as identities
    LiveRound ..> SettledRound : creates on settle
    LiveRound ..> outcome_ts : decides each player
    SettledRound *-- RoundResult

    Dealer *-- Hand : private, concealed
    Dealer ..> DealerUpcard : all a live round may see
    Dealer ..> DeckCursor : draws to 17

    outcome_ts ..> Hand : compares two totals

    Player --> Hand
    Player --|> Identity : intersection, not subclass
    SettledPlayer --|> Player : intersection, not subclass
    RoundResult --> Hand : dealerHand, revealed
    RoundResult --> SettledPlayer : players

    Hand o-- Card
    Hand ..> card_ts : cardValue
    DeckCursor o-- Card

    Table *-- Seat
    Table ..> RoundResult : reads outcomes

    DeckSource <|.. HttpDeckSource
    DeckSource <|.. FixedDeckSource
    DeckSource <|.. RetryingDeckSource
    RetryingDeckSource o-- DeckSource : decorates
    HttpDeckSource ..> card_ts : parseDeck

    render_ts ..> RoundResult
    render_ts ..> LiveRound : structurally, as LiveTable
    render_ts ..> DealerUpcard
    render_ts ..> Seat
    render_ts ..> card_ts : formatCard
```

The three error classes — `DeckParseError`, `DeckFetchError` and `DeckExhaustedError` — all extend
`Error` and are thrown by `card.ts`, `deck-source.ts` and `deck.ts` respectively. Since Y1 that list
has no exception: every error lives in the module that throws it. They are left off the diagram
because every arrow to them would be a throw edge, and they are covered in the notes below.

Y2 added two throws to `table.ts` and **no fourth class**: they are plain `Error`s, alongside
`assertNever`'s, because nothing branches on them. The argument is in `DESIGN.md`.

Note what `Dealer` does **not** have: an accessor for its hand. `playOut` is the only member that
returns one, and it is the dealer's turn — see §4.
---

## 2. Module dependencies

The same thing with the members stripped out — this is the one to check when you claim "the core is
pure and I/O sits at the edges". Only the two shaded modules touch the outside world, and nothing
points *into* them.

```mermaid
graph TD
    main["main.ts<br/><i>stdin, stdout, loop</i>"]
    cli["cli.ts<br/><i>argv and answer parsing</i>"]
    render["render.ts<br/><i>domain to text</i>"]
    table["table.ts<br/><i>Table, Seat, House</i>"]
    round["round.ts<br/><i>LiveRound, SettledRound, Player</i>"]
    dealer["dealer.ts<br/><i>Dealer, upcard, stands at 17</i>"]
    outcome["outcome.ts<br/><i>decideOutcome</i>"]
    deckcursor["deck.ts<br/><i>DeckCursor, exhaustion</i>"]
    hand["hand.ts<br/><i>Hand, scoring</i>"]
    card["card.ts<br/><i>Card, zod parsing</i>"]
    deck["deck-source.ts<br/><i>fetch, retry, fixed</i>"]
    nonempty["non-empty.ts<br/><i>NonEmptyArray</i>"]

    main --> cli
    main --> render
    main --> table
    main --> round
    main --> deck
    render --> round
    render --> dealer
    render --> hand
    render --> table
    render --> card
    table --> round
    table --> outcome
    table --> nonempty
    round --> dealer
    round --> outcome
    round --> deckcursor
    round --> hand
    round --> nonempty
    round --> card
    dealer --> hand
    dealer --> deckcursor
    dealer --> card
    outcome --> hand
    deckcursor --> card
    hand --> card
    deck --> card
    cli --> round
    cli --> nonempty

    classDef io fill:#fde2e2,stroke:#c0392b,color:#000
    class main,deck io
```

`card.ts` and `non-empty.ts` are leaves: they import nothing from `src/`. `hand.ts` sits one level
up. The arrows never cycle, and no arrow ever points at `main.ts`.

**Y2 changed the members but not a single arrow in this graph**, which is the check that the seat
identity landed on the right side of the seam. It is declared in `round.ts` and `table.ts` imports
it, along the edge that already existed; had it been declared in `table.ts` the round would have had
to import back, and the first cycle would have appeared here.

That same constraint is what killed the dealer's identity. Y2's first pass gave the dealer an
`Identity` so it could fill a participant-shaped `RoundResult.dealer`, and the constant had to be
minted in `round.ts` — `dealer.ts` cannot name an `Identity` without pointing back. A constant whose
location is chosen by a cycle it would otherwise cause is a constant that should not exist, and the
second pass removed both it and the field. One arrow did change as a result, and it changed direction
rather than appearing: `round.ts` no longer imports `DEALER_NAME`, and `render.ts` does.

That first claim is the one Y1 had to work to keep. Splitting `game.ts` created three chances to
draw an arrow back: `outcome.ts` would have needed `Player` had it kept the settling helpers,
and `dealer.ts` would have needed it had `playOut` returned a revealed participant rather than a
`Hand`. Both were declined for that reason — the whole point of a module graph you can claim things
about is that the claims stay true. TypeScript would have compiled either one, and
`verbatimModuleSyntax` would have erased the type-only edge at runtime; Go's compiler would have
refused both outright, which is the instinct being followed here.

---

## 3. What `Round` actually is

`Round = LiveRound | SettledRound` is the load-bearing type. There is no `isFinished` flag anywhere
and no way to ask a settled round for its active player — the two states are different types, and
the compiler will not let you read `result` until you have narrowed with `instanceof SettledRound`.
That narrowing happens in exactly two places, both in `main.ts`.

```mermaid
stateDiagram-v2
    [*] --> Dealing : LiveRound.deal(deck, names)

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

Both classes have a **private constructor**. `LiveRound` can only be entered through the static
`deal`, and `SettledRound` is only ever built by `LiveRound`'s private `#dealerPlays` or by the
dealer-blackjack branch of `deal`. No caller can hand-assemble a round in an impossible state.

---

## 4. Notes for talking it through

**Everything is immutable, so state changes are new objects.** `Hand.add`, `DeckCursor.draw`,
`Dealer.draw`, `LiveRound.apply` and `Table.settle` all return a fresh instance rather than mutating.
That is why `draw()` returns a pair — the card *and* the cursor that has moved past it — instead of
advancing an index in place. Nothing in `src/` reassigns a field after construction; the only `let`s
are local loop variables. Y1 closed the last exception: `LiveRound.deal` used to reassign
`player.hand` per card, and now folds the deal through `dealTo`/`dealToEach`.

**The dealer is a class because it withholds, not because it holds.** `Dealer` keeps `#hand`
private and publishes `upcard` — the name, the one card the players may see, and a *count* of the
ones they may not. There is no accessor for the hand. The single way to obtain it is `playOut`,
which draws to 17 and returns it, and that is exactly the moment R6's concealment ends. Contrast
`Player`, which Y1 deliberately left as a record in the same session: it wraps a `Hand` too,
but it has nothing to defend, and in TypeScript a class without a `#` field is structurally typed
anyway — so promoting it would have bought a pass-through layer and no nominal identity. *What
earns a class is something to defend.*

**Private state uses `#`, not `private`.** `#cards` is genuinely inaccessible at runtime;
`private cards` is a compile-time convention Node erases. The exception is `private constructor`,
which is a type-level modifier with nothing to erase — that distinction is in `CLAUDE.md` under
toolchain gotchas.

**The only interface in the codebase is `DeckSource`,** and it exists because there are three
implementations worth swapping: the real HTTP one, a fixed deck for reproducible runs
(`deck:[...]`), and a retry decorator that wraps either. `RetryingDeckSource` both implements
`DeckSource` and holds one — the composition arrow pointing back at the interface is the decorator
pattern, and it is what lets retry policy stay out of `HttpDeckSource`.

**The decorator is now generic in fact and not only in signature (Y3).** It used to ask
`caught instanceof DeckFetchError`, so the arrow from `RetryingDeckSource` to `DeckSource` was
wider than the class behind it. A `transient` field on the error closed that: the decorator asks
whatever it caught and names no error class. Y3 also compiled the two hierarchies a Java reflex
reaches for — an `extends`-ed interface and an abstract base — and declined both; the argument,
including why `implements` in TypeScript is a check on a declaration rather than a contract of
identity, is in `DESIGN.md`.

**Getters are projections, methods are questions and transitions (Y3).** `Hand.isBust()` is a
method and `Table.isOpen()` became one; `Dealer.upcard` and `LiveRound.active` are properties. The
rule is written out in `DESIGN.md`, and this document was changed so it can be checked against —
see the third convention at the top. It is a naming convention rather than something the compiler
enforces, and it is recorded as such.

**Errors are typed by reason, not by class explosion.** Three error classes, each carrying a string
union (`DeckFetchFailure`, `DeckParseFailure`) plus context. `transientFor` switches over
`DeckFetchFailure` with no `default` branch, so adding a fifth failure mode is a compile error
until someone has an opinion about whether it is worth retrying. Same trick as `payout`'s
`assertNever(outcome)` in `table.ts`. Y3 moved that switch from the retry decorator into
`DeckFetchError`'s constructor — see the next paragraph — and the exhaustiveness came with it.

**A seat is paid by identity, not by position (Y2).** `Table.open` mints a `Symbol` per seat;
`LiveRound.deal` is handed those seats as `Identity`s and carries the id onto every `Player`;
`Table.settle` looks the outcome up by id. The dealer has no identity and needs none — it leaves the
round as a bare `Hand`, and `render.ts` supplies the name from `DEALER_NAME`, which A12 fixed as a
constant. The point is not that the lookup is safer than an index —
it is that the correlation survives **reordering**, which an index cannot: a player moves between
`#remaining` and `#acted` during the round, so seat order was previously preserved by an argument
rather than by a check. Where the lookup can still fail, `settle` throws rather than paying zero. The full argument, including why a `symbol` beat a `#`-field class here and why the
name was not made the key, is in `DESIGN.md`.

**`NonEmptyArray<T>` is the smallest generic that earns its keep.** `readonly [T, ...T[]]` lets
`LiveRound.active` return `Player` rather than `Player | undefined` under
`noUncheckedIndexedAccess`, and lets `Table` promise at least one seat. `mapNonEmpty` exists because
plain `.map` erases the guarantee back to a normal array. Y2 removed its `index` argument: once
`settle` stopped pairing by position, nothing read one, and a position is no longer there to reach
for.

**`render.ts` never imports `LiveRound`.** It declares its own `LiveTable` shape — a dealer upcard,
the players, the active one — and a `LiveRound` satisfies it structurally without either file
saying so. That is TypeScript's structural typing doing what a Go interface does at the consumer
side: the renderer states what it needs, not who it needs it from.

**Where the layers sit.** `card`/`hand`/`deck`/`dealer`/`outcome`/`round` are the rules and are pure
— six modules since Y1, where `game.ts` alone used to stand for four of them. `table` is the
wagering layer added on this branch (F-series backlog), and it depends on the rules only through
`RoundResult` and `Outcome`. `render` and `cli` are translation at the boundary. `main` is the only module that
knows stdin and stdout exist, and it is the only place with a loop over user input.
