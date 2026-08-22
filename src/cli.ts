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
import { type NonEmptyArray } from "./non-empty.ts";

/** R2: the deck the brief names when the command line does not. */
const DEFAULT_DECK_URL = "https://sandbox.getunleash.io/blackjack/shuffle";

/** A3: the name printed for the one player when the command line does not supply any. */
const DEFAULT_PLAYER_NAME = "Razvan";

/** R1, R2, A3, F8: the two things the command line can say. */
export type CommandLine = {
  readonly deckUrl: string;
  /**
   * F8: seats, in the order they were typed — and so the order they are dealt and play.
   *
   * `NonEmptyArray` rather than a comment saying it is never empty. A3's default is a table of *one*,
   * not a table of none, and `table.ts` rests on that: `tableIsOpen([])` is vacuously true, so a
   * session with nobody at it would deal empty rounds for ever. The guarantee is made here and now
   * travels as a type all the way to the seat that depends on it.
   */
  readonly playerNames: NonEmptyArray<string>;
};

/**
 * R1, R2, A3, F8: read the deck URL and the players' names from the program's arguments.
 *
 * `argv` is the program's *own* arguments — `process.argv.slice(2)` — not the raw `process.argv`.
 * The executable and the script path belong to the caller.
 *
 * Positional, and all optional: the first argument is the URL, everything after it is a name. A
 * consequence worth naming: names cannot be given without a URL, because a lone argument is read as
 * the URL. That is the honest cost of positional arguments, and the brief asks for nothing more.
 *
 * F8 is why the names are the *rest* of the arguments rather than the second one. A flag
 * (`--player`, repeated) would read better and would let the names come before the URL, but it needs
 * an argument parser — a loop over `argv` with a state variable, or a dependency — to earn that. The
 * trailing-arguments form costs one `slice` and gets the same table on the screen.
 *
 * The URL is not validated here. `HttpDeckSource` already rejects one it cannot request, and
 * DESIGN.md's "one gate, not defensive checks scattered through" applies to the command line as much
 * as to the deck. A `new URL()` guard here would be a second place that can reject the same input —
 * and since X5 it would be a wrong one, because `deck:[…]` is a deck written out in full rather than
 * a URL at all, and `deck-source.ts` is what tells the two apart.
 */
export function parseArgs(argv: readonly string[]): CommandLine {
  // One destructure in place of `argv.at(0)` and `argv.slice(1)`, and it is what lets this function
  // return a `NonEmptyArray` without asserting anything. `noUncheckedIndexedAccess` types each name
  // here as `string | undefined`, so the `undefined` test below is a real narrowing rather than a
  // length check the compiler cannot read — and past it, `[firstPlayerName, ...otherPlayerNames]` is
  // a tuple with a head, which is exactly what `NonEmptyArray<string>` is.
  const [deckUrl, firstPlayerName, ...otherPlayerNames] = argv;

  // `??` rather than `||`: absence takes the default, but an explicitly supplied empty string is a
  // value the caller chose, and silently replacing it would hide their mistake rather than show it.
  //
  // The names are tested for `undefined` rather than defaulted the same way, because a missing name
  // has to produce a *list* of one rather than a value of one.
  return {
    deckUrl: deckUrl ?? DEFAULT_DECK_URL,
    playerNames:
      firstPlayerName === undefined
        ? [DEFAULT_PLAYER_NAME]
        : [firstPlayerName, ...otherPlayerNames],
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

/**
 * F6: whether the answer to "another round?" was yes.
 *
 * `y`/`yes` is yes and everything else is no — deliberately unlike `parsePlayerAction`, which
 * returns `undefined` so the caller can ask again. The asymmetry is about what a misread answer
 * costs: there it would spend a card the player never asked for, so the program has to ask again;
 * here it ends a session the player can start again by running the program. Re-prompting for a typo
 * at the cheaper of the two prompts is a branch that buys nothing.
 */
export function parseAnotherRound(line: string): boolean {
  const answer = line.trim().toLowerCase();
  return answer === "yes" || answer === "y";
}
