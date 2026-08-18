// The entry point: the only module that touches `process`.
//
// Everything above it is a pure function or a single named I/O call, so this file is the wiring and
// nothing else — read the command line, fetch the deck, play the round, print it.
//
// F2 added the second kind of I/O. The round now stops to ask, so this file owns the asking: the loop
// below is the only place in the program where a decision comes from outside. `game.ts` stayed pure by
// handing control back rather than taking a callback, which means the impurity is here, in one loop,
// where it can be read.
//
// It has no test file of its own, and nothing imports it, so it never runs during `npm test`. That
// is deliberate rather than an omission: every line here is either a call into a module that is
// already tested or a `process` interaction that only a real process can prove. Its coverage is the
// end-to-end tier, which runs the built program for real.

import { createInterface } from "node:readline/promises";

import { fetchDeck } from "./deck-source.ts";
import { applyPlayerAction, startRound, type PlayerTurn, type RoundResult } from "./game.ts";
import { parseArgs, parsePlayerAction } from "./cli.ts";
import { renderPlayerTurn, renderResult } from "./render.ts";

/** F2: what to say when the answer was neither "hit" nor "stand". */
const ACTION_HELP = 'blackjack: answer "hit" or "stand"\n';

/**
 * R1, R2, R15, A3: one round, start to finish.
 *
 * The single write to stdout is still the last statement, and F2 did not change that. Every step that
 * can fail — including every prompt — happens before it, so A9's "print nothing to stdout on failure"
 * remains a property of the shape of this function rather than a promise made in a comment.
 */
async function main(): Promise<void> {
  const { deckUrl, playerNames } = parseArgs(process.argv.slice(2));
  const deck = await fetchDeck(deckUrl);

  // R7, R8, A4: a round can be over before anybody is asked anything — a dealer blackjack settles the
  // whole table. Hence the branch rather than a loop that would open stdin only to find it had nothing
  // to do.
  const round = startRound(deck, playerNames);
  const result = round.status === "settled" ? round.result : await askUntilSettled(round);

  // `process.stdout.write`, not `console.log`: `renderResult` already ends with the single trailing
  // newline A10 asks for, and `console.log` would append a second.
  process.stdout.write(renderResult(result));
}

/**
 * F2, F8: play the round out against whoever is at the other end of stdin.
 *
 * One loop for the whole table, not one per player. It asks whoever `game.ts` says is active and feeds
 * the answer back; who that is, and when the seat moves on, is a rule and stays in the rules module.
 * That is what kept F8 to two lines here — this file never learned that there is more than one player.
 *
 * Prompts go to **stderr**, not stdout. The program is still one round printing one result, so stdout
 * stays exactly that result and `blackjack | grep Winner` keeps working while the conversation happens
 * on the terminal. Interactive output on stdout would interleave the two.
 *
 * The interface is iterated rather than asked with `question()`, and that is a bug fix rather than a
 * style: `question()` only consumes a line while it is pending, so lines that arrive between two calls
 * — every line after the first when stdin is a pipe rather than a terminal — are emitted to nobody and
 * lost. `printf 'hit\nhit\nstand\n'` dropped the `stand` and then failed on end-of-input. The async
 * iterator queues lines instead, so a piped round plays exactly as a typed one does.
 *
 * Falling out of the loop means end-of-input with the round unfinished, which is a failure and gets
 * A9's treatment. It is deliberately not read as a stand: standing is a decision, and nobody made it.
 */
async function askUntilSettled(playerTurn: PlayerTurn): Promise<RoundResult> {
  const prompts = createInterface({ input: process.stdin, output: process.stderr });
  try {
    let turn = playerTurn;
    process.stderr.write(renderPlayerTurn(turn));

    for await (const line of prompts) {
      const action = parsePlayerAction(line);
      if (action === undefined) {
        // An answer the program does not understand costs no card. Guessing on the player's behalf
        // would spend one they never asked for.
        process.stderr.write(ACTION_HELP);
      } else {
        const round = applyPlayerAction(turn, action);
        if (round.status === "settled") {
          return round.result;
        }
        turn = round;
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
  // a file, and `process.exit()` tears the process down without waiting for a queued write to flush
  // — a truncation bug that appears only once someone pipes the output. Setting the code lets Node
  // exit on its own once the event loop drains.
  process.exitCode = 1;
}
