// The end-to-end tier: the real endpoint, and the real program.
//
// Everything else in this repo is tested against fixtures I wrote myself, which means the whole
// suite proves the code matches *my reading* of the brief. These tests are the only ones that check
// that reading against reality — and the only ones that run `src/main.ts` at all, since nothing
// imports it.
//
// One file rather than one per module. The tiers below it are co-located with what they test because
// each covers one module; an end-to-end test covers the seams *between* modules, so there is nothing
// for it to sit beside. The two `describe` blocks carry the structure instead.
//
// This is `npm run test:e2e`, deliberately not `npm test`. The split that earns a separate command
// is network egress: `npm test` stays runnable offline, and an endpoint outage never looks like a
// broken game.
//
// The deck is reshuffled on every call, so nothing here can assert an outcome. Every assertion is
// about what stays true whatever the shuffle produces.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { before, describe, it } from "node:test";

import { type Card } from "../src/card.ts";
import { fetchDeck } from "../src/deck-source.ts";
import { playRound } from "../src/game.ts";

/**
 * R2: the endpoint the brief names, written out rather than imported from `cli.ts`.
 *
 * The same reasoning `cli.test.ts` gives, and it matters more here: this tier exists to check the
 * program against the brief. Importing the constant the program uses would make the test agree with
 * the code by construction, which is the one thing it must not do.
 */
const SANDBOX_URL = "https://sandbox.getunleash.io/blackjack/shuffle";

/** A3: the name `main.ts` prints when the command line does not supply one. */
const DEFAULT_PLAYER_NAME = "Razvan";

/** The program, as a path to hand to `node`. */
const MAIN_PATH = join(import.meta.dirname, "..", "src", "main.ts");

describe("the shuffle endpoint (R1, R2, R3, R4)", () => {
  // One request for the whole block. Each `it` below asks a different question of the same deck,
  // and a fresh shuffle per test would cost four requests to learn nothing extra.
  let deck: Card[];

  before(async () => {
    deck = await fetchDeck(SANDBOX_URL);
  });

  it("R1, R2, R3, R4: the live response is a deck this program can parse", () => {
    // The highest-value assertion in the repo. `fetchDeck` runs the real GET and hands the body to
    // `parseDeck`, so reaching here at all means R4's suits and values — and R3's card shape —
    // describe what the endpoint actually sends, not just what I read into the brief.
    //
    // It is asserted rather than left implicit in the hook above: a `before` that throws reports as
    // a failed hook, which names no requirement.
    assert.ok(Array.isArray(deck), "the endpoint did not return a list of cards");
    assert.ok(deck.length > 0, "the endpoint returned an empty deck");
  });

  it("R3, R4: the deck is a full 52 cards, with no card repeated", () => {
    // The check that catches an endpoint change the schema alone would let through: a joker, a
    // truncated deck, or the same card twice. `parseDeck` accepts any list of well-formed cards —
    // being a *deck* is a claim about the list, and this is the only place it is made.
    assert.equal(deck.length, 52);

    const distinct = new Set(deck.map((card) => `${card.suit}${card.value}`));
    assert.equal(distinct.size, 52, "the deck contained a duplicate card");
  });

  it("A8: one round on a real deck finishes without exhausting it", () => {
    // The rules against a deck nobody wrote by hand. No outcome is asserted — the shuffle decides
    // that — only that the round terminates, produces one of the two possible winners, and never
    // reaches A8's `DeckExhaustedError`, which 52 cards make unreachable in a single round.
    const result = playRound(deck, "Ivar");

    assert.ok(
      result.winner === "Ivar" || result.winner === "Dealer",
      `unexpected winner: ${result.winner}`,
    );
  });
});

