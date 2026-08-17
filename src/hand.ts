// What a hand of cards is worth, and the two questions the rules ask about it.
//
// Pure arithmetic over an array — no I/O, no state. This is also the seam the real ace rule (F1)
// would be implemented behind: `score` is the only function in the program that decides what a
// collection of cards totals.

import { cardValue, type Card } from "./card.ts";

/**
 * R5, A1: the hand's total.
 *
 * A plain sum, because A1 fixes every card at a single value — an Ace is 11 whether or not that
 * busts the hand, so there is no second pass to reconsider. The real rule, where an Ace drops to 1
 * to save a hand, is F1 in the backlog and lands here and nowhere else.
 *
 * Razvan comment: I originally had a reduce function in here but I replaced with a for loop as it's
 * closer to my latest commercial experience which is in Go. I have mostly done this for the purpose
 * of the interview as it's something I know - but otherwise, in the job, I would have no problem with
 * more declarative-style programming.
 */
export function score(hand: Card[]): number {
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
export function isBlackjack(hand: Card[]): boolean {
  return hand.length === 2 && score(hand) === 21;
}

/**
 * R11: a hand above 21 is bust.
 *
 * Strictly above — 21 itself is the best hand in the game, not the first losing one.
 */
export function isBust(hand: Card[]): boolean {
  return score(hand) > 21;
}
