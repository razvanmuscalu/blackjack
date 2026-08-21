// A hand of cards, and what it is worth.
//
// Pure — no I/O, no clock, and no state that changes: a `Hand` is a value, and adding a card
// produces a different one. This is also the seam the real ace rule (F1) is implemented behind:
// `score` below is the only function in the program that decides what a collection of cards totals,
// so soft aces landed here and changed nothing else.
//
// X4 turned three free functions into a class, and the reason is one sentence that used to be the
// docstring of a field in `game.ts`. See `Hand`.

import { cardValue, type Card } from "./card.ts";

/**
 * The cards one participant holds, and the total they come to.
 *
 * The class exists to retire a rule that used to be prose. `Participant` in `game.ts` carried a
 * `score` field beside the hand it derived from, under the note that it was *"derivable from `hand`,
 * and carried anyway so `render.ts` formats without doing arithmetic — two modules scoring the same
 * hand independently is how a printed total and a decided winner drift apart"*. True, and a rule
 * every construction site had to remember: build a participant, remember to score the hand you built
 * it from, and remember not to score it again anywhere else. Nothing checked either half.
 *
 * Here there is no second place to put a total, because there is no total to put anywhere: the score
 * is computed in the constructor from the cards being stored, and both are `readonly`. A hand whose
 * printed total disagrees with its printed cards is not a bug this program can have — it is a state
 * that cannot be constructed. That is the test this branch applies to every construct, and it is the
 * only reason this is a class rather than a fourth free function.
 *
 * The same arc as `DeckCursor` in `game.ts`, deliberately: a private `#` field, and an operation that
 * returns a new instance rather than editing this one. Two things follow, worth naming separately.
 *
 * `#cards` rather than `private cards`: `private` is erased before the code runs, so it is a promise
 * to the compiler; `#` is a real JavaScript field nothing outside the class can name. It also makes
 * the type **nominal** — the one escape from TypeScript's structural typing — so `{ cards: [], score:
 * 0 }` is not a `Hand` however exactly it matches the shape, and a hand cannot be forged with a score
 * that was never computed from the cards next to it. Structural typing would have left the whole
 * guarantee above one object literal away from being bypassed.
 *
 * And `new Hand(cards)` stores the array it is given rather than copying it, the same trade
 * `DeckCursor` makes with the deck: `Card` is deeply `readonly` (see `card.ts`), so a copy would
 * guard against a mutation the compiler already refuses.
 */
export class Hand {
  #cards: readonly Card[];

  /**
   * R5, F1: the total, computed once and then fixed.
   *
   * A `readonly` field rather than a getter, and the difference is the point of the class. A getter
   * would recompute on every read — which is correct, and re-opens the door this type exists to
   * close, because "computed once" is exactly the property `render.ts` and `game.ts` are relying on
   * when they read a total instead of deriving one.
   */
  readonly score: number;

  /**
   * A hand of the cards given, empty by default.
   *
   * The default is what the deal starts from: `startRound` builds an empty hand per seat and adds to
   * it. A `static empty()` would say the same thing with a second name to learn.
   *
   * Two assignments rather than a parameter property (`constructor(private cards: Card[])`) because
   * `erasableSyntaxOnly` is on in `tsconfig.json` — the same constraint `DeckCursor` explains.
   */
  constructor(cards: readonly Card[] = []) {
    this.#cards = cards;
    this.score = score(cards);
  }

  /**
   * The cards, for whoever is printing them.
   *
   * This partly gives up on encapsulation, and it is worth saying so rather than hoping nobody
   * notices: a class that hands out its private field has to justify why the field was private.
   *
   * The justification is that this class was never trying to hide the cards — it is trying to stop
   * the cards and the score disagreeing, which is a different thing. What the getter hands back is a
   * `readonly Card[]` of a deeply `readonly Card`, so a caller can read the hand and can do nothing
   * else with it: no `push`, no element assignment, no writing to a card. There is no way through
   * this getter to change what the score was computed from. Meanwhile the cards *are* public
   * information at a blackjack table — `render.ts` prints every one of them — so hiding them would be
   * modelling a secret the game does not have.
   */
  get cards(): readonly Card[] {
    return this.#cards;
  }

  /**
   * The hand that taking one more card produces. This one is unchanged.
   *
   * The same shape as `DeckCursor.draw`, for the same reason: the copy is fused into the operation,
   * so it cannot be forgotten. `dealerPlays` in `game.ts` used to open with five lines explaining why
   * it had to copy the hand it was handed before pushing onto it — a discipline enforced by whoever
   * remembered. There is nothing left to remember; `add` has no version that edits in place.
   *
   * The cost, stated: this recomputes the whole score rather than adjusting the old one, so dealing
   * two cards scores a hand three times instead of once. Nothing, on a hand of at most eleven cards.
   * The alternative — carrying a running total and an ace count so `add` is O(1) — would put F1's
   * demotion rule in two places, one of which would be an incremental version of the other. That is
   * the bug this class exists to prevent, arriving by the back door.
   */
  add(card: Card): Hand {
    return new Hand([...this.#cards, card]);
  }

  /** R11: above 21. Strictly — 21 is the best hand in the game, not the first losing one. */
  isBust(): boolean {
    return this.score > 21;
  }

  /**
   * R7: 21 from exactly the initial two cards, and only then.
   *
   * The card count is the whole point of the rule. Three cards totalling 21 is a perfectly good hand
   * and not a blackjack, so the length is checked as well as the score rather than instead of it.
   */
  isBlackjack(): boolean {
    return this.#cards.length === 2 && this.score === 21;
  }
}

/**
 * R5, F1: what a set of cards totals, with soft aces.
 *
 * A sum, then a second pass. Each Ace enters at 11 (R5) and drops to 1 while the hand would otherwise
 * bust — the real rule, implemented here rather than deferred as A1 originally had it. A departure
 * from the brief, and the only one: R5 never mentions 1, so a reference implementation reading A1
 * literally would score an ace-heavy hand differently.
 *
 * The demotion is a subtraction rather than a re-sum because 11 to 1 is worth exactly 10, every time.
 * One ace at a time, and only while the hand is still bust, so `A,A,9` is 21 and not 11 — demoting
 * more aces than the hand needs would throw away a total that was already good.
 *
 * Not exported, and not a method. It is the constructor's implementation: the one place the rule is
 * written, called from the one place a total is computed. Exporting it would hand back the ability to
 * score a hand somewhere other than in the hand, which is the whole of what `Hand` took away.
 *
 * Razvan comment: I originally had a reduce function in here but I replaced with a for loop as it's
 * closer to my latest commercial experience which is in Go. I have mostly done this for the purpose
 * of the interview as it's something I know - but otherwise, in the job, I would have no problem with
 * more declarative-style programming.
 */
function score(cards: readonly Card[]): number {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    total += cardValue(card);
    if (card.value === "A") {
      aces += 1;
    }
  }
  // F1: each demotion is worth exactly 10 (11 -> 1), so demote one ace at a time until the hand
  // survives or there are no aces left holding an 11.
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return total;
}
