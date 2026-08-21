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
// F8: the table now seats any number of players against the one dealer, so the round holds a *list* of
// players and an index saying whose decision it is waiting on. The change reads as small because F3
// went first: R13's dealer drew "until higher than the player", which has no meaning against four of
// them, while a dealer who plays their own hand to 17 does not care how many people are sitting there.
// That is the whole reason F3 was a prerequisite rather than a nicety.
//
// The cost, stated: the program's dataflow now loops back. `main.ts` calls into this module, gets a
// turn, and calls in again. R10's disappearance is the other cost — the fixed rule is gone rather than
// kept as a default, because two ways to play one round is two things to explain.
//
// Every type below is `readonly`, in every field and every array. That is the rule this file used to
// state three times in prose — a function returns a new value rather than editing the one it was
// given, because the caller is still holding it — and it is now a signature: `withOutcome` cannot
// assign into the participant it copies, and since X4 a hand has no in-place operation to reach for
// at all, because `Hand.add` returns the next hand the way `DeckCursor.draw` returns the next
// position.
//
// Two things it is not. `readonly` is erased before the code runs, so it constrains this codebase
// and not a JavaScript caller reaching in from outside; and `Object.freeze`, the runtime version of
// the same claim, is deliberately not used — every caller is in this repo, so the compiler is the
// right place to catch this, and freezing would cost a call per allocation to defend against nobody.

import { type Card } from "./card.ts";
import { Hand } from "./hand.ts";

/** A12: the dealer's name, in both the participant line and as a winner. Not configurable. */
const DEALER_NAME = "Dealer";

/** F3: the dealer draws to 16 and stands on 17 — their own total, not the player's. */
const DEALER_STANDS_AT = 17;

/** R6: everyone is dealt two cards before anybody decides anything. */
const CARDS_PER_HAND = 2;

/**
 * One side of the round, as it stands: a name, the cards, and what they are worth.
 *
 * The *common* part of a participant rather than the union of every field one might have. X3 is where
 * the optional `outcome` came off it.
 *
 * That field was optional because one type was holding three different things: the dealer, who can
 * never have an outcome (`win/lose/push` is a relation *to* them); a player mid-round, who does not
 * have one yet; and a settled player, who always does. The comment that stood here said as much and
 * named the price — *"a settled player and a live player are now the same type, told apart by whether
 * a field happens to be set"* — and the bill arrived twice, in two other modules. `payout` in
 * `table.ts` carried a `case undefined` branch it described as one that *"can never be taken"*, and
 * `formatParticipant` in `render.ts` noted that a rules bug would print as *"a missing column rather
 * than as a wrong value or a compile error"*. Both were the same fact: the type could not say which
 * kind it held, so every reader had to.
 *
 * This partly reverses a decision this file argued for on purpose, so the reversal is worth stating
 * exactly. The alternative rejected then was a *wrapper* — `PlayerResult = { player, outcome }` —
 * objected to as *"a type whose only job was to say and how it ended"*. That objection still stands,
 * and an intersection is not that type: it adds the field rather than boxing the value, so a
 * `SettledPlayer` **is** a `Participant`. It passes to anything that takes one, `formatParticipant`
 * included, and nothing reaches through a field to get at the participant inside. What the merge
 * bought was one type and no unwrapping; what it cost was the compiler knowing which kind it had. The
 * intersection keeps the first and refunds the second.
 *
 * With the field gone, a live seat cannot carry an outcome at all — which is a stronger claim than the
 * one `PlayerTurn.players` used to make in prose, and it costs no second type to make it.
 */
export type Participant = {
  readonly name: string;
  /**
   * The cards, and — since X4 — the total, because a `Hand` computes its own.
   *
   * A `score: number` used to sit beside this field, under a paragraph warning that *"two modules
   * scoring the same hand independently is how a printed total and a decided winner drift apart"*.
   * The reasoning was right; the mechanism was a convention every construction site had to remember.
   * `Hand` makes the disagreement unrepresentable instead — the argument is in `hand.ts`.
   */
  readonly hand: Hand;
};

