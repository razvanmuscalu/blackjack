import { type Card } from "./card.ts";
import { Hand } from "./hand.ts";

const DEALER_NAME = "Dealer";
const DEALER_STANDS_AT = 17;
const CARDS_PER_HAND = 2;

export type Participant = {
  readonly name: string;
  readonly hand: Hand;
};

export type Outcome = "win" | "lose" | "push";

export type SettledPlayer = Participant & { readonly outcome: Outcome };

export type RoundResult = {
  readonly dealer: Participant;
  readonly players: readonly SettledPlayer[];
};

export type PlayerAction = "hit" | "stand";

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

export type PlayerTurn = {
  readonly status: "player-turn";
  readonly players: readonly Participant[];
  readonly active: number;
  readonly dealer: Participant;
  readonly cursor: DeckCursor;
};

export type SettledRound = {
  readonly status: "settled";
  readonly result: RoundResult;
};

export type Round = PlayerTurn | SettledRound;

export class DeckExhaustedError extends Error {
  readonly deckSize: number;

  constructor(deckSize: number) {
    super(`deck exhausted: the round needed more than the ${deckSize} cards supplied`);
    this.name = "DeckExhaustedError";
    this.deckSize = deckSize;
  }
}

export function startRound(deck: readonly Card[], playerNames: readonly string[]): Round {
  let cursor = new DeckCursor(deck);

  const playerHands: readonly { readonly name: string; hand: Hand }[] =
    playerNames.map((name) => ({ name, hand: new Hand() }));
  let dealerHand = new Hand();
  for (let round = 0; round < CARDS_PER_HAND; round += 1) {
    for (const player of playerHands) {
      const [card, afterPlayer] = cursor.draw();
      player.hand = player.hand.add(card);
      cursor = afterPlayer;
    }
    const [dealerCard, afterDealer] = cursor.draw();
    dealerHand = dealerHand.add(dealerCard);
    cursor = afterDealer;
  }

  const players = playerHands.map(({ name, hand }) => participant(name, hand));
  const dealer = participant(DEALER_NAME, dealerHand);

  if (dealerHand.isBlackjack()) {
    return settle(dealer, allLose(players));
  }

  return advance(players, 0, dealer, cursor);
}

export function applyPlayerAction(playerTurn: PlayerTurn, action: PlayerAction): Round {
  switch (action) {
    case "hit":
      return hit(playerTurn);
    case "stand":
      return stand(playerTurn);
  }
}

function hit(playerTurn: PlayerTurn): Round {
  const [card, cursor] = playerTurn.cursor.draw();
  const active = activePlayer(playerTurn);
  const hand = active.hand.add(card);
  const players = playerTurn.players.with(playerTurn.active, participant(active.name, hand));
  const next = hand.isBust() ? playerTurn.active + 1 : playerTurn.active;
  return advance(players, next, playerTurn.dealer, cursor);
}

function stand(playerTurn: PlayerTurn): Round {
  return advance(
    playerTurn.players,
    playerTurn.active + 1,
    playerTurn.dealer,
    playerTurn.cursor,
  );
}

function advance(
  players: readonly Participant[],
  next: number,
  dealer: Participant,
  cursor: DeckCursor,
): Round {
  if (players.at(next) === undefined) {
    return dealerPlays(players, dealer, cursor);
  }
  return turn(players, next, dealer, cursor);
}

export function activePlayer(playerTurn: PlayerTurn): Participant {
  const player = playerTurn.players.at(playerTurn.active);
  if (player === undefined) {
    throw new Error(`no player at seat ${playerTurn.active}`);
  }
  return player;
}

function dealerPlays(
  players: readonly Participant[],
  dealerAtDeal: Participant,
  cursorAtTurn: DeckCursor,
): SettledRound {
  let cursor = cursorAtTurn;
  let dealerHand = dealerAtDeal.hand;

  while (dealerHand.score < DEALER_STANDS_AT) {
    const [card, next] = cursor.draw();
    dealerHand = dealerHand.add(card);
    cursor = next;
  }

  const dealer = participant(DEALER_NAME, dealerHand);
  return settle(
    dealer,
    players.map((player) => withOutcome(player, decideOutcome(player, dealer))),
  );
}

function decideOutcome(player: Participant, dealer: Participant): Outcome {
  if (player.hand.isBust()) {
    return "lose";
  }
  if (player.hand.isBlackjack()) {
    return "win";
  }
  if (dealer.hand.isBust()) {
    return "win";
  }

  if (player.hand.score > dealer.hand.score) {
    return "win";
  }
  if (player.hand.score < dealer.hand.score) {
    return "lose";
  }
  return "push";
}

function allLose(players: readonly Participant[]): readonly SettledPlayer[] {
  return players.map((player) => withOutcome(player, "lose"));
}

function turn(
  players: readonly Participant[],
  active: number,
  dealer: Participant,
  cursor: DeckCursor,
): PlayerTurn {
  return { status: "player-turn", players, active, dealer, cursor };
}

function settle(dealer: Participant, players: readonly SettledPlayer[]): SettledRound {
  return { status: "settled", result: { dealer, players } };
}

function participant(name: string, hand: Hand): Participant {
  return { name, hand };
}

function withOutcome(player: Participant, outcome: Outcome): SettledPlayer {
  return { ...player, outcome };
}
