// The output format, and nothing else.
//
// R15 fixes the shape — a winner line, a blank line, the dealer's line, the player's line — and A10
// fixes its punctuation. Everything here is string assembly.
//
// No arithmetic. The scores printed are the ones `RoundResult` carries, computed once in `game.ts`
// when the round was decided. Recomputing them here would create a second opinion about what a hand
// is worth, and a printed total that disagrees with the decided winner is the exact bug that
// arrangement exists to prevent.

import { formatCard, type Card } from "./card.ts";
import { type Participant, type RoundResult } from "./game.ts";

/**
 * A10: name, score and hand are separated by space-pipe-space.
 *
 * R15 says only *"separated with '|'"*. The example prints `Dealer | 27 | S7,S10,CJ`, and the
 * example is the more precise of the two statements.
 */
const FIELD_SEPARATOR = " | ";

/** A10: cards within a hand join with a comma and no space — `S7,S10,CJ`. */
const CARD_SEPARATOR = ",";

/**
 * R14, A11: a hand as printed.
 *
 * Written with an explicit arrow rather than point-free `hand.map(formatCard)`: `map` passes the
 * index and the array as further arguments, which `formatCard` happens to ignore. Relying on that
 * makes a reader check an arity to know the line is correct.
 */
function formatHand(hand: Card[]): string {
  return hand.map((card) => formatCard(card)).join(CARD_SEPARATOR);
}

/**
 * R15: one participant's line — `Dealer | 27 | S7,S10,CJ`.
 *
 * A6: the score is stringified, never capped. A busted 27 prints as 27, which is what the spec's
 * own example does.
 */
function formatParticipant(participant: Participant): string {
  return [participant.name, String(participant.score), formatHand(participant.hand)].join(
    FIELD_SEPARATOR,
  );
}

/**
 * R15, A10: the finished round as the text to print.
 *
 * The dealer's line comes before the player's whichever of them won — R15 states the order
 * unconditionally, and A7 keeps both lines present even when the dealer never played.
 *
 * A12: `winner` is already the literal `Dealer` when the dealer won, so nothing here decides a name.
 *
 * Returns the trailing newline as part of the string, so the caller writes it verbatim rather than
 * adding a line ending of its own.
 */
export function renderResult(result: RoundResult): string {
  const lines = [
    `Winner: ${result.winner}`,
    "",
    formatParticipant(result.dealer),
    formatParticipant(result.player),
  ];

  // A10: exactly one trailing newline. Appended rather than added as a fifth, empty line — same
  // bytes, but this way the intent is legible.
  return `${lines.join("\n")}\n`;
}
