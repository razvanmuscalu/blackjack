import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  cardValue,
  DeckParseError,
  formatCard,
  parseDeck,
  type Card,
  type DeckParseFailure,
  type Rank,
  type Suit,
} from "./card.ts";

/** A well-formed card, so a rejection test can put the bad one second. */
const VALID_CARD = { suit: "HEARTS", value: "5" };

describe("cardValue", () => {
  // R5: face cards are 10, number cards their number. A1: an Ace is always 11.
  const EXPECTED_VALUES: ReadonlyArray<readonly [Rank, number]> = [
    ["2", 2],
    ["3", 3],
    ["4", 4],
    ["5", 5],
    ["6", 6],
    ["7", 7],
    ["8", 8],
    ["9", 9],
    ["10", 10],
    ["J", 10],
    ["Q", 10],
    ["K", 10],
    ["A", 11],
  ];

  it("R4: the table below covers all thirteen ranks", () => {
    assert.equal(EXPECTED_VALUES.length, 13);
  });

  for (const [rank, expected] of EXPECTED_VALUES) {
    it(`R5: ${rank} is worth ${expected}`, () => {
      assert.equal(cardValue({ suit: "HEARTS", value: rank }), expected);
    });
  }

  it("A1: an Ace is 11 even when it busts the hand — two of them total 22", () => {
    const firstAce: Card = { suit: "HEARTS", value: "A" };
    const secondAce: Card = { suit: "SPADES", value: "A" };
    assert.equal(cardValue(firstAce) + cardValue(secondAce), 22);
  });

  it("R5: the suit does not affect the value", () => {
    assert.equal(cardValue({ suit: "CLUBS", value: "9" }), cardValue({ suit: "DIAMONDS", value: "9" }));
  });
});

describe("formatCard", () => {
  // R14, A11: HEARTS→H, SPADES→S, CLUBS→C, DIAMONDS→D.
  const EXPECTED_LETTERS: ReadonlyArray<readonly [Suit, string]> = [
    ["HEARTS", "H"],
    ["SPADES", "S"],
    ["CLUBS", "C"],
    ["DIAMONDS", "D"],
  ];

  it("R4: the table below covers all four suits", () => {
    assert.equal(EXPECTED_LETTERS.length, 4);
  });

  for (const [suit, letter] of EXPECTED_LETTERS) {
    it(`A11: ${suit} prints as ${letter}`, () => {
      assert.equal(formatCard({ suit, value: "5" }), `${letter}5`);
    });
  }

  it("R14: the seven of spades is S7, exactly as the spec states", () => {
    assert.equal(formatCard({ suit: "SPADES", value: "7" }), "S7");
  });

  it("R14: a face card keeps its letter — the jack of clubs is CJ", () => {
    assert.equal(formatCard({ suit: "CLUBS", value: "J" }), "CJ");
  });

  it("R14: a two-character value is not truncated — the ten of hearts is H10", () => {
    assert.equal(formatCard({ suit: "HEARTS", value: "10" }), "H10");
  });
});

describe("parseDeck", () => {
  it("R3: accepts the card object the spec prints", () => {
    assert.deepEqual(parseDeck([{ suit: "HEARTS", value: "5" }]), [{ suit: "HEARTS", value: "5" }]);
  });

  it("A2: preserves the order the deck arrived in", () => {
    const deck = [
      { suit: "SPADES", value: "7" },
      { suit: "SPADES", value: "10" },
      { suit: "CLUBS", value: "J" },
    ];
    assert.deepEqual(parseDeck(deck).map(formatCard), ["S7", "S10", "CJ"]);
  });

  it("accepts an empty deck — running out of cards is A8's problem, not this boundary's", () => {
    assert.deepEqual(parseDeck([]), []);
  });

  it("does not mutate the caller's array", () => {
    const deck = [{ suit: "HEARTS", value: "5" }];
    parseDeck(deck);
    assert.deepEqual(deck, [{ suit: "HEARTS", value: "5" }]);
  });

  it("ignores fields the endpoint did not promise", () => {
    assert.deepEqual(parseDeck([{ suit: "HEARTS", value: "5", code: "5H" }]), [
      { suit: "HEARTS", value: "5" },
    ]);
  });

  describe("rejections (R4, A9)", () => {
    it("a JSON object is not a deck", () => {
      assertRejected({ suit: "HEARTS", value: "5" }, "not-an-array", undefined);
    });

    it("a JSON string is not a deck", () => {
      assertRejected("not a deck", "not-an-array", undefined);
    });

    it("null is not a deck", () => {
      assertRejected(null, "not-an-array", undefined);
    });

    it("a card must be an object, not a string", () => {
      assertRejected([VALID_CARD, "S7"], "not-an-object", 1);
    });

    it("a card must be an object, not null", () => {
      assertRejected([VALID_CARD, null], "not-an-object", 1);
    });

    it("a card is missing its suit", () => {
      assertRejected([VALID_CARD, { value: "5" }], "invalid-suit", 1);
    });

    it("a card is missing its value", () => {
      assertRejected([VALID_CARD, { suit: "HEARTS" }], "invalid-value", 1);
    });

    it("a card has a suit outside R4's four", () => {
      assertRejected([VALID_CARD, { suit: "SPADE", value: "5" }], "invalid-suit", 1);
    });

    it("a card has a value outside R4's thirteen", () => {
      assertRejected([VALID_CARD, { suit: "HEARTS", value: "1" }], "invalid-value", 1);
    });

    it("a card has a suit of the wrong type entirely", () => {
      assertRejected([VALID_CARD, { suit: 5, value: "5" }], "invalid-suit", 1);
    });

    it("the message names the card and the field at fault", () => {
      const error = captureRejection([VALID_CARD, { suit: "SPADE", value: "5" }]);
      assert.ok(
        error.message.startsWith(`card at index 1, field "suit": `),
        `message did not name the location: ${error.message}`,
      );
    });

    it("the message names the deck itself when the deck is not a list", () => {
      const error = captureRejection("not a deck");
      assert.ok(
        error.message.startsWith("deck: "),
        `message did not name the location: ${error.message}`,
      );
    });
  });
});

/**
 * Assert that `parseDeck` rejected `input` for the stated reason, blaming the stated card.
 *
 * Every rejection case puts the bad card *second*, so `index` catches an off-by-one rather than
 * passing by coincidence at 0.
 */
function assertRejected(
  input: unknown,
  reason: DeckParseFailure,
  index: number | undefined,
): void {
  const error = captureRejection(input);
  assert.equal(error.reason, reason);
  assert.equal(error.index, index);
}

/** Run `parseDeck` expecting it to reject, and hand back the error it threw. */
function captureRejection(input: unknown): DeckParseError {
  try {
    parseDeck(input);
  } catch (caught) {
    const error = caught instanceof DeckParseError ? caught : undefined;
    assert.ok(error, `expected a DeckParseError, got ${String(caught)}`);
    return error;
  }
  assert.fail("expected parseDeck to throw, but it returned");
}
