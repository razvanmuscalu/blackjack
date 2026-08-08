import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type Card, type Rank } from "./card.ts";
import { isBlackjack, isBust, score } from "./hand.ts";

/**
 * A hand of the given ranks.
 *
 * The suits rotate so that no hand holds the same physical card twice. Nothing here depends on
 * which suit a card has — `cardValue` proves that separately in `card.test.ts` — so spelling the
 * suits out at every call site would be noise hiding the ranks, which are the part under test.
 */
function handOf(...ranks: Rank[]): Card[] {
  const suits = ["HEARTS", "CLUBS", "SPADES", "DIAMONDS"] as const;
  return ranks.map((value, position) => ({ suit: suits[position % suits.length], value }));
}

describe("score", () => {
  it("an empty hand is worth nothing", () => {
    assert.equal(score([]), 0);
  });

  it("R5: one card is worth that card", () => {
    assert.equal(score(handOf("9")), 9);
  });

  it("R5: number cards sum", () => {
    assert.equal(score(handOf("2", "6")), 8);
  });

  it("R5: face cards are 10 each", () => {
    assert.equal(score(handOf("J", "Q", "K")), 30);
  });

  it("A1: A,A scores 22 — an Ace is never demoted to 1", () => {
    assert.equal(score(handOf("A", "A")), 22);
  });

  it("A1: an Ace stays 11 even when the hand could be saved by demoting it", () => {
    // Real blackjack scores A,10,5 as 16. Under A1 there is no such rescue.
    assert.equal(score(handOf("A", "10", "5")), 26);
  });

  // The spec's published example, checked arithmetically. The two hands there are the only totals
  // in the brief stated as numbers, so they are the one sum a reader can verify without trusting me.
  it("R5: reproduces the spec example's dealer hand, S7,S10,CJ = 27", () => {
    assert.equal(score(handOf("7", "10", "J")), 27);
  });

  it("R5: reproduces the spec example's player hand, D2,H2,C6,H9 = 19", () => {
    assert.equal(score(handOf("2", "2", "6", "9")), 19);
  });
});

describe("isBlackjack", () => {
  it("R7: 21 from two cards is blackjack", () => {
    assert.equal(isBlackjack(handOf("A", "K")), true);
  });

  it("R7: 21 from three cards is not blackjack", () => {
    assert.equal(isBlackjack(handOf("7", "6", "8")), false);
  });

  it("R7: two cards short of 21 are not blackjack", () => {
    assert.equal(isBlackjack(handOf("K", "10")), false);
  });

  it("R7, A1: two cards past 21 are not blackjack — A,A is 22, not a win", () => {
    assert.equal(isBlackjack(handOf("A", "A")), false);
  });

  it("R7: a single card cannot be blackjack", () => {
    assert.equal(isBlackjack(handOf("A")), false);
  });

  it("R7: an empty hand is not blackjack", () => {
    assert.equal(isBlackjack([]), false);
  });
});

describe("isBust", () => {
  // R11: the boundary is the rule. Both sides of it are asserted, at exactly 21 and exactly 22,
  // rather than at some comfortable distance either side where an off-by-one would survive.
  it("R11: 21 is not bust — it is the best hand in the game", () => {
    assert.equal(isBust(handOf("K", "8", "3")), false);
  });

  it("R11: 22 is bust", () => {
    assert.equal(isBust(handOf("K", "9", "3")), true);
  });

  it("R11: below 21 is not bust", () => {
    assert.equal(isBust(handOf("K", "7")), false);
  });

  it("R11, A1: A,A is bust from the initial deal", () => {
    assert.equal(isBust(handOf("A", "A")), true);
  });

  it("R11: an empty hand is not bust", () => {
    assert.equal(isBust([]), false);
  });
});
