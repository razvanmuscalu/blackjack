// FORK 1 (a) — the round as a state machine / reducer.
//
// SHAPE: the round is data. `RoundState` is a discriminated union on `phase`; `step` is a total
// function taking one state to the next; `playRound` is a loop that drives it to `"settled"`.
//
// BUYS: every intermediate state is a value you can construct, assert on, or print. A transition
// can be tested without playing a round. Adding player agency (F2) is `step(state, action)` — a
// parameter, not a redesign. Multi-round (F6) is a fold over rounds of the same machine.
//
// COSTS: the spec-ordered read is gone. `src/game.ts` today can be laid beside SPEC.md line for
// line; here the deal, the player's rule and the dealer's rule live in three separate functions
// joined by a phase tag, and you reconstruct the order in your head.
//
// THE INTERVIEW SENTENCE: "A state machine's payoff is optionality at the transition — player
// choices, multiple rounds, replay. The brief forecloses all three, so I'd be paying indirection
// for extensibility the spec explicitly rules out. It's my answer to 'how would you add hit/stand',
// not my answer to 'how should this be built today'."

import { type Card } from "../src/card.ts";
import { isBlackjack, isBust, score } from "../src/hand.ts";
import { type Participant, type RoundResult, DeckExhaustedError } from "../src/game.ts";

const DEALER_NAME = "Dealer";
const PLAYER_STANDS_AT = 17;

// ---------------------------------------------------------------------------------------------
// The state
// ---------------------------------------------------------------------------------------------

