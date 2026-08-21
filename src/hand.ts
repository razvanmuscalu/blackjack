// What a hand of cards is worth, and the two questions the rules ask about it.
//
// Pure arithmetic over an array — no I/O, no state. This is also the seam the real ace rule (F1) is
// implemented behind: `score` is the only function in the program that decides what a collection of
// cards totals, so soft aces landed here and changed nothing else.
//
// Every hand arrives as `readonly Card[]`. These three functions read a hand and never touch it,
// which used to be true because none of them happened to contain a `push`; it is now a signature.

import { cardValue, type Card } from "./card.ts";

/**
 * R5, F1: the hand's total, with soft aces.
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
 * Razvan comment: I originally had a reduce function in here but I replaced with a for loop as it's
 * closer to my latest commercial experience which is in Go. I have mostly done this for the purpose
 * of the interview as it's something I know - but otherwise, in the job, I would have no problem with
 * more declarative-style programming.
 */
export function score(hand: readonly Card[]): number {
  let total = 0;
  let aces = 0;
  for (const card of hand) {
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

/**
 * R7: blackjack is 21 from exactly the initial two cards, and only then.
 *
 * The card count is the whole point of the rule. Three cards totalling 21 is a perfectly good hand
 * and not a blackjack, so the length test is checked as well as the score rather than instead of it.
 */
export function isBlackjack(hand: readonly Card[]): boolean {
  return hand.length === 2 && score(hand) === 21;
}

/**
 * R11: a hand above 21 is bust.
 *
 * Strictly above — 21 itself is the best hand in the game, not the first losing one.
 */
export function isBust(hand: readonly Card[]): boolean {
  return score(hand) > 21;
}
