// The program itself, run as a program — offline.
//
// `main.ts` is spawned, never imported. It does its work at module scope and communicates through
// `process.argv`, `process.exitCode`, stdout and stderr, so importing it would prove none of the
// four things worth proving. The deck comes from a `node:http` server on loopback, which is the
// only substitution made: the argv is a real argv, the exit code a real exit code, and the bytes
// asserted below are the bytes a user would see.
//
// This reverses an earlier decision, and the part of it that was right is worth keeping: a unit
// test that faked `process` would only prove the fake was called. Spawning is not faking. What was
// wrong was the conclusion drawn from it — that the entry point therefore belonged to the
// end-to-end tier alone. That left three things unproven anywhere: A8 never reached this program's
// catch block at all, A9 was proven at process level for one failure mode out of three, and A10's
// single trailing newline — the `console.log` bug `main.ts` warns about in a comment — was caught
// only by a test that needs the internet, in the CI job allowed to fail.
//
// It lives in `npm test` for the same reason `deck-source.test.ts` does: the split that earns a
// separate command is network egress, not test style, and loopback is not egress. The cost is a
// process spawn per test, ~200ms each, which is what running the real thing is worth.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import { type AddressInfo } from "node:net";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { type Card } from "./card.ts";

/** The program, as a path to hand to `node`. */
const MAIN_PATH = join(import.meta.dirname, "main.ts");

/** A3: the name the program prints when the command line does not supply one. */
const DEFAULT_PLAYER_NAME = "Razvan";

/**
 * The deck that deals the spec's published example, in the order A2 draws it.
 *
 * Player `D2,H2` (4), dealer `S7,S10` (17), the player draws `C6` and `H9` to stand on 19, and the
 * dealer draws `CJ` to 27 and busts. Seven cards, no card wasted — a shorter deck cannot reach the
 * dealer's turn and a longer one would leave the reader wondering which cards mattered.
 */
const SPEC_EXAMPLE_DECK: Card[] = [
  { suit: "DIAMONDS", value: "2" },
  { suit: "HEARTS", value: "2" },
  { suit: "SPADES", value: "7" },
  { suit: "SPADES", value: "10" },
  { suit: "CLUBS", value: "6" },
  { suit: "HEARTS", value: "9" },
  { suit: "CLUBS", value: "J" },
];

/**
 * R15: the spec's example output, transcribed from the brief rather than produced by the program.
 *
 * `render.test.ts` asserts these same bytes against a hand-built `RoundResult`, and deliberately
 * imports no runtime value from `game.ts` so that a failure there names either the rules or the
 * formatter, never both. That argument is about isolating a fault inside one module, and it holds.
 *
 * This assertion is a different claim at a different level: that the rules, the formatter and the
 * wiring between them agree on one deck, end to end. It is not a less isolated version of the
 * render test — with every module beneath it independently proven, this going red while they stay
 * green means the *wiring* is wrong, which is the only thing nothing else can catch.
 */
const SPEC_EXAMPLE_OUTPUT = "Winner: Ivar\n\nDealer | 27 | S7,S10,CJ\nIvar | 19 | D2,H2,C6,H9\n";

/** A8: too few cards for the initial deal of four, so the first round cannot start. */
const SHORT_DECK: Card[] = [
  { suit: "HEARTS", value: "5" },
  { suit: "SPADES", value: "7" },
  { suit: "CLUBS", value: "K" },
];

/** What the server sends for the next request. Set by `serving` at the top of each test. */
type Reply = { status: number; body: string };

let server: Server;
let baseUrl: string;
let currentReply: Reply = { status: 200, body: "[]" };

