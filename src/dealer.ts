import { type Card } from "./card.ts";
import { type DeckCursor } from "./deck.ts";
import { Hand } from "./hand.ts";

export const DEALER_NAME = "Dealer";
const DEALER_STANDS_AT = 17;

export type DealerUpcard = {
  readonly name: string;
  readonly shown: readonly Card[];
  readonly hidden: number;
};

export class Dealer {
  #hand: Hand;

  private constructor(hand: Hand) {
    this.#hand = hand;
  }

  static seated(): Dealer {
    return new Dealer(new Hand());
  }

  draw(cursor: DeckCursor): [Dealer, DeckCursor] {
    const [card, next] = cursor.draw();
    return [new Dealer(this.#hand.add(card)), next];
  }

  get upcard(): DealerUpcard {
    return {
      name: DEALER_NAME,
      shown: this.#hand.cards.slice(0, 1),
      hidden: this.#hand.cards.slice(1).length,
    };
  }

  isBlackjack(): boolean {
    return this.#hand.isBlackjack();
  }

  playOut(cursor: DeckCursor): [Hand, DeckCursor] {
    let hand = this.#hand;
    let next = cursor;

    while (hand.score < DEALER_STANDS_AT) {
      const [card, after] = next.draw();
      hand = hand.add(card);
      next = after;
    }

    return [hand, next];
  }
}
