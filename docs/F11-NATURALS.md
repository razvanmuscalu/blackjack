# F11 — Naturals settled at the deal

Implementation notes for [`BACKLOG.md`](BACKLOG.md) **F11**. The diffs below were applied to a copy
of `src/`, typechecked and run — see *Verify*.

A **natural** is blackjack in the first two cards. At a real table it is paid before anyone else
acts — there is no decision to make, so the player is never asked.

| | |
|---|---|
| **Goal** | A player dealt a natural is never asked hit-or-stand. |
| **Today** | `deal` sends every player into the queue, and every seat is asked in turn. |
| **The one change** | `#advance` settles a natural at the head of the queue instead of stopping to ask it, then keeps advancing. |
| **Touches** | `round.ts`, `render.ts` |
| **Does not touch** | `table.ts`, `outcome.ts`, `cli.ts`, `main.ts`, `dealer.ts`, `hand.ts`, `card.ts` |
| **Prerequisites** | **F1** (landed) — before soft aces `A,A` scored 22, and the two-card cases did not line up |
| **New types** | none |

---

## What actually changes, with three seats

Ivar is dealt `SA,HK` (21, a natural). Astrid `H5,C9` (14). Bjorn `D10,S7` (17).

**Today** — three prompts:

| Step | `#acted` | `#remaining` | Who is asked |
|---|---|---|---|
| after `deal` | — | Ivar, Astrid, Bjorn | **Ivar** |
| Ivar stands | Ivar | Astrid, Bjorn | **Astrid** |
| Astrid stands | Ivar, Astrid | Bjorn | **Bjorn** |
| Bjorn stands | Ivar, Astrid, Bjorn | — | dealer plays |

**After F11** — two prompts, and Ivar's outcome is already decided:

| Step | `#acted` | `#remaining` | Who is asked |
|---|---|---|---|
| after `deal` | Ivar **`win`** | Astrid, Bjorn | **Astrid** |
| Astrid stands | Ivar `win`, Astrid | Bjorn | **Bjorn** |
| Bjorn stands | Ivar `win`, Astrid, Bjorn | — | dealer plays |

`#acted` now holds a mix of `Player` and `SettledPlayer`. That is the whole change.

## The branch

```mermaid
flowchart TD
    A["#advance(acted, remaining, dealer, cursor)"] --> B{"head of #remaining"}
    B -- "nothing left" --> C["#dealerPlays(acted, dealer, cursor)"]
    B -- "has a natural" --> D["move it to #acted as SettledPlayer('win')"]
    B -- "otherwise" --> E["new LiveRound(acted, remaining, dealer, cursor)<br/>— ask this player"]
    D --> A

    classDef added fill:#e8f5e9,stroke:#2e7d32,color:#000
    class D added
```

`#advance` already exists and is already the only way into a `LiveRound`. F11 adds one branch to it
and changes nothing else about turn order.

## `src/round.ts`

```diff
 export type SettledPlayer = Player & { readonly outcome: Outcome };
 
+export function isSettled(player: Player | SettledPlayer): player is SettledPlayer {
+  return "outcome" in player;
+}
+
 export type RoundResult = {
   readonly dealerHand: Hand;
   readonly players: readonly SettledPlayer[];
@@
 export class LiveRound {
   #dealer: Dealer;
-  #acted: readonly Player[];
+  #acted: readonly (Player | SettledPlayer)[];
   #remaining: NonEmptyArray<Player>;
   #cursor: DeckCursor;
 
   private constructor(
-    acted: readonly Player[],
+    acted: readonly (Player | SettledPlayer)[],
     remaining: NonEmptyArray<Player>,
     dealer: Dealer,
     cursor: DeckCursor,
@@
-  get players(): readonly Player[] {
+  get players(): readonly (Player | SettledPlayer)[] {
     return [...this.#acted, ...this.#remaining];
   }
@@
   static #advance(
-    acted: readonly Player[],
+    acted: readonly (Player | SettledPlayer)[],
     remaining: readonly Player[],
     dealer: Dealer,
     cursor: DeckCursor,
   ): Round {
     const [active, ...later] = remaining;
     if (active === undefined) {
       return LiveRound.#dealerPlays(acted, dealer, cursor);
     }
+    if (active.hand.isBlackjack()) {
+      return LiveRound.#advance([...acted, withOutcome(active, "win")], later, dealer, cursor);
+    }
     return new LiveRound(acted, [active, ...later], dealer, cursor);
   }
 
   static #dealerPlays(
-    players: readonly Player[],
+    players: readonly (Player | SettledPlayer)[],
     dealerAtDeal: Dealer,
     cursorAtTurn: DeckCursor,
   ): SettledRound {
     const [dealerHand] = dealerAtDeal.playOut(cursorAtTurn);
 
     return new SettledRound({
       dealerHand,
-      players: players.map((player) => withOutcome(player, decideOutcome(player.hand, dealerHand))),
+      players: players.map((player) =>
+        isSettled(player) ? player : withOutcome(player, decideOutcome(player.hand, dealerHand)),
+      ),
     });
   }
 }
```

**Eight of the eleven hunks are the same widening**, `Player` → `Player | SettledPlayer`, following
`#acted` outwards. The two that do work are the `isBlackjack()` branch in `#advance` and the
`isSettled` guard in `#dealerPlays`.

