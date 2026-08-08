// One round of blackjack, as a pure function of the deck.
//
// No I/O, no clock, no randomness — the deck arrives already shuffled (R1–R3), so the one source of
// non-determinism a card game normally has belongs to someone else. Every winner branch below is
// therefore reachable from a plain array, which is what makes the rules testable without mocks.
//
// The body follows the spec's own ordering — deal player, deal dealer, check blackjack, player
// draws, dealer draws — so it can be read side by side with SPEC.md.

import { type Card } from "./card.ts";
import { isBlackjack, isBust, score } from "./hand.ts";

/** A12: the dealer's name, in both the participant line and as a winner. Not configurable. */
const DEALER_NAME = "Dealer";

/** R10: the player draws until reaching this total. */
const PLAYER_STANDS_AT = 17;

/** One side of the round, as it ended. */
export type Participant = {
  name: string;
  hand: Card[];
  /**
   * The finished total. Derivable from `hand`, and carried anyway so `render.ts` formats without
   * doing arithmetic — two modules scoring the same hand independently is how a printed total and a
   * decided winner drift apart.
   */
  score: number;
};

/**
 * The finished round.
 *
 * `winner` is a name rather than a side, because R15 prints a name. A5: there is always exactly one
 * — the dealer's loop can only exit strictly ahead or bust, so a tie is not a state the rules can
 * produce, and there is nothing here to express one.
 */
export type RoundResult = {
  winner: string;
  dealer: Participant;
  player: Participant;
};

/**
 * A8: the deck ran out mid-round.
 *
 * Unlike `DeckParseError` this carries no `reason` — there is exactly one way to run out of cards,
 * so the class itself is the discriminator and a union of one member would be noise.
 *
 * Unreachable with the 52 cards the endpoint sends, which is the point: if it ever throws, the deck
 * source returned something unexpected, and that is precisely when silence would be harmful.
 */
export class DeckExhaustedError extends Error {
  /** How many cards the deck held. The round needed one more. */
  readonly deckSize: number;

  constructor(deckSize: number) {
    super(`deck exhausted: the round needed more than the ${deckSize} cards supplied`);
    this.name = "DeckExhaustedError";
    this.deckSize = deckSize;
  }
}

/**
 * Play one round and decide who won.
 *
 * A2: index 0 is the top of the deck and draws proceed forwards — the response is already shuffled,
 * so the list order is the deal order.
 */
export function playRound(deck: Card[], playerName: string): RoundResult {
  // The deck is read through an index rather than mutated or destructured: the caller's array is
  // left untouched (so a test can reuse a fixture), and A8 becomes one bounds check in one place.
  let drawn = 0;
  const draw = (): Card => {
    if (drawn >= deck.length) {
      throw new DeckExhaustedError(deck.length);
    }
    const card = deck[drawn];
    drawn += 1;
    return card;
  };

  // R6: two to the player, then two to the dealer. Not alternating — on a fixed deck that changes
  // which cards each side receives, and so the outcome. F5 in the backlog records the real rule.
  // Array literals evaluate left to right, so the four draws happen in written order.
  const playerHand: Card[] = [draw(), draw()];
  const dealerHand: Card[] = [draw(), draw()];

  // R7: blackjack is 21 from exactly these two cards, and only here. R9: without one, play goes on.
  const playerHasBlackjack = isBlackjack(playerHand);
  const dealerHasBlackjack = isBlackjack(dealerHand);
  if (playerHasBlackjack || dealerHasBlackjack) {
    // One expression for two rules: R8 gives the dealer the win when both have blackjack, and A4
    // gives it to whichever side holds one alone. Both reduce to "the dealer's blackjack wins".
    // Neither side draws again.
    return finish(dealerHasBlackjack ? DEALER_NAME : playerName, playerName, playerHand, dealerHand);
  }

  // R10: the player draws until 17 or higher.
  // A13: the condition is tested before drawing, so a player dealt A,A stands at 22 (bust under A1)
  // instead of drawing a card the rule never intended them to have.
  while (score(playerHand) < PLAYER_STANDS_AT) {
    playerHand.push(draw());
  }

  // R11: a bust player loses no matter what happens to the dealer. R12 and A7: the dealer therefore
  // does not play at all, and their line shows the two cards from the initial deal.
  if (isBust(playerHand)) {
    return finish(DEALER_NAME, playerName, playerHand, dealerHand);
  }

  // R13: the dealer draws until strictly ahead of the player.
  // Bust needs no separate test: the player-bust return above guarantees playerScore <= 21, so any
  // dealer total over 21 is already strictly higher and exits the loop here.
  // A13: the condition is tested before drawing, so a dealer dealt A,A stands at 22 and loses
  // without drawing.
  while (score(dealerHand) <= score(playerHand)) {
    dealerHand.push(draw());
  }

  // The loop exited one of two ways, and R13 names both: the dealer is strictly ahead, or bust.
  return finish(isBust(dealerHand) ? playerName : DEALER_NAME, playerName, playerHand, dealerHand);
}

/**
 * Assemble the result.
 *
 * The only place scores are computed for the output, so the four ways out of `playRound` cannot
 * disagree about what a hand was worth.
 */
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
