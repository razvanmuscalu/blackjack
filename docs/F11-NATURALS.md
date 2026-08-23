# F11 — Naturals settled at the deal

Implementation notes for [`BACKLOG.md`](BACKLOG.md) **F11**. Declarations and control flow only.

A **natural** is blackjack in the first two cards. At a real table it is paid before anyone else
acts — there is no decision to make, so the player is never asked.

| | |
|---|---|
| **Goal** | A player dealt a natural is never asked hit-or-stand. |
| **Today** | `deal` sends every player into the queue, and every seat is asked in turn. |
| **The one change** | `#advance` settles a natural at the head of the queue instead of stopping to ask it, then keeps advancing. |
| **Touches** | `round.ts`, plus one function moving out of `render.ts` |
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

## `round.ts` — the code as it stands

```ts
export class LiveRound {
  #dealer: Dealer;
  #acted: readonly Player[];
  #remaining: NonEmptyArray<Player>;
  #cursor: DeckCursor;

  static #advance(
    acted: readonly Player[],
    remaining: readonly Player[],
    dealer: Dealer,
    cursor: DeckCursor,
  ): Round {
    const [active, ...later] = remaining;
    if (active === undefined) {
      return LiveRound.#dealerPlays(acted, dealer, cursor);
    }
    return new LiveRound(acted, [active, ...later], dealer, cursor);
  }

  static #dealerPlays(
    players: readonly Player[],
    dealerAtDeal: Dealer,
    cursorAtTurn: DeckCursor,
  ): SettledRound {
    const [dealerHand] = dealerAtDeal.playOut(cursorAtTurn);
    return new SettledRound({
      dealerHand,
      players: players.map((player) => withOutcome(player, decideOutcome(player.hand, dealerHand))),
    });
  }
}
```

## `round.ts` — after

```diff
  export class LiveRound {
    #dealer: Dealer;
-   #acted: readonly Player[];
+   #acted: readonly (Player | SettledPlayer)[];
    #remaining: NonEmptyArray<Player>;
    #cursor: DeckCursor;

    static #advance(
-     acted: readonly Player[],
+     acted: readonly (Player | SettledPlayer)[],
      remaining: readonly Player[],
      dealer: Dealer,
      cursor: DeckCursor,
    ): Round {
      const [active, ...later] = remaining;
      if (active === undefined) {
        return LiveRound.#dealerPlays(acted, dealer, cursor);
      }
+     if (active.hand.isBlackjack()) {
+       return LiveRound.#advance([...acted, withOutcome(active, "win")], later, dealer, cursor);
+     }
      return new LiveRound(acted, [active, ...later], dealer, cursor);
    }

    static #dealerPlays(
-     players: readonly Player[],
+     players: readonly (Player | SettledPlayer)[],
      dealerAtDeal: Dealer,
      cursorAtTurn: DeckCursor,
    ): SettledRound {
      const [dealerHand] = dealerAtDeal.playOut(cursorAtTurn);
      return new SettledRound({
        dealerHand,
-       players: players.map((player) => withOutcome(player, decideOutcome(player.hand, dealerHand))),
+       players: players.map((player) =>
+         isSettled(player) ? player : withOutcome(player, decideOutcome(player.hand, dealerHand)),
+       ),
      });
    }
  }
```

The other members need no edit: `#hit` and `#stand` both hand their result to `#advance`, and the
public `players` getter is `[...this.#acted, ...this.#remaining]`, which already types as
`readonly Player[]` because `SettledPlayer` **is** a `Player`.

## One function moves

```diff
- // render.ts, private
- function isSettled(player: Player | SettledPlayer): player is SettledPlayer

+ // round.ts, exported
+ export function isSettled(player: Player | SettledPlayer): player is SettledPlayer
```

```diff
  // render.ts
- import { type Player, type RoundResult, type SettledPlayer } from "./round.ts";
+ import { isSettled, type Player, type RoundResult, type SettledPlayer } from "./round.ts";
```

That edge already exists, and it stays type-only in every import except this one.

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
npm run typecheck
```

Cards are dealt round the table (F5), so with one seat the deal order is player, dealer, player,
dealer. This deck gives Ivar `SA,HK` = 21 and the dealer `D6,C9` = 15, who then draws `C5` to 20:

```bash
printf 'n\n' | node src/main.ts 'deck:[{"suit":"SPADES","value":"A"},
  {"suit":"DIAMONDS","value":"6"},{"suit":"HEARTS","value":"K"},
  {"suit":"CLUBS","value":"9"},{"suit":"CLUBS","value":"5"}]' Ivar
```

| Before F11 | After F11 |
|---|---|
| `hit or stand?` is printed; the run needs `printf 'stand\nn\n'` | no prompt at all |
| `Ivar \| 21 \| SA,HK \| win` | identical |
| `Ivar \| 110` | identical |
