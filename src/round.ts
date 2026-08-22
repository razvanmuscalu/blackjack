import { type Card } from "./card.ts";
import { DEALER_NAME, Dealer, type DealerUpcard } from "./dealer.ts";
import { DeckCursor } from "./deck.ts";
import { Hand } from "./hand.ts";
import { type NonEmptyArray } from "./non-empty.ts";
import { decideOutcome, type Outcome } from "./outcome.ts";

const CARDS_PER_HAND = 2;

export type Participant = {
  readonly name: string;
  readonly hand: Hand;
};

export type SettledPlayer = Participant & { readonly outcome: Outcome };

export type RoundResult = {
  readonly dealer: Participant;
  readonly players: readonly SettledPlayer[];
};

export type PlayerAction = "hit" | "stand";

export type Round = LiveRound | SettledRound;

export class SettledRound {
  readonly result: RoundResult;

  constructor(result: RoundResult) {
    this.result = result;
  }
}

export class LiveRound {
  #dealer: Dealer;
  #acted: readonly Participant[];
  #remaining: NonEmptyArray<Participant>;
  #cursor: DeckCursor;

  private constructor(
    acted: readonly Participant[],
    remaining: NonEmptyArray<Participant>,
    dealer: Dealer,
    cursor: DeckCursor,
  ) {
    this.#dealer = dealer;
    this.#acted = acted;
    this.#remaining = remaining;
    this.#cursor = cursor;
  }

  get dealerUpcard(): DealerUpcard {
    return this.#dealer.upcard;
  }

  get active(): Participant {
    return this.#remaining[0];
  }

  get players(): readonly Participant[] {
    return [...this.#acted, ...this.#remaining];
  }

  static deal(deck: readonly Card[], playerNames: readonly string[]): Round {
    let players: readonly Participant[] = playerNames.map((name) => participant(name, new Hand()));
    let dealer = Dealer.seated();
    let cursor = new DeckCursor(deck);

    for (let pass = 0; pass < CARDS_PER_HAND; pass += 1) {
      [players, cursor] = dealToEach(players, cursor);
      [dealer, cursor] = dealer.draw(cursor);
    }

    if (dealer.isBlackjack()) {
      const [hand] = dealer.playOut(cursor);
      return new SettledRound({
        dealer: participant(DEALER_NAME, hand),
        players: allLose(players),
      });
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
    const [active, ...later] = this.#remaining;
    const [played, cursor] = dealTo(active, this.#cursor);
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
    dealer: Dealer,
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
    dealerAtDeal: Dealer,
    cursorAtTurn: DeckCursor,
  ): SettledRound {
    const [dealerHand] = dealerAtDeal.playOut(cursorAtTurn);

    return new SettledRound({
      dealer: participant(DEALER_NAME, dealerHand),
      players: players.map((player) => withOutcome(player, decideOutcome(player.hand, dealerHand))),
    });
  }
}

function dealTo(player: Participant, cursor: DeckCursor): [Participant, DeckCursor] {
  const [card, next] = cursor.draw();
  return [participant(player.name, player.hand.add(card)), next];
}

function dealToEach(
  players: readonly Participant[],
  cursor: DeckCursor,
): [readonly Participant[], DeckCursor] {
  const dealt: Participant[] = [];
  let next = cursor;

  for (const player of players) {
    const [afterDraw, moved] = dealTo(player, next);
    dealt.push(afterDraw);
    next = moved;
  }

  return [dealt, next];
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
