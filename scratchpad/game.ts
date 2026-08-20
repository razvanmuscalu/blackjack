// FORK 1 (a) — one round of blackjack as a state machine. See README.md in this folder for why.
//
// This module is the fork's only disagreement with `src/`: the round is a value with a `phase`, and
// `step` is a total function from one state to the next. Everything else the program needs — parsing
// the command line, fetching the deck, scoring a hand, printing a line — is imported from `src/`
// unchanged, because none of it has an opinion about the shape of a round.
//
// Pure: no I/O, no clock, no randomness. The conversion at the bottom (`toResult`) is the seam back
// to the shared vocabulary, so `src/render.ts` formats this fork's output with the same code it
// formats the submission's.
//
// There used to be a second conversion, `toPlayerTurn`, because `renderPlayerTurn` demanded a whole
// `src` `PlayerTurn` to print a live table. It is gone: that formatter now asks for the dealer, the
// seats and the active index, which a `"player-turn"` state already is. A machine state satisfying a
// formatter's contract with no adapter in between is this shape working, rather than being worked
// around.

import { type Card } from "../src/card.ts";
import { isBlackjack, isBust, score } from "../src/hand.ts";
import {
  type Outcome,
  type Participant,
  type PlayerAction,
  type RoundResult,
  DeckExhaustedError,
} from "../src/game.ts";

// The cursor used to be borrowed from `src/game.ts`, with its reason discarded: it existed there
// *because* `draw` advances it in place, nothing here mutated one, and the record still fitted
// exactly. The note said that was the point — "how far into the deck we are" is a concept both
// designs have, and only one of them needed an object to express it.
//
// That borrow ended the moment the concept stopped being a record. `src/` made its cursor a class to
// put the *"never shared"* rule inside the type, and a class is a shape **plus a policy**: its `draw`
// advances the receiver and hands back a card, while the one below advances nothing and hands back a
// cursor. A shape can be shared by two designs that use it differently. A policy they disagree about
// cannot be, and there is no version of this type that serves both — one offering `draw()` and
// `next()` together would be a class with no invariant at all, which is the whole of what a class is
// for.
//
// So the fork now declares its own, and the ledger is the finding: encapsulation bought locality and
// spent reuse. What survived the split is `DeckExhaustedError`, still imported above — running out of
// cards is the same failure under either design, because an error carries no policy to disagree with.

/**
 * A position in the deck. Immutable: drawing returns the card and a *new* cursor, and the one drawn
 * from stays valid at its old position.
 *
 * The asymmetry with `MutableDeckCursor` is deliberate and is the more interesting half of doing this
 * twice. That one hides both fields behind `#`; this one leaves them public and `readonly`. **Privacy
 * is a response to mutation.** There is no invariant here for a caller to break — no position to
 * advance underneath somebody, nothing to copy before use — so hiding the fields would be protecting
 * a value that cannot be damaged. It is the same reason a Scala case class exposes what it holds.
 *
 * The honest footnote: this used to have a second justification, that `toPlayerTurn` legitimately read
 * both fields. That function is gone, and with it the last external reader — so "hide them anyway, no
 * caller needs them" is now available and is a fair position. Left public because the principle is the
 * point rather than the surface area: the difference between these two classes should be the policy
 * that forced them apart, and privacy is downstream of that policy rather than a second choice.
 *
 * Which is the result worth carrying out of the experiment: the fork that never needed the mutation
 * is the one the class helps *more*. `src/`'s class names its rule and still cannot enforce it —
 * private fields do not stop two callers sharing one cursor. Here the rule does not exist to enforce.
 * A class earns its keep by what it forbids, and immutability forbids more than privacy does.
 *
 * `readonly` is a compile-time promise and nothing more: it stops the fields being reassigned, not
 * `deck.push(card)`. That is the same discipline already governing the `hand` arrays inside the
 * participants below, and claiming a deeper guarantee on this one field would be claiming something
 * its neighbours do not have.
 */
