// The entry point: the only module that touches `process`.
//
// Everything above it is a pure function or a single named I/O call, so this file is the wiring and
// nothing else — read the command line, fetch the deck, play the round, print it.
//
// It has no test file of its own, and nothing imports it, so it never runs during `npm test`. That
// is deliberate rather than an omission: every line here is either a call into a module that is
// already tested or a `process` interaction that only a real process can prove. Its coverage is the
// end-to-end tier, which runs the built program for real.

import { fetchDeck } from "./deck-source.ts";
import { playRound } from "./game.ts";
import { parseArgs } from "./cli.ts";
import { renderResult } from "./render.ts";

/**
 * R1, R2, R15, A3: one round, start to finish.
 *
 * The single write to stdout is the last statement on purpose. Every step that can fail happens
 * before it, so A9's "print nothing to stdout on failure" is a property of the shape of this
 * function rather than a promise made in a comment.
 */
async function main(): Promise<void> {
  const { deckUrl, playerName } = parseArgs(process.argv.slice(2));
  const deck = await fetchDeck(deckUrl);
  const result = playRound(deck, playerName);

  // `process.stdout.write`, not `console.log`: `renderResult` already ends with the single trailing
  // newline A10 asks for, and `console.log` would append a second.
  process.stdout.write(renderResult(result));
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
