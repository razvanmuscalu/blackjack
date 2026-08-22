// The entry point: the only module that touches `process`.
//
// Everything above it is a pure function or a single named I/O call, so this file is the wiring and
// nothing else — read the command line, fetch a deck, play a round, print it, ask whether to go
// again.
//
// F2 added the second kind of I/O. The round stops to ask, so this file owns the asking: the loops
// below are the only place in the program where a decision comes from outside. `game.ts` stayed pure
// by handing control back rather than taking a callback, and F6 does the same thing one level up —
// `table.ts` says what a round was worth, this file decides whether there is another one.
//
// F6 costs this file the property it used to hold most tightly. The single write to stdout is no
// longer the last statement: a session prints a round at a time, so A9's *"print nothing to stdout on
// failure"* weakens to *"never print a partial round"*. A deck fetch that fails in round three leaves
// rounds one and two printed, which is right for a session and is genuinely a weaker guarantee than
// the one this file made when it played exactly one round.
//
// X5 replaced the one function this file called to get a deck with a `DeckSource`. Nothing about the
// session changed: a round still asks for a whole deck and uses the top of it. What changed is that
// the request now has a timeout and a bounded retry behind it (F10) and can be a deck written out on
// the command line instead, and that both of those are things `deckSourceFor` composes rather than
// branches somebody has to find inside a fetch.
//
// It has no test file of its own, and nothing imports it, so it never runs during `npm test`. That
// is deliberate rather than an omission: every line here is either a call into a module that is
// already tested or a `process` interaction that only a real process can prove. Its coverage is the
// end-to-end tier, which runs the built program for real.

import { createInterface } from "node:readline/promises";

import {
  FixedDeckSource,
  HttpDeckSource,
  RetryingDeckSource,
  fixedDeckIn,
  type DeckSource,
} from "./deck-source.ts";
import {
  activePlayer,
  applyPlayerAction,
  startRound,
  type PlayerTurn,
  type RoundResult,
} from "./game.ts";
import { parseAnotherRound, parseArgs, parsePlayerAction } from "./cli.ts";
import { renderPlayerTurn, renderResult, renderStandings } from "./render.ts";
import { type NonEmptyArray } from "./non-empty.ts";
import { openTable, settleBets, tableIsOpen, type Seat } from "./table.ts";

/** F2: what to say when the answer was neither "hit" nor "stand". */
const ACTION_HELP = 'blackjack: answer "hit" or "stand"\n';

/** F6: the question between rounds. */
const ANOTHER_ROUND_PROMPT = "another round? ";

/** F10: how long the endpoint has to answer. Generous for a sandbox, short enough to notice. */
const DECK_TIMEOUT_MS = 5_000;

/** F10: the first request plus two more. Past that the endpoint is down rather than unlucky. */
const DECK_ATTEMPTS = 3;

/** F10: the pause between attempts — long enough to outlast a blip, short enough to sit through. */
const DECK_RETRY_DELAY_MS = 250;

/**
 * F6: every line the player types, from one reader.
 *
 * Both prompts read from the same iterator, and that is not a convenience. A `readline` interface
 * only queues lines while somebody is iterating it, so an interface opened and closed per prompt
 * drops every line that arrives in between — the bug the comment on `askUntilSettled` describes.
 * One interface, one iterator, handed to whoever is asking.
 */
type Answers = AsyncIterator<string>;

/**
 * R1, R2, R15, A3, F6: a session — rounds until the player stops or the chips run out.
 *
 * The reader is opened before the first deal rather than when a question first needs asking, because
 * with F6 there is always another question coming: even a round settled by a dealer blackjack ends
 * with "another round?".
 */
async function main(): Promise<void> {
  const { deckUrl, playerNames } = parseArgs(process.argv.slice(2));
  const prompts = createInterface({ input: process.stdin, output: process.stderr });
  const answers = prompts[Symbol.asyncIterator]();

  try {
    const deckSource = deckSourceFor(deckUrl);
    let seats = openTable(playerNames);
    do {
      seats = await playRound(deckSource, seats, answers);
    } while (tableIsOpen(seats) && (await askAnotherRound(answers)));
  } finally {
    // Whether the session finished or the rules threw, the terminal has to be released or the
    // process holds stdin open and never exits.
    prompts.close();
  }
}