class ImmutableDeckCursor {
  readonly deck: Card[];
  readonly drawn: number;

  // Two assignments rather than parameter properties: `erasableSyntaxOnly` is on in `tsconfig.json`,
  // because Node strips types rather than compiling them, and a parameter property is syntax that has
  // to be transformed. Both forks pay this, so it is a fact about the runtime rather than the design.
  constructor(deck: Card[], drawn = 0) {
    this.deck = deck;
    this.drawn = drawn;
  }

  /**
   * A8, in the one place a card is taken. Returns the card and the advanced cursor.
   *
   * This is `drawFrom` from before the split, moved onto the thing it was already the only operation
   * on — which is all becoming a class amounted to here. The tuple is what makes the round immutable:
   * a caller cannot take a card without also being handed the position that taking it produced, and
   * cannot forget to keep it.
   */
  draw(): [Card, ImmutableDeckCursor] {
    if (this.drawn >= this.deck.length) {
      throw new DeckExhaustedError(this.deck.length);
    }
    return [this.deck[this.drawn], new ImmutableDeckCursor(this.deck, this.drawn + 1)];
  }
}

// The three constants below are redeclared rather than imported. `src/game.ts` keeps its copies
// private, and exporting them so a design proposal sitting beside the program can reach them would be
// the proposal changing the submission.
//
// The cost, stated plainly. It is still three constants, but F8 improved their composition: `PUSH` has
// gone — a push is an `Outcome` now, so the fork no longer duplicates a piece of *user-visible output*
// — and `CARDS_PER_HAND` has arrived in its place. All three that remain are rules, and a rule drifting
// from `src/` means the two forks stop playing the same game for no reason a reader of either file would
// see. Still the right call *here*, because the fork is a proposal and not a module anyone depends on.

/** A12: the dealer's name. */
const DEALER_NAME = "Dealer";

/** F3: the dealer draws to 16 and stands on 17 — their own total, not the player's. */
const DEALER_STANDS_AT = 17;

/** R6: everyone is dealt two cards before anybody decides anything. */
const CARDS_PER_HAND = 2;

// `PlayerAction` is imported rather than redeclared, and F8 added `Outcome` to the same list — it added
// `PlayerResult` too, until that type was merged into `Participant`. The two forks disagree about the
// *shape* of a round, not about the vocabulary of one — a
// second `"hit" | "stand"` here would be a difference that means nothing, and the first thing to drift
// when F7 adds double-down.

// ---------------------------------------------------------------------------------------------
// The state
// ---------------------------------------------------------------------------------------------

// Everything every phase needs. The cursor travels *inside* the state — that is the price of `step`
// being total: it cannot close over a `draw()` the way a single `playRound` function can.
// `src/game.ts` pays a smaller version of the same price post-F2, where its own cursor became a field
// on the turn it hands back.
//
// `readonly cursor` is now belt and braces: the field cannot be replaced here, and the cursor it
// holds cannot be advanced anywhere. Before the split this line was the only thing standing between
// the fork and a mutable type it had borrowed.
//
// The sides are `Participant`s rather than a name and a `Card[]` — the same vocabulary `src/game.ts`
// settles into, for the same reason `PlayerAction` is imported rather than redeclared. That prediction
// paid off in F8 exactly as written: "several players" is `Participant[]` and nothing else, where a name
// list beside a hand list would have been two things nothing keeps in step.
//
// The trade, stated because it is the one thing this shape gives up: `score` is *derived*, so unlike a
// bag of `Card[]`s a state can now be internally inconsistent — a hand and a total that disagree. What
// guards that is `participant` at the bottom of this file being the only thing that computes a total,
// so a state is honest as long as every transition builds its sides through it. That is a convention,
// not something the type enforces, and it is the price of the guard on `stepDealerTurn` being a field
// read rather than a scoring pass.
type RoundContext = {
  readonly cursor: ImmutableDeckCursor;
  /** F8: every seat, in the order they were dealt and the order they act. */
  readonly players: Participant[];
  readonly dealer: Participant;
};

