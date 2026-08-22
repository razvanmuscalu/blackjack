import { type Outcome, type RoundResult } from "./game.ts";
import { mapNonEmpty, type NonEmptyArray } from "./non-empty.ts";

export const STAKE = 10;
const STARTING_CHIPS = 100;

export type Seat = {
  readonly name: string;
  readonly chips: number;
};

export function openTable(playerNames: NonEmptyArray<string>): NonEmptyArray<Seat> {
  return mapNonEmpty(playerNames, (name) => ({ name, chips: STARTING_CHIPS }));
}

export function settleBets(seats: NonEmptyArray<Seat>, result: RoundResult): NonEmptyArray<Seat> {
  return mapNonEmpty(seats, (seat, index) => {
    const player = result.players.at(index);
    return {
      name: seat.name,
      chips: seat.chips + (player === undefined ? 0 : payout(player.outcome)),
    };
  });
}

function payout(outcome: Outcome): number {
  switch (outcome) {
    case "win":
      return STAKE;
    case "lose":
      return -STAKE;
    case "push":
      return 0;
    default:
      return assertNever(outcome);
  }
}

function assertNever(value: never): never {
  throw new Error(`unreachable: ${String(value)}`);
}

export function tableIsOpen(seats: NonEmptyArray<Seat>): boolean {
  return seats.every((seat) => seat.chips >= STAKE);
}
