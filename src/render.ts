// The output format, and nothing else.
//
// R15 fixes the shape — a winner line, a blank line, the dealer's line, the player's line — and A10
// fixes its punctuation. Everything here is string assembly.
//
// No arithmetic, and since X4 no way to do any. The total printed beside a hand is the one the
// `Hand` computed from those cards when it was built, so the printed total and the decided winner
// cannot disagree — not because this module is disciplined about where it reads a score from, which
// is what these four lines used to say, but because there is one score and it belongs to the cards.

import { formatCard } from "./card.ts";
import { type Participant, type RoundResult, type SettledPlayer } from "./game.ts";
import { type Hand } from "./hand.ts";
import { type Seat } from "./table.ts";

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
 * Written with an explicit arrow rather than point-free `cards.map(formatCard)`: `map` passes the
 * index and the array as further arguments, which `formatCard` happens to ignore. Relying on that
 * makes a reader check an arity to know the line is correct.
 *
 * Takes the `Hand` and reaches for `cards`, rather than taking the cards. The getter is the seam
 * `hand.ts` argues for out loud — a hand's cards are public at a blackjack table, and what comes back
 * is `readonly` all the way down, so this module can print them and do nothing else with them.
 */
function formatHand(hand: Hand): string {
  return hand.cards.map((card) => formatCard(card)).join(CARD_SEPARATOR);
}

/**
 * R15, F8: one participant's line — `Dealer | 27 | S7,S10,CJ`, or `Alice | 20 | HK,S10 | win`.
 *
 * A6: the score is stringified, never capped. A busted 27 prints as 27, which is what the spec's
 * own example does.
 *
 * The fourth field is F8's, and it is conditional on *data* rather than on which function the caller
 * chose: this is the only participant formatter, printing three fields for anyone without an outcome —
 * the dealer, and every player mid-round — and four for a settled player.
 *
 * The comment that stood here named the price of that: a settled player whose `outcome` was never set
 * printed a three-field line, so *"a bug in `game.ts` shows up as a missing column rather than as a
 * wrong value or a compile error"*. X3 removes the bug rather than the symptom. `RoundResult.players`
 * is a `SettledPlayer[]` and `outcome` is required, so there is no such player to print.
 *
 * The union in the signature accepts nothing new — `SettledPlayer` is `Participant &` an outcome, so it
 * was always assignable to `Participant` and every caller compiled before. It is not there to widen the
 * door; it is there so the *body* can narrow, which a lone `Participant` gives it no grounds to do.
 * That is worth saying because the two are easy to confuse: a union parameter usually means "more
 * things get in", and this one means "the compiler will tell me which one came".
 */
function formatParticipant(participant: Participant | SettledPlayer): string {
  const fields = [participant.name, String(participant.hand.score), formatHand(participant.hand)];
  if (isSettled(participant)) {
    fields.push(participant.outcome);
  }
  return fields.join(FIELD_SEPARATOR);
}

/**
 * Whether this participant's round is over, and therefore whether there is a fourth field to print.
 *
 * `participant is SettledPlayer` — a type predicate, and the reason it is one is what it replaces.
 * `outcome !== undefined` used to be a test on a value; this is a test on which *kind* of participant
 * arrived, and after it the compiler knows the answer too.
 *
 * Both ways of asking were written before this one was kept. The alternative is to inline the body:
 * `if ("outcome" in participant)` narrows the union just as well, in one line, with no helper. Two
 * things decided it. The predicate names the domain concept rather than the mechanism — *is this
 * settled* is the question the caller is asking, `in` is how it happens to be answered — and it puts
 * the link between "has an outcome" and "is settled" in one place, so if a settled player ever grows a
 * second distinguishing field, only this line knows.
 *
 * The cost, and it is the honest one: `in` is a check the compiler performs, while a predicate is a
 * claim the compiler *believes*. Nothing verifies that the body of this function agrees with its
 * return type — `return true` would compile and would be a lie. That trust is only as good as the body
 * being short enough to read at a glance, which is why the body is the `in` check and nothing else.
 */
function isSettled(participant: Participant | SettledPlayer): participant is SettledPlayer {
  return "outcome" in participant;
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
  const cards = dealer.hand.cards.map((card, index) =>
    index === 0 ? formatCard(card) : HIDDEN_CARD,
  );

  // `dealer.hand.score` is deliberately not read — `HIDDEN_SCORE` stands in its place, because
  // printing the total would give the hole card away by subtraction. The one thing the argument
  // offers that this line declines to take.
  return [dealer.name, HIDDEN_SCORE, cards.join(CARD_SEPARATOR)].join(FIELD_SEPARATOR);
}

/**
 * What this formatter needs, and nothing else: the dealer, the seats, and which seat is being asked.
 *
 * `renderPlayerTurn` used to take a whole `PlayerTurn` and read three of its five fields. A round is
 * not the formatter's business — the deck cursor least of all — and demanding one meant that anything
 * wanting a live table printed had to *be* a round, or build a fake one. That stopped being merely
 * untidy once the cursor became a class: a caller with a table to print but no round to hand over
 * had to construct a `DeckCursor` to satisfy a field this module never reads, and a class with a
 * private field cannot be faked with an object literal. The coupling was always wrong; it only
 * became expensive when the cursor stopped being a record anyone could stand in for.
 *
 * X4 extends that to what is left: a `Participant` holds a `Hand`, which has a `#` field of its own,
 * so the seats below cannot be faked either. That reads as a cost and is not one — what this
 * formatter prints is a table, and a table with invented hands is not one.
 *
 * Narrowing the parameter rather than splitting it into three, which is the version this repo argued
 * itself out of once. Before F8 the obvious fix was two arguments, `(dealer, player)`. F8 made it
 * three, `(dealer, players, active)`, which is not obviously better than the object it replaced, so
 * it was left alone. A named object holding exactly the three fields is not three arguments: they
 * arrive as one value with one name, and the signature still refuses to ask for a round.
 *
 * Not exported. Nothing needs to name it — a caller satisfies it by shape, which is what structural
 * typing is for — and an export with no importer is a guess about a caller that does not exist.
 */