// A union on `phase`, deliberately — NOT `{ phase: Phase; active: number | undefined }`.
//
// This is the answer to the obvious objection ("you've traded four `return`s for a nullable field").
// Whose turn it is exists only in the state that has a turn, so nothing downstream needs a non-null
// assertion or an "unreachable" throw to read it. The compiler enforces the thing the four returns
// enforced structurally.
//
// F2 added no member here, which is the point worth making out loud: giving the player the choice
// did not give the round a new phase. `"player-turn"` already existed as the moment between the
// deal and the dealer; all that changed is *who* decides what happens next in it.
//
// F8 added no member either, and one field: `active`, on the one phase that is waiting for somebody.
// The alternative, one context with `active` nullable throughout, would put it on `"dealing"`, where it
// means nothing.
//
// The settled state carries nothing extra at all, and that is a *loss* worth reading carefully, because
// it used to be this comment's best example. It held `winner: string`, then F8's `results:
// PlayerResult[]` — a field that existed only in the phase that had decided something, so `toResult`
// could read it without proving anything. Merging `PlayerResult` into `Participant` moved that datum onto
// the seats: settling now replaces `players` with the same participants carrying an `outcome`, and the
// phase no longer witnesses that they have one. The nullability did not go away, it moved out of the
// union and into `Participant.outcome`, where the compiler cannot tie it to a phase.
//
// What that costs, concretely: a hand-built `{ phase: "settled", players: [alice, bob], ... }` whose
// seats have no outcomes type-checks, and `render.ts` prints each of them a column short. The version
// that could not come apart that way was two types; this is one type and a convention. The alternative
// kept here would have been a `results: Participant[]` beside `players: Participant[]` — two fields of
// the same type holding the same seats — which is worse than either.
export type RoundState =
  | ({ phase: "dealing" } & RoundContext)
  | ({ phase: "player-turn"; active: number } & RoundContext)
  | ({ phase: "dealer-turn" } & RoundContext)
  | ({ phase: "settled" } & RoundContext);

/** The one state that waits on a human. */
export type PlayerTurnState = Extract<RoundState, { phase: "player-turn" }>;

/** The one state whose seats carry outcomes — a fact about how it was built, not about its type. */
export type SettledState = Extract<RoundState, { phase: "settled" }>;

/**
 * A round before anything has happened to it. The deck is already shuffled (R1–R3).
 *
 * Every side starts as a participant holding nothing. `score([])` is 0, so an undealt table is a
 * consistent state rather than a special case the transitions have to know about — and F8 did not
 * change that: an undealt table of four is four such participants.
 */
export function initialState(deck: Card[], playerNames: string[]): RoundState {
  return {
    phase: "dealing",
    cursor: new ImmutableDeckCursor(deck),
    players: playerNames.map((name) => participant(name, [])),
    dealer: participant(DEALER_NAME, []),
  };
}

// ---------------------------------------------------------------------------------------------
// The transition
// ---------------------------------------------------------------------------------------------

/**
 * One transition. Total: every phase has a case, and `"settled"` is a fixed point.
 *
 * F2: `action` is the whole of the seam. It is optional because three of the four phases advance
 * on their own and asking their callers for a decision they cannot make would be theatre — and
 * because a `"player-turn"` stepped *without* one has a meaningful answer, below.
 *
 * The looseness is real and worth owning: nothing stops `step(dealingState, "hit")`, and the
 * action is silently dropped. The alternative was an explicit input union — `{ kind: "advance" } |
 * { kind: "action"; action }` — which makes "this transition needs a decision" un-ignorable and
 * costs a wrapper at every autonomous call site. For a four-phase machine with one interactive
 * phase, the wrapper is the larger of the two prices.
 *
 * A8 lives in `drawFrom` below — a state that needs a card it cannot have still throws, because
 * "the deck ran out" is not a phase the round can legitimately rest in.
 */
