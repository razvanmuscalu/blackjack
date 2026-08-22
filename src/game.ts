import { type Card } from "./card.ts";
import { Hand } from "./hand.ts";
import { type NonEmptyArray } from "./non-empty.ts";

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

export type Round = LiveRound | SettledRound;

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

export class SettledRound {
  readonly result: RoundResult;

  constructor(result: RoundResult) {
    this.result = result;
  }
}

export type DealerUpcard = {
  readonly name: string;
  readonly shown: readonly Card[];
  readonly hidden: number;
};

export class LiveRound {
  #dealer: Participant;
  #acted: readonly Participant[];
  #remaining: NonEmptyArray<Participant>;
  #cursor: DeckCursor;

  private constructor(
    acted: readonly Participant[],
    remaining: NonEmptyArray<Participant>,
    dealer: Participant,
    cursor: DeckCursor,
  ) {
    this.#dealer = dealer;
    this.#acted = acted;
    this.#remaining = remaining;
    this.#cursor = cursor;
  }

  get dealerUpcard(): DealerUpcard {
    const { name, hand } = this.#dealer;
    return { name, shown: hand.cards.slice(0, 1), hidden: hand.cards.slice(1).length };
  }

  get active(): Participant {
    return this.#remaining[0];
  }

  get players(): readonly Participant[] {
    return [...this.#acted, ...this.#remaining];
  }

  static deal(deck: readonly Card[], playerNames: readonly string[]): Round {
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
      return new SettledRound({ dealer, players: allLose(players) });
    }

    return LiveRound.#advance([], players, dealer, cursor);
  }

  apply(action: PlayerAction): Round {
    switch (action) {
      case "hit":
        return this.#hit();
      case "stand":
        return this.#stand();
    }
  }

  #hit(): Round {
    const [card, cursor] = this.#cursor.draw();
    const [active, ...later] = this.#remaining;
    const played = participant(active.name, active.hand.add(card));
    if (played.hand.isBust()) {
      return LiveRound.#advance([...this.#acted, played], later, this.#dealer, cursor);
    }
    return new LiveRound(this.#acted, [played, ...later], this.#dealer, cursor);
  }

  #stand(): Round {
    const [active, ...later] = this.#remaining;
    return LiveRound.#advance([...this.#acted, active], later, this.#dealer, this.#cursor);
  }

  static #advance(
    acted: readonly Participant[],
    remaining: readonly Participant[],
    dealer: Participant,
    cursor: DeckCursor,
  ): Round {
    const [active, ...later] = remaining;
    if (active === undefined) {
      return LiveRound.#dealerPlays(acted, dealer, cursor);
    }
    return new LiveRound(acted, [active, ...later], dealer, cursor);
  }

  static #dealerPlays(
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
    return new SettledRound({
      dealer,
      players: players.map((player) => withOutcome(player, decideOutcome(player, dealer))),
    });
  }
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

function participant(name: string, hand: Hand): Participant {
  return { name, hand };
}

function withOutcome(player: Participant, outcome: Outcome): SettledPlayer {
  return { ...player, outcome };
}
