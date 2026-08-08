import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type Card, type Rank } from "./card.ts";
import { score } from "./hand.ts";
import { DeckExhaustedError, playRound, type RoundResult } from "./game.ts";

/** A3: the name is passed in, never hardcoded. Deliberately not `Dealer`, so the two cannot pass by. */
const PLAYER_NAME = "Ivar";

/**
 * A deck of the given ranks, dealt in this order: player, player, dealer, dealer, then further
 * draws in turn (R6, A2).
 *
 * The suits rotate so no deck holds the same physical card twice. Nothing in `game.ts` reads a suit
 * — `formatCard` proves the suits separately in `card.test.ts` — so spelling them out here would be
 * noise hiding the ranks, which are the part that decides every case below.
 */
function deckOf(...ranks: Rank[]): Card[] {
  const suits = ["HEARTS", "CLUBS", "SPADES", "DIAMONDS"] as const;
  return ranks.map((value, position) => ({ suit: suits[position % suits.length], value }));
}

/** A hand as its ranks, so a failing assertion reads like the cards rather than like JSON. */
function ranksOf(hand: Card[]): Rank[] {
  return hand.map((card) => card.value);
}

/** Run `playRound` expecting it to throw A8's error, and hand back what it threw. */
function captureExhaustion(deck: Card[]): DeckExhaustedError {
  try {
    playRound(deck, PLAYER_NAME);
  } catch (caught) {
    const error = caught instanceof DeckExhaustedError ? caught : undefined;
    assert.ok(error, `expected a DeckExhaustedError, got ${String(caught)}`);
    return error;
  }
  assert.fail("expected playRound to throw, but it returned a result");
}

/** Every result must agree with its own cards — the printed total is the decided total. */
function assertScoresMatchHands(result: RoundResult): void {
  assert.equal(result.player.score, score(result.player.hand));
  assert.equal(result.dealer.score, score(result.dealer.hand));
}

describe("playRound — the initial deal", () => {
  it("R6, A2: the player takes the first two cards, the dealer the next two", () => {
    // Not alternating: the player gets cards 0 and 1, not 0 and 2. On a fixed deck the difference
    // decides the game, which is why F5 records the real rule rather than anyone applying it.
    const deck = deckOf("10", "7", "9", "9");
    const result = playRound(deck, PLAYER_NAME);

    assert.deepEqual(result.player.hand, deck.slice(0, 2));
    assert.deepEqual(result.dealer.hand, deck.slice(2, 4));
  });

  it("A3, A12: the player is named from the argument, the dealer is always `Dealer`", () => {
    const result = playRound(deckOf("10", "7", "9", "9"), PLAYER_NAME);

    assert.equal(result.player.name, PLAYER_NAME);
    assert.equal(result.dealer.name, "Dealer");
  });

  it("does not mutate the deck it was given", () => {
    const deck = deckOf("10", "6", "5", "5", "10", "K", "K");
    const before = structuredClone(deck);

    playRound(deck, PLAYER_NAME);

    assert.deepEqual(deck, before);
  });
});

describe("playRound — blackjack (R7, R8, A4)", () => {
  it("R8: when both have blackjack, the Dealer wins", () => {
    const result = playRound(deckOf("A", "K", "A", "Q"), PLAYER_NAME);

    assert.equal(result.winner, "Dealer");
    assert.equal(result.player.score, 21);
    assert.equal(result.dealer.score, 21);
  });

  it("A4: the player's blackjack alone wins, and neither side draws again", () => {
    // The dealer holds 16 and would otherwise be drawing — that they stop at two cards is the
    // assertion that blackjack is resolved before any further drawing.
    const result = playRound(deckOf("A", "K", "9", "7"), PLAYER_NAME);

    assert.equal(result.winner, PLAYER_NAME);
    assert.equal(result.player.hand.length, 2);
    assert.equal(result.dealer.hand.length, 2);
    assert.equal(result.dealer.score, 16);
  });

  it("A4: the dealer's blackjack alone wins, and neither side draws again", () => {
    // Mirror image: the player holds 16 and R10 would have them draw. They do not.
    const result = playRound(deckOf("9", "7", "A", "K"), PLAYER_NAME);

    assert.equal(result.winner, "Dealer");
    assert.equal(result.player.hand.length, 2);
    assert.equal(result.player.score, 16);
    assert.equal(result.dealer.hand.length, 2);
  });

  it("R7: 21 reached from three cards is not blackjack — the round plays out normally", () => {
    // Player 7,6 = 13, draws an 8 for 21. Twenty-one, but not a blackjack, so the dealer still
    // plays: 9,9 = 18, drawing a 5 to reach 23 and bust.
    const result = playRound(deckOf("7", "6", "9", "9", "8", "5"), PLAYER_NAME);

    assert.equal(result.player.score, 21);
    assert.equal(result.player.hand.length, 3);
    assert.equal(result.dealer.hand.length, 3);
    assert.equal(result.winner, PLAYER_NAME);
  });
});