export function step(state: RoundState, action?: PlayerAction): RoundState {
  switch (state.phase) {
    case "dealing":
      return stepDealing(state);
    case "player-turn":
      return stepPlayerTurn(state, action);
    case "dealer-turn":
      return stepDealerTurn(state);
    case "settled":
      return state;
  }
}

/**
 * F5 + F8 + R7 + R8 + A4: deal the table, then either settle on the dealer's blackjack or hand over to
 * the first seat.
 *
 * **This transition is where F8 cost the fork more than it cost `src/`, and it is the honest headline of
 * doing the item twice.** The four cards used to be a cursor threaded through four `const`s, which was
 * the fork at its best: immutable, every draw a value, the alternation visible in which side each one
 * bound to. Two hands is the largest table that shape fits. `2 * (n + 1)` draws need a loop, an
 * immutable cursor cannot be advanced by a loop without reassignment, and so this function now keeps a
 * `let cursor` and pushes into arrays — local mutation, inside the one transition that used to be held
 * up as proof the machine did not need any.
 *
 * `src/game.ts` paid nothing for the same change. Its cursor is mutable *by design* — `draw` advances
 * it in place — so its deal went from four `draw` calls to a loop of `draw` calls and stopped there.
 * The fork's advantage here was real at two hands and is gone at four.
 *
 * The version that would have kept it: `"dealing"` as a self-transition, one card per `step`, with a
 * counter saying how many have gone out — the shape `"dealer-turn"` already has. That keeps every draw a
 * value, needs no `let`, and would finally let the tracer *show* F5's alternation instead of skipping
 * over it. Declined here as a larger change to what this fork is than F8 asked for, but it is the answer
 * if the deal is ever the thing under discussion. (The `withCard` comment at the bottom of this file
 * predicted this, from the other direction.)
 */
function stepDealing(state: RoundState): RoundState {
  // F5 + F8: a card to each seat in order, then one to the dealer, twice — the real deal, not R6's
  // two-then-two. On a fixed deck this is not cosmetic: it changes which cards each side receives, and
  // so the outcome. The loop nesting *is* the rule — the deal goes round the table, not down it.
  let cursor = state.cursor;
  const hands: Card[][] = state.players.map(() => []);
  const dealerHand: Card[] = [];
  for (let round = 0; round < CARDS_PER_HAND; round += 1) {
    for (const hand of hands) {
      const [card, next] = cursor.draw();
      hand.push(card);
      cursor = next;
    }
    const [card, next] = cursor.draw();
    dealerHand.push(card);
    cursor = next;
  }

  // Each side is scored once here, from the two cards it was dealt. The names come off the participants
  // that were already in the state — `initialState` put them there, holding nothing.
  const dealt = {
    ...state,
    cursor,
    players: state.players.map((player, seat) => participant(player.name, hands[seat])),
    dealer: participant(DEALER_NAME, dealerHand),
  };

  // R7, R8, A4: the dealer's blackjack ends the round before anybody is asked anything, and every seat
  // loses to it — R8 gives the dealer the win even against a player holding one too. A round can be over
  // before the machine ever waits, which is the branch `main.ts` checks before it opens stdin.
  //
  // A player's own blackjack is not settled here, and that is F8's decision rather than the fork's: with
  // one player it could end the round, with four it ends one seat and the others still have to play. So
  // it moved to `decideOutcome`, where it costs one clause and no new phase. The consequence — a player
  // dealt 21 is still asked — is F11.
  if (isBlackjack(dealt.dealer.hand)) {
    return { ...dealt, phase: "settled", players: allLose(dealt.players) };
  }

  return { ...dealt, phase: "player-turn", active: 0 };
}

