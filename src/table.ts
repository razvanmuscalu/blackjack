// Chips, and what a round does to them.
//
// F6: the brief plays *"one round of the game"*, so everything above `startRound` is new here — a
// bankroll that survives a round, a stake that is at risk in one, and a reason to play another.
//
// A layer above the rules rather than inside them, which is what the backlog predicted and what
// `game.ts` being a pure function of a deck bought: no rule of blackjack reads a chip count, so
// `game.ts` does not learn about money. F7's double-down would be the first rule that does.
//
// The seat refers to the round's participant by **name**, and that is the design decision worth
// saying out loud: a `Participant` is a hand *in* a round — rebuilt on every hit, dead when the
// round settles — while a `Seat` is a person *across* rounds. Two models with different lifetimes,
// cross-referenced by identity rather than one embedding the other. Embedding it was considered:
// `openTable` would have to invent a participant holding an empty hand and a score of 0 before a
// card is dealt, and between rounds the field would hold the *previous* round's hand. This shape
// cannot lie at any point in time.
//
// Pure, like `game.ts`. The rounds happen elsewhere; this only says what they were worth.

import { type Outcome, type RoundResult } from "./game.ts";

/**
 * F6: what every seat risks, every round.
 *
 * A constant rather than a wager the player types. Betting here means "chips at risk", not "chips
 * chosen" — a per-round prompt would need a second parser in `cli.ts`, a validation branch for a bet
 * larger than the bankroll, and a re-prompt loop, none of which changes the payout rule this module
 * exists for.
 */
export const STAKE = 10;

/** F6: what a seat opens with. Ten rounds of losing, which is enough to see a bankroll move. */
const STARTING_CHIPS = 100;

/**
 * F6: a player across rounds — an identity and the chips in front of them.
 *
 * Not a `Participant`: no hand, no score, nothing that belongs to one round. The name is doing an
 * ID's job, and is the only thing `startRound` is given back.
 */
export type Seat = {
  readonly name: string;
  readonly chips: number;
};

/** F6: the table as it opens, in the seat order the command line gave. */
export function openTable(playerNames: readonly string[]): readonly Seat[] {
  return playerNames.map((name) => ({ name, chips: STARTING_CHIPS }));
}

/**
 * F6: the chips after a round.
 *
 * Pairs seats to players **by index**, even though the name is the identity. That holds because
 * `startRound` was handed `seats.map(seat => seat.name)` and `game.ts` neither reorders nor drops a
 * seat — a caller-side invariant, and written down here because it is not one the compiler keeps.
 * Keying by name is the change to make the first time seats can be filtered or reordered, which is
 * exactly what dropping broke seats or F9's deck management would introduce.
 *
 * A new array rather than an update in place, which `readonly Seat[]` now enforces rather than asks
 * for: `seat.chips += payout(...)` does not compile.
 */
export function settleBets(seats: readonly Seat[], result: RoundResult): readonly Seat[] {
  return seats.map((seat, index) => ({
    name: seat.name,
    chips: seat.chips + payout(result.players[index].outcome),
  }));
}

/**
 * F6: what one outcome is worth.
 *
 * Even money on a win, and a push returns the stake untouched — so `push` is genuinely zero here
 * rather than zero by coincidence. A natural pays the same 1:1 as any other win: `Outcome` records
 * *that* a player won, not *how*, and 3:2 would need the round to say which wins were blackjacks.
 *
 * The `undefined` case is the bill for `Participant.outcome` being optional (`game.ts`), presented
 * in a new module. A settled round has an outcome for every seat — `dealerPlays` and the dealer's
 * blackjack are the only two ways to build one, and both fill the field — but the type does not say
 * so, so this branch exists and can never be taken. Zero rather than a throw: a missing outcome is a
 * bug in the rules, and taking chips off a player is a worse way to report one than leaving them be.
 */
function payout(outcome: Outcome | undefined): number {
  switch (outcome) {
    case "win":
      return STAKE;
    case "lose":
      return -STAKE;
    case "push":
      return 0;
    case undefined:
      return 0;
  }
}

/**
 * F6: whether another round can be dealt.
 *
 * **Every** seat has to cover the stake, so one broke player closes the table for everybody. That is
 * the simplification, stated: a real casino would drop that seat and deal to the rest, which means
 * `startRound` receiving a filtered list of names while `settleBets` still has to find the full
 * seats behind them — the point at which the index pairing above stops being free. With a table of
 * one, the default, the two rules are identical.
 */
export function tableIsOpen(seats: readonly Seat[]): boolean {
  return seats.every((seat) => seat.chips >= STAKE);
}