`#hit` and `#stand` need no edit at all: both hand their result to `#advance`, and appending a
`Player` to an array of `Player | SettledPlayer` is already legal.

## `src/render.ts`

```diff
 import { formatCard } from "./card.ts";
 import { DEALER_NAME, type DealerUpcard } from "./dealer.ts";
 import { type Hand } from "./hand.ts";
-import { type Player, type RoundResult, type SettledPlayer } from "./round.ts";
+import { isSettled, type Player, type RoundResult, type SettledPlayer } from "./round.ts";
 import { type Seat } from "./table.ts";
@@
   return fields.join(FIELD_SEPARATOR);
 }
 
-function isSettled(player: Player | SettledPlayer): player is SettledPlayer {
-  return "outcome" in player;
-}
-
 const ACTION_PROMPT = "hit or stand? ";
@@
 type LiveTable = {
   readonly dealerUpcard: DealerUpcard;
-  readonly players: readonly Player[];
+  readonly players: readonly (Player | SettledPlayer)[];
   readonly active: Player;
 };
```

`formatPlayer` already takes `Player | SettledPlayer` and already prints a fourth column when the
outcome is there. Nothing else in the module changes.

The `round.ts` → `render.ts` edge stays; it is simply no longer type-only, since `isSettled` is a
runtime value. That is one solid arrow where `CLASS-DIAGRAM.md` §3 shows a dotted one.

## Three things that need no change, and why

| | Why |
|---|---|
| **Seat order in the output** | Turn order *is* seat order, and `#acted` grows from the front. A settled natural is appended at exactly the moment its seat would have been asked. |
| **`render.ts`'s output** | `formatPlayer` already prints a fourth `outcome` column when the player has one — that is what `isSettled` was for. A natural simply shows its outcome one round earlier. |
| **All seats holding naturals** | `#advance` recurses until `#remaining` is empty, and the empty case already routes to `#dealerPlays`. `deal` returns a `SettledRound` without a single prompt, no extra branch. |

**`"win"` is the only outcome a natural can have here.** `deal` returns early when the dealer holds
blackjack, so a natural that reaches `#advance` cannot be pushed.

## Why this is not the shape X3 rejected

X3 built it as `LivePlayer = Participant & { state: "playing" | "settled" }`, with `advance` doing a
`findIndex` for the next `"playing"` seat, and reverted it — the reading cost sat entirely there.

| | X3's version | This version |
|---|---|---|
| New field | `state` on every player | none |
| Turn lookup | `findIndex(...)` | head of `#remaining`, unchanged |
| New states | three | two |
| Lines touched | `advance`, `stand`, `hit`, `settle`, `render` | one branch in `#advance`, one in `#dealerPlays` |

## Order of work

1. `round.ts` — widen `#acted` and `#dealerPlays`, export `isSettled`, add the branch to `#advance`.
2. `render.ts` — import `isSettled` instead of declaring it.
3. `BACKLOG.md` — mark F11 landed. `DESIGN.md` — record that X3's reversal was itself reversed, and why the shape is different.

## Verify

```bash
npm run typecheck                       # clean
```

**One seat.** Cards go round the table (F5), so the deal order is player, dealer, player, dealer.
This deck gives Ivar `SA,HK` = 21 and the dealer `D6,C9` = 15, who draws `C5` to 20:

```bash
node src/main.ts 'deck:[{"suit":"SPADES","value":"A"},{"suit":"DIAMONDS","value":"6"},
  {"suit":"HEARTS","value":"K"},{"suit":"CLUBS","value":"9"},
  {"suit":"CLUBS","value":"5"}]' Ivar
```

| | Before | After |
|---|---|---|
| stdin needed | `stand\nn\n` | `n\n` |
| prompt | `Ivar, hit or stand?` | none |
| result | `Ivar \| 21 \| SA,HK \| win`, 110 chips | identical |

**Three seats**, to prove turn order survives. Ivar `SA,HK` = 21, Astrid `H5,C9` = 14, Bjorn
`D10,S7` = 17. Two prompts instead of three, and the settled seat keeps its place:

```
Dealer | ? | D6,??
Ivar | 21 | SA,HK | win        ← settled at the deal, still first
Astrid | 14 | H5,C9
Bjorn | 17 | D10,S7
Astrid, hit or stand?
```

**Two edge cases, both already correct.**

```bash
# every seat holds a natural — zero prompts, deal straight to SettledRound
Dealer | 20 | D6,C9,C5
Ivar | 21 | SA,HK | win
Astrid | 21 | HA,CQ | win

# dealer also holds blackjack — the early branch in deal() wins, natural or not
Dealer | 21 | DA,S10
Ivar | 21 | SA,HK | lose
```

The second is **R8 and A4, not the real rule** — a real table pushes two naturals. F11 does not
touch that branch, and should not: the brief is explicit, and the departure is already recorded as
F4's neighbour in `BACKLOG.md`.

**A natural now shows its outcome during the live round**, as above. That falls out of `players`
returning the union and `formatPlayer` printing the column whenever it is present — no extra code,
and it is the right thing to show: the hand is already paid.
