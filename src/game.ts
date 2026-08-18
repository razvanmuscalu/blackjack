// One round of blackjack, as a resumable value.
//
// No I/O, no clock, no randomness — the deck arrives already shuffled (R1–R3), so the one source of
// non-determinism a card game normally has belongs to someone else.
//
// F2: the player now chooses each card rather than following R10's fixed "draw until 17" rule, and a
// choice has to come from outside a pure module. Rather than take a decision *function* — which would
// make the rules depend on a callback whose behaviour they cannot see — the round stops and hands
// control back: `startRound` returns either a settled round or a `PlayerTurn`, and the caller resumes
// it with `applyPlayerAction`. The impurity stays in `main.ts`, where the terminal is; everything here
// is still a total function over values.
//
// The cost, stated: the program's dataflow now loops back. `main.ts` calls into this module, gets a
// turn, and calls in again. R10's disappearance is the other cost — the fixed rule is gone rather than
// kept as a default, because two ways to play one round is two things to explain.

import { type Card } from "./card.ts";
import { isBlackjack, isBust, score } from "./hand.ts";

/** A12: the dealer's name, in both the participant line and as a winner. Not configurable. */
const DEALER_NAME = "Dealer";

/** F3: the dealer draws to 16 and stands on 17 — their own total, not the player's. */
const DEALER_STANDS_AT = 17;

/** F4: what `winner` says when the round ended level. Nobody won. */
const PUSH = "Push";

/** One side of the round, as it stands. */
export type Participant = {
  name: string;
  hand: Card[];
  /**
   * The total. Derivable from `hand`, and carried anyway so `render.ts` formats without doing
   * arithmetic — two modules scoring the same hand independently is how a printed total and a
   * decided winner drift apart.
   */
  score: number;
};

/**
 * The finished round.
 *
 * `winner` is a name rather than a side, because R15 prints a name.
 *
 * F4: it can now also be the literal `PUSH`. A5 said a tie was not a state the rules could produce —
 * true while R13 stopped the dealer the moment they passed the player, and false as of F3, which lets
 * both sides stand on the same total. The sentinel is the cheapest thing that expresses "nobody": no
 * type changes, so nothing downstream had to be touched to print it.
 *
 * The cost, stated: `winner` is a `string`, so a player named `Push` is indistinguishable from a tie.
 * `string | undefined`, or a `{ won } | { push }` union like `Round` below, would make that
 * impossible rather than merely unlikely — and would cost every caller a branch for a case the brief
 * never asks about.
 */
export type RoundResult = {
  winner: string;
  dealer: Participant;
  player: Participant;
};

/** F2: the two things a player can do. R11 and R12 are the consequences of each. */
export type PlayerAction = "hit" | "stand";

/**
 * A position in the deck: the cards, and how many from the top of them are already spent.
 *
 * A2: index 0 is the top and draws move forwards, so "how many are gone" is the whole of the state.
 *
 * It is an object rather than a bare number because `draw` has to advance it, and JavaScript gives a
 * callee no way to advance a caller's number — there is no out-parameter for a primitive. That is the
 * only reason this type exists, and it is what lets A8's bounds check live in one place while R6's
 * deal stays a single line.
 *
 * Mutable, and never shared. Every function that draws copies the cursor it was given, advances the
 * copy, and puts the copy in the round it returns, so nothing changes underneath a value someone else
 * is still holding.
 */
export type DeckCursor = {
  deck: Card[];
  drawn: number;
};

/**
 * A round that has stopped because it needs the player's decision.
 *
 * Everything needed to resume travels in here, which is the whole trade F2 makes: the deck cursor
 * that used to be a closure inside one long function is now a field on a value somebody else holds.
 */
