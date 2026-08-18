// FORK 1 (a) — one round of blackjack as a state machine. See README.md in this folder for why.
//
// This module is the fork's only disagreement with `src/`: the round is a value with a `phase`, and
// `step` is a total function from one state to the next. Everything else the program needs — parsing
// the command line, fetching the deck, scoring a hand, printing a line — is imported from `src/`
// unchanged, because none of it has an opinion about the shape of a round.
//
// Pure: no I/O, no clock, no randomness. The two conversions at the bottom (`toResult`,
// `toPlayerTurn`) are the seam back to the shared vocabulary, so `src/render.ts` formats this fork's
// output with the same code it formats the submission's.

import { type Card } from "../src/card.ts";
import { isBlackjack, isBust, score } from "../src/hand.ts";
import {
  type DeckCursor,
  type Participant,
  type PlayerAction,
  type PlayerTurn,
  type RoundResult,
  DeckExhaustedError,
} from "../src/game.ts";

// `DeckCursor` is borrowed with its reason discarded, and that is worth saying out loud. It exists
// in `src/game.ts` *because* `draw` advances it in place — JavaScript gives a callee no way to
// advance a caller's number, so a position in the deck had to become an object there. Nothing here
// mutates one; `drawFrom` returns a new cursor and the old one stays valid. The type still fits
// exactly, which is the point: "how far into the deck we are" is a concept both designs have, and
// only one of them needed an object to express it.

// The three constants below are redeclared rather than imported. `src/game.ts` keeps its copies
// private, and exporting them so a design proposal sitting beside the program can reach them would be
// the proposal changing the submission.
//
// The cost, stated plainly because it grew: `PUSH` is user-visible output and `DEALER_STANDS_AT` is a
// rule. If either drifts from `src/`, the two forks stop playing the same game — and, worse, print
// differently — for no reason a reader of either file would see. One string was a rounding error; three
// constants, two of them load-bearing, is the point at which the no-export rule has a real price. It is
// still the right call *here*, because the fork is a proposal and not a module anyone depends on.

/** A12: the dealer's name. */
const DEALER_NAME = "Dealer";

/** F3: the dealer draws to 16 and stands on 17 — their own total, not the player's. */
const DEALER_STANDS_AT = 17;

/** F4: what `winner` says when the round ended level. Nobody won. */
const PUSH = "Push";

// `PlayerAction` is imported rather than redeclared. The two forks disagree about the *shape* of a
// round, not about the vocabulary of one — a second `"hit" | "stand"` here would be a difference
// that means nothing, and the first thing to drift when F7 adds double-down.

// ---------------------------------------------------------------------------------------------
// The state
// ---------------------------------------------------------------------------------------------

// Everything every phase needs. The cursor travels *inside* the state — that is the price of `step`
// being total: it cannot close over a `draw()` the way a single `playRound` function can.
// `src/game.ts` pays a smaller version of the same price post-F2, where the same `DeckCursor` became
// a field on the turn it hands back.
//
// `readonly cursor`, not `Readonly<DeckCursor>`: the field cannot be replaced, and the discipline
// about not editing what is inside it is the same one that already governs the `hand` arrays inside
// the two participants below. A deeper guarantee on this one field would claim something its
// neighbours do not have.
//
// The two sides are `Participant`s rather than a name and two `Card[]`s — the same vocabulary
// `src/game.ts` settles into, for the same reason `PlayerAction` is imported rather than redeclared.
// It is also what makes F8 possible without parallel arrays: "several players" is `Participant[]`,
// where a name list beside a hand list would be two things nothing keeps in step.
//
// The trade, stated because it is the one thing this shape gives up: `score` is *derived*, so unlike a
// bag of `Card[]`s a state can now be internally inconsistent — a hand and a total that disagree. What
// guards that is `participant` at the bottom of this file being the only thing that computes a total,
// so a state is honest as long as every transition builds its sides through it. That is a convention,
// not something the type enforces, and it is the price of the guard on `stepDealerTurn` being a field
// read rather than a scoring pass.
type RoundContext = {
  readonly cursor: DeckCursor;
  readonly player: Participant;
  readonly dealer: Participant;
};