/**
 * F8: how one player finished, against the dealer.
 *
 * This replaces the single `winner` name a two-handed round could get away with. With several players
 * there is no such thing as *the* winner — the dealer can be ahead of one seat and behind another at
 * the same time — so the result each player gets is their own relation to the dealer's hand.
 *
 * `push` is F4's tie, now a value in its own right rather than the `"Push"` sentinel `winner` used to
 * carry. That sentinel could be confused with a player actually named Push; this cannot.
 */
export type Outcome = "win" | "lose" | "push";

/**
 * A player whose round is over, and how it ended.
 *
 * An intersection rather than a second declaration repeating the three fields: the compiler keeps the
 * two in step, so a field added to `Participant` arrives here without this line changing.
 *
 * The assignability runs one way, which is the half `Participant`'s note above does not make. A
 * `Participant` is not assignable to `SettledPlayer`, so nothing becomes settled by forgetting to say
 * how it ended. `withOutcome` is the only place one is built, `RoundResult` the only place one is
 * held.
 */
export type SettledPlayer = Participant & { readonly outcome: Outcome };

/**
 * The finished round.
 *
 * F8: the dealer stays a field of its own rather than becoming the first element of `players`, and
 * that is a claim rather than a layout choice. An `Outcome` is a relation *to the dealer*, so the
 * dealer has none to record — folding them in would mean an `outcome` that is undefined for exactly
 * one element by convention, and `render.ts` learning that convention to know which line to print
 * with three fields and which with four. `PlayerTurn` below has to separate them anyway: the dealer's
 * hole card is hidden, they are never prompted, and they play last and by rule.
 */
export type RoundResult = {
  readonly dealer: Participant;
  /**
   * Every player, each carrying the `outcome` they finished with — and, since X3, saying so.
   *
   * This used to be the same `readonly Participant[]` a `PlayerTurn` holds, under a comment conceding
   * that what made these the *settled* seats was *"a fact about how they were built rather than one
   * the type records"*. It is recorded now, and `table.ts` is where that shows: `payout` takes an
   * `Outcome` rather than an `Outcome | undefined`.
   */
  readonly players: readonly SettledPlayer[];
};

/** F2: the two things a player can do. R11 and R12 are the consequences of each. */
export type PlayerAction = "hit" | "stand";

/**
 * A position in the deck: the cards, and how many from the top of them are already spent.
 *
 * A2: index 0 is the top and draws move forwards, so "how many are gone" is the whole of the state.
 *
 * Immutable — which is now the module's rule rather than this type's argument, so what follows is
 * only what is particular to a cursor. `draw` returns the card *and* the position that taking it
 * produced, and the cursor drawn from stays valid where it was, so a caller cannot take a card
 * without also being handed the consequence, and cannot forget to keep it. No `readonly` field
 * expresses that; the shape of the method does.
 *
 * It arrived at that shape the long way round, and the route is the argument for it. It began as a
 * record that `draw()` advanced in place, carrying the rule *"mutable, and never shared: every
 * function that draws copies the cursor it was given"* — a discipline enforced by every caller
 * remembering to spread. Made into a class, that rule became a `copy()` method, which looks like
 * progress and is not: `copy()` and `draw()` then had to appear together at every site, and a rule
 * that can be forgotten is a convention wearing a method signature. Fusing the copy into the draw is
 * what actually retires it, and that fusion *is* immutability.
 *
 * The price, paid in `startRound`: a `let` and four extra lines in the deal, because a loop cannot
 * advance an immutable cursor without reassigning it. `hit` came out shorter and one concept lighter,
 * `dealerPlays` about level. Worth it because the deal's cost is visible in the code that pays it,
 * while a missing copy is invisible exactly when it is wrong — no crash, just wrong cards.
 *
 * `#` rather than `private`: `private` is erased before the code runs, so it is a promise to the
 * compiler; `#` is a real JavaScript field nothing outside the class can name. It also makes the type
 * *nominal* — the one escape from TypeScript's structural typing — so no object literal of the right
 * shape can stand in for a cursor, and `{ ...cursor }` fails to compile rather than silently
 * producing a cursor-shaped object with no cursor in it (the spread of a class with private fields is
 * `{}`).
 */