describe("playRound — the player's turn (R10)", () => {
  it("R10: a player dealt 17 or higher draws nothing", () => {
    const result = playRound(deckOf("10", "7", "9", "9"), PLAYER_NAME);

    assert.equal(result.player.hand.length, 2);
    assert.equal(result.player.score, 17);
  });

  it("R10: a player below 17 draws until reaching it", () => {
    // 2,3 = 5, then a 6 for 11, then a 7 for 18. Stops on reaching 17 or higher, not before.
    const result = playRound(deckOf("2", "3", "10", "9", "6", "7"), PLAYER_NAME);

    assert.deepEqual(ranksOf(result.player.hand), ["2", "3", "6", "7"]);
    assert.equal(result.player.score, 18);
  });

  it("R10: 17 exactly is enough to stand — the player does not draw again", () => {
    // 10,4 = 14, then a 3 for exactly 17. A player who kept drawing past 17 would take the 10 next
    // and bust, so the winner distinguishes the two readings, not just the hand size.
    const result = playRound(deckOf("10", "4", "9", "8", "3", "10"), PLAYER_NAME);

    assert.equal(result.player.score, 17);
    assert.equal(result.player.hand.length, 3);
    assert.equal(result.winner, PLAYER_NAME);
  });
});

describe("playRound — a busted player (R11, R12, A7)", () => {
  it("R11, R12, A7: the player busts, loses, and the dealer never plays", () => {
    // Player 10,6 = 16, draws a 10 for 26. The dealer sits on 5,5 = 10 with two kings still on top
    // of the deck — cards that would have busted them. R11 says that does not matter.
    const result = playRound(deckOf("10", "6", "5", "5", "10", "K", "K"), PLAYER_NAME);

    assert.equal(result.winner, "Dealer");
    assert.equal(result.player.score, 26);
    assert.equal(result.dealer.hand.length, 2);
    assert.equal(result.dealer.score, 10);
    assertScoresMatchHands(result);
  });

  it("A6: a busted score is carried raw, not capped at 21", () => {
    const result = playRound(deckOf("10", "6", "5", "5", "10"), PLAYER_NAME);

    assert.equal(result.player.score, 26);
  });
});

describe("playRound — the dealer's turn (R13)", () => {
  it("R13: the dealer draws until strictly ahead, and then wins", () => {
    // Player stands on 17. Dealer 9,6 = 15, draws a 4 for 19.
    const result = playRound(deckOf("10", "7", "9", "6", "4"), PLAYER_NAME);

    assert.equal(result.winner, "Dealer");
    assert.equal(result.dealer.score, 19);
    assert.equal(result.player.score, 17);
  });

  it("R13: level is not ahead — a dealer who matches the player draws again", () => {
    // Dealer 9,6 = 15, draws a 2 to reach exactly the player's 17. "Higher than you" is strict, so
    // they draw once more: a 3, for 20. A dealer stopping at level would end the round here, which
    // is the off-by-one this case exists to catch.
    const result = playRound(deckOf("10", "7", "9", "6", "2", "3"), PLAYER_NAME);

    assert.deepEqual(ranksOf(result.dealer.hand), ["9", "6", "2", "3"]);
    assert.equal(result.dealer.score, 20);
    assert.equal(result.winner, "Dealer");
  });

  it("R13: the dealer busts and the player wins", () => {
    // Dealer 9,6 = 15, draws a K for 25.
    const result = playRound(deckOf("10", "7", "9", "6", "K"), PLAYER_NAME);

    assert.equal(result.winner, PLAYER_NAME);
    assert.equal(result.dealer.score, 25);
    assertScoresMatchHands(result);
  });

  it("R13: a dealer already ahead after the deal draws nothing", () => {
    const result = playRound(deckOf("10", "7", "9", "9"), PLAYER_NAME);

    assert.equal(result.winner, "Dealer");
    assert.equal(result.dealer.hand.length, 2);
    assert.equal(result.dealer.score, 18);
  });
});

