const DEFAULT_DECK_URL = "https://sandbox.getunleash.io/blackjack/shuffle";

const DEFAULT_PLAYER_NAME = "Razvan";

export type CommandLine = {
  deckUrl: string;
  playerName: string;
};

export function parseArgs(argv: string[]): CommandLine {
  const deckUrl = argv.at(0);
  const playerName = argv.at(1);

  return {
    deckUrl: deckUrl ?? DEFAULT_DECK_URL,
    playerName: playerName ?? DEFAULT_PLAYER_NAME,
  };
}
