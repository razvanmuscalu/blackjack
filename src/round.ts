import { type Card } from "./card.ts";
import { Dealer, type DealerUpcard } from "./dealer.ts";
import { DeckCursor } from "./deck.ts";
import { Hand } from "./hand.ts";
import { type NonEmptyArray } from "./non-empty.ts";
import { decideOutcome, type Outcome } from "./outcome.ts";

const CARDS_PER_HAND = 2;

export type PlayerId = symbol;

export type Identity = {
  readonly id: PlayerId;
  readonly name: string;
};

export type Player = Identity & { readonly hand: Hand };

export type SettledPlayer = Player & { readonly outcome: Outcome };

export type RoundResult = {
  readonly dealerHand: Hand;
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
  #acted: readonly Player[];
  #remaining: NonEmptyArray<Player>;
  #cursor: DeckCursor;

  private constructor(
    acted: readonly Player[],
    remaining: NonEmptyArray<Player>,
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

  get active(): Player {
    return this.#remaining[0];
  }

  get players(): readonly Player[] {
    return [...this.#acted, ...this.#remaining];
  }

  static deal(deck: readonly Card[], identities: readonly Identity[]): Round {
    let players: readonly Player[] = identities.map((who) => withHand(who, new Hand()));
    let dealer = Dealer.seated();
    let cursor = new DeckCursor(deck);

    for (let pass = 0; pass < CARDS_PER_HAND; pass += 1) {
      [players, cursor] = dealToEach(players, cursor);
      [dealer, cursor] = dealer.draw(cursor);
    }

    if (dealer.isBlackjack()) {
      const [dealerHand] = dealer.playOut(cursor);
      return new SettledRound({ dealerHand, players: allLose(players) });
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
    acted: readonly Player[],
    remaining: readonly Player[],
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
    players: readonly Player[],
    dealerAtDeal: Dealer,
    cursorAtTurn: DeckCursor,
  ): SettledRound {
    const [dealerHand] = dealerAtDeal.playOut(cursorAtTurn);

    return new SettledRound({
      dealerHand,
      players: players.map((player) => withOutcome(player, decideOutcome(player.hand, dealerHand))),
    });
  }
}

function dealTo(player: Player, cursor: DeckCursor): [Player, DeckCursor] {
  const [card, next] = cursor.draw();
  return [withHand(player, player.hand.add(card)), next];
}

function dealToEach(
  players: readonly Player[],
  cursor: DeckCursor,
): [readonly Player[], DeckCursor] {
  const dealt: Player[] = [];
  let next = cursor;

  for (const player of players) {
    const [afterDraw, moved] = dealTo(player, next);
    dealt.push(afterDraw);
    next = moved;
  }

  return [dealt, next];
}

function allLose(players: readonly Player[]): readonly SettledPlayer[] {
  return players.map((player) => withOutcome(player, "lose"));
}

function withHand(who: Identity, hand: Hand): Player {
  return { id: who.id, name: who.name, hand };
}

function withOutcome(player: Player, outcome: Outcome): SettledPlayer {
  return { ...player, outcome };
}