describe("playRound — hands already bust after the deal (A13)", () => {
  // Under A1 an Ace is always 11, so A,A is 22 from the initial deal — impossible in real
  // blackjack, and reachable here. Both loops test before drawing, so neither hand takes a card it
  // should not. Each deck below holds exactly four cards: a fifth draw would raise A8's error
  // rather than quietly producing a different result, so the deck size is part of the assertion.

  it("A13, R10, R11: a player dealt A,A stands at 22 and loses", () => {
    const result = playRound(deckOf("A", "A", "5", "5"), PLAYER_NAME);

    assert.equal(result.player.hand.length, 2);
    assert.equal(result.player.score, 22);
    assert.equal(result.winner, "Dealer");
  });

  it("A13, R13: a dealer dealt A,A is bust at 22 and loses without drawing", () => {
    const result = playRound(deckOf("10", "7", "A", "A"), PLAYER_NAME);

    assert.equal(result.dealer.hand.length, 2);
    assert.equal(result.dealer.score, 22);
    assert.equal(result.winner, PLAYER_NAME);
  });
});

describe("playRound — deck exhaustion (A8)", () => {
  it("A8: a deck too short for the initial deal raises", () => {
    const error = captureExhaustion(deckOf("10", "7", "9"));

    assert.equal(error.deckSize, 3);
  });

  it("A8: an empty deck raises", () => {
    const error = captureExhaustion([]);

    assert.equal(error.deckSize, 0);
  });

  it("A8: running out mid-draw raises rather than returning a wrong result", () => {
    // The player holds 5 and must draw under R10, but the deck is spent. Returning a winner here
    // would be a result nobody could trust, so it fails loudly instead.
    const error = captureExhaustion(deckOf("2", "3", "10", "9"));

    assert.equal(error.deckSize, 4);
  });

  it("A8: the message says what went wrong", () => {
    const error = captureExhaustion([]);

    assert.match(error.message, /deck exhausted/);
  });
});

describe("playRound — the shape of every result", () => {
  // A5: no tie is reachable. R13's strict inequality means the dealer's loop exits either ahead or
  // bust, so each of these decks produces exactly one winner, and it is always one of the two names.
  const DECKS: ReadonlyArray<readonly [string, Card[]]> = [
    ["both blackjack", deckOf("A", "K", "A", "Q")],
    ["player blackjack", deckOf("A", "K", "9", "7")],
    ["dealer blackjack", deckOf("9", "7", "A", "K")],
    ["player bust", deckOf("10", "6", "5", "5", "10")],
    ["dealer bust", deckOf("10", "7", "9", "6", "K")],
    ["dealer ahead", deckOf("10", "7", "9", "6", "4")],
  ];

  for (const [description, deck] of DECKS) {
    it(`A5: ${description} produces exactly one winner, named`, () => {
      const result = playRound(deck, PLAYER_NAME);

      assert.ok(
        result.winner === PLAYER_NAME || result.winner === "Dealer",
        `unexpected winner: ${result.winner}`,
      );
    });

    it(`${description}: the reported scores match the reported hands`, () => {
      assertScoresMatchHands(playRound(deck, PLAYER_NAME));
    });
  }
});