export type PlayerTurn = {
  status: "player-turn";
  /**
   * The player as they stand — a `Participant`, not a name and a hand, so `render.ts` formats a turn
   * with the same code it formats a result, and the score is still computed in exactly one module.
   */
  player: Participant;
  /**
   * The dealer as they stand, in the same shape as `player` above — R6 dealt them two cards, and R12
   * means they will not touch them until the player is done.
   *
   * A scored `Participant` even though the score is not printed until the round ends. The hand is here
   * either way, so the total is derivable either way, and withholding it from the type would buy
   * nothing: what keeps the hole card hidden is `render.ts` choosing not to print it, not this
   * declaration declining to know it.
   */
  dealer: Participant;
  /**
   * Where the round got to in the deck — the continuation, in one field. Carried as a `DeckCursor`
   * rather than as a loose array and index because every function here either advances it or hands it
   * on whole, and splitting it apart only to put it back together made the concept vanish between the
   * two halves.
   */
  cursor: DeckCursor;
};

/**
 * A round that is over. The other half of `Round`, and the only one of the two that has a result.
 *
 * Declared rather than left inline beside `PlayerTurn`, so the two halves of the union are the same
 * kind of thing to a reader. It is not a parameter type anywhere — callers reach through it to
 * `result` — so nothing needed the name until the asymmetry became the thing worth fixing.
 */
export type SettledRound = {
  status: "settled";
  result: RoundResult;
};

/**
 * A round is either waiting on the player or over. There is no third state.
 *
 * A sum type — `sealed trait` in Scala, `sealed interface` in Java, and nothing at all in Go, which is
 * why the shape reads as unfamiliar from that direction. The alternative Go forces is one struct with
 * both fields nil-able, and it was considered: it costs an accessor to convert `RoundResult |
 * undefined` at the boundary, plus a throw that can never fire, and it demotes "exactly one of these
 * is set" from something the compiler enforces to something a comment asserts. The union keeps that
 * guarantee for one line of declaration.
 */
export type Round = PlayerTurn | SettledRound;

/**
 * A8: the deck ran out mid-round.
 *
 * Unlike `DeckParseError` this carries no `reason` — there is exactly one way to run out of cards,
 * so the class itself is the discriminator and a union of one member would be noise.
 *
 * Still unreachable with the 52 cards the endpoint sends, even though F2 lets the player ask for cards
 * indefinitely: R11 ends the round on a bust, and only the four Aces are ever worth 1, so a surviving
 * hand runs out of cheap cards long before the deck runs out of cards. Player agency did not widen
 * this, which is the more interesting half of the answer.
 */
export class DeckExhaustedError extends Error {
  /** How many cards the deck held. The round needed one more. */
  readonly deckSize: number;

  constructor(deckSize: number) {
    super(`deck exhausted: the round needed more than the ${deckSize} cards supplied`);
    this.name = "DeckExhaustedError";
    this.deckSize = deckSize;
  }
}

/**
 * Deal, and either settle on a blackjack or hand the round to the player.
 *
 * A2: index 0 is the top of the deck and draws proceed forwards — the response is already shuffled,
 * so the list order is the deal order.
 */
export function startRound(deck: Card[], playerName: string): Round {
  const cursor: DeckCursor = { deck, drawn: 0 };

  // F5: player, dealer, player, dealer — the real deal, not R6's two-then-two. On a fixed deck this
  // is not cosmetic: it changes which cards each side receives, and so the outcome. The two hands are
  // built with a draw apiece rather than as literals because the interleaving *is* the rule, and a
  // literal per hand cannot express it — the four `draw` calls have to read in dealing order.
  const playerHand: Card[] = [draw(cursor)];
  const dealerHand: Card[] = [draw(cursor)];
  playerHand.push(draw(cursor));
  dealerHand.push(draw(cursor));

  // Both hands are final as far as the deal is concerned, so both become participants here — once,
  // whichever of the two exits below is taken.
  const player = participant(playerName, playerHand);
  const dealer = participant(DEALER_NAME, dealerHand);

  // R7: blackjack is 21 from exactly these two cards, and only here. R9: without one, play goes on.
  //
  // `isBlackjack` rather than `player.score === 21 && player.hand.length === 2`, which would save a
  // scoring pass: R7 is a rule, and spelling it out inline to reuse a total would trade a named rule
  // for an arithmetic coincidence at the one place the rule is applied.
  const playerHasBlackjack = isBlackjack(playerHand);
  const dealerHasBlackjack = isBlackjack(dealerHand);
  if (playerHasBlackjack || dealerHasBlackjack) {
    // One expression for two rules: R8 gives the dealer the win when both have blackjack, and A4
    // gives it to whichever side holds one alone. Both reduce to "the dealer's blackjack wins".
    // Neither side draws again, and the player is never asked.
    const winner = dealerHasBlackjack ? DEALER_NAME : playerName;
    return settle(winner, player, dealer);
  }

  return turn(player, dealer, cursor);
}

