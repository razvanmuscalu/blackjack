import { type Card } from "./card.ts";
import { isBlackjack, isBust, score } from "./hand.ts";

const DEALER_NAME = "Dealer";

const PLAYER_STANDS_AT = 17;

export type Participant = {
  name: string;
  hand: Card[];
  score: number;
};

export type RoundResult = {
  winner: string;
  dealer: Participant;
  player: Participant;
};

export class DeckExhaustedError extends Error {
  readonly deckSize: number;

  constructor(deckSize: number) {
    super(`deck exhausted: the round needed more than the ${deckSize} cards supplied`);
    this.name = "DeckExhaustedError";
    this.deckSize = deckSize;
  }
}

export function playRound(deck: Card[], playerName: string): RoundResult {
  let drawn = 0;
  const draw = (): Card => {
    if (drawn >= deck.length) {
      throw new DeckExhaustedError(deck.length);
    }
    const card = deck[drawn];
    drawn += 1;
    return card;
  };

  const playerHand: Card[] = [draw(), draw()];
  const dealerHand: Card[] = [draw(), draw()];

  const playerHasBlackjack = isBlackjack(playerHand);
  const dealerHasBlackjack = isBlackjack(dealerHand);
  if (playerHasBlackjack || dealerHasBlackjack) {
    return finish(dealerHasBlackjack ? DEALER_NAME : playerName, playerName, playerHand, dealerHand);
  }

  while (score(playerHand) < PLAYER_STANDS_AT) {
    playerHand.push(draw());
  }

  if (isBust(playerHand)) {
    return finish(DEALER_NAME, playerName, playerHand, dealerHand);
  }

  while (score(dealerHand) <= score(playerHand)) {
    dealerHand.push(draw());
  }

  return finish(isBust(dealerHand) ? playerName : DEALER_NAME, playerName, playerHand, dealerHand);
}

function finish(
  winner: string,
  playerName: string,
  playerHand: Card[],
  dealerHand: Card[],
): RoundResult {
  return {
    winner,
    dealer: { name: DEALER_NAME, hand: dealerHand, score: score(dealerHand) },
    player: { name: playerName, hand: playerHand, score: score(playerHand) },
  };
}