before(async () => {
  server = createServer((_request, response) => {
    response.writeHead(currentReply.status, { "content-type": "application/json" });
    response.end(currentReply.body);
  });

  // Port 0 asks the OS for a free port. A fixed one would fail on a machine already using it.
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });

  baseUrl = `http://127.0.0.1:${portOf(server)}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

describe("the program — a round it can play (R1, R14, R15, A3, A10)", () => {
  it("R15, A10: the spec's deck through the real program prints the spec's example, byte for byte", async () => {
    const run = await runCli([servingDeck(SPEC_EXAMPLE_DECK), "Ivar"]);

    assert.equal(run.exitCode, 0, `exited ${run.exitCode}; stderr: ${run.stderr}`);
    assert.equal(run.stderr, "", "a successful round must write nothing to stderr");

    // `equal`, not `match`: A10 fixes the punctuation and the single trailing newline, and a regex
    // that tolerated a second one would pass against the `console.log` this program is written to
    // avoid.
    assert.equal(run.stdout, SPEC_EXAMPLE_OUTPUT);
  });

  it("R1, A3: with only a URL, the name is the default", async () => {
    // `cli.test.ts` proves `parseArgs` fills the default in; it hands the function an array it
    // built itself. This proves the same default survives a real `process.argv` — and that the two
    // arguments are read in the order R1 and A3 give them, since a program that swapped them would
    // try to fetch a deck from "Ivar" and never print a line at all.
    const run = await runCli([servingDeck(SPEC_EXAMPLE_DECK)]);

    assert.equal(run.exitCode, 0, `exited ${run.exitCode}; stderr: ${run.stderr}`);
    assert.equal(run.stdout, SPEC_EXAMPLE_OUTPUT.replaceAll("Ivar", DEFAULT_PLAYER_NAME));
  });
});

describe("the program — a round it cannot play (A8, A9)", () => {
  // One test per error class that can reach `main.ts`'s catch block. The program prints all three
  // the same way on purpose, so what is under test is that each one *arrives* there — an error
  // swallowed on the way would exit zero with an empty stdout and look like a game nobody won.

  it("A8: a deck too short to deal exits non-zero, and says how short", async () => {
    // Nothing else in the repo runs this path as a process. `game.test.ts` proves
    // `DeckExhaustedError` is raised; the end-to-end tier proves 52 real cards never raise it.
    // Neither proves what the program does when it is raised.
    const run = await assertFailedRun([servingDeck(SHORT_DECK)]);

    assert.ok(
      run.stderr.includes(`${SHORT_DECK.length} cards`),
      `stderr did not say how many cards there were: ${run.stderr}`,
    );
  });

  it("A9: a body that arrived and was not a deck exits non-zero, naming the card at fault", async () => {
    const run = await assertFailedRun([
      serving({ status: 200, body: '[{"suit":"SPADE","value":"5"}]' }),
    ]);

    assert.ok(
      run.stderr.includes("card at index 0"),
      `stderr did not name the offending card: ${run.stderr}`,
    );
  });

  it("A9: an HTTP error status exits non-zero, naming the status", async () => {
    const run = await assertFailedRun([serving({ status: 404, body: "not found" })]);

    assert.ok(run.stderr.includes("404"), `stderr did not name the status: ${run.stderr}`);
  });
});

/**
 * Run the program expecting it to fail, and hand back what it left behind.
 *
 * The three assertions here belong to every failure rather than to any one of them, and they are
 * A9 in full: a non-zero exit, nothing on stdout, and an explanation on stderr under the program's
 * own name. The empty stdout is the one that matters most — stdout carries the game result, so a
 * partial round printed before the failure would be a wrong answer rather than an error.
 */
async function assertFailedRun(args: string[]): Promise<CliRun> {
  const run = await runCli(args);

  assert.notEqual(run.exitCode, 0, "a failed round must exit non-zero");
  assert.equal(run.stdout, "", "stdout carries the game result and nothing else");
  assert.match(run.stderr, /^blackjack: /);

  return run;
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
 * `spawn` rather than `execFile`: half the tests here expect a non-zero exit, which `execFile`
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

/** Point the server at `reply` for the next request, and give back the URL to ask for it. */
function serving(reply: Reply): string {
  currentReply = reply;
  return `${baseUrl}/blackjack/shuffle`;
}

/** The common case: a well-formed deck, served as R3 describes it. */
function servingDeck(deck: Card[]): string {
  return serving({ status: 200, body: JSON.stringify(deck) });
}

/** The port the server ended up on. `address()` is widest at its most useless, so narrow it here. */
function portOf(listening: Server): number {
  const address: string | AddressInfo | null = listening.address();
  assert.ok(
    address !== null && typeof address !== "string",
    `expected a bound TCP address, got ${String(address)}`,
  );
  return address.port;
}
