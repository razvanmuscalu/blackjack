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
import { mapNonEmpty, type NonEmptyArray } from "./non-empty.ts";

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

/**
 * F6: the table as it opens, in the seat order the command line gave.
 *
 * `NonEmptyArray` in and out, and `tableIsOpen` below is the reason. `mapNonEmpty` rather than the
 * ordinary `map`, which returns a plain array and would drop the guarantee one call short of the
 * function that needs it.
 */
export function openTable(playerNames: NonEmptyArray<string>): NonEmptyArray<Seat> {
  return mapNonEmpty(playerNames, (name) => ({ name, chips: STARTING_CHIPS }));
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
 * `noUncheckedIndexedAccess` makes that last sentence visible instead of merely written down:
 * `result.players.at(index)` is a `SettledPlayer | undefined`, so the pairing that "holds" has to say
 * what it does when it does not. Zero, for the reason `payout` used to give: a seat with no player
 * opposite it is a rules bug, and taking chips off somebody is a worse way to report one than leaving
 * them be.
 *
 * X3 is where that stopped being one absence and became visibly two. It was written here as if the
 * missing player and the missing outcome were the same failure; they are not, and only one of them
 * was ever avoidable. The optional outcome was a modelling shortcut and `SettledPlayer` retires it —
 * `payout` takes an `Outcome`, not an `Outcome | undefined`. The missing *player* is a pairing this
 * function does by index and the compiler cannot check, so the branch stays, and it belongs here
 * rather than inside `payout`: it is this function's invariant that failed, not a fact about what an
 * outcome is worth.
 *
 * A new array rather than an update in place, which `readonly Seat[]` now enforces rather than asks
 * for: `seat.chips += payout(...)` does not compile.
 */
export function settleBets(seats: NonEmptyArray<Seat>, result: RoundResult): NonEmptyArray<Seat> {
  return mapNonEmpty(seats, (seat, index) => {
    const player = result.players.at(index);
    return {
      name: seat.name,
      chips: seat.chips + (player === undefined ? 0 : payout(player.outcome)),
    };
  });
}

/**
 * F6: what one outcome is worth.
 *
 * Even money on a win, and a push returns the stake untouched — so `push` is genuinely zero here
 * rather than zero by coincidence. A natural pays the same 1:1 as any other win: `Outcome` records
 * *that* a player won, not *how*, and 3:2 would need the round to say which wins were blackjacks.
 *
 * Three cases and no fourth. There used to be a `case undefined` here, under a paragraph explaining
 * that it *"can never be taken"* — the bill for `Participant.outcome` being optional in `game.ts`,
 * presented in a module that had no say in it. X3's `SettledPlayer` makes the outcome required, so
 * the branch is gone and the parameter is an `Outcome`.
 *
 * What the `default` is for, given that. **Not** exhaustiveness on its own: without it, a fourth
 * member of `Outcome` already fails to compile, because a switch that falls through would return
 * `undefined` and the declared return type is `number`. `assertNever` buys two things over that.
 * The error moves from the signature — *"function lacks ending return statement"* — to this line, and
 * names the member nobody handled, which is the difference between being told something is wrong and
 * being told what. And it turns the impossible branch into a throw rather than an implicit
 * `undefined`, which matters here more than most places: this result is added to a chip count, so a
 * silent `undefined` would not throw, it would quietly make every subsequent bankroll `NaN`.
 */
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

/**
 * The branch the compiler believes cannot be reached.
 *
 * The whole trick is the parameter type. `never` is the type with no values, so an argument only
 * assigns to it once the narrowing above has ruled every case out — which means the call compiles
 * exactly while the switch is exhaustive, and stops compiling the moment it is not.
 *
 * Local to this module, and used once. It is the sort of helper that wants to be shared, and there is
 * nothing yet to share it with: `applyPlayerAction` in `game.ts` is the other exhaustive switch, and
 * adding a call there would be ceremony — it has no `default`, all its cases return, and a third
 * `PlayerAction` breaks it already. This one earns the call because of what its value is used for, not
 * because the switch is a switch. If a second such case appears, this moves to a module of its own.
 *
 * *Handled rather than asserted*, which is the phrase `card.ts` and `activePlayer` already use for
 * writing out a branch that cannot be taken instead of silencing it.
 */
function assertNever(value: never): never {
  throw new Error(`unreachable: ${String(value)}`);
}

/**
 * F6: whether another round can be dealt.
 *
 * **Every** seat has to cover the stake, so one broke player closes the table for everybody. That is
 * the simplification, stated: a real casino would drop that seat and deal to the rest, which means
 * `startRound` receiving a filtered list of names while `settleBets` still has to find the full
 * seats behind them — the point at which the index pairing above stops being free. With a table of
 * one, the default, the two rules are identical.
 *
 * `NonEmptyArray` here is the reason the type exists at all, and it guards a real bug rather than a
 * hypothetical one. `every` on an empty array is `true`, so an empty table is always open: a session
 * with nobody at it would deal rounds nobody plays, print the dealer's line and ask "another round?"
 * for as long as the answers held out. `parseArgs` is what makes that impossible, and this signature
 * is where it is finally spent.
 */
export function tableIsOpen(seats: NonEmptyArray<Seat>): boolean {
  return seats.every((seat) => seat.chips >= STAKE);
}
