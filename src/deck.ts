import { type Card } from "./card.ts";

export class DeckCursor {
  #deck: readonly Card[];
  #drawn: number;

  constructor(deck: readonly Card[], drawn = 0) {
    this.#deck = deck;
    this.#drawn = drawn;
  }

  draw(): [Card, DeckCursor] {
    const card = this.#deck.at(this.#drawn);
    if (card === undefined) {
      throw new DeckExhaustedError(this.#deck.length);
    }
    return [card, new DeckCursor(this.#deck, this.#drawn + 1)];
  }
}

export class DeckExhaustedError extends Error {
  readonly deckSize: number;

  constructor(deckSize: number) {
    super(`deck exhausted: the round needed more than the ${deckSize} cards supplied`);
    this.name = "DeckExhaustedError";
    this.deckSize = deckSize;
  }
}