// Everything every phase needs. The deck and the cursor travel *inside* the state — that is the
// price of `step` being total: it cannot close over a `draw()` the way `playRound` does today.
type RoundContext = {
  readonly deck: Card[];
  readonly drawn: number;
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
type RoundState =
  | ({ phase: "dealing" } & RoundContext)
  | ({ phase: "player-turn" } & RoundContext)
  | ({ phase: "dealer-turn" } & RoundContext)
  | ({ phase: "settled"; winner: string } & RoundContext);

function initialState(deck: Card[], playerName: string): RoundState {
  return { phase: "dealing", deck, drawn: 0, playerName, playerHand: [], dealerHand: [] };
}

// ---------------------------------------------------------------------------------------------
// The transition
// ---------------------------------------------------------------------------------------------

/**
 * One transition. Total: every phase has a case, and `"settled"` is a fixed point.
 *
 * A8 lives in `drawFrom` below — a state that needs a card it cannot have still throws, because
 * "the deck ran out" is not a phase the round can legitimately rest in.
 */
export function step(state: RoundState): RoundState {
  switch (state.phase) {
    case "dealing":
      return stepDealing(state);
    case "player-turn":
      return stepPlayerTurn(state);
    case "dealer-turn":
      return stepDealerTurn(state);
    case "settled":
      return state;
  }
}

/** R6 + R7 + R8 + A4: deal four, then either settle on a blackjack or hand over to the player. */
function stepDealing(state: RoundState): RoundState {
  // R6: two to the player, then two to the dealer. Not alternating.
  // Note what this costs: four draws that were four evaluated expressions in a single array
  // literal are now a threaded cursor, because the state is immutable and the draw is a value.
  // …
  const dealt = { ...state, playerHand: [/* … */], dealerHand: [/* … */], drawn: 4 };

  if (isBlackjack(dealt.playerHand) || isBlackjack(dealt.dealerHand)) {
    // R8 + A4 collapse to the same expression as today.
    return { ...dealt, phase: "settled", winner: /* … */ DEALER_NAME };
  }
  return { ...dealt, phase: "player-turn" };
}

/**
 * R10 + A13: draw ONE card if under 17, otherwise move on. R11: a bust player settles here.
 *
 * The loop in `src/game.ts` becomes a self-transition — `step` returning a `"player-turn"` again.
 * That is what makes the intermediate states observable, and it is also the subtle cost: the
 * termination argument moves out of the function (a `while` you can see) and into the driver
 * (a loop that trusts `step` to make progress).
 */
function stepPlayerTurn(state: RoundState): RoundState {
  if (score(state.playerHand) < PLAYER_STANDS_AT) {
    const [card, next] = drawFrom(state);
    return { ...next, phase: "player-turn", playerHand: [...state.playerHand, card] };
  }
  if (isBust(state.playerHand)) {
    // R11 + R12 + A7: the dealer never gets a turn; their hand stays at the two dealt cards.
    return { ...state, phase: "settled", winner: DEALER_NAME };
  }
  return { ...state, phase: "dealer-turn" };
}

/** R13 + A13: draw one card while not strictly ahead, else settle. Bust is not a separate exit. */
function stepDealerTurn(state: RoundState): RoundState {
  if (score(state.dealerHand) <= score(state.playerHand)) {
    // …
  }
  return { ...state, phase: "settled", winner: isBust(state.dealerHand) ? state.playerName : DEALER_NAME };
}

/** A8, in the one place a card is taken. Returns the card and the advanced cursor. */
function drawFrom(state: RoundState): [Card, RoundContext] {
  if (state.drawn >= state.deck.length) {
    throw new DeckExhaustedError(state.deck.length);
  }
  return [state.deck[state.drawn], { ...state, drawn: state.drawn + 1 }];
}

// ---------------------------------------------------------------------------------------------
// The driver — and the public signature stays identical to today's
// ---------------------------------------------------------------------------------------------

export function playRound(deck: Card[], playerName: string): RoundResult {
  let state = initialState(deck, playerName);
  while (state.phase !== "settled") {
    state = step(state);
  }
  return toResult(state);
}

/** No non-null assertion needed: only the `"settled"` member of the union has a `winner`. */
function toResult(state: Extract<RoundState, { phase: "settled" }>): RoundResult {
  const participant = (name: string, hand: Card[]): Participant => ({ name, hand, score: score(hand) });
  return {
    winner: state.winner,
    dealer: participant(DEALER_NAME, state.dealerHand),
    player: participant(state.playerName, state.playerHand),
  };
}

/**
 * The tracer — this is the selling point, so here it is being used rather than just claimed.
 *
 * Every state the round passed through, as data. Free once `step` exists. What it unlocks:
 * a `--verbose` mode printing the round card by card; a regression fixture that pins the whole
 * trajectory rather than the endpoint; and a debugging session where you look at the state
 * *before* the wrong decision instead of inferring it from the final hands.
 */
export function states(deck: Card[], playerName: string): RoundState[] {
  const trace: RoundState[] = [initialState(deck, playerName)];
  while (trace[trace.length - 1].phase !== "settled") {
    trace.push(step(trace[trace.length - 1]));
  }
  return trace;
}

// ---------------------------------------------------------------------------------------------
// What the tests look like — the real difference
// ---------------------------------------------------------------------------------------------
//
// Today, proving "a player on 17 does not draw" (R10) means building a deck whose 5th card would
// be visible in the output if it were wrongly drawn, playing the whole round, and asserting on the
// hand — the test depends on dealing, on blackjack detection and on the dealer's loop, none of
// which it is about.
//
// Here it is one call, with no deck at all:
//
//   test("R10: the player stands at 17 and does not draw", () => {
//     const state = { phase: "player-turn", playerHand: [H7, HK], deck: [], drawn: 4, … } as const;
//     assert.equal(step(state).phase, "dealer-turn");
//   });
//
// That is a genuinely better test — it fails for exactly one reason. The catch, and it is the
// reason I would still not choose this shape: `deck: []` and `drawn: 4` are in that fixture
// because the *type* demands them, not because the rule cares. Every transition test carries the
// whole context whether it needs it or not, and a state machine's fixtures drift toward
// "construct the universe" as the context grows.