// A union on `phase`, deliberately — NOT `{ phase: Phase; winner: string | undefined }`.
//
// This is the answer to the obvious objection ("you've traded four `return`s for a nullable
// field"). `winner` exists only in the state that has one, so `toResult` needs no non-null
// assertion and no "unreachable" throw. The compiler enforces the thing the four returns
// enforced structurally.
//
// F2 added no member here, which is the point worth making out loud: giving the player the choice
// did not give the round a new phase. `"player-turn"` already existed as the moment between the
// deal and the dealer; all that changed is *who* decides what happens next in it.
export type RoundState =
  | ({ phase: "dealing" } & RoundContext)
  | ({ phase: "player-turn" } & RoundContext)
  | ({ phase: "dealer-turn" } & RoundContext)
  | ({ phase: "settled"; winner: string } & RoundContext);

/** The one state that waits on a human. */
export type PlayerTurnState = Extract<RoundState, { phase: "player-turn" }>;

/** The one state that has a winner. */
export type SettledState = Extract<RoundState, { phase: "settled" }>;

/**
 * A round before anything has happened to it. The deck is already shuffled (R1–R3).
 *
 * Both sides start as participants holding nothing. `score([])` is 0, so an undealt side is a
 * consistent state rather than a special case the transitions have to know about.
 */
export function initialState(deck: Card[], playerName: string): RoundState {
  return {
    phase: "dealing",
    cursor: { deck, drawn: 0 },
    player: participant(playerName, []),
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
 * F5 + R7 + R8 + A4: deal four, then either settle on a blackjack or hand over to the player.
 *
 * Note what the fork costs, right here: in `src/game.ts` this is now two array literals and two
 * pushes, because F5's interleaving cannot be written as one literal per hand. Here the state is
 * immutable and a draw is a value, so the same four cards are a cursor threaded through four
 * `const`s — and the alternation is simply which side each one binds to. Nothing is gained by it —
 * it is the toll paid at the door for `step` being total and every intermediate state being data.
 */
function stepDealing(state: RoundState): RoundState {
  // F5: player, dealer, player, dealer — the real deal, not R6's two-then-two. On a fixed deck this
  // is not cosmetic: it changes which cards each side receives, and so the outcome. The four `const`s
  // are written in dealing order, so the order they are read in is the rule.
  const [playerFirst, afterPlayerFirst] = drawFrom(state.cursor);
  const [dealerFirst, afterDealerFirst] = drawFrom(afterPlayerFirst);
  const [playerSecond, afterPlayerSecond] = drawFrom(afterDealerFirst);
  const [dealerSecond, cursor] = drawFrom(afterPlayerSecond);

  // Each side is scored once here, from the two cards it was dealt. The name comes off the participant
  // that was already in the state — `initialState` put it there, holding nothing.
  const dealt = {
    ...state,
    cursor,
    player: participant(state.player.name, [playerFirst, playerSecond]),
    dealer: participant(DEALER_NAME, [dealerFirst, dealerSecond]),
  };

  // R7: blackjack is 21 from exactly these two cards, and only here. R9: without one, play goes on.
  const playerHasBlackjack = isBlackjack(dealt.player.hand);
  const dealerHasBlackjack = isBlackjack(dealt.dealer.hand);
  if (playerHasBlackjack || dealerHasBlackjack) {
    // One expression for two rules: R8 gives the dealer the win when both have blackjack, and A4
    // gives it to whichever side holds one alone. Both reduce to "the dealer's blackjack wins".
    // Neither side draws again, and the player is never asked — a round can be over before the
    // machine ever waits, which is the branch `main.ts` checks before it opens stdin.
    return {
      ...dealt,
      phase: "settled",
      winner: dealerHasBlackjack ? DEALER_NAME : dealt.player.name,
    };
  }

  return { ...dealt, phase: "player-turn" };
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
    return { ...state, phase: "dealer-turn" };
  }

  const [card, cursor] = drawFrom(state.cursor);
  const player = withCard(state.player, card);
  if (isBust(player.hand)) {
    // R11 + R12 + A7: the dealer never gets a turn, and `state.dealer` is spread through untouched —
    // the participant they were dealt is still the participant they have.
    return { ...state, phase: "settled", winner: DEALER_NAME, cursor, player };
  }

  // Surviving the card means another decision, not another card — and 21 is not stood
  // automatically. Whether to stop is the player's question now, and a machine that answered it
  // for them would have quietly reinvented R10.
  return { ...state, phase: "player-turn", cursor, player };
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
    const [card, cursor] = drawFrom(state.cursor);
    return { ...state, phase: "dealer-turn", cursor, dealer: withCard(state.dealer, card) };
  }

  return { ...state, phase: "settled", winner: decideWinner(state.player, state.dealer) };
}

