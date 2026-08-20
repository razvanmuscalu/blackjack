// FORK 1 (a) — the entry point, and the only module here that touches `process`.
//
// Deliberately a near-copy of `src/main.ts`, so the two can be read side by side: same argument
// parsing, same fetch, same single write to stdout as the last statement, same A9 failure handling.
// Every line that differs is a line the state machine caused, and there is now exactly one of them,
// marked below. There were two until `renderPlayerTurn` stopped demanding a whole round to print a
// live table — the second difference was an adapter this file needed only because a formatter asked
// for more than it read.
//
// Nothing imports this file and no test runs it. Like its counterpart in `src/`, it is wiring: each
// line is either a call into a module that is already exercised elsewhere or a `process`
// interaction that only a real process can prove.
//
//   node scratchpad/main.ts [deck-url] [player-name...]

import { createInterface } from "node:readline/promises";

import { parseArgs, parsePlayerAction } from "../src/cli.ts";
import { fetchDeck } from "../src/deck-source.ts";
import { renderPlayerTurn, renderResult } from "../src/render.ts";
import {
  advance,
  initialState,
  step,
  toResult,
  type PlayerTurnState,
  type SettledState,
} from "./game.ts";

/** F2: what to say when the answer was neither "hit" nor "stand". */
const ACTION_HELP = 'blackjack: answer "hit" or "stand"\n';

/**
 * R1, R2, R15, A3: one round, start to finish.
 *
 * The single write to stdout is the last statement. Every step that can fail — including every
 * prompt — happens before it, so A9's "print nothing to stdout on failure" is a property of the
 * shape of this function rather than a promise made in a comment.
 */
async function main(): Promise<void> {
  const { deckUrl, playerNames } = parseArgs(process.argv.slice(2));
  const deck = await fetchDeck(deckUrl);

  // R7, R8, A4: a round can be over before anybody is asked anything — a dealer blackjack settles the
  // whole table — and then no terminal is touched at all. Hence the branch rather than a loop that would
  // open stdin only to find it had nothing to do.
  //
  // DIFFERENCE 1: the branch reads a phase the machine reports, where `src/main.ts` reads a
  // `status` off the union `startRound` returned. The same information, one indirection earlier —
  // and it typechecks without a cast only because `advance` narrows its return to the two states a
  // round can rest in.
  const dealt = advance(initialState(deck, playerNames));
  const settled = dealt.phase === "player-turn" ? await askUntilSettled(dealt) : dealt;

  // `process.stdout.write`, not `console.log`: `renderResult` already ends with the single trailing
  // newline A10 asks for, and `console.log` would append a second.
  process.stdout.write(renderResult(toResult(settled)));
}

/**
 * F2, F8: play the round out against whoever is at the other end of stdin.
 *
 * One loop for the whole table, not one per seat, and F8 changed nothing in it. Who is being asked lives
 * in the state the machine hands back, so this file never learned that there is more than one player —
 * the same outcome `src/main.ts` had, reached because both designs keep "whose turn" in the rules.
 *
 * Prompts go to **stderr**, not stdout. The program is still one round printing one result, so
 * stdout stays exactly that result and `blackjack | grep Winner` keeps working while the
 * conversation happens on the terminal.
 *
 * The interface is iterated rather than asked with `question()`: `question()` only consumes a line
 * while it is pending, so lines that arrive between two calls — every line after the first when
 * stdin is a pipe rather than a terminal — are emitted to nobody and lost. The async iterator
 * queues them instead, so a piped round plays exactly as a typed one does.
 *
 * Falling out of the loop means end-of-input with the round unfinished, which is a failure and gets
 * A9's treatment. It is deliberately not read as a stand: standing is a decision, and nobody made
 * it.
 */
async function askUntilSettled(playerTurn: PlayerTurnState): Promise<SettledState> {
  const prompts = createInterface({ input: process.stdin, output: process.stderr });
  try {
    let turn = playerTurn;

    // There used to be a DIFFERENCE 2 here: rendering went through a `toPlayerTurn` adapter, because
    // the machine keeps the whole round in one bag and the formatter demanded a `src` `PlayerTurn` to
    // get the dealer, the seats and the active index out of it. The price of a state every phase can
    // share, it said, is that no phase hands anyone exactly what they asked for.
    //
    // `renderPlayerTurn` now asks for those three fields and nothing else, and a `"player-turn"` state
    // is already them — so the adapter is gone and the difference with it. One remains, above.
    process.stderr.write(renderPlayerTurn(turn));

    for await (const line of prompts) {
      const action = parsePlayerAction(line);
      if (action === undefined) {
        // An answer the program does not understand costs no card. Guessing on the player's behalf
        // would spend one they never asked for.
        process.stderr.write(ACTION_HELP);
      } else {
        // `advance` past the decision: a `stand` moves the round to the dealer, whose whole turn is
        // autonomous and runs here without anyone being asked anything further.
        const next = advance(step(turn, action));
        if (next.phase === "settled") {
          return next;
        }
        turn = next;
      }

      // Either way the player is being asked again — after a bad answer with the same hand, after a
      // good one with the card it earned them.
      process.stderr.write(renderPlayerTurn(turn));
    }

    throw new Error("input ended before the round finished");
  } finally {
    // Whether the round finished or the rules threw, the terminal has to be released or the process
    // holds stdin open and never exits.
    prompts.close();
  }
}

try {
  await main();
} catch (caught) {
  // A9: a human-readable explanation on stderr, and a non-zero exit. Every failure is printed the
  // same way — `DeckFetchError`, `DeckParseError` and `DeckExhaustedError` all carry a message that
  // already says which one it was, so branching on the type here would only repeat them.
  const explanation = caught instanceof Error ? caught.message : String(caught);
  process.stderr.write(`blackjack: ${explanation}\n`);

  // `process.exitCode`, not `process.exit()`. Writes to stdout are asynchronous when it is a pipe or
  // a file, and `process.exit()` tears the process down without waiting for a queued write to flush.
  process.exitCode = 1;
}
