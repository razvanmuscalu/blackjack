// The integration tier: `fetchDeck` against a real HTTP server.
//
// The server is a `node:http` server on an ephemeral port, bound to loopback. `fetchDeck` makes a
// genuine `fetch` call over a real socket, so URL handling, status handling, JSON decoding and the
// connection failures of A9 are all exercised as written rather than against a stand-in.
//
// This still runs offline. Loopback is the only network interface it needs, which is why it shares
// `npm test` with the unit tier — the split that earns its own command is "does this need the
// internet", and that is the end-to-end tier's job.
//
// Rejected alternative: `undici`'s `MockAgent`. On Node 24 the npm `undici` package and the copy
// built into Node register their dispatcher under different globals, so `setGlobalDispatcher`
// installs a mock that the global `fetch` never consults — and the test then hits the real network
// and passes, which is worse than failing. See DESIGN.md.

import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { type AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";

import { DeckParseError, type Card, type DeckParseFailure } from "./card.ts";
import { DeckFetchError, fetchDeck, type DeckFetchFailure } from "./deck-source.ts";

/** What the server sends for the next request. Set by `serving` at the top of each test. */
type Reply = { status: number; body: string };

/** A deck small enough to read in a failing assertion, and well-formed per R3. */
const DECK: Card[] = [
  { suit: "HEARTS", value: "5" },
  { suit: "SPADES", value: "7" },
];

let server: Server;
let baseUrl: string;
let currentReply: Reply = { status: 200, body: "[]" };
let lastRequestPath: string | undefined;

before(async () => {
  server = createServer((request, response) => {
    lastRequestPath = request.url;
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

describe("fetchDeck — a well-formed response", () => {
  it("R1, R3: a 200 carrying a deck returns the parsed cards", async () => {
    const url = serving({ status: 200, body: JSON.stringify(DECK) });

    assert.deepEqual(await fetchDeck(url), DECK);
  });

  it("R1: the URL it is given is the URL it requests", async () => {
    // `fetchDeck` builds no URL, it is handed one. This is the assertion that proves it does not
    // quietly rewrite it — and it is only reachable because a real request actually arrives.
    await fetchDeck(serving({ status: 200, body: JSON.stringify(DECK) }));

    assert.equal(lastRequestPath, "/blackjack/shuffle");
  });

  it("R3: an empty deck is a valid response — running out of cards is A8's problem", async () => {
    assert.deepEqual(await fetchDeck(serving({ status: 200, body: "[]" })), []);
  });
});

describe("fetchDeck — the deck never arrived (A9)", () => {
  for (const status of [400, 404, 500, 503]) {
    it(`A9: HTTP ${status} is an error, not an empty deck`, async () => {
      // The status is asserted as well as the reason, which proves it is read off the response
      // rather than hardcoded.
      await assertFetchRejected(
        serving({ status, body: JSON.stringify(DECK) }),
        "unexpected-status",
        status,
      );
    });
  }

  it("A9: a 200 promising JSON and not delivering is an error", async () => {
    // The realistic shape of this failure: a proxy or captive portal answering with HTML.
    await assertFetchRejected(
      serving({ status: 200, body: "<html>gateway error</html>" }),
      "malformed-json",
      200,
    );
  });

  it("A9: a host that is not listening is an error", async () => {
    await assertFetchRejected(await unusedUrl(), "request-failed", undefined);
  });

  it("A9: a URL that is not a URL is an error", async () => {
    // The "bad URL" case. `fetch` rejects it rather than throwing synchronously, and catching it
    // here is what lets `parseArgs` stay a pure string-picker with no validation of its own.
    await assertFetchRejected("not-a-url", "request-failed", undefined);
  });

  it("A9: the message says what went wrong, not just `fetch failed`", async () => {
    // Pins the cause-unwrapping in `describeFailure`. Node's fetch rejects with a bare
    // `TypeError: fetch failed`; the part a human can act on lives only on its `cause`.
    const error = await captureFetchFailure(await unusedUrl());

    assert.match(error.message, /ECONNREFUSED/);
  });

  it("A9: the message names the URL that failed", async () => {
    const url = await unusedUrl();
    const error = await captureFetchFailure(url);

    assert.ok(error.message.includes(url), `message did not name the URL: ${error.message}`);
  });
});

describe("fetchDeck — the deck arrived and was not a deck (R4, A9)", () => {
  // A propagation test, not a parsing test. What counts as a malformed deck is settled in
  // `card.test.ts`; all that matters here is that `parseDeck`'s error reaches the caller intact
  // rather than being swallowed or rewrapped as a fetch failure.
  const CASES: ReadonlyArray<readonly [string, string, DeckParseFailure, number | undefined]> = [
    ["a JSON object is not a deck", '{"cards":[]}', "not-an-array", undefined],
    ["a card must be an object", '["S7"]', "not-an-object", 0],
    ["a suit outside R4's four", '[{"suit":"SPADE","value":"5"}]', "invalid-suit", 0],
    ["a value outside R4's thirteen", '[{"suit":"SPADES","value":"1"}]', "invalid-value", 0],
  ];

  for (const [name, body, reason, index] of CASES) {
    it(`R4, A9: ${name} surfaces as a DeckParseError`, async () => {
      const caught = await captureRejection(serving({ status: 200, body }));

      const error = caught instanceof DeckParseError ? caught : undefined;
      assert.ok(error, `expected a DeckParseError, got ${String(caught)}`);
      assert.ok(
        !(caught instanceof DeckFetchError),
        "a body that arrived intact must not be reported as a fetch failure",
      );
      assert.equal(error.reason, reason);
      assert.equal(error.index, index);
    });
  }
});

/** The port the server ended up on. `address()` is widest at its most useless, so narrow it here. */
function portOf(listening: Server): number {
  const address: string | AddressInfo | null = listening.address();
  assert.ok(
    address !== null && typeof address !== "string",
    `expected a bound TCP address, got ${String(address)}`,
  );
  return address.port;
}

/** Point the server at `reply` for the next request, and give back the URL to ask for it. */
function serving(reply: Reply): string {
  currentReply = reply;
  lastRequestPath = undefined;
  return `${baseUrl}/blackjack/shuffle`;
}

/**
 * A URL on the loopback interface with nothing listening: bind a port, read it, release it.
 *
 * Not a hardcoded port, which might be in use on the machine running the tests. Specifically not
 * `127.0.0.1:1` either — that is rejected as `bad port` before a connection is attempted, so the
 * test would pass without ever proving that a refused connection is handled.
 */
async function unusedUrl(): Promise<string> {
  const throwaway = createServer();
  await new Promise<void>((resolve) => {
    throwaway.listen(0, "127.0.0.1", () => resolve());
  });
  const url = `http://127.0.0.1:${portOf(throwaway)}/blackjack/shuffle`;
  await new Promise<void>((resolve, reject) => {
    throwaway.close((error) => (error ? reject(error) : resolve()));
  });
  return url;
}

/** Assert that `fetchDeck` failed to get a deck for the stated reason. */
async function assertFetchRejected(
  url: string,
  reason: DeckFetchFailure,
  status: number | undefined,
): Promise<void> {
  const error = await captureFetchFailure(url);
  assert.equal(error.reason, reason);
  assert.equal(error.status, status);
}

/** Run `fetchDeck` expecting a `DeckFetchError`, and hand back the one it threw. */
async function captureFetchFailure(url: string): Promise<DeckFetchError> {
  const caught = await captureRejection(url);
  const error = caught instanceof DeckFetchError ? caught : undefined;
  assert.ok(error, `expected a DeckFetchError, got ${String(caught)}`);
  return error;
}

/** Run `fetchDeck` expecting it to reject, and hand back whatever it threw. */
async function captureRejection(url: string): Promise<unknown> {
  try {
    await fetchDeck(url);
  } catch (caught) {
    return caught;
  }
  assert.fail("expected fetchDeck to reject, but it returned a deck");
}
