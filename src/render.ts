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
import { type Participant, type PlayerTurn, type RoundResult } from "./game.ts";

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

/** F2: the question put to the player, once the table has been shown. */
const ACTION_PROMPT = "hit or stand? ";

/** F2: the dealer's hole card, withheld. */
const HIDDEN_CARD = "??";

/**
 * F2: the dealer's score, withheld.
 *
 * Not an oversight — printing it would give away the hole card by subtraction, which is the one thing
 * hiding the card is for.
 */
const HIDDEN_SCORE = "?";

/**
 * F2: the dealer's line during the player's turn — the upcard, and nothing that reveals the rest.
 *
 * An invented format, and worth saying so out loud: R15 defines a participant line for a *finished*
 * round, and the brief never prints a live one. This keeps R15's three fields and both separators, so
 * the mid-round line and the final line are the same shape, and substitutes a marker wherever a real
 * value would leak. It also means this module still does no arithmetic — there is no score to compute
 * here, only one to decline to print.
 *
 * Indexed rather than assuming two cards: the dealer holds exactly two at this point (R6, and R12
 * means they have not played), but *"the first one is shown"* is the actual rule, and stating the rule
 * needs no assumption about the count.
 */
function formatDealerUpcard(dealer: Participant): string {
  const cards = dealer.hand.map((card, index) => (index === 0 ? formatCard(card) : HIDDEN_CARD));

  // `dealer.score` is deliberately not read — `HIDDEN_SCORE` stands in its place, because printing the
  // total would give the hole card away by subtraction. The one field of the argument left alone.
  return [dealer.name, HIDDEN_SCORE, cards.join(CARD_SEPARATOR)].join(FIELD_SEPARATOR);
}

/**
 * F2: what the player sees before deciding.
 *
 * The dealer's line above their own, in R15's dealer-then-player order, so the live table and the
 * finished one read the same way down the screen. The player's own line goes through the same
 * `formatParticipant` the result does — the score printed is the one `game.ts` computed, not a second
 * opinion — while the dealer's goes through the formatter above, which prints only the upcard.
 *
 * Ends with the prompt and no newline: the answer is typed on the same line.
 */
export function renderPlayerTurn(playerTurn: PlayerTurn): string {
  const lines = [formatDealerUpcard(playerTurn.dealer), formatParticipant(playerTurn.player)];
  return `${lines.join("\n")}\n${ACTION_PROMPT}`;
}

/**
 * R15, A10: the finished round as the text to print.
 *
 * The dealer's line comes before the player's whichever of them won — R15 states the order
 * unconditionally, and A7 keeps both lines present even when the dealer never played.
 *
 * A12: `winner` is already the literal `Dealer` when the dealer won, so nothing here decides a name.
 * F4: it is the literal `Push` when nobody did, so `Winner: Push` needs no branch either — the whole
 * of the tie's rendering is `game.ts` having chosen a string this module can print unchanged. R15
 * defines no output for a level round, so that word is invented, in the same way F2's `??` is.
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
