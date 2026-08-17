// The user's text, parsed.
//
// Two kinds of it: the command line the program started with, and — since F2 — the answers typed at
// the hit-or-stand prompt. Both are strings a human wrote that have to become values the rules can
// use, and neither is a rule of blackjack, so both live here rather than in `game.ts`.
//
// Pure: nothing here touches `process` or reads a stream. The caller passes `process.argv.slice(2)`
// and each line of input in, so every branch is reachable from a plain string and the defaults
// (R2, A3) are provable without spawning anything.

import { type PlayerAction } from "./game.ts";

/** R2: the deck the brief names when the command line does not. */
const DEFAULT_DECK_URL = "https://sandbox.getunleash.io/blackjack/shuffle";

/** A3: the name printed for the player when the command line does not supply one. */
const DEFAULT_PLAYER_NAME = "Razvan";

/** R1, R2, A3: the two things the command line can say. */
export type CommandLine = {
  deckUrl: string;
  playerName: string;
};

/**
 * R1, R2, A3: read the deck URL and the player's name from the program's arguments.
 *
 * `argv` is the program's *own* arguments — `process.argv.slice(2)` — not the raw `process.argv`.
 * The executable and the script path belong to the caller.
 *
 * Both arguments are positional and optional: the first is the URL, the second is the name. A
 * consequence worth naming: a name cannot be given without a URL, because a lone argument is read as
 * the URL. That is the honest cost of positional arguments, and the brief asks for nothing more.
 *
 * The URL is not validated here. `fetchDeck` already rejects one it cannot request, and DESIGN.md's
 * "one gate, not defensive checks scattered through" applies to the command line as much as to the
 * deck. A `new URL()` guard here would be a second place that can reject the same input.
 */
export function parseArgs(argv: string[]): CommandLine {
  // `.at()` rather than `argv[0]`: `noUncheckedIndexedAccess` is not part of `strict` and is not on,
  // so `argv[0]` is typed `string` while being `undefined` at runtime — the `??` below would be a
  // branch the compiler believes is dead. `.at()` is typed `string | undefined` and tells the truth.
  const deckUrl = argv.at(0);
  const playerName = argv.at(1);

  // `??` rather than `||`: absence takes the default, but an explicitly supplied empty string is a
  // value the caller chose, and silently replacing it would hide their mistake rather than show it.
  return {
    deckUrl: deckUrl ?? DEFAULT_DECK_URL,
    playerName: playerName ?? DEFAULT_PLAYER_NAME,
  };
}

/**
 * F2: one typed answer, as an action — or `undefined` if it was neither.
 *
 * `undefined` rather than a thrown error or a silent default: an answer the program does not
 * understand is a reason to ask again, not a reason to fail the round, and certainly not a reason to
 * pick a card on the player's behalf. The caller owns the re-prompt; this function only decides
 * whether the line said anything.
 *
 * Trimmed and lowercased because a terminal answer arrives with the newline still attached and
 * nobody types consistent case. The single letters are accepted for the same reason every card game
 * accepts them.
 */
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