/**
 * F10, X5: the deck source this run plays off, assembled.
 *
 * The one place in the program where the composition is visible, which is the whole return on the
 * interface: a policy that would otherwise be branches inside the fetch is a constructor call here,
 * read outside-in — a retry, over a request that gives up after five seconds. Taking it out is
 * deleting a line rather than finding the branches that belong to it.
 *
 * Built once for the session rather than per round, which is what makes it a *source* rather than a
 * call: the policy is decided at the command line and every round asks the same object.
 *
 * A fixed deck skips the retry, and that is not an oversight: there is nothing to retry. An array
 * that failed to be an array once will fail identically the second time, and wrapping it would be
 * ceremony that says otherwise.
 */
function deckSourceFor(deckUrl: string): DeckSource {
  const fixedDeck = fixedDeckIn(deckUrl);
  if (fixedDeck !== undefined) {
    return new FixedDeckSource(fixedDeck);
  }
  return new RetryingDeckSource(
    new HttpDeckSource(deckUrl, DECK_TIMEOUT_MS),
    DECK_ATTEMPTS,
    DECK_RETRY_DELAY_MS,
  );
}

/**
 * F6: one round, from a fresh deck, paid out.
 *
 * A new deck every round is the whole reason this lands without F9. Several rounds off one deck
 * would exhaust it — that is what `DeckExhaustedError` is waiting for — and recovering from that is
 * deck management, which is its own item. Fetching again costs a request and keeps every round a
 * round of the same game the single-round program played.
 *
 * R7, R8, A4: a round can be over before anybody is asked anything — a dealer blackjack settles the
 * whole table — hence the branch rather than always going through the prompt loop.
 */
async function playRound(
  deckSource: DeckSource,
  seats: NonEmptyArray<Seat>,
  answers: Answers,
): Promise<NonEmptyArray<Seat>> {
  const deck = await deckSource.nextDeck();
  const round = startRound(deck, seats.map((seat) => seat.name));
  const result = round.status === "settled" ? round.result : await askUntilSettled(round, answers);
  const settled = settleBets(seats, result);

  // `process.stdout.write`, not `console.log`: both renderers already end with the single trailing
  // newline A10 asks for, and `console.log` would append a second. One write rather than two, so a
  // round's result and the chips it moved cannot be interleaved with anything.
  process.stdout.write(renderResult(result) + renderStandings(settled));
  return settled;
}

/**
 * F2, F8: play the round out against whoever is at the other end of stdin.
 *
 * One loop for the whole table, not one per player. It asks whoever `game.ts` says is active and
 * feeds the answer back; who that is, and when the seat moves on, is a rule and stays in the rules
 * module. That is what kept F8 to two lines here — this file never learned that there is more than
 * one player.
 *
 * Prompts go to **stderr**, not stdout. stdout carries the results and nothing else, so
 * `blackjack 2>/dev/null` prints the rounds while the conversation happens on the terminal.
 *
 * End of input with the round unfinished is a failure and gets A9's treatment. It is deliberately
 * not read as a stand: standing is a decision, and nobody made it.
 */
async function askUntilSettled(playerTurn: PlayerTurn, answers: Answers): Promise<RoundResult> {
  let turn = playerTurn;
  process.stderr.write(showTable(turn));

  for (;;) {
    const line = await nextAnswer(answers);
    if (line === undefined) {
      throw new Error("input ended before the round finished");
    }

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
    process.stderr.write(showTable(turn));
  }
}

/**
 * F2, F8: the round as `render.ts` wants to see it.
 *
 * Three fields out of a `PlayerTurn`, and the reason this is a function rather than the turn itself
 * being passed is `render.ts`'s: a formatter should not have to take a round to print a table.
 *
 * The seat is resolved here, by `game.ts`, rather than by the formatter indexing `players` itself.
 * That is the whole of what X2 moved: which seat is active is a fact about the round, so the round's
 * module answers it, and `render.ts` is handed a participant it can print without knowing how it was
 * found.
 */
function showTable(playerTurn: PlayerTurn): string {
  return renderPlayerTurn({
    dealer: playerTurn.dealer,
    players: playerTurn.players,
    active: activePlayer(playerTurn),
  });
}

/**
 * F6: whether to deal again.
 *
 * End of input is "no" here, where `askUntilSettled` treats it as a failure, and the asymmetry is
 * the point: a round abandoned half-played has no result to print, while a session that stops
 * between rounds has printed every round it played. `printf 'stand\n' | blackjack` is a complete
 * one-round session, not a truncated one.
 */
async function askAnotherRound(answers: Answers): Promise<boolean> {
  process.stderr.write(ANOTHER_ROUND_PROMPT);
  const line = await nextAnswer(answers);
  return line !== undefined && parseAnotherRound(line);
}

/** The next line the player typed, or `undefined` at end of input. */
async function nextAnswer(answers: Answers): Promise<string | undefined> {
  const { value, done } = await answers.next();
  return done === true ? undefined : value;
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
