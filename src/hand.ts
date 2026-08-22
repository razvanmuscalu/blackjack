import { cardValue, type Card } from "./card.ts";

export class Hand {
  #cards: readonly Card[];
  readonly score: number;

  constructor(cards: readonly Card[] = []) {
    this.#cards = cards;
    this.score = score(cards);
  }

  get cards(): readonly Card[] {
    return this.#cards;
  }

  add(card: Card): Hand {
    return new Hand([...this.#cards, card]);
  }

  isBust(): boolean {
    return this.score > 21;
  }

  isBlackjack(): boolean {
    return this.#cards.length === 2 && this.score === 21;
  }
}

function score(cards: readonly Card[]): number {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    total += cardValue(card);
    if (card.value === "A") {
      aces += 1;
    }
  }

  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return total;
}
