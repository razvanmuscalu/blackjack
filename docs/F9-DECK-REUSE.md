# F9 — Several rounds from one deck

Implementation notes for [`BACKLOG.md`](BACKLOG.md) **F9**. Declarations and call sites only.

| | |
|---|---|
| **Goal** | Deal several rounds from one fetched deck. Fetch again only when it runs low. |
| **Today** | `main` calls `deckSource.nextDeck()` every round; `LiveRound.deal` builds a `DeckCursor` internally and it dies with the round. |
| **The one change** | The cursor outlives the round. A new **`Shoe`** owns the `DeckSource` and the refill rule; `deal` takes a cursor instead of making one; `SettledRound` hands it back. |
| **New module** | `shoe.ts` — impure, sits beside `deck-source.ts` |
| **Touches** | `deck.ts`, `round.ts`, `main.ts` |
| **Does not touch** | `card.ts`, `hand.ts`, `dealer.ts`, `outcome.ts`, `table.ts`, `render.ts`, `cli.ts`, `deck-source.ts` |
| **Prerequisites** | none |

---

## Shape

`<<new>>` and `<<changed>>` mark this task's work.

```mermaid
classDiagram
    direction LR

    class Shoe {
        <<new>>
        +opening(DeckSource, number)$ Shoe
        +next(number) Promise~DeckCursor and Shoe~
        +after(DeckCursor) Shoe
    }

    class DeckCursor {
        <<changed>>
        +draw() Card and next cursor
        +number remaining
    }

    class LiveRound {
        <<changed>>
        +deal(DeckCursor, Identity[])$ Round
    }

    class SettledRound {
        <<changed>>
        +RoundResult result
        +DeckCursor cursor
    }

    class DeckSource {
        <<interface>>
        +nextDeck() Promise~Card[]~
    }

    class main_ts {
        <<changed>>
        +main() Promise~void~
    }

    main_ts *-- Shoe : holds across rounds
    Shoe o-- DeckSource : fetches when low
    Shoe ..> DeckCursor : hands one out, takes it back
    main_ts ..> LiveRound : deals with the cursor
    LiveRound ..> SettledRound : returns it moved
```

Module count goes 12 → 13, and *ten of twelve pure* becomes *eleven of thirteen*: `Shoe` holds a
`DeckSource`, so it is I/O like `main.ts` and `deck-source.ts`.

## `deck.ts` — one member

```diff
  export class DeckCursor {
    #deck: readonly Card[];
    #drawn: number;

    constructor(deck: readonly Card[], drawn = 0)
    draw(): [Card, DeckCursor]          // throws DeckExhaustedError
+   get remaining(): number             // #deck.length - #drawn
  }
```

Still pure, still synchronous, still knows nothing about where cards come from. See
*Why the refill is not inside `draw()`* below.

## `shoe.ts` — new

```ts
import { type Card } from "./card.ts";
import { DeckCursor } from "./deck.ts";
import { type DeckSource } from "./deck-source.ts";

export class Shoe {
  #source: DeckSource;
  #cursor: DeckCursor;
  #cardsPerSeat: number;

  private constructor(source: DeckSource, cursor: DeckCursor, cardsPerSeat: number);

  static opening(source: DeckSource, cardsPerSeat: number): Shoe;

  /** A cursor with enough cards for one round at `seats` seats, fetching a deck if not. */
  next(seats: number): Promise<[DeckCursor, Shoe]>;

  /** Take the spent cursor back, so the next round continues where this one stopped. */
  after(spent: DeckCursor): Shoe;
}
```

`Shoe` is the only place that knows the refill rule. `main.ts` does not carry a threshold, and
`round.ts` never learns that decks are fetched at all.

## `round.ts` — two signatures

```diff
  export class LiveRound {
-   static deal(deck: readonly Card[], identities: readonly Identity[]): Round
+   static deal(cursor: DeckCursor, identities: readonly Identity[]): Round

    apply(action: PlayerAction): Round
    get dealerUpcard(): DealerUpcard
    get active(): Player
    get players(): readonly Player[]
  }

  export class SettledRound {
    readonly result: RoundResult;
+   readonly cursor: DeckCursor;
  }
```

`identities` is **unchanged**. `Identity = { id: PlayerId; name: string }` is the minimum
`LiveRound` needs to know about a person, and `table.seats` satisfies it structurally — which is why
`round.ts` and `table.ts` do not import each other. F9 does not touch that.

**The moved cursor already exists and is discarded.** Both settle paths write:

```diff
- const [dealerHand] = dealer.playOut(cursor);
+ const [dealerHand, spent] = dealer.playOut(cursor);
```

## `main.ts` — the loop

