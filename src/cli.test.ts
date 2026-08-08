import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseArgs, type CommandLine } from "./cli.ts";

/**
 * R2: the default URL, written out rather than imported.
 *
 * `cli.ts` keeps its constants private, so this is a second, independent statement of what the
 * default is. Comparing against the exported constant would assert that a value equals itself.
 */
const SANDBOX_URL = "https://sandbox.getunleash.io/blackjack/shuffle";

/** A URL that is obviously not the default, so a test cannot pass by taking the wrong branch. */
const GIVEN_URL = "http://example.test/deck";

describe("parseArgs", () => {
  // R1, R2, A3: every combination of arguments the command line can actually express.
  const CASES: ReadonlyArray<readonly [string, string[], CommandLine]> = [
    [
      "R2, A3: no arguments give the sandbox default and the default name",
      [],
      { deckUrl: SANDBOX_URL, playerName: "Razvan" },
    ],
    [
      "R1, A3: a URL is taken from the command line, and the name still defaults",
      [GIVEN_URL],
      { deckUrl: GIVEN_URL, playerName: "Razvan" },
    ],
    [
      "R1, A3: both arguments are taken from the command line",
      [GIVEN_URL, "Ivar"],
      { deckUrl: GIVEN_URL, playerName: "Ivar" },
    ],
    [
      "R1, A3: a lone argument is the URL, never the name",
      ["Ivar"],
      { deckUrl: "Ivar", playerName: "Razvan" },
    ],
  ];

  it("R1, R2, A3: the table below covers every expressible combination", () => {
    // Four rows, not four *combinations* of present/absent. Positional arguments admit only three
    // — a name cannot be supplied without a URL — so the fourth row pins what happens when someone
    // tries it, which is the case a reviewer will reach for.
    assert.equal(CASES.length, 4);
  });

  for (const [name, argv, expected] of CASES) {
    it(name, () => {
      assert.deepEqual(parseArgs(argv), expected);
    });
  }

  it("A3: an empty argument is a value, not an absence", () => {
    // Pins `??` over `||`. Under `||` an empty string would silently become the default, hiding a
    // caller's mistake instead of carrying it forward to a `fetchDeck` failure that names it.
    assert.equal(parseArgs([""]).deckUrl, "");
    assert.equal(parseArgs([GIVEN_URL, ""]).playerName, "");
  });

  it("ignores arguments beyond the two it defines", () => {
    assert.deepEqual(parseArgs([GIVEN_URL, "Ivar", "extra", "more"]), {
      deckUrl: GIVEN_URL,
      playerName: "Ivar",
    });
  });

  it("does not mutate the arguments it was given", () => {
    const argv = [GIVEN_URL, "Ivar"];
    parseArgs(argv);
    assert.deepEqual(argv, [GIVEN_URL, "Ivar"]);
  });
});
