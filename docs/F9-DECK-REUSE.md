# F9 — Several rounds from one deck

Implementation notes for [`BACKLOG.md`](BACKLOG.md) **F9**. The diffs below were applied to a copy
of `src/`, typechecked and run — see *Verify*.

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
        +next(number) Promise~DeckCursor~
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

## `src/deck.ts`

```diff
     this.#drawn = drawn;
   }
 
+  get remaining(): number {
+    return this.#deck.length - this.#drawn;
+  }
+
   draw(): [Card, DeckCursor] {
     const card = this.#deck.at(this.#drawn);
     if (card === undefined) {
```

Still pure, still synchronous, still knows nothing about where cards come from — see *Why the refill
is not inside `draw()`*.

## `src/shoe.ts` — new file, complete

```ts
import { DeckCursor } from "./deck.ts";
import { type DeckSource } from "./deck-source.ts";

export class Shoe {
  #source: DeckSource;
  #cursor: DeckCursor;
  #cardsPerHand: number;

  private constructor(source: DeckSource, cursor: DeckCursor, cardsPerHand: number) {
    this.#source = source;
    this.#cursor = cursor;
    this.#cardsPerHand = cardsPerHand;
  }

  static opening(source: DeckSource, cardsPerHand: number): Shoe {
    return new Shoe(source, new DeckCursor([]), cardsPerHand);
  }

  async next(seats: number): Promise<DeckCursor> {
    if (this.#cursor.remaining >= (seats + 1) * this.#cardsPerHand) {
      return this.#cursor;
    }
    return new DeckCursor(await this.#source.nextDeck());
  }

  after(spent: DeckCursor): Shoe {
    return new Shoe(this.#source, spent, this.#cardsPerHand);
  }
}
```

An empty `DeckCursor` is the opening state, so the first `next` always fetches and there is no
`undefined` to guard. `next` reads; `after` is what advances the shoe — the same immutable style as
`Table.settle`.

## `src/round.ts`

```diff
-import { type Card } from "./card.ts";
 import { Dealer, type DealerUpcard } from "./dealer.ts";
 import { DeckCursor } from "./deck.ts";
 import { Hand } from "./hand.ts";
@@
 export class SettledRound {
   readonly result: RoundResult;
+  readonly cursor: DeckCursor;
 
-  constructor(result: RoundResult) {
+  constructor(result: RoundResult, cursor: DeckCursor) {
     this.result = result;
+    this.cursor = cursor;
   }
 }
@@
-  static deal(deck: readonly Card[], identities: readonly Identity[]): Round {
+  static deal(start: DeckCursor, identities: readonly Identity[]): Round {
     let players: readonly Player[] = identities.map((who) => withHand(who, new Hand()));
     let dealer = Dealer.seated();
-    let cursor = new DeckCursor(deck);
+    let cursor = start;
 
     for (let pass = 0; pass < CARDS_PER_HAND; pass += 1) {
       [players, cursor] = dealToEach(players, cursor);
@@
     if (dealer.isBlackjack()) {
-      const [dealerHand] = dealer.playOut(cursor);
-      return new SettledRound({ dealerHand, players: allLose(players) });
+      const [dealerHand, spent] = dealer.playOut(cursor);
+      return new SettledRound({ dealerHand, players: allLose(players) }, spent);
     }
 
     return LiveRound.#advance([], players, dealer, cursor);
@@
     dealerAtDeal: Dealer,
     cursorAtTurn: DeckCursor,
   ): SettledRound {
-    const [dealerHand] = dealerAtDeal.playOut(cursorAtTurn);
+    const [dealerHand, spent] = dealerAtDeal.playOut(cursorAtTurn);
 
-    return new SettledRound({
-      dealerHand,
-      players: players.map((player) => withOutcome(player, decideOutcome(player.hand, dealerHand))),
-    });
+    return new SettledRound(
+      {
+        dealerHand,
+        players: players.map((player) =>
+          withOutcome(player, decideOutcome(player.hand, dealerHand)),
+        ),
+      },
+      spent,
+    );
   }
 }
```

Two notes. **`dealer.ts` does not change.** `playOut` already returns the moved cursor and both
settle paths already threw it away:

```ts
playOut(cursor: DeckCursor): [Hand, DeckCursor]     // unchanged
```

```diff
- const [dealerHand] = dealerAtDeal.playOut(cursorAtTurn);
+ const [dealerHand, spent] = dealerAtDeal.playOut(cursorAtTurn);
```

F9 is only a change of destructuring at the two call sites. The same is true of `DeckCursor.draw`,
which has returned `[Card, DeckCursor]` since X1 — the plumbing for this feature was laid by the
immutability work and never used.

And **`identities` is unchanged**: `Identity = { id, name }` is
the minimum `LiveRound` needs to know about a person, `table.seats` satisfies it structurally, and
that is why `round.ts` and `table.ts` do not import each other.

## `src/main.ts`