/**
 * F2: the player's decision, applied. R10 is gone — the fixed "draw until 17" rule was deleted
 * rather than kept as a default, for the reason `src/game.ts` gives: two ways to play one round is
 * two things to explain.
 *
 * Three exits, and the first is the one F2 added. Stepped with no action, this returns the state it
 * was given: `"player-turn"` becomes a second fixed point beside `"settled"`, and the machine says
 * "I am waiting" in the only vocabulary it has. The driver then needs no separate notion of where
 * the decision points are — it discovers them by trying to advance and getting nowhere.
 */
function stepPlayerTurn(state: PlayerTurnState, action?: PlayerAction): RoundState {
  if (action === undefined) {
    return state;
  }
  if (action === "stand") {
    return handOver(state, state.players, state.cursor, state.active + 1);
  }

  const [card, cursor] = state.cursor.draw();
  const players = state.players.with(state.active, withCard(state.players[state.active], card));

  // R11 + F8: a bust used to be a `"settled"` state, because the only player busting left nobody to
  // play. Now it is a seat ending, so it goes through `handOver` like a stand does, and the loss is not
  // recorded anywhere — it is what `decideOutcome` reads off a bust hand once the dealer has finished.
  if (isBust(players[state.active].hand)) {
    return handOver(state, players, cursor, state.active + 1);
  }

  // Surviving the card means another decision, not another card — and 21 is not stood
  // automatically. Whether to stop is the player's question now, and a machine that answered it
  // for them would have quietly reinvented R10.
  return { ...state, phase: "player-turn", cursor, players };
}

/**
 * F8: the round moves on — to the next seat, or to the dealer.
 *
 * The one place that knows the table is played in seat order and that the dealer follows the last seat.
 * Both ways a seat ends, standing and busting, come through here.
 *
 * `src/game.ts` has this function and calls it `advance`. The name is taken here by the *driver* — the
 * thing that runs the machine to the next point a human is needed — so the two designs have the same
 * concept under two names, which is worth knowing when reading them side by side. It also says something
 * about the shapes: in `src/` "who is next" is the only kind of advancing there is, while here it is one
 * transition among four and the driver is the thing that advances.
 */
function handOver(
  state: PlayerTurnState,
  players: Participant[],
  cursor: ImmutableDeckCursor,
  next: number,
): RoundState {
  if (next < players.length) {
    return { ...state, phase: "player-turn", active: next, players, cursor };
  }
  return { ...state, phase: "dealer-turn", players, cursor };
}

/**
 * F3 + A13: draw one card while under 17, else settle.
 *
 * The `while` loop `src/game.ts` writes is a self-transition here — `step` returning
 * `"dealer-turn"` again — which is what makes each of the dealer's cards an observable state. The
 * cost is that the termination argument leaves the function: there is no loop to read, only a
 * driver that trusts this to make progress.
 *
 * F3 makes that cost cheaper to bear, which is the interesting half of doing this change twice. Under
 * R13 the transition made progress only because the player's total was bounded by R12 — the argument
 * for why an absent loop terminates reached outside this phase for its premise, which is the worst
 * possible combination. Now the dealer's total rises by at least 2 a card toward a fixed 17, so the
 * self-transition terminates for a reason wholly contained in the two lines above it. The fork's stated
 * cost is unchanged; what it costs to *reason about* went down.
 */
function stepDealerTurn(state: RoundState): RoundState {
  // The guard reads a field rather than calling `score`: the total came with the state, put there by
  // whichever transition last dealt this side a card.
  if (state.dealer.score < DEALER_STANDS_AT) {
    const [card, cursor] = state.cursor.draw();
    return { ...state, phase: "dealer-turn", cursor, dealer: withCard(state.dealer, card) };
  }

  // F8: one comparison per seat, against the hand the dealer has just finished. The dealer plays even
  // when every seat has busted — R11 loses a bust hand whatever the dealer ends on, so the branch that
  // would skip this phase buys nothing but a branch, and it would cost the tracer the dealer's cards.
  return {
    ...state,
    phase: "settled",
    players: state.players.map((player) =>
      withOutcome(player, decideOutcome(player, state.dealer)),
    ),
  };
}

