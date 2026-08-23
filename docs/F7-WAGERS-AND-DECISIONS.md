# F7 — Double down, split, insurance

Design outline for [`BACKLOG.md`](BACKLOG.md) **F7**. Shapes and seams, not implementations.

| | |
|---|---|
| **Goal** | The three standard player options the brief omits. All three are **bets** and all three are **choices**. |
| **Prerequisites** | **F2** (choices) and **F6** (chips), both landed. This is why F7 is discussable on this branch and impossible on `main`. |
| **Touches** | `round.ts`, `table.ts`, `render.ts`, `cli.ts`, `main.ts`, and a new `player.ts` in phase 2 |
| **Does not touch** | `card.ts`, `hand.ts`, `deck.ts`, `dealer.ts`, `outcome.ts` |
| **Ship in three phases** | double down → split → insurance. Each is releasable on its own. |

---

## The rules, in one line each

| Rule | The player | Needs |
|---|---|---|
| **Double down** | Doubles the bet, takes **exactly one** more card, stops | a bet, a choice |
| **Split** | Turns a pair into **two hands** with an equal second bet, plays both | a bet, a choice, one person holding two hands |
| **Insurance** | When the dealer shows an Ace, bets half a stake that the dealer has blackjack. Pays 2:1 | a bet, a choice, a decision point *before* the hole card |

## Two ideas carry the design

**1. The round counts stakes, never chips.** `House.stake` stays in `table.ts`. The round says *this
hand rides two stakes*; `Table.settle` multiplies. A double is `stakes: 1 → 2`. This keeps
`table.ts`'s rule — *no rule of blackjack reads a chip count* — intact instead of reopened.

**2. The turn queue is over bets, not people.** `#remaining` becomes a queue of `Wager`. A split
replaces the head with two heads; a double moves the head on with `stakes: 2`; hit and stand are
unchanged. `#advance`, `#hit` and `#stand` already do head-of-list work, which is what makes split
cheap rather than structural.

## One identity, not two

A `Wager` is what a `Player` already is, plus stakes. There is no second id and no `Player` wrapper:

```diff
  export type PlayerId = symbol;
  export type Identity = { readonly id: PlayerId; readonly name: string };

- export type Player        = Identity & { readonly hand: Hand };
- export type SettledPlayer = Player   & { readonly outcome: Outcome };
+ export type Wager         = Identity & { readonly hand: Hand; readonly stakes: number };
+ export type SettledWager  = Wager    & { readonly outcome: Outcome };

  export type RoundResult = {
    readonly dealerHand: Hand;
-   readonly players: readonly SettledPlayer[];
+   readonly wagers: readonly SettledWager[];
  };

- export type PlayerAction = "hit" | "stand";
+ export type PlayerAction = "hit" | "stand" | "double" | "split";

- export type Round = LiveRound | SettledRound;
+ export type Round = InsuranceOffered | LiveRound | SettledRound;
```

The rule the queue enforces today is *one entry per identity*. F7 relaxes it to *one entry per bet*,
so after a split the same `Identity` simply appears twice:

```
#remaining before Ivar splits:   [ Ivar(S8,H8)  , Astrid , Bjorn ]
#remaining after  Ivar splits:   [ Ivar(S8,D4) , Ivar(H8,C10) , Astrid , Bjorn ]
```

**No nesting level is added.** `render.ts` and `table.ts` group by `id` where they need a person;
everywhere else a wager stands on its own.

## Shape

`<<new>>` and `<<changed>>` mark this task's work.

```mermaid
classDiagram
    direction LR

    class Identity {
        <<type>>
        +PlayerId id
        +string name
    }

    class Wager {
        <<new>>
        +Hand hand
        +number stakes
    }

    class SettledWager {
        <<new>>
        +Outcome outcome
    }

    class InsuranceOffered {
        <<new>>
        +DealerUpcard dealerUpcard
        +Wager[] wagers
        +accept(PlayerId[]) Round
        +decline() Round
    }

    class LiveRound {
        <<changed>>
        +apply(PlayerAction) Round
        +Wager active
        +Wager[] wagers
        +PlayerAction[] availableActions
    }

    class SettledRound {
        <<changed>>
        +RoundResult result
    }

    class Table {
        <<changed>>
        +settle(RoundResult) Table
        +affordableStakes(PlayerId) number
    }

    class Hand
    class Dealer

    Wager --|> Identity : intersection
    SettledWager --|> Wager : intersection
    Wager *-- Hand
    InsuranceOffered ..> LiveRound : accept or decline
    LiveRound *-- Wager : the turn queue
    LiveRound *-- Dealer
    LiveRound ..> SettledRound : creates on settle
    Table ..> SettledWager : sums stakes by id
```

## `round.ts`

```diff
  export class LiveRound {
    #dealer: Dealer;
-   #acted: readonly Player[];
-   #remaining: NonEmptyArray<Player>;
+   #acted: readonly Wager[];
+   #remaining: NonEmptyArray<Wager>;
    #cursor: DeckCursor;

+   // returns InsuranceOffered when the dealer's upcard is an Ace
    static deal(deck: readonly Card[], identities: readonly Identity[]): Round

    apply(action: PlayerAction): Round

    get dealerUpcard(): DealerUpcard
-   get active(): Player
-   get players(): readonly Player[]
+   get active(): Wager
+   get wagers(): readonly Wager[]
+   get availableActions(): readonly PlayerAction[]

    #hit(): Round        // unchanged
    #stand(): Round      // unchanged
+   #double(): Round     // draw one card, stakes 1 -> 2, then #advance
+   #split(): Round      // replace the head with two wagers, one card each, then #advance
  }
```

