// The card model and the deck's validation boundary.
//
// `parseDeck` is the only function in the program that accepts `unknown` (R4, A9). Past it, a
// `Card` is well-formed by its type, so the game rules never re-check their input.

import * as z from "zod";

// The schemas are the source of truth: R4's suits and values, as runtime values that also generate
// the types below. TypeScript types are erased at runtime, so a validator has to exist as data —
// deriving the types from that data is what stops the two drifting apart.
//
// The arrays stay written out inline. `z.enum(someStringArray)` would infer `string` rather than
// the union, and the whole point is the union.
const SuitSchema = z.enum(["HEARTS", "CLUBS", "SPADES", "DIAMONDS"]);
const RankSchema = z.enum(["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"]);

/** R3: one card of the deck, shaped as the endpoint sends it. Unknown fields are dropped. */
const CardSchema = z.object({ suit: SuitSchema, value: RankSchema });

const DeckSchema = z.array(CardSchema);

/** R4: the four suits the shuffle endpoint sends. */
export type Suit = z.infer<typeof SuitSchema>;

/** R4: the thirteen values, as the strings they arrive in. */
export type Rank = z.infer<typeof RankSchema>;

/**
 * R3: one card of the deck.
 *
 * `Readonly<...>` around the inferred type rather than the bare `z.infer`, and that wrapper is the
 * deep half of this branch's immutability rule. `readonly Card[]` — the form every signature below
 * and in `hand.ts` and `game.ts` uses — freezes the *array*: `cards[0] = otherCard` stops compiling,
 * while `cards[0].value = "A"` would not, because `readonly` on an array says nothing about what is
 * in it. One utility type applied once at the source closes that everywhere a card travels, with no
 * `Readonly<>` at a single call site.
 *
 * It is also what lets `Hand` in `hand.ts` hand its cards out through a getter without giving
 * anything away: a `readonly Card[]` of a `Readonly<Card>` can be read and nothing else.
 */
export type Card = Readonly<z.infer<typeof CardSchema>>;

// R5: face cards are 10, an Ace is 11, number cards are their number.
//
// One value per rank, and an Ace's is 11. That is the whole of what this table can say: whether an
// Ace should count 1 instead is a question about the hand it sits in, not about the card, so F1's
// demotion lives inside `Hand` in `hand.ts`. A card knows what it is worth; only a hand knows what it
// is worth *here*.
//
// Typed as `Record<Rank, number>` rather than left to inference: the compiler then rejects this
// object if a rank is missing, so adding a rank to RankSchema forces a value to be chosen for it.
const RANK_VALUES: Record<Rank, number> = {
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  "10": 10,
  J: 10,
  Q: 10,
  K: 10,
  A: 11,
};

// R14, A11: the printed letter for each suit. Same exhaustiveness argument as RANK_VALUES.
const SUIT_LETTERS: Record<Suit, string> = {
  HEARTS: "H",
  CLUBS: "C",
  SPADES: "S",
  DIAMONDS: "D",
};

/** R5: what a card is worth on its own — an Ace at 11, before a `Hand` reconsiders it (F1). */
export function cardValue(card: Card): number {
  return RANK_VALUES[card.value];
}

/** R14, A11: a card as printed — the seven of spades is `S7`. */
export function formatCard(card: Card): string {
  return `${SUIT_LETTERS[card.suit]}${card.value}`;
}

/** Which part of the deck's shape was wrong. */
export type DeckParseFailure =
  | "not-an-array"
  | "not-an-object"
  | "invalid-suit"
  | "invalid-value";

/**
 * A9: the deck did not have the shape R3 and R4 describe.
 *
 * `reason` exists so callers and tests can tell the failures apart without matching on the message
 * text. `message` stays specific anyway, because a human reads it on stderr.
 *
 * Zod is deliberately not exposed here. It validates; this type is what the rest of the program
 * sees, so replacing the validator would not change anyone else's code.
 */
export class DeckParseError extends Error {
  readonly reason: DeckParseFailure;
  /** Which card failed. `undefined` when the deck itself was not a list, so no card is at fault. */
  readonly index: number | undefined;

  constructor(reason: DeckParseFailure, index: number | undefined, message: string) {
    super(message);
    this.name = "DeckParseError";
    this.reason = reason;
    this.index = index;
  }
}

/**
 * R3, R4, A9: turn a decoded JSON body into cards, or fail loudly.
 *
 * An empty deck is accepted here — running out of cards mid-round is A8's problem, and it belongs
 * to the game rules rather than to this boundary.
 */
export function parseDeck(input: unknown): readonly Card[] {
  const result = DeckSchema.safeParse(input);
  if (result.success) {
    // Zod hands back a plain `Card[]` it has just built and nobody else holds, and it widens to
    // `readonly Card[]` on the way out. That is the shape this codebase uses wherever an array is
    // constructed: mutable while it is being filled, frozen the moment it is published.
    return result.data;
  }

  // Only the first problem is reported. A deck with one bad card has one fault worth naming, and
  // stopping at the first is how a compiler reads to a human.
  const issue = result.error.issues.at(0);
  if (issue === undefined) {
    // Unreachable: a failed parse always carries at least one issue. Handled rather than asserted.
    throw new DeckParseError("not-an-array", undefined, "deck failed validation");
  }

  const path = issue.path;
  throw new DeckParseError(
    reasonFor(path),
    cardIndexIn(path),
    `${locationOf(path)}: ${issue.message}`,
  );
}

/**
 * Which rule the failure broke, read from where in the deck it happened.
 *
 * Keyed on the path rather than on Zod's issue codes, because the path is the part that means
 * something here — and because a missing field and an invalid one are indistinguishable to Zod when
 * the field is an enum: `{ value: "5" }` and `{ suit: "SPADE", value: "5" }` produce the identical
 * issue. Hence `invalid-suit` covering both, rather than a `missing-field` that could not be told
 * apart in practice.
 *
 * Takes `PropertyKey[]` — what Zod's `issue.path` is — so no library type reaches this far.
 */
function reasonFor(path: PropertyKey[]): DeckParseFailure {
  if (path.length === 0) {
    return "not-an-array";
  }
  if (path.length === 1) {
    return "not-an-object";
  }
  return path[1] === "suit" ? "invalid-suit" : "invalid-value";
}

/** The index of the offending card, or `undefined` when the deck itself was at fault. */
function cardIndexIn(path: PropertyKey[]): number | undefined {
  const index = path.at(0);
  return typeof index === "number" ? index : undefined;
}

/** Where the failure was. Zod's message says what was wrong; this says which card and field. */
function locationOf(path: PropertyKey[]): string {
  const index = cardIndexIn(path);
  if (index === undefined) {
    return "deck";
  }
  const field = path.at(1);
  return field === undefined ? `card at index ${index}` : `card at index ${index}, field "${String(field)}"`;
}