/**
 * F3, F4, F8: how one seat's round ended, once it and the dealer have both stopped drawing.
 *
 * **Still identical to `src/game.ts`'s, line for line, and F8 is what makes that worth saying.** The
 * observation survived the item that changed both files most: settling was never what the two shapes
 * disagreed about, so widening the table changed how many times this runs and nothing about what it is.
 * A function that sees one seat and one dealer cannot tell which design it is in — which is the sharpest
 * available statement of where the fork's difference actually lives.
 *
 * The clause order is the rules, so it is load-bearing rather than stylistic:
 *
 * - R11 first, because a bust player loses even to a dealer who also busts. It is also not an
 *   optimisation of the comparisons below: a bust hand is over 21, so `player.score > dealer.score`
 *   would be true and would award them a round they were already out of.
 * - R7 second. A dealer holding a blackjack settled the round back in `stepDealing`, so a player's
 *   blackjack reaching this line beats whatever the dealer built — including a three-card 21, which a
 *   plain comparison would call a push.
 * - The dealer's bust next. F3 is what made this reachable: under R13 a bust dealer was always *also*
 *   strictly ahead of the player, so the case collapsed into the comparison.
 * - Then the totals, and a push when they are level — F4, unreachable before F3 for the same reason.
 */
function decideOutcome(player: Participant, dealer: Participant): Outcome {
  if (isBust(player.hand)) {
    return "lose";
  }
  if (isBlackjack(player.hand)) {
    return "win";
  }
  if (isBust(dealer.hand)) {
    return "win";
  }

  if (player.score > dealer.score) {
    return "win";
  }
  if (player.score < dealer.score) {
    return "lose";
  }
  return "push";
}

/**
 * R8, A4: everybody loses. The dealer's blackjack is the one ending that needs no comparison, because it
 * beats every hand at the table by rule rather than by total.
 *
 * Mirrors `src/game.ts`'s helper of the same name, and exists for the same second reason: the `Outcome`
 * literal is checked against `withOutcome`'s parameter rather than widening to `string` on its way in.
 */
function allLose(players: Participant[]): Participant[] {
  return players.map((player) => withOutcome(player, "lose"));
}

/**
 * Run the machine as far as it goes on its own: to `"settled"`, or to the player's decision.
 *
 * The counterpart of `"player-turn"` being a fixed point, and the reason the two costs F2 added are
 * survivable — "made no progress" and "needs a human" are the same observation to `step`, so
 * exactly one function is allowed to know the difference, and it says so in its return type. Every
 * driver starts here, and is then a loop over decisions rather than a loop over transitions.
 */
export function advance(state: RoundState): PlayerTurnState | SettledState {
  let current = state;
  while (current.phase !== "settled" && current.phase !== "player-turn") {
    current = step(current);
  }
  return current;
}

// ---------------------------------------------------------------------------------------------
// Out of the fork's shape, into the shared vocabulary
// ---------------------------------------------------------------------------------------------

/**
 * The finished round, as `src/render.ts` wants it.
 *
 * Two fields off the context, and nothing else: once `Participant` carries the outcome, a settled state
 * *is* a `RoundResult` plus a phase tag and a spent cursor.
 *
 * Still no non-null assertion — but for a weaker reason than before. It used to be that only the
 * `"settled"` member had the outcomes, so the phase proved they were there. Now the outcomes are optional
 * fields on the seats, so what this function relies on is that `stepDealerTurn` and `stepDealing` are the
 * only two things that build a `"settled"` state and both put an outcome on every seat. A convention,
 * checked by nobody.
 */
export function toResult(state: SettledState): RoundResult {
  return { dealer: state.dealer, players: state.players };
}

/** The one place a hand is scored, so no two states can disagree about a total. */
function participant(name: string, hand: Card[]): Participant {
  return { name, hand, score: score(hand) };
}