```diff
   type DeckSource,
 } from "./deck-source.ts";
-import { LiveRound, SettledRound, type RoundResult } from "./round.ts";
+import { DeckCursor } from "./deck.ts";
+import { Shoe } from "./shoe.ts";
+import { LiveRound, SettledRound } from "./round.ts";
 import { parseAnotherRound, parseArgs, parsePlayerAction } from "./cli.ts";
@@
 const DECK_RETRY_DELAY_MS = 250;
+const MAX_CARDS_PER_HAND = 12;
 const HOUSE: House = { stake: 10, startingChips: 100 };
@@
   try {
-    const deckSource = deckSourceFor(deckUrl);
+    let shoe = Shoe.opening(deckSourceFor(deckUrl), MAX_CARDS_PER_HAND);
     let table = Table.open(playerNames, HOUSE);
     do {
-      table = await playRound(deckSource, table, answers);
+      const cursor = await shoe.next(table.seats.length);
+      const [settled, spent] = await playRound(cursor, table, answers);
+      table = settled;
+      shoe = shoe.after(spent);
     } while (table.isOpen() && (await askAnotherRound(answers)));
   } finally {
     prompts.close();
@@
 async function playRound(
-  deckSource: DeckSource,
+  cursor: DeckCursor,
   table: Table,
   answers: Answers,
-): Promise<Table> {
-  const deck = await deckSource.nextDeck();
-  const round = LiveRound.deal(deck, table.seats);
-  const result =
-    round instanceof SettledRound ? round.result : await askUntilSettled(round, answers);
-  const settled = table.settle(result);
-  process.stdout.write(renderResult(result) + renderStandings(settled.seats));
-  return settled;
+): Promise<[Table, DeckCursor]> {
+  const round = LiveRound.deal(cursor, table.seats);
+  const finished = round instanceof SettledRound ? round : await askUntilSettled(round, answers);
+  const settled = table.settle(finished.result);
+  process.stdout.write(renderResult(finished.result) + renderStandings(settled.seats));
+  return [settled, finished.cursor];
 }
 
-async function askUntilSettled(liveRound: LiveRound, answers: Answers): Promise<RoundResult> {
+async function askUntilSettled(liveRound: LiveRound, answers: Answers): Promise<SettledRound> {
   let turn = liveRound;
@@
       const round = turn.apply(action);
       if (round instanceof SettledRound) {
-        return round.result;
+        return round;
       }
       turn = round;
```

`askUntilSettled` returning the `SettledRound` rather than its `result` is the only non-obvious
edit: today it unwraps to a `RoundResult`, and the cursor would be lost there.

## Why the refill is not inside `draw()`

Tempting, and wrong for three reasons.

| | |
|---|---|
| **`draw()` would have to be `async`** | `DeckSource.nextDeck()` returns a promise, so `await` would spread to `Dealer.draw`, `Dealer.playOut`, `LiveRound.#hit`, `#stand`, `#advance`, `deal` and `apply` — the whole pure core. `DESIGN.md`'s first line is *the whole game is a pure function of the deck*. |
| **It would reshuffle mid-hand** | A real table finishes the hand it started. Checking before the round is both simpler and the correct rule. |
| **It would put I/O underneath the rules** | `deck.ts` is layer 1 and pure. Pointing it at `deck-source.ts` breaks `CLASS-DIAGRAM.md` §3's claim that nothing points *into* the I/O modules. |

`Shoe` keeps the containment — one place owns the supply of cards — and puts the `await` at the
round boundary, where `main.ts` already has one.

## Reshuffle policy

| Question | Answer |
|---|---|
| When? | Inside `Shoe.next`, if `remaining < (seats + 1) * MAX_CARDS_PER_HAND` |
| Why 12? | The lowest card is 2 and an Ace can count 1, so no hand reaches a 13th card without busting first. |
| Partial decks? | Discarded, not concatenated. One fetch, one deck, dealt from the top. |
| What if it still runs out? | It cannot — the threshold is the guard. `DeckExhaustedError` stays as the assertion that the guard held. |

## Order of work

1. `deck.ts` — `remaining`.
2. `round.ts` — `deal` takes a cursor, `SettledRound` carries one, stop discarding `playOut`'s second element.
3. `shoe.ts` — new.
4. `main.ts` — hold a `Shoe`, thread the cursor, widen `askUntilSettled`.
5. `DESIGN.md` module table and purity count; `CLASS-DIAGRAM.md` §3 graph; `README.md` — see below.

## Verify

```bash
npm run typecheck                                        # clean
printf 'stand\ny\nstand\nn\n' | node src/main.ts         # two rounds, one fetch
```

**A README claim changes.** Today: *"a fixed deck is dealt from the top for every round, so a
multi-round session with one repeats the same hand"*. After F9 the second round continues where the
first stopped — unless the deck is short enough to trip the threshold, in which case it is re-dealt.
Both halves are observable with a 30-card fixed deck:

| Run | Threshold | Result |
|---|---|---|
| 1 seat, 30 cards | `2 × 12 = 24` ≤ 25 left | round 2 **continues** — different cards |
| 2 seats, 30 cards | `3 × 12 = 36` > 30 | round 2 **refetches** — identical cards |

```
$ printf 'stand\ny\nstand\nn\n' | node src/main.ts 'deck:[…30 cards…]' Ivar
Dealer | 20 | H6,D10,S4          ← before F9 both rounds printed this
Ivar | 15 | S7,C8 | lose
Ivar | 90

Dealer | 21 | C9,S2,HJ           ← after F9 round 2 continues the deck
Ivar | 8 | H5,D3 | lose
Ivar | 80
```
