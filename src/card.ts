import * as z from "zod";

const SuitSchema = z.enum(["HEARTS", "CLUBS", "SPADES", "DIAMONDS"]);
const RankSchema = z.enum(["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"]);
const CardSchema = z.object({ suit: SuitSchema, value: RankSchema });
const DeckSchema = z.array(CardSchema);

export type Suit = z.infer<typeof SuitSchema>;

export type Rank = z.infer<typeof RankSchema>;

export type Card = Readonly<z.infer<typeof CardSchema>>;

const RANK_VALUES = {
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
} as const satisfies Record<Rank, number>;

const SUIT_LETTERS = {
  HEARTS: "H",
  CLUBS: "C",
  SPADES: "S",
  DIAMONDS: "D",
} as const satisfies Record<Suit, string>;

export function cardValue(card: Card): number {
  return RANK_VALUES[card.value];
}

export function formatCard(card: Card): string {
  return `${SUIT_LETTERS[card.suit]}${card.value}`;
}

export type DeckParseFailure =
  | "not-an-array"
  | "not-an-object"
  | "invalid-suit"
  | "invalid-value";

export class DeckParseError extends Error {
  readonly reason: DeckParseFailure;
  readonly index: number | undefined;

  constructor(reason: DeckParseFailure, index: number | undefined, message: string) {
    super(message);
    this.name = "DeckParseError";
    this.reason = reason;
    this.index = index;
  }
}

export function parseDeck(input: unknown): readonly Card[] {
  const result = DeckSchema.safeParse(input);
  if (result.success) {
    return result.data;
  }

  const issue = result.error.issues.at(0);
  if (issue === undefined) {
    throw new DeckParseError("not-an-array", undefined, "deck failed validation");
  }

  const path = issue.path;
  throw new DeckParseError(
    reasonFor(path),
    cardIndexIn(path),
    `${locationOf(path)}: ${issue.message}`,
  );
}

function reasonFor(path: PropertyKey[]): DeckParseFailure {
  if (path.length === 0) {
    return "not-an-array";
  }
  if (path.length === 1) {
    return "not-an-object";
  }
  return path[1] === "suit" ? "invalid-suit" : "invalid-value";
}

function cardIndexIn(path: PropertyKey[]): number | undefined {
  const index = path.at(0);
  return typeof index === "number" ? index : undefined;
}

function locationOf(path: PropertyKey[]): string {
  const index = cardIndexIn(path);
  if (index === undefined) {
    return "deck";
  }
  const field = path.at(1);
  return field === undefined ? `card at index ${index}` : `card at index ${index}, field "${String(field)}"`;
}