describe("the program, end to end (R1, R2, R14, R15, A3, A9, A10)", () => {
  it("R2, R15, A3, A10: with no arguments it plays the sandbox deck and prints R15's exact shape", async () => {
    const output = await playRoundSuccessfully([]);

    assert.equal(output.player.name, DEFAULT_PLAYER_NAME);
  });

  it("R1, A3: the URL and the name are taken from the command line", async () => {
    // Proves the arguments survive a real `process.argv` — `cli.test.ts` only ever hands `parseArgs`
    // an array it built itself.
    const output = await playRoundSuccessfully([SANDBOX_URL, "Ivar"]);

    assert.equal(output.player.name, "Ivar");
  });

  it("R5, R11, A6: the printed scores agree with the printed hands", async () => {
    // The claim `render.test.ts` deliberately does not make. Its golden test proves the formatter
    // against a hand-built `RoundResult`; `hand.test.ts` proves the arithmetic against hand-built
    // hands. Nothing until here proves the number printed on a line is the total of the cards
    // printed beside it, on a round nobody arranged.
    const output = await playRoundSuccessfully([]);

    assert.equal(output.dealer.score, scoreOf(output.dealer.cards), "the dealer's line disagrees with itself");
    assert.equal(output.player.score, scoreOf(output.player.cards), "the player's line disagrees with itself");

    // A6: a busted score prints raw. R11: and the busted player loses regardless of the dealer.
    if (output.player.score > 21) {
      assert.equal(output.winner, "Dealer");
    }
  });

  it("A9: a deck it cannot fetch fails loudly, and prints nothing to stdout", async () => {
    // The only test in the repo that runs `main.ts`'s catch block. It needs no network — the point
    // is the process's behaviour on failure, which is a property of the program, not of the URL.
    // `.invalid` is reserved by RFC 2606 and guaranteed never to be delegated, so this fails
    // without a network and without depending on some port being free. Should a resolver hijack it
    // anyway, what comes back is still not a deck and the program still fails — which is the
    // behaviour under test.
    const unreachable = "http://deck.invalid/blackjack/shuffle";
    const run = await runCli([unreachable]);

    assert.notEqual(run.exitCode, 0, "a failed fetch must exit non-zero");
    assert.equal(run.stdout, "", "stdout carries the game result and nothing else");
    assert.match(run.stderr, /^blackjack: /);
    assert.ok(run.stderr.includes(unreachable), `stderr did not name the URL: ${run.stderr}`);
  });
});

/**
 * Run the program expecting a completed round, and hand back the output taken apart.
 *
 * The two assertions here belong to every successful run rather than to any one test: exit zero, and
 * a silent stderr. A9 makes stdout and stderr exclusive — the result goes to one or the other — and
 * this is the half of that claim the failure case below cannot make.
 */
async function playRoundSuccessfully(args: string[]): Promise<ParsedOutput> {
  const run = await runCli(args);

  assert.equal(run.exitCode, 0, `exited ${run.exitCode}; stderr: ${run.stderr}`);
  assert.equal(run.stderr, "", "a successful round must write nothing to stderr");

  return parseOutput(run.stdout);
}

/** What a finished run of the program left behind. */
type CliRun = {
  /** `null` if the process was killed by a signal rather than exiting on its own. */
  exitCode: number | null;
  stdout: string;
  stderr: string;
};

/**
 * Run the program as a program, and collect everything it produced.
 *
 * `spawn` rather than `execFile`: the failure case above is a non-zero exit, which `execFile`
 * reports by rejecting with an error carrying `code` typed as both a string and a number. `close`
 * gives `number | null` and needs no unpicking.
 *
 * Resolves for a failed run as well as a successful one — the exit code is data here, not an error.
 */
function runCli(args: string[]): Promise<CliRun> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [MAIN_PATH, ...args], {
      stdio: ["ignore", "pipe", "pipe"],
    });

    // `spawn` types both streams as nullable, because `stdio` can ask for something other than a
    // pipe. It asked for a pipe. Asserting is what tells the compiler that, without a `!`.
    assert.ok(child.stdout !== null && child.stderr !== null, "expected piped stdio");
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });

    // `error` fires when the process could not be started at all — a missing `node`, a bad path.
    // That is a broken test environment rather than a failing program, so it rejects.
    child.on("error", reject);
    child.on("close", (exitCode) => {
      resolve({ exitCode, stdout, stderr });
    });
  });
}

