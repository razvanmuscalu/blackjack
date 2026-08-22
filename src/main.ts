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

const ACTION_HELP = 'blackjack: answer "hit" or "stand"\n';
const ANOTHER_ROUND_PROMPT = "another round? ";
const DECK_TIMEOUT_MS = 5_000;
const DECK_ATTEMPTS = 3;
const DECK_RETRY_DELAY_MS = 250;

type Answers = AsyncIterator<string>;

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
    prompts.close();
  }
}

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

async function playRound(
  deckSource: DeckSource,
  seats: NonEmptyArray<Seat>,
  answers: Answers,
): Promise<NonEmptyArray<Seat>> {
  const deck = await deckSource.nextDeck();
  const round = startRound(deck, seats.map((seat) => seat.name));
  const result = round.status === "settled" ? round.result : await askUntilSettled(round, answers);
  const settled = settleBets(seats, result);
  process.stdout.write(renderResult(result) + renderStandings(settled));
  return settled;
}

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
      process.stderr.write(ACTION_HELP);
    } else {
      const round = applyPlayerAction(turn, action);
      if (round.status === "settled") {
        return round.result;
      }
      turn = round;
    }

    process.stderr.write(showTable(turn));
  }
}

function showTable(playerTurn: PlayerTurn): string {
  return renderPlayerTurn({
    dealer: playerTurn.dealer,
    players: playerTurn.players,
    active: activePlayer(playerTurn),
  });
}

async function askAnotherRound(answers: Answers): Promise<boolean> {
  process.stderr.write(ANOTHER_ROUND_PROMPT);
  const line = await nextAnswer(answers);
  return line !== undefined && parseAnotherRound(line);
}

async function nextAnswer(answers: Answers): Promise<string | undefined> {
  const { value, done } = await answers.next();
  return done === true ? undefined : value;
}

try {
  await main();
} catch (caught) {
  const explanation = caught instanceof Error ? caught.message : String(caught);
  process.stderr.write(`blackjack: ${explanation}\n`);
  process.exitCode = 1;
}
