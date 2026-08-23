import { cardValue, type Card } from "./card.ts";

export function score(hand: Card[]): number {
  let total = 0;
  for (const card of hand) {
    total += cardValue(card);
  }
  return total;
}

export function isBlackjack(hand: Card[]): boolean {
  return hand.length === 2 && score(hand) === 21;
}

export function isBust(hand: Card[]): boolean {
  return score(hand) > 21;
}