/**
 * A side with one more card, re-scored.
 *
 * Worth being accurate about what this is for, because the obvious answer is wrong. It is not what
 * keeps `Participant.score` honest — `participant` above is, being the only thing that computes a
 * total, and inlining `participant(state.player.name, [...state.player.hand, card])` at both call
 * sites would be exactly as correct. Nor does it enforce anything: a call site can still spread
 * `{ ...state.player, hand: [...] }` and keep the stale score. No helper here can prevent that.
 *
 * What it does buy is that `name` and `hand` come from the *same* side. Inlined, they are two
 * independent arguments, and `participant(state.player.name, [...state.dealer.hand, card])` compiles.
 * This fork appends to both sides, in two different transitions, so that mismatch is reachable here in
 * a way it is not in `src/game.ts`, where only `hit` ever grows a hand and the function it sits in
 * names whose it is.
 *
 * A thin reason for a helper, and it is a fair thing to be challenged on. F5 landed as a reorder of the
 * four draws and did *not* strengthen it: the deal was still one transition building both sides at once,
 * so the append sites stayed at two.
 *
 * F8 strengthened it from an unexpected direction. The player's side is now reached by index —
 * `withCard(state.players[state.active], card)` — so the mismatch this guards against has grown a third
 * way to happen: not just the wrong *side*, but the right side at the wrong *seat*. Passing a name and a
 * hand separately would let `participant(state.players[0].name, [...state.players[1].hand, card])`
 * compile, and with four seats that is no longer a contrived mistake.
 *
 * The version that would make this the only way a hand ever grows is still the same one: dealing card by
 * card, as a `"dealing"` self-transition, so the deal appends through here too and the tracer records
 * F5's alternation the way it already records the dealer's draws. F8 made the case for it stronger — see
 * `stepDealing`, which now keeps a `let` — and it is still not written here.
 */
function withCard(side: Participant, card: Card): Participant {
  return participant(side.name, [...side.hand, card]);
}

/**
 * The same seat, with how its round ended. Mirrors `src/game.ts`'s helper of the same name.
 *
 * The only place `outcome` is written in this file, which is the whole of what keeps the optional field
 * honest here: a participant has one exactly when a transition into `"settled"` put it there. Note what
 * it does *not* do — go through `participant`, and so re-score the hand. The hand is not changing, and
 * re-scoring it would make settling look like dealing.
 */
function withOutcome(player: Participant, outcome: Outcome): Participant {
  return { ...player, outcome };
}

// ---------------------------------------------------------------------------------------------
// The tracer — the selling point, used rather than claimed
// ---------------------------------------------------------------------------------------------

/**
 * Every state a round passed through, given the decisions the players made — in seat order, as `step`
 * consumed them.
 *
 * Free once `step` exists, and it lives here rather than in a module of its own because ten lines
 * over the machine are not a layer — it would earn a file the day something (a `--verbose`
 * renderer, a regression harness) consumed it.
 *
 * Note what it records that `src/game.ts` structurally cannot: the deal and each of the dealer's
 * draws. The submission can reconstruct the player's side from the turns it hands back, but its
 * other two phases are never values, so they can never be looked at. That gap is the whole of what
 * this fork is still buying, post-F2.
 *
 * Uses `step` directly rather than `advance`, because the autonomous transitions `advance` exists
 * to skip past are exactly the ones worth recording.
 */
export function states(deck: Card[], playerNames: string[], actions: PlayerAction[]): RoundState[] {
  let current: RoundState = initialState(deck, playerNames);
  const trace: RoundState[] = [current];

  const runToDecision = (): void => {
    while (current.phase !== "settled" && current.phase !== "player-turn") {
      current = step(current);
      trace.push(current);
    }
  };

  runToDecision();
  for (const action of actions) {
    if (current.phase !== "player-turn") {
      // Decisions left over: the round ended before the script ran out. Not an error — the
      // trajectory recorded is still the one that happened.
      break;
    }
    current = step(current, action);
    trace.push(current);
    runToDecision();
  }

  return trace;
}