/**
 * Resume a round with the player's decision.
 *
 * A `switch` with no `default`: the compiler checks both members of `PlayerAction` are handled, so
 * adding double-down or split (F7) fails to compile here until this function accounts for it.
 */
export function applyPlayerAction(playerTurn: PlayerTurn, action: PlayerAction): Round {
  switch (action) {
    case "hit":
      return hit(playerTurn);
    case "stand":
      return stand(playerTurn);
  }
}

/**
 * One more card for the player.
 *
 * R11: a bust player loses no matter what happens to the dealer. R12 and A7: the dealer therefore
 * does not play at all, and their line shows the two cards from the initial deal.
 *
 * Surviving the card means another decision, not another card — a hand of 21 is not stood
 * automatically, because whether to stop is now the player's question and not the program's.
 */
function hit(playerTurn: PlayerTurn): Round {
  // Copies, both of them, for the same reason: the caller still holds the turn that came in, and
  // `draw` advances a cursor in place while `push` would edit the caller's array. A function that
  // reaches back and mutates its own argument is a bad thing to have to explain.
  const cursor: DeckCursor = { ...playerTurn.cursor };
  const playerHand = [...playerTurn.player.hand, draw(cursor)];
  const player = participant(playerTurn.player.name, playerHand);

  // `playerTurn.dealer` travels into both exits untouched rather than being rebuilt from its hand.
  // R12 and A7 are exactly the guarantee that makes it safe: the dealer does not act while the player
  // is still deciding, so the participant they were dealt is still the participant they have.
  if (isBust(playerHand)) {
    // R11: a bust player loses no matter what the dealer holds.
    return settle(DEALER_NAME, player, playerTurn.dealer);
  }

  return turn(player, playerTurn.dealer, cursor);
}

/**
 * The player is done, so the dealer plays and the round ends here.
 *
 * R12: the player has not busted — `hit` settles that case before this is reachable.
 *
 * F3: the dealer draws to 16 and stands on 17, which is the real rule and not R13's. The difference is
 * not a detail — R13's dealer reads the player's total and draws until it beats it, so it can only
 * ever finish ahead or bust, and it can spend as many cards as that takes. This one plays its own hand
 * and stops, which is why the comparison at the end (`decideWinner`) had to be written at all.
 */
function stand(playerTurn: PlayerTurn): Round {
  // Copies again, as in `hit`, and for the same reason.
  const cursor: DeckCursor = { ...playerTurn.cursor };
  const dealerHand = [...playerTurn.dealer.hand];

  // A13: the condition is tested before drawing. A do-while would deal a card to a dealer who is
  // already standing — with a hand of 17 dealt outright, that is a card they never earned.
  while (score(dealerHand) < DEALER_STANDS_AT) {
    dealerHand.push(draw(cursor));
  }

  // The dealer's hand stops changing here, so this is where it becomes a participant. Everything
  // downstream — the comparison below, and the result it settles into — reads that total rather than
  // scoring the same cards again. The player needs no such line: they stood, so the participant on the
  // turn that came in is already final.
  const dealer = participant(DEALER_NAME, dealerHand);
  return settle(decideWinner(playerTurn.player, dealer), playerTurn.player, dealer);
}

