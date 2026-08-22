import { mapNonEmpty, type NonEmptyArray } from "./non-empty.ts";
import { type Outcome } from "./outcome.ts";
import { type RoundResult } from "./round.ts";

export type House = {
  readonly stake: number;
  readonly startingChips: number;
};

export type Seat = {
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
      mapNonEmpty(playerNames, (name) => ({ name, chips: house.startingChips })),
      house,
    );
  }

  settle(result: RoundResult): Table {
    return new Table(
      mapNonEmpty(this.seats, (seat, index) => {
        const player = result.players.at(index);
        return {
          name: seat.name,
          chips:
            seat.chips + (player === undefined ? 0 : payout(player.outcome, this.#house.stake)),
        };
      }),
      this.#house,
    );
  }

  get names(): NonEmptyArray<string> {
    return mapNonEmpty(this.seats, (seat) => seat.name);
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