/**
 * F3, F4: who won, once both sides have stopped drawing.
 *
 * The dealer's bust is its own branch now. Under R13 a bust dealer was always *also* strictly ahead of
 * the player, so the two exits collapsed into one and the comment above used to say the bust case could
 * never be the one that fired. A dealer standing on 17 can bust with the player's total having played
 * no part in it. Falling through to `PUSH` is F4: neither side ahead, unreachable until F3.
 *
 * Identical to `src/game.ts`'s, line for line, and that is the interesting part rather than an
 * accident. Once both designs carry their two sides as `Participant`s, deciding a round is the same
 * three comparisons over the same two values — because the rules of settling were never what the two
 * shapes disagreed about. What differs is how many of the round's moments exist as data on the way
 * here, and this function sees none of that.
 *
 * The bust check is not an optimisation of the comparisons below: a bust dealer is over 21 and R12 caps
 * the player at 21, so `dealer.score > player.score` is true exactly when the dealer has lost, and
 * would award them the round.
 */
function decideWinner(player: Participant, dealer: Participant): string {
  if (isBust(dealer.hand)) {
    return player.name;
  }

  if (dealer.score > player.score) {
    return DEALER_NAME;
  }
  if (dealer.score < player.score) {
    return player.name;
  }

  return PUSH;
}

/**
 * A8, in the one place a card is taken. Returns the card and the advanced cursor.
 *
 * Takes the cursor rather than the whole round, which is the argument it actually reads — the same
 * shape `src/game.ts`'s `draw` takes, differing only in handing back a new cursor instead of
 * advancing the one it was given.
 */
function drawFrom(cursor: DeckCursor): [Card, DeckCursor] {
  if (cursor.drawn >= cursor.deck.length) {
    throw new DeckExhaustedError(cursor.deck.length);
  }
  return [cursor.deck[cursor.drawn], { deck: cursor.deck, drawn: cursor.drawn + 1 }];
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
 * No non-null assertion needed: only the `"settled"` member of the union has a `winner`.
 */
export function toResult(state: SettledState): RoundResult {
  return { winner: state.winner, dealer: state.dealer, player: state.player };
}

/**
 * The live turn, as `src/render.ts` wants it — so the fork prints through the submission's
 * formatter rather than growing a second one that could disagree with it about R15.
 *
 * A rearrangement and nothing more — and less of one than it used to be. Both designs now hold two
 * `Participant`s and the same `DeckCursor`, so this copies three fields and adds a tag; nothing is
 * built to satisfy a parameter, and nothing is scored on the way out.
 *
 * The cursor is copied rather than passed by reference, which is the one line `DeckCursor`'s
 * mutability costs the fork. `src/game.ts` declares its fields writable because `draw` advances
 * them in place, and states the rule that goes with that: never shared. Handing a consumer the
 * object this state is holding would break it — a shallow copy is the boundary between an immutable
 * round and a type designed to be mutated.
 *
 * That said, this function is only needed because `renderPlayerTurn` takes a whole `PlayerTurn`
 * when it reads two `Participant`s. The README records the one-line widening that would remove it,
 * and why the submission does not make it.
 */
export function toPlayerTurn(state: PlayerTurnState): PlayerTurn {
  return {
    status: "player-turn",
    player: state.player,
    dealer: state.dealer,
    cursor: { ...state.cursor },
  };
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
 * A thin reason for a helper, and it is a fair thing to be challenged on. F5 has now landed, as a
 * reorder of the four draws, and it did *not* strengthen this: the deal is still one transition that
 * builds both sides at once, so the append sites are still two. What would strengthen it is dealing
 * card by card — a `"dealing"` self-transition, one card per step, so the tracer records the
 * alternation the way it already records the dealer's draws. That is the version not written here.
 */
function withCard(side: Participant, card: Card): Participant {
  return participant(side.name, [...side.hand, card]);
}

// ---------------------------------------------------------------------------------------------
// The tracer — the selling point, used rather than claimed
// ---------------------------------------------------------------------------------------------

/**
 * Every state a round passed through, given the decisions the player made.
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
export function states(deck: Card[], playerName: string, actions: PlayerAction[]): RoundState[] {
  let current: RoundState = initialState(deck, playerName);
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