/**
 * F3, F4: who won, once both sides have stopped drawing.
 *
 * The only place in the program that compares two hands. The three other ways a round ends already
 * know their winner from the rule that ended them — a blackjack, or a bust — which is why `settle`
 * still takes a winner rather than deriving one.
 *
 * The dealer's bust is its own branch now, and that is the part F3 changed. Under R13 a bust dealer
 * was always *also* strictly ahead of the player, so the two exits collapsed into one and DESIGN.md
 * argued the bust clause could never be the one that fired. A dealer standing on 17 can bust with the
 * player's total having played no part in it, so the case has to be written.
 *
 * Falling through to `PUSH` is F4: neither side ahead. Unreachable until this change, which is exactly
 * why the tie was deferred rather than written speculatively — it would have been dead code with no
 * way to test it.
 *
 * Both sides arrive already scored, so this reads as a comparison of two participants and computes
 * nothing. That is only true because each caller built its side when the hand became final; it is the
 * shape of the file rather than a property of this function.
 */
function decideWinner(player: Participant, dealer: Participant): string {
  // Not an optimisation of the comparison below — the case it catches would otherwise come out
  // *backwards*. A bust dealer is over 21 and R12 caps the player at 21, so `dealer.score >
  // player.score` is true whenever the dealer busts, and would award them the round they just lost.
  if (isBust(dealer.hand)) {
    return player.name;
  }

  // Past the bust check both totals are at most 21, so a plain comparison decides it.
  if (dealer.score > player.score) {
    return DEALER_NAME;
  }
  if (dealer.score < player.score) {
    return player.name;
  }

  return PUSH;
}

/**
 * A8, in the one place a card is taken.
 *
 * Unreachable with the 52 cards the endpoint sends, which is the point: if it ever throws, the deck
 * source returned something unexpected, and that is precisely when silence would be harmful.
 */
function draw(cursor: DeckCursor): Card {
  if (cursor.drawn >= cursor.deck.length) {
    throw new DeckExhaustedError(cursor.deck.length);
  }
  const card = cursor.deck[cursor.drawn];
  cursor.drawn += 1;
  return card;
}

/**
 * A round waiting on the player.
 *
 * Takes both sides already scored rather than building them from names and hands. That is the rule the
 * whole file now follows: a hand becomes a `Participant` at the moment it stops changing, and travels
 * as one from there. It means a hand that two states share — the dealer's, across every turn of a
 * player who keeps hitting — is scored once rather than once per state.
 *
 * The cursor is stored as given rather than copied again. Both callers — `startRound` and `hit` — pass
 * a local they made themselves and do not touch afterwards, so a defensive copy here would guard
 * against nothing. That is a caller-side invariant rather than something this function can enforce,
 * which is why it is written down.
 */
function turn(player: Participant, dealer: Participant, cursor: DeckCursor): PlayerTurn {
  return { status: "player-turn", player, dealer, cursor };
}

/**
 * A round that is over.
 *
 * The only place a `RoundResult` is built, so the four ways a round can end cannot disagree about the
 * *shape* of one — the field order, and `Round`'s settled tag.
 *
 * It used to guarantee more than that: it took two hands and scored them, so it was also the reason no
 * two endings could disagree about what a hand was worth. That guarantee did not weaken, it moved —
 * `participant()` below is now the only thing in the program that scores a hand headed for output, and
 * each caller invokes it once, when its hand is final. Building participants here meant rebuilding ones
 * the caller was already holding.
 *
 * The winner is passed in rather than decided here: each caller knows why it won, and re-deriving that
 * from the hands would be a second opinion.
 */
function settle(winner: string, player: Participant, dealer: Participant): Round {
  return { status: "settled", result: { winner, dealer, player } };
}

function participant(name: string, hand: Card[]): Participant {
  return { name, hand, score: score(hand) };
}