export class DeckCursor {
  #deck: readonly Card[];
  #drawn: number;

  /**
   * `drawn` defaults because a round starts at the top of the deck. The only caller that passes it is
   * `draw` below, building the next position — no round begins part-way through a deck.
   *
   * Two assignments rather than parameter properties (`constructor(private deck: Card[])`) because
   * `erasableSyntaxOnly` is on in `tsconfig.json`: Node strips types rather than compiling them, and
   * a parameter property is syntax that has to be *transformed*, not erased. The tidiest thing
   * TypeScript offers for writing a constructor is the one thing this runtime cannot run.
   */
  constructor(deck: readonly Card[], drawn = 0) {
    this.#deck = deck;
    this.#drawn = drawn;
  }

  /**
   * A8, in the one place a card is taken. Returns the card and the cursor that taking it produced.
   *
   * Rarely reached with the 52 cards the endpoint sends, which is the point: if it throws, either the
   * deck source returned something unexpected or the table is too big for one deck (F9), and both are
   * cases where silence would be harmful.
   *
   * The deck is shared with the cursor it came from rather than copied. `readonly Card[]` is what
   * makes that safe rather than merely true today: nothing can write to the array, so copying 52
   * cards per draw would guard against a mutation the compiler already refuses. A draw allocates one
   * small object, which is what the discarded `copy()` allocated too.
   *
   * One check, not two. This used to compare `#drawn` against `#deck.length` and *then* index, which
   * TypeScript cannot connect: the comparison narrows nothing, so under `noUncheckedIndexedAccess`
   * the element still arrives as `Card | undefined` and the bounds test reads as a branch the
   * compiler believes is dead. Taking the card first and testing *it* is the same rule expressed once
   * — an index past the end is exactly what "the deck ran out" means.
   */
  draw(): [Card, DeckCursor] {
    const card = this.#deck.at(this.#drawn);
    if (card === undefined) {
      throw new DeckExhaustedError(this.#deck.length);
    }
    return [card, new DeckCursor(this.#deck, this.#drawn + 1)];
  }
}

/**
 * A round that has stopped because it needs a player's decision.
 *
 * Everything needed to resume travels in here, which is the whole trade F2 makes: the deck cursor
 * that used to be a closure inside one long function is now a field on a value somebody else holds.
 */
export type PlayerTurn = {
  readonly status: "player-turn";
  /**
   * F8: every player at the table, in seat order — the order they were dealt and the order they act.
   *
   * `Participant`s, not names and hands, so `render.ts` formats a turn with the same code it formats a
   * result.
   *
   * None of them can carry an `outcome` — no outcome exists until the dealer has stood — and since X3
   * that is enforced rather than asserted: a `Participant` has no such field to set. The sentence that
   * stood here was the concession X3 came to collect — *"a live seat and a settled seat are the same
   * type, and the difference is a field's presence rather than a signature"*. The difference is a
   * signature now, and it is `RoundResult` that carries the other one.
   */
  readonly players: readonly Participant[];
  /**
   * F8: which seat the round is waiting on. Always a valid index into `players` — a turn only exists
   * while somebody still has a decision to make, and `advance` settles the round instead of building
   * one when the index runs past the last seat.
   *
   * `noUncheckedIndexedAccess` does not believe that sentence, and cannot: `players[active]` is
   * `Participant | undefined` however true it is. Two things follow, and X2 did the second.
   *
   * The first would be to delete the field — hold the `Participant` and the seats either side of it,
   * so there is no index left to be wrong about. That works, and it was built and reverted: it turns
   * one field into three and rewrites `hit`, `stand` and `advance` to pay for an invariant that has
   * never actually been violated. The type this task is named for could not have helped either way —
   * `NonEmptyArray` says the table has *a* seat, never that it has the one being asked for. The claim
   * here was never about emptiness.
   *
   * The second is to spend the index in one place instead of three, which is `activePlayer` below.
   * `hit` and `main.ts` call it rather than indexing; `advance` is the only constructor of a
   * `PlayerTurn` and looks the seat up before building one, so the guarantee is made where it is true
   * and checked where it is used. This comment is what is left, and it is now the documentation of one
   * function rather than a promise made to every reader of the field.
   */
  readonly active: number;
  /**
   * The dealer as they stand — R6 dealt them two cards, and R12 means they will not touch them until
   * every player is done.
   *
   * A whole `Participant` even though half of it is not printed until the round ends. The cards are
   * here either way, and a `Hand` knows its own total, so there is nothing this declaration could
   * decline to know: what keeps the hole card hidden is `render.ts` choosing not to print it.
   */
  readonly dealer: Participant;
  /**
   * Where the round got to in the deck — the continuation, in one field. Carried as a cursor rather
   * than as a loose array and index because every function here either advances it or hands it on
   * whole, and splitting it apart only to put it back together made the concept vanish between the
   * two halves. Since it became a class, splitting it apart is not even expressible: the position is
   * private and there is no index to carry separately.
   *
   * A turn is a value handed to `main.ts` and handed back, and this field is why the cursor had to
   * stop mutating. Two turns holding one advancing cursor would make `applyPlayerAction` stop being a
   * function of its arguments, which is the whole of what F2's resumable round rests on.
   */
  readonly cursor: DeckCursor;
};

/**
 * A round that is over. The other half of `Round`, and the only one of the two that has a result.
 *
 * Declared rather than left inline beside `PlayerTurn`, so the two halves of the union are the same
 * kind of thing to a reader. It is not a parameter type anywhere — callers reach through it to
 * `result` — so nothing needed the name until the asymmetry became the thing worth fixing.
 */
export type SettledRound = {
  readonly status: "settled";
  readonly result: RoundResult;
};

/**
 * A round is either waiting on a player or over. There is no third state.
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
 * F8 is the first change that makes this genuinely reachable rather than theoretically so. Two hands
 * out of 52 cards could never exhaust a deck; seven players hitting into hard hands can. The rule did
 * not change — the table got big enough to test it.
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
 * Deal, and either settle on the dealer's blackjack or hand the round to the first player.
 *
 * A2: index 0 is the top of the deck and draws proceed forwards — the response is already shuffled,
 * so the list order is the deal order.
 *
 * F8: `playerNames` rather than one name. Seat order is argument order, and it decides who gets which
 * card, so it is not cosmetic on a fixed deck.
 */
export function startRound(deck: readonly Card[], playerNames: readonly string[]): Round {
  // `let`, and this is the bill for an immutable cursor: a loop cannot advance one without
  // reassigning it. This deal used to pay nothing for the alternating order F5 introduced, because
  // the cursor mutated and the loop could ignore it. The cost was never about the shape of a round
  // — it was about who was allowed to mutate what.
  let cursor = new DeckCursor(deck);

  // F5 + F8: a card to each player in seat order, then one to the dealer, twice — the real deal, not
  // R6's two-then-two. F5 wrote this as four `draw` calls for two hands; with N players it has to be
  // a loop, and the loop says the rule out loud: the deal goes round the table, not down it.
  //
  // Mutable bindings again, and the same bill for the same reason: `Hand.add` returns a new hand
  // rather than growing the one it was given, so a loop that deals cards has to reassign. What used
  // to stand here was the opposite trade — mutable `Card[]` locals that `push` and widen to
  // `readonly Card[]` on the way out. That still happens in `card.ts`, at the schema boundary; it
  // does not happen to a hand any more, because a hand is a `Hand` from the moment it is empty and
  // there is no array here for anyone to be holding.
  //
  // Each hand is carried *with* the name it belongs to rather than in a parallel array read back by
  // seat index. Two lists zipped by position is the pairing `noUncheckedIndexedAccess` objects to —
  // `playerHands[seat]` is a `Hand | undefined` no matter how obviously the lists match — and the
  // objection is worth taking rather than working around: the name and the cards were always one
  // thing, and putting them in one object says so and removes the lookup.
  const playerHands: readonly { readonly name: string; hand: Hand }[] =
    playerNames.map((name) => ({ name, hand: new Hand() }));
  let dealerHand = new Hand();
  for (let round = 0; round < CARDS_PER_HAND; round += 1) {
    for (const player of playerHands) {
      const [card, afterPlayer] = cursor.draw();
      player.hand = player.hand.add(card);
      cursor = afterPlayer;
    }
    const [dealerCard, afterDealer] = cursor.draw();
    dealerHand = dealerHand.add(dealerCard);
    cursor = afterDealer;
  }

  // Every hand is final as far as the deal is concerned, so all of them become participants here.
  const players = playerHands.map(({ name, hand }) => participant(name, hand));
  const dealer = participant(DEALER_NAME, dealerHand);

  // R7, R8, A4: the dealer's blackjack ends the round before anybody is asked anything, and everyone
  // at the table loses to it — R8 gives the dealer the win even against a player holding one too.
  //
  // A player's own blackjack is *not* handled here, and that is the F8 decision worth defending. With
  // one player it could settle the round; with several it settles only that seat, and the others still
  // have to play. So it moved to `decideOutcome`, where it costs one line and no extra state. The
  // consequence, stated: a player dealt 21 is still asked hit-or-stand rather than being paid out on
  // the spot. Real blackjack never asks them (F11).
  if (dealerHand.isBlackjack()) {
    return settle(dealer, allLose(players));
  }

  return advance(players, 0, dealer, cursor);
}

/**
 * Resume a round with the active player's decision.
 *
 * A `switch` with no `default`: a third `PlayerAction` would leave a path returning `undefined`, and
 * the declared return type is `Round`, so adding double-down or split (F7) fails to compile here until
 * this function accounts for it.
 *
 * Deliberately without the `assertNever` X3 gave `payout` in `table.ts`. The check is already made, by
 * the return type; what `assertNever` adds there is a better error message and a throw in place of an
 * implicit `undefined` feeding arithmetic. Neither applies here, so a call would be ceremony.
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
 * One more card for the active player.
 *
 * R11 + F8: a bust used to end the round, because the only player busting meant there was nobody left
 * to play. Now it ends *their* turn and the table moves on — the loss itself is not recorded here at
 * all, it is what `decideOutcome` reads off a bust hand once the dealer has finished.
 *
 * Surviving the card means another decision, not another card — a hand of 21 is not stood
 * automatically, because whether to stop is the player's question and not the program's.
 */
function hit(playerTurn: PlayerTurn): Round {
  // Two values, and neither of them a copy anybody had to remember to make: drawing from a cursor
  // produces the next cursor, and adding to a hand produces the next hand. Both leave the round the
  // caller is still holding exactly as it was. This used to be a line of spread syntax under a note
  // explaining why it was not a `push`.
  const [card, cursor] = playerTurn.cursor.draw();
  const active = activePlayer(playerTurn);
  const hand = active.hand.add(card);

  // `with` rather than assigning into a copy: it returns a new array with one element replaced, which
  // is exactly the sentence, and it cannot accidentally edit the array the caller is still holding.
  const players = playerTurn.players.with(playerTurn.active, participant(active.name, hand));

  // The seat only advances on a bust. A player who survives is asked again, with the card they earned.
  const next = hand.isBust() ? playerTurn.active + 1 : playerTurn.active;
  return advance(players, next, playerTurn.dealer, cursor);
}

/**
 * The active player is done. The next seat plays, or the dealer does.
 *
 * Nothing is drawn and nothing is copied — standing changes no hand and spends no card, so the players
 * and the cursor travel on exactly as they arrived. `advance` decides which of the two happens next.
 */
function stand(playerTurn: PlayerTurn): Round {
  return advance(
    playerTurn.players,
    playerTurn.active + 1,
    playerTurn.dealer,
    playerTurn.cursor,
  );
}

/**
 * F8: whoever is next, or nobody.
 *
 * The one place that knows the table is played in seat order and that the dealer follows the last
 * seat. Both ways a player's turn can end — standing, and busting — go through here, so "who is asked
 * next" is answered once rather than twice.
 *
 * It is also the only place a `PlayerTurn` is built, which is what makes `PlayerTurn.active` a valid
 * index: this function looks the seat up and hands the round to the dealer when there is nobody
 * there, so no turn is ever constructed around an index past the last seat.
 *
 * `players.at(next)` rather than `next < players.length` and then indexing, which is the same
 * correction `DeckCursor.draw` needed and for the same reason: TypeScript narrows nothing across a
 * length comparison, so under `noUncheckedIndexedAccess` the element still arrives as
 * `Participant | undefined` and the length test reads as a branch the compiler believes is dead. Ask
 * for the seat, and let its absence *be* the end of the table. One check instead of two, and the
 * `undefined` branch is a real case rather than an assertion.
 */
function advance(
  players: readonly Participant[],
  next: number,
  dealer: Participant,
  cursor: DeckCursor,
): Round {
  if (players.at(next) === undefined) {
    return dealerPlays(players, dealer, cursor);
  }
  return turn(players, next, dealer, cursor);
}

/**
 * F8: the seat a turn is waiting on.
 *
 * The one place `PlayerTurn.active` is spent. `hit` needs the hand being played and `main.ts` needs
 * the name to prompt; both used to index `players` themselves, which meant the invariant on `active`
 * was a promise made separately to each of them. It is made once here instead.
 *
 * *Handled rather than asserted*, which is `parseDeck`'s phrase for the same situation in `card.ts`:
 * a failed Zod parse always carries an issue, and it checks anyway. The branch cannot be taken —
 * `advance` is the only constructor of a `PlayerTurn` and it looks the seat up first — and it is
 * written out rather than silenced with a `!`, because a `!` would put the reasoning back in prose
 * and leave nothing behind if the reasoning ever stopped being true.
 */
export function activePlayer(playerTurn: PlayerTurn): Participant {
  const player = playerTurn.players.at(playerTurn.active);
  if (player === undefined) {
    throw new Error(`no player at seat ${playerTurn.active}`);
  }
  return player;
}

/**
 * Every player has finished, so the dealer plays and the round ends here.
 *
 * F3: the dealer draws to 16 and stands on 17, which is the real rule and not R13's. The difference is
 * not a detail — R13's dealer reads the player's total and draws until it beats it, and F8 is where
 * that rule stops being expressible at all: against four players there is no "the player" to beat. A
 * dealer playing their own hand needs no such reference, which is why F3 had to land first.
 *
 * The dealer plays even when every player has already busted. Real casinos would not bother, and it
 * changes no outcome — R11 loses a bust hand whatever the dealer ends on — so the branch that would
 * skip it buys nothing but a branch.
 */
function dealerPlays(
  players: readonly Participant[],
  dealerAtDeal: Participant,
  cursorAtTurn: DeckCursor,
): SettledRound {
  // Two mutable bindings, and no copy. The hand the turn was holding is adopted as it stands rather
  // than duplicated, because `add` cannot write to it — a paragraph used to stand here explaining
  // that a `Card[]` had to be copied out of a `readonly Card[]` before the loop could `push` onto
  // it, and that the copy was compulsory rather than remembered. There is nothing to copy and
  // nothing to remember: both bindings below are reassigned to values the operations returned, and
  // the round that produced them is untouched.
  let cursor = cursorAtTurn;
  let dealerHand = dealerAtDeal.hand;

  // A13: the condition is tested before drawing. A do-while would deal a card to a dealer who is
  // already standing — with a hand of 17 dealt outright, that is a card they never earned.
  while (dealerHand.score < DEALER_STANDS_AT) {
    const [card, next] = cursor.draw();
    dealerHand = dealerHand.add(card);
    cursor = next;
  }

  // The dealer's hand stops changing here, so this is where it becomes a participant.
  const dealer = participant(DEALER_NAME, dealerHand);
  return settle(
    dealer,
    players.map((player) => withOutcome(player, decideOutcome(player, dealer))),
  );
}

/**
 * F3, F4, F8: how one player's round ended, once both they and the dealer have stopped drawing.
 *
 * The only place in the program that compares two hands, and it runs once per seat. The order of the
 * clauses is the rules, so it is load-bearing rather than stylistic:
 *
 * - R11 first, because a bust player loses even to a dealer who also busts. Putting the dealer's bust
 *   first would hand the round to someone who was already out of it.
 * - R7 second. A dealer holding a blackjack settled the round in `startRound`, so a player's blackjack
 *   reaching this line beats whatever the dealer built — including a three-card 21, which a plain
 *   comparison would call a push.
 * - The dealer's bust next. F3 is what made this reachable: under R13 a bust dealer was always *also*
 *   strictly ahead of the player, so the case collapsed into the comparison. A dealer standing on 17
 *   can bust with the player's total having played no part in it.
 * - Then the totals, and a `push` when they are level — F4, and unreachable before F3 for the same
 *   reason. It was deferred rather than written speculatively precisely because it would have been
 *   dead code with no way to test it.
 */
function decideOutcome(player: Participant, dealer: Participant): Outcome {
  if (player.hand.isBust()) {
    return "lose";
  }
  if (player.hand.isBlackjack()) {
    return "win";
  }
  if (dealer.hand.isBust()) {
    return "win";
  }

  // Past both bust checks neither total is above 21, so a plain comparison decides it.
  if (player.hand.score > dealer.hand.score) {
    return "win";
  }
  if (player.hand.score < dealer.hand.score) {
    return "lose";
  }
  return "push";
}

/**
 * R8, A4: everybody loses. The dealer's blackjack is the one ending that needs no comparison, because
 * it beats every hand at the table by rule rather than by total.
 *
 * Written as a function so `startRound` reads as the rule it is applying, and so the `Outcome` literal
 * is checked against `withOutcome`'s parameter rather than widening to `string` on its way in.
 */
function allLose(players: readonly Participant[]): readonly SettledPlayer[] {
  return players.map((player) => withOutcome(player, "lose"));
}

/**
 * A round waiting on a player.
 *
 * Takes participants rather than names and hands, which is the rule the whole file follows: a hand
 * becomes a `Participant` at the moment it stops changing, and travels as one from there. It used to
 * be worth adding that this is what keeps a hand many states share — the dealer's, and every player
 * who is not the active one — scored once rather than once per turn of the round. That is now a
 * property of `Hand` rather than of this function's parameter list.
 *
 * The cursor is stored as given, and nothing has to be said about that any more. It used to need a
 * paragraph — why a defensive copy here would guard against nothing, and why that was a caller-side
 * invariant this function could not enforce. An immutable cursor has no such invariant to state.
 */
function turn(
  players: readonly Participant[],
  active: number,
  dealer: Participant,
  cursor: DeckCursor,
): PlayerTurn {
  return { status: "player-turn", players, active, dealer, cursor };
}

/**
 * A round that is over.
 *
 * The only place a `RoundResult` is built, so the two ways a round can end cannot disagree about the
 * *shape* of one — the field order, and `Round`'s settled tag. What they legitimately differ on is how
 * the outcomes were arrived at, which is why those arrive as an argument: `startRound` knows R8 made
 * everyone a loser, and `dealerPlays` compared each seat. Re-deriving either here would be a second
 * opinion.
 */
function settle(dealer: Participant, players: readonly SettledPlayer[]): SettledRound {
  return { status: "settled", result: { dealer, players } };
}

/**
 * A name and the hand in front of it.
 *
 * A return and nothing else, where it used to be a return plus a call to `score`. That call was the
 * convention `Hand` retired: this was the one place a participant got built, so it was the one place
 * the total could be got right — a guarantee resting on nobody building one any other way. Nothing
 * rests on that now, because there is no total to get wrong.
 */
function participant(name: string, hand: Hand): Participant {
  return { name, hand };
}

/**
 * The same player, settled.
 *
 * `Participant` in, `SettledPlayer` out, which is the type-level statement of what settling *is*:
 * everything the participant was, plus how it ended. It is the only place a `SettledPlayer` comes
 * from, so the two ways a round can end cannot disagree about what a settled seat looks like.
 *
 * There used to be a paragraph here explaining that this was *"the only place `outcome` is ever
 * written, which is what keeps the optional field honest"*. There is no optional field left to keep
 * honest: the type says a settled player has an outcome, and this is the function that produces one.
 * The copy stands for the reason it always did — every field is `readonly`, so editing the
 * participant it was handed does not compile.
 */
function withOutcome(player: Participant, outcome: Outcome): SettledPlayer {
  return { ...player, outcome };
}