// R14, A11: a card as printed — a suit letter and the value string the endpoint sent.
//
// `10` is listed first because a regex alternation is ordered and takes the first branch that
// matches. Written the other way round, `S10` would match `[2-9JQKA]` against nothing and the ten
// would have to be spelled some other way; keeping the two-character rank first means the longest
// alternative wins, which is what R14 describes.
const CARD_PATTERN = "[HSCD](?:10|[2-9JQKA])";

/** A10: cards within a hand join with a comma and no space. */
const HAND_PATTERN = `${CARD_PATTERN}(?:,${CARD_PATTERN})*`;

/**
 * R15, A10, A12: the entire output, as one anchored pattern.
 *
 * Every part of the format the brief fixes is in here rather than in prose: the `Winner:` prefix,
 * the blank line after it, the dealer's line before the player's, the literal name `Dealer` (A12),
 * space-pipe-space between the fields, and the single trailing newline. JavaScript's `$` matches
 * only at the very end of the input — unlike some other languages it does not also match before a
 * final newline — so `\n$` here means exactly one.
 */
const OUTPUT_PATTERN = new RegExp(
  `^Winner: (.+)\\n` +
    `\\n` +
    `Dealer \\| (\\d+) \\| (${HAND_PATTERN})\\n` +
    `(.+) \\| (\\d+) \\| (${HAND_PATTERN})\\n$`,
);

/** One participant's line, taken apart. */
type ParsedLine = { name: string; score: number; cards: string[] };

/** The whole output, taken apart. */
type ParsedOutput = { winner: string; dealer: ParsedLine; player: ParsedLine };

/**
 * Assert the output has R15's shape, and hand back its parts.
 *
 * Matching is the assertion; the return value only exists so a test can ask a further question of a
 * line it has already proven well-formed.
 */
function parseOutput(stdout: string): ParsedOutput {
  const match = OUTPUT_PATTERN.exec(stdout);
  assert.ok(match, `output did not match R15's format:\n${JSON.stringify(stdout)}`);

  // All six groups are present whenever the match succeeds: none of them is optional and none sits
  // inside an alternation, so there is no way for the pattern to match without every one of them
  // participating. That invariant is why these are read as plain strings and not re-checked.
  const [, winner, dealerScore, dealerHand, playerName, playerScore, playerHand] = match;

  const output: ParsedOutput = {
    winner,
    dealer: { name: "Dealer", score: Number(dealerScore), cards: dealerHand.split(",") },
    player: { name: playerName, score: Number(playerScore), cards: playerHand.split(",") },
  };

  // A5, A12: exactly one winner, and it is one of the two participants by name. A round that
  // printed `Winner: ` followed by anything else would match the pattern above and be nonsense.
  assert.ok(
    output.winner === output.dealer.name || output.winner === output.player.name,
    `winner "${output.winner}" is neither participant`,
  );

  return output;
}

/**
 * R5, A1: what a printed hand totals, scored from the letters on the line.
 *
 * A second, independent statement of the values in R5 — deliberately not `cardValue` from
 * `card.ts`. Importing it would compare the program's arithmetic against itself, which is the one
 * check that cannot fail.
 */
const PRINTED_RANK_VALUES: Record<string, number | undefined> = {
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
};

function scoreOf(cards: string[]): number {
  let total = 0;
  for (const card of cards) {
    // The suit is the first character and the rank is the rest — `S10` is a ten, not a one.
    const rank = card.slice(1);
    const value = PRINTED_RANK_VALUES[rank];
    assert.ok(value !== undefined, `no value for the printed rank "${rank}"`);
    total += value;
  }
  return total;
}
