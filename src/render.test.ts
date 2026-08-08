import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type Card } from "./card.ts";
import { type Participant, type RoundResult } from "./game.ts";
import { renderResult } from "./render.ts";

// The seven cards of the spec's published example, written out in full.
//
// Unlike the `handOf` helpers in `hand.test.ts` and `game.test.ts`, which rotate suits because
// nothing there reads one, the suit is half of what is under test here. Each constant is named for
// how R14 and A11 say it should print, so a failing assertion reads as the cards themselves.
const SPADES_7: Card = { suit: "SPADES", value: "7" };
const SPADES_10: Card = { suit: "SPADES", value: "10" };
const CLUBS_J: Card = { suit: "CLUBS", value: "J" };
const DIAMONDS_2: Card = { suit: "DIAMONDS", value: "2" };
const HEARTS_2: Card = { suit: "HEARTS", value: "2" };
const CLUBS_6: Card = { suit: "CLUBS", value: "6" };
const HEARTS_9: Card = { suit: "HEARTS", value: "9" };

/**
 * One side of a finished round.
 *
 * The score is passed in rather than computed from the hand. That is not a shortcut — it is the
 * whole point: `renderResult` prints the score it is given, and a helper that derived one would
 * quietly make A6 and the no-arithmetic case below untestable.
 *
 * Every fixture in this file is nonetheless arithmetically consistent with its cards, and describes
 * a round `playRound` could actually produce. The single exception is the last case in
 * "names and scores", where the mismatch *is* the assertion.
 */
function participant(name: string, score: number, hand: Card[]): Participant {
  return { name, hand, score };
}

/** The exact result behind the spec's example: the dealer busts on 27, Ivar wins with 19. */
const SPEC_EXAMPLE: RoundResult = {
  winner: "Ivar",
  dealer: participant("Dealer", 27, [SPADES_7, SPADES_10, CLUBS_J]),
  player: participant("Ivar", 19, [DIAMONDS_2, HEARTS_2, CLUBS_6, HEARTS_9]),
};

describe("renderResult — the spec's published example", () => {
  // This is the test that matters most in the file. Asserting that the output "contains the winner"
  // passes against a dozen wrong formats; asserting the exact bytes of the brief's own example is
  // the only check that proves R14 and R15 compliance rather than approximating it.
  //
  // The result is built as a literal, not by running a deck through `playRound`. A render test that
  // called the game rules would fail identically for a scoring bug and a formatting bug, and the
  // deck-driven version of this assertion belongs to the E2E tier in T6.
  it("R14, R15, A10, A11: reproduces the example byte-for-byte", () => {
    const expected =
      "Winner: Ivar\n" +
      "\n" +
      "Dealer | 27 | S7,S10,CJ\n" +
      "Ivar | 19 | D2,H2,C6,H9\n";

    assert.equal(renderResult(SPEC_EXAMPLE), expected);
  });
});

describe("renderResult — the shape of the output (R15, A10)", () => {
  // The golden test above covers all of these as a side effect. They are asserted separately anyway
  // because a single equality failure says only "the bytes differ" — these say which rule broke.

  it("R15: four lines, in the order winner, blank, dealer, player", () => {
    const lines = renderResult(SPEC_EXAMPLE).split("\n");

    // The trailing newline makes `split` yield a fifth, empty element. That is the newline itself,
    // not a fifth line, and the next test is what pins it down.
    assert.equal(lines.length, 5);
    assert.equal(lines[0], "Winner: Ivar");
    assert.equal(lines[1], "");
    assert.equal(lines[2], "Dealer | 27 | S7,S10,CJ");
    assert.equal(lines[3], "Ivar | 19 | D2,H2,C6,H9");
  });

  it("A10: the output ends in exactly one newline", () => {
    const output = renderResult(SPEC_EXAMPLE);

    assert.ok(output.endsWith("\n"), "expected a trailing newline");
    assert.ok(!output.endsWith("\n\n"), "expected exactly one trailing newline, found more");
  });

  it("R15: the dealer's line comes first even when the dealer lost", () => {
    // Ivar won the example. The order is a property of the format, not of the outcome.
    const lines = renderResult(SPEC_EXAMPLE).split("\n");

    assert.ok(lines[2].startsWith("Dealer"), `expected the dealer's line third, got ${lines[2]}`);
    assert.ok(lines[3].startsWith("Ivar"), `expected the player's line fourth, got ${lines[3]}`);
  });

  it("A10: cards join with a comma and no space", () => {
    const output = renderResult(SPEC_EXAMPLE);

    assert.match(output, /S7,S10,CJ/);
    assert.doesNotMatch(output, /, /);
  });

  it("A10: a two-card hand has one separator and no trailing comma", () => {
    const result: RoundResult = {
      winner: "Dealer",
      dealer: participant("Dealer", 20, [SPADES_10, CLUBS_J]),
      player: participant("Ivar", 19, [HEARTS_9, SPADES_10]),
    };

    assert.equal(renderResult(result), "Winner: Dealer\n\nDealer | 20 | S10,CJ\nIvar | 19 | H9,S10\n");
  });
});

