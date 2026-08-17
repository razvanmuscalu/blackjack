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

/**
 * A12: the dealer's name.
 *
 * Redeclared rather than imported — `src/game.ts` keeps its copy private, and exporting a constant
 * to satisfy a design proposal sitting beside the program would be the proposal changing the
 * submission. The duplication is one string, and it is the only one in the fork.
 */
const DEALER_NAME = "Dealer";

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
// about not editing what is inside it is the same one that already governs `playerHand` below. A
// deeper guarantee on this one field would claim something its neighbours do not have.
type RoundContext = {
  readonly cursor: DeckCursor;
  readonly playerName: string;
  readonly playerHand: Card[];
  readonly dealerHand: Card[];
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

/** A round before anything has happened to it. The deck is already shuffled (R1–R3). */
export function initialState(deck: Card[], playerName: string): RoundState {
  return {
    phase: "dealing",
    cursor: { deck, drawn: 0 },
    playerName,
    playerHand: [],
    dealerHand: [],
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
 * R6 + R7 + R8 + A4: deal four, then either settle on a blackjack or hand over to the player.
 *
 * Note what the fork costs, right here: in `src/game.ts` this is one array literal per hand, four
 * evaluated expressions drawing from a closure. Here the state is immutable and a draw is a value,
 * so the same four cards are a cursor threaded through four `const`s. Nothing is gained by it — it
 * is the toll paid at the door for `step` being total and every intermediate state being data.
 */
function stepDealing(state: RoundState): RoundState {
  // R6: two to the player, then two to the dealer. Not alternating — on a fixed deck that changes
  // which cards each side receives, and so the outcome. F5 in the backlog records the real rule.
  const [playerFirst, afterPlayerFirst] = drawFrom(state.cursor);
  const [playerSecond, afterPlayerSecond] = drawFrom(afterPlayerFirst);
  const [dealerFirst, afterDealerFirst] = drawFrom(afterPlayerSecond);
  const [dealerSecond, cursor] = drawFrom(afterDealerFirst);

  const dealt = {
    ...state,
    cursor,
    playerHand: [playerFirst, playerSecond],
    dealerHand: [dealerFirst, dealerSecond],
  };

  // R7: blackjack is 21 from exactly these two cards, and only here. R9: without one, play goes on.
  const playerHasBlackjack = isBlackjack(dealt.playerHand);
  const dealerHasBlackjack = isBlackjack(dealt.dealerHand);
  if (playerHasBlackjack || dealerHasBlackjack) {
    // One expression for two rules: R8 gives the dealer the win when both have blackjack, and A4
    // gives it to whichever side holds one alone. Both reduce to "the dealer's blackjack wins".
    // Neither side draws again, and the player is never asked — a round can be over before the
    // machine ever waits, which is the branch `main.ts` checks before it opens stdin.
    return {
      ...dealt,
      phase: "settled",
      winner: dealerHasBlackjack ? DEALER_NAME : dealt.playerName,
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
  const playerHand = [...state.playerHand, card];
  if (isBust(playerHand)) {
    // R11 + R12 + A7: the dealer never gets a turn; their hand stays at the two dealt cards.
    return { ...state, phase: "settled", winner: DEALER_NAME, cursor, playerHand };
  }

  // Surviving the card means another decision, not another card — and 21 is not stood
  // automatically. Whether to stop is the player's question now, and a machine that answered it
  // for them would have quietly reinvented R10.
  return { ...state, phase: "player-turn", cursor, playerHand };
}

/**
 * R13 + A13: draw one card while not strictly ahead, else settle.
 *
 * The `while` loop `src/game.ts` writes is a self-transition here — `step` returning
 * `"dealer-turn"` again — which is what makes each of the dealer's cards an observable state. The
 * cost is that the termination argument leaves the function: there is no loop to read, only a
 * driver that trusts this to make progress.
 *
 * Bust is not a separate exit. R12 guarantees the player is at most 21 by the time this phase is
 * reachable, so any dealer total over 21 is already strictly higher and leaves the loop.
 */
function stepDealerTurn(state: RoundState): RoundState {
  if (score(state.dealerHand) <= score(state.playerHand)) {
    const [card, cursor] = drawFrom(state.cursor);
    return { ...state, phase: "dealer-turn", cursor, dealerHand: [...state.dealerHand, card] };
  }

  // The loop exited one of two ways, and R13 names both: the dealer is strictly ahead, or bust.
  return {
    ...state,
    phase: "settled",
    winner: isBust(state.dealerHand) ? state.playerName : DEALER_NAME,
  };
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
  return {
    winner: state.winner,
    dealer: participant(DEALER_NAME, state.dealerHand),
    player: participant(state.playerName, state.playerHand),
  };
}

/**
 * The live turn, as `src/render.ts` wants it — so the fork prints through the submission's
 * formatter rather than growing a second one that could disagree with it about R15.
 *
 * A rearrangement and nothing more: both designs hold the same `DeckCursor` and disagree only about
 * what sits beside it, so nothing here is invented to satisfy a parameter.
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
    player: participant(state.playerName, state.playerHand),
    dealer: participant(DEALER_NAME, state.dealerHand),
    cursor: { ...state.cursor },
  };
}

/** The one place a hand is scored for the output, so no two states can disagree about a total. */
function participant(name: string, hand: Card[]): Participant {
  return { name, hand, score: score(hand) };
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