type LiveTable = {
  readonly dealer: Participant;
  readonly players: readonly Participant[];
  /**
   * The seat being asked — the participant, not their position in `players`.
   *
   * This was `active: number`, and the four lines that used to stand at the bottom of
   * `renderPlayerTurn` were an apology for it: `players[active]` cannot be `undefined` because
   * `game.ts` never builds a turn past the last seat, *"a promise made by whoever built the table, not
   * by this type"*, ending with the concession that no parameter shape could enforce it.
   * `noUncheckedIndexedAccess` refuses to accept that promise, which is the useful part — the apology
   * was true, and an invariant a formatter has to be told is one the formatter should not be asked to
   * hold. Taking the value removes the lookup, the promise and the apology together.
   *
   * It is not free: which seat is active is now the caller's to say, and a caller could pass a
   * participant who is not in `players` at all. That would print a prompt for somebody not at the
   * table — visibly wrong, where an index out of range printed a crash. The trade is deliberate. The
   * round still holds a seat *index*; what changed is where it is spent. `game.ts` resolves it in
   * `activePlayer`, which is the one place that can, because it is the module that guarantees the
   * index is good. A formatter cannot guarantee it and should not be asked to.
   */
  readonly active: Participant;
};

/**
 * F2, F8: what the table looks like to the player being asked.
 *
 * The dealer's line above the players', in R15's dealer-then-players order, so the live table and the
 * finished one read the same way down the screen. Every player is shown, not just the active one:
 * their hands are public in blackjack, and a seat that vanished from the table between prompts would
 * read as a bug. Their lines go through the same `formatParticipant` the result does — the scores
 * printed are the ones `game.ts` computed, not a second opinion — while the dealer's goes through the
 * formatter above, which prints only the upcard. The totals on those lines are the hands' own, so
 * a live table and a settled one cannot print a seat differently.
 *
 * F8 also puts a name in front of the prompt. With one player it was obvious who was being asked; with
 * four it is the only thing on the screen that says so.
 *
 * Ends with the prompt and no newline: the answer is typed on the same line.
 */
export function renderPlayerTurn(table: LiveTable): string {
  const lines = [
    formatDealerUpcard(table.dealer),
    ...table.players.map((player) => formatParticipant(player)),
  ];

  return `${lines.join("\n")}\n${table.active.name}, ${ACTION_PROMPT}`;
}

/**
 * R15, A10, F8: the finished round as the text to print.
 *
 * The dealer's line comes first whatever happened — R15 states the order unconditionally, and A7 keeps
 * the line present even when the dealer never played — then one line per player, in seat order.
 *
 * F8 removes R15's `Winner:` line, and that is the visible cost of the whole item. With one player a
 * round had a winner; with four the dealer can be ahead of one seat and behind another, so a single
 * name would have to be a list, and a list would say less than the per-player outcomes already do. The
 * outcome field replaces it rather than joining it: printing both says the same thing twice.
 *
 * Those outcomes are invented output, worth stating out loud in the same way F2's `??` is. R15 defines
 * a format for a round with one winner, and this is not that round.
 *
 * Every line here goes through `formatParticipant`, dealer included — it prints the outcome for whoever
 * has one, and the dealer never does.
 *
 * Returns the trailing newline as part of the string, so the caller writes it verbatim rather than
 * adding a line ending of its own.
 */
export function renderResult(result: RoundResult): string {
  const lines = [
    formatParticipant(result.dealer),
    ...result.players.map((player) => formatParticipant(player)),
  ];

  // A10: exactly one trailing newline. Appended rather than added as a final, empty line — same bytes,
  // but this way the intent is legible.
  return `${lines.join("\n")}\n`;
}

/**
 * F6: the bankrolls after a round — one `name | chips` line per seat.
 *
 * Invented output, in the same way F2's `??` line and F8's outcome column are: R15 formats one
 * finished round and this program now plays several. It keeps R15's separator so the standings read
 * as the same table, and stays a block of its own rather than becoming a fifth column on the player
 * lines. That is a choice about who does the pairing: a fifth column would mean this module zipping
 * seats to players by index, and `settleBets` is already the one place that does that.
 *
 * Leads with a blank line, so successive rounds do not run together on stdout.
 *
 * Still no arithmetic here. The chips arrive computed by `table.ts` — which is the same shape as the
 * scores, arriving computed by the `Hand` they belong to, and for the same reason: the module that
 * owns a number is the module that works it out.
 */
export function renderStandings(seats: readonly Seat[]): string {
  const lines = seats.map((seat) => [seat.name, String(seat.chips)].join(FIELD_SEPARATOR));
  return `\n${lines.join("\n")}\n`;
}