describe("renderResult — names and scores", () => {
  it("A12: the dealer winning prints `Winner: Dealer`", () => {
    const result: RoundResult = {
      winner: "Dealer",
      dealer: participant("Dealer", 19, [SPADES_10, HEARTS_9]),
      player: participant("Ivar", 17, [SPADES_7, SPADES_10]),
    };

    assert.equal(renderResult(result).split("\n")[0], "Winner: Dealer");
  });

  it("A3: the player's name comes from the result, not from this module", () => {
    // `Ivar` is the brief's name and appears in every other case here. A different one proves the
    // name is carried through rather than baked in.
    const result: RoundResult = {
      winner: "Razvan",
      dealer: participant("Dealer", 22, [SPADES_10, SPADES_10, HEARTS_2]),
      player: participant("Razvan", 19, [HEARTS_9, SPADES_10]),
    };

    const lines = renderResult(result).split("\n");

    assert.equal(lines[0], "Winner: Razvan");
    assert.equal(lines[3], "Razvan | 19 | H9,S10");
  });

  it("A6: a busted score prints raw, not capped at 21", () => {
    // The example already prints the dealer's 27. This is the player's side of the same rule, which
    // the brief never shows.
    const result: RoundResult = {
      winner: "Dealer",
      dealer: participant("Dealer", 12, [HEARTS_2, SPADES_10]),
      player: participant("Ivar", 26, [SPADES_10, CLUBS_6, SPADES_10]),
    };

    assert.match(renderResult(result), /Ivar \| 26 \|/);
  });

  it("prints the score the result carries, rather than one derived from the hand", () => {
    // A state `playRound` cannot produce — the score here disagrees with the cards on purpose.
    //
    // It is asserted anyway because it is the one test that fails the moment someone adds
    // `score(hand)` inside `render.ts`. `RoundResult` carries a finished score precisely so that
    // the printed total and the decided winner cannot come from two different calculations, and
    // this is what holds that decision in place.
    const result: RoundResult = {
      winner: "Dealer",
      dealer: participant("Dealer", 99, [HEARTS_2, HEARTS_2]),
      player: participant("Ivar", 17, [SPADES_7, SPADES_10]),
    };

    assert.match(renderResult(result), /Dealer \| 99 \| H2,H2/);
  });
});

describe("renderResult — suits (R14, A11)", () => {
  it("R14, A11: all four suits print as H, S, C and D", () => {
    // `card.test.ts` proves the mapping itself. This proves `renderResult` routes every card through
    // it rather than reaching for the suit name.
    // The player busts on 24, so R12 leaves the dealer on their two dealt cards.
    const result: RoundResult = {
      winner: "Dealer",
      dealer: participant("Dealer", 20, [SPADES_10, CLUBS_J]),
      player: participant("Ivar", 24, [HEARTS_9, DIAMONDS_2, CLUBS_6, SPADES_7]),
    };

    assert.match(renderResult(result), /Ivar \| 24 \| H9,D2,C6,S7/);
  });
});