`apply` gains two cases and stays a `switch` with no `default`, so adding a fifth action is a
compile error until every transition has one:

```diff
  apply(action: PlayerAction): Round {
    switch (action) {
      case "hit":    return this.#hit();
      case "stand":  return this.#stand();
+     case "double": return this.#double();
+     case "split":  return this.#split();
    }
  }
```

## `table.ts`

```diff
  export class Table {
    readonly seats: NonEmptyArray<Seat>;
    #house: House;

    static open(playerNames: NonEmptyArray<string>, house: House): Table
    settle(result: RoundResult): Table
    isOpen(): boolean
+   affordableStakes(id: PlayerId): number     // chips / house.stake, floored
  }

- function payout(outcome: Outcome, stake: number): number
+ function payout(outcome: Outcome, stake: number, stakes: number): number
```

`settle` stops being a one-to-one lookup and becomes a sum per seat — which is what Y2's identity
work was for:

```diff
  settle(result: RoundResult): Table {
-   const outcomes = new Map(result.players.map((player) => [player.id, player.outcome]));
-   // one outcome per seat, throw on a miss
+   const owed = new Map<PlayerId, number>();
+   // for each wager: owed[id] += payout(wager.outcome, house.stake, wager.stakes)
+   // a seat with no wager is still a miss and still throws
  }
```

## `render.ts` and `cli.ts`

```diff
  // render.ts — one line per wager, so a split player occupies two
- function formatPlayer(player: Player | SettledPlayer): string
+ function formatWager(wager: Wager | SettledWager): string

  type LiveTable = {
    readonly dealerUpcard: DealerUpcard;
-   readonly players: readonly Player[];
-   readonly active: Player;
+   readonly wagers: readonly Wager[];
+   readonly active: Wager;
  };

  export function renderLiveRound(table: LiveTable): string
  export function renderResult(result: RoundResult): string
  export function renderStandings(seats: readonly Seat[]): string
```

```diff
  // cli.ts
  export function parsePlayerAction(line: string): PlayerAction | undefined
+ //   "d" | "double"  -> "double"
+ //   "sp" | "split"  -> "split"
+ export function parseInsurance(line: string): boolean
```

## Legality has two owners

```ts
LiveRound.availableActions: readonly PlayerAction[]    // the rules: two cards? a pair?
Table.affordableStakes(id: PlayerId): number           // the money: can they cover another stake?
```

`main.ts` intersects them. Neither side learns the other's job, and *"you cannot double now"* stops
being a runtime `throw` and becomes something the prompt reads:

```diff
  // main.ts
+ function allowed(round: LiveRound, table: Table): readonly PlayerAction[]
+ //   round.availableActions, minus double/split when affordableStakes(active.id) < 1

  async function askUntilSettled(liveRound: LiveRound, answers: Answers): Promise<RoundResult> {
    ...
    const action = parsePlayerAction(line);
-   if (action === undefined) {
+   if (action === undefined || !allowed(turn, table).includes(action)) {
      process.stderr.write(ACTION_HELP);
    }
  }
```

`askUntilSettled` needs the `Table` passed in — the one new argument in `main.ts`.

## Insurance is a state, not an action

```ts
// round.ts
export class InsuranceOffered {
  #round: LiveRound;
  private constructor(round: LiveRound);

  readonly dealerUpcard: DealerUpcard;
  readonly wagers: readonly Wager[];

  accept(ids: readonly PlayerId[]): Round;   // half a stake each, settled when the hole card turns
  decline(): Round;
}
```

```diff
  // main.ts
- const round = LiveRound.deal(deck, table.seats);
+ let round = LiveRound.deal(deck, table.seats);
+ if (round instanceof InsuranceOffered) {
+   round = await askInsurance(round, answers);
+ }
  const result =
    round instanceof SettledRound ? round.result : await askUntilSettled(round, table, answers);
```

Adding a member to the union makes the compiler walk you to every `instanceof` site — the union
design paying for itself. The one thing that does not fit: an insurance bet settles against *does
the dealer have blackjack*, not against a hand comparison, so it needs its own resolution rather
than `decideOutcome(Hand, Hand)`.

## Where it lands

| Module | Change | Phase |
|---|---|---|
| `round.ts` | `Wager` queue; `#double`; `availableActions` | 1 |
| `table.ts` | `settle` sums by id; `affordableStakes`; `payout` takes a multiple | 1 |
| `render.ts` | one line per wager | 1 |
| `cli.ts` | `"double"` | 1 |
| `main.ts` | `allowed`, and `table` threaded into `askUntilSettled` | 1 |
| `round.ts` | `#split` | 2 |
| **`player.ts`** *(new)* | `Identity`, `PlayerId`, `Wager`, `SettledWager` and their constructors | 2 |
| `round.ts`, `cli.ts`, `main.ts` | `InsuranceOffered` and its prompt | 3 |
| `outcome.ts` | **none** — still `decideOutcome(Hand, Hand)` | — |

`player.ts` is deferred to phase 2 on purpose: phase 1 adds one field, and `round.ts` only outgrows
itself once splitting arrives.

## Decide before building

| Question | Options |
|---|---|
| Where does insurance's payout live? | a `SideBet` on `RoundResult`, or a `Wager` with its own outcome kind |
| Is 21 after a split a blackjack? | Real rule: **no**. `Hand.isBlackjack()` would need to know the hand came from a split |
| Re-split limit? | none, or a house maximum of three hands |
| `stakes: number`, or a `Stakes` type? | A number is enough while every bet is a whole multiple. Insurance's half-stake is what forces the question |
| Does the dealer still stop at 17? | Unchanged — F3 already decoupled it from the player's total |