```diff
  async function main(): Promise<void> {
    const { deckUrl, playerNames } = parseArgs(process.argv.slice(2));
    const prompts = createInterface({ input: process.stdin, output: process.stderr });
    const answers = prompts[Symbol.asyncIterator]();

    try {
-     const deckSource = deckSourceFor(deckUrl);
+     let shoe = Shoe.opening(deckSourceFor(deckUrl), MAX_CARDS_PER_HAND);
      let table = Table.open(playerNames, HOUSE);
      do {
-       table = await playRound(deckSource, table, answers);
+       const [cursor, ready] = await shoe.next(table.seats.length);
+       const [settled, spent] = await playRound(cursor, table, answers);
+       table = settled;
+       shoe = ready.after(spent);
      } while (table.isOpen() && (await askAnotherRound(answers)));
    } finally {
      prompts.close();
    }
  }
```

```diff
  async function playRound(
-   deckSource: DeckSource,
+   cursor: DeckCursor,
    table: Table,
    answers: Answers,
- ): Promise<Table> {
-   const deck = await deckSource.nextDeck();
-   const round = LiveRound.deal(deck, table.seats);
-   const result =
-     round instanceof SettledRound ? round.result : await askUntilSettled(round, answers);
-   const settled = table.settle(result);
-   process.stdout.write(renderResult(result) + renderStandings(settled.seats));
-   return settled;
+ ): Promise<[Table, DeckCursor]> {
+   const round = LiveRound.deal(cursor, table.seats);
+   const finished =
+     round instanceof SettledRound ? round : await askUntilSettled(round, answers);
+   const settled = table.settle(finished.result);
+   process.stdout.write(renderResult(finished.result) + renderStandings(settled.seats));
+   return [settled, finished.cursor];
  }

- async function askUntilSettled(liveRound: LiveRound, answers: Answers): Promise<RoundResult>
+ async function askUntilSettled(liveRound: LiveRound, answers: Answers): Promise<SettledRound>
```

`askUntilSettled` returning the `SettledRound` rather than its `result` is the only non-obvious
edit: today it unwraps to a `RoundResult` and the cursor would be lost there.

## Why the refill is not inside `draw()`

Tempting, and wrong for three reasons.

| | |
|---|---|
| **`draw()` would have to be `async`** | `DeckSource.nextDeck()` returns a promise, so `await` would spread to `Dealer.draw`, `Dealer.playOut`, `LiveRound.#hit`, `#stand`, `#advance`, `deal` and `apply` — the whole pure core. `DESIGN.md`'s first line is *the whole game is a pure function of the deck*. |
| **It would reshuffle mid-hand** | A real table finishes the hand it started. Checking before the round is both simpler and the correct rule. |
| **It would put I/O underneath the rules** | `deck.ts` is layer 1 and pure. Pointing it at `deck-source.ts` would break `CLASS-DIAGRAM.md` §3's claim that nothing points *into* the I/O modules. |

`Shoe` keeps the containment — one place owns the supply of cards — and puts the `await` at the
round boundary, where `main.ts` already has one.

## Reshuffle policy

| Question | Answer |
|---|---|
| When? | Inside `Shoe.next`, if `#cursor.remaining < (seats + 1) * #cardsPerSeat` |
| What is `cardsPerSeat`? | **12**. The lowest card is 2 and an Ace can count 1, so no hand reaches a 13th card without busting first. |
| Partial decks? | Discarded, not concatenated. One fetch, one deck, dealt from the top. |
| What if it still runs out? | It cannot — the threshold is the guard. `DeckExhaustedError` stays as the assertion that the guard held. |

## Order of work

1. `deck.ts` — add `remaining`.
2. `round.ts` — `deal` takes a cursor, `SettledRound` carries one, stop discarding `playOut`'s second element in both settle paths.
3. `shoe.ts` — new.
4. `main.ts` — hold a `Shoe`, thread the cursor through `playRound`, widen `askUntilSettled`.
5. `DESIGN.md` module table and purity count; `CLASS-DIAGRAM.md` §3 graph; `README.md` — see below.

## Verify

```bash
npm run typecheck
printf 'stand\ny\nstand\nn\n' | node src/main.ts        # two rounds, one fetch
```

**A README claim changes.** Today: *"a fixed deck is dealt from the top for every round, so a
multi-round session with one repeats the same hand"*. After F9 the second round continues where the
first stopped — unless the fixed deck is short enough to trip the threshold, in which case it is
re-dealt from the top. Fix the sentence, and use it as the test:

```bash
printf 'stand\ny\nstand\nn\n' | node src/main.ts 'deck:[…30 cards…]' Ivar
# round 2 must show different cards from round 1
```
