import { mapNonEmpty, type NonEmptyArray } from "./non-empty.ts";
import { type Outcome } from "./outcome.ts";
import { type PlayerId, type RoundResult } from "./round.ts";

export type House = {
  readonly stake: number;
  readonly startingChips: number;
};

export type Seat = {
  readonly id: PlayerId;
  readonly name: string;
  readonly chips: number;
};

export class Table {
  readonly seats: NonEmptyArray<Seat>;
  #house: House;

  private constructor(seats: NonEmptyArray<Seat>, house: House) {
    this.seats = seats;
    this.#house = house;
  }

  static open(playerNames: NonEmptyArray<string>, house: House): Table {
    return new Table(
      mapNonEmpty(playerNames, (name) => ({
        id: Symbol(name),
        name,
        chips: house.startingChips,
      })),
      house,
    );
  }

  settle(result: RoundResult): Table {
    const outcomes = new Map(result.players.map((player) => [player.id, player.outcome]));

    const paid = mapNonEmpty(this.seats, (seat) => {
      const outcome = outcomes.get(seat.id);
      if (outcome === undefined) {
        throw new Error(`the round settled no outcome for "${seat.name}"`);
      }

      return {
        id: seat.id,
        name: seat.name,
        chips: seat.chips + payout(outcome, this.#house.stake),
      };
    });

    if (result.players.length !== paid.length) {
      throw new Error(
        `the round settled ${result.players.length} players for ${paid.length} seats`,
      );
    }

    return new Table(paid, this.#house);
  }

  get isOpen(): boolean {
    return this.seats.every((seat) => seat.chips >= this.#house.stake);
  }
}

function payout(outcome: Outcome, stake: number): number {
  switch (outcome) {
    case "win":
      return stake;
    case "lose":
      return -stake;
    case "push":
      return 0;
    default:
      return assertNever(outcome);
  }
}

function assertNever(value: never): never {
  throw new Error(`unreachable: ${String(value)}`);
}
