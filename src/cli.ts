import { type PlayerAction } from "./round.ts";
import { type NonEmptyArray } from "./non-empty.ts";

const DEFAULT_DECK_URL = "https://sandbox.getunleash.io/blackjack/shuffle";
const DEFAULT_PLAYER_NAME = "Razvan";

export type CommandLine = {
  readonly deckUrl: string;
  readonly playerNames: NonEmptyArray<string>;
};

export function parseArgs(argv: readonly string[]): CommandLine {
  const [deckUrl, firstPlayerName, ...otherPlayerNames] = argv;

  return {
    deckUrl: deckUrl ?? DEFAULT_DECK_URL,
    playerNames:
      firstPlayerName === undefined
        ? [DEFAULT_PLAYER_NAME]
        : [firstPlayerName, ...otherPlayerNames],
  };
}

export function parsePlayerAction(line: string): PlayerAction | undefined {
  switch (line.trim().toLowerCase()) {
    case "hit":
    case "h":
      return "hit";
    case "stand":
    case "s":
      return "stand";
    default:
      return undefined;
  }
}

export function parseAnotherRound(line: string): boolean {
  const answer = line.trim().toLowerCase();
  return answer === "yes" || answer === "y";
}
