// Where a deck comes from.
//
// R1: GET the deck URL and turn the response into cards. Everything that can go wrong between
// "here is a URL" and "here are cards" is caught here and named (A9), so `main.ts` has one thing to
// print and the game rules never see a failure at all.
//
// The HTTP boundary and the schema boundary are the same line, so a source returns cards rather
// than a decoded body: `Response.json()` is typed `any`, and handing it straight to
// `parseDeck(input: unknown)` is what stops that `any` travelling any further.
//
// X5 turned the one function this file used to be into an interface with three implementations, and
// the reason is F10 rather than the interface. F10 was deferred as a thing to *add to* `fetchDeck` —
// "an `AbortSignal.timeout()` and a small retry loop" inside it. Written that way it is two more
// branches in a function that already has three. Written as a `DeckSource` the retry is a small
// class that says what it does in its name, and `main.ts` composes the policy it wants:
//
//   new RetryingDeckSource(new HttpDeckSource(url, timeout), attempts, delay)
//
// The honest weakness, since this branch has no tests to point at: the usual argument for an
// interface at an I/O boundary is that it can be faked, and there is nothing here doing the faking.
// `FixedDeckSource` earns its place another way — it makes a deterministic run available from the
// command line, which the program could not do before — but the testability half of the argument is
// on credit until the tests come back.
//
// F9 was built on top of this interface as a fourth implementation and then taken back out. What it
// was and why it is not here is recorded against F9 in `BACKLOG.md`, along with the one thing it
// needed that this file could not provide.
//
// `interface` rather than a `type` with a method on it. The two are near-interchangeable in
// TypeScript and both are structural: a class does not have to say `implements DeckSource` to be
// one, and any object with a matching `nextDeck` already is. That is the opposite of Java, where the
// `implements` is what makes it true, and it is worth naming because the `implements` clauses below
// are doing a *weaker* job than they look like they are doing. They are a check on the class, not a
// gate on the type — they make the compiler complain here rather than at the call site if a
// signature drifts. `interface` is the keyword that says "a shape somebody else implements", and
// declaration merging, the one real difference between the two, is not wanted either way.

import { setTimeout as delay } from "node:timers/promises";

import { DeckParseError, parseDeck, type Card } from "./card.ts";

/** F10: the `timeoutMs` that means "wait as long as it takes" — a duration no request can be under. */
const NO_TIMEOUT = 0;

/**
 * Cards to play a round with.
 *
 * One method and no arguments, which is the smallest thing the three implementations below have in
 * common: a round needs a deck, and where it came from is the caller's business rather than the
 * round's.
 *
 * It takes no argument *now*. F9's shoe wanted one — the cards the last round did not use, passed
 * down so that reusing them could be a decision a source makes rather than state it keeps — and that
 * parameter left with it, because a parameter no implementation reads is a comment about a feature
 * that is not here.
 */
export interface DeckSource {
  nextDeck(): Promise<readonly Card[]>;
}

/** Which part of fetching the deck went wrong. */
export type DeckFetchFailure =
  | "request-failed"
  | "timed-out"
  | "unexpected-status"
  | "malformed-json";

/**
 * A9: the deck could not be fetched.
 *
 * Mirrors `DeckParseError`: a `reason` from a small union so a caller can tell the failures apart
 * without matching on message prose, and a message specific enough for a human reading stderr.
 *
 * The two are deliberately separate types rather than one. This one means the deck never arrived;
 * `DeckParseError` means it arrived and was not a deck. `main.ts` prints both the same way, but a
 * reader of the message should not have to work out which happened.
 *
 * F10 is the first caller to *read* the reason rather than only print it: `RetryingDeckSource`
 * decides what is worth asking twice, and a refused connection and a malformed body are not the
 * same question. That is what the union was for, and it went unused until now.
 */
export class DeckFetchError extends Error {
  readonly reason: DeckFetchFailure;
  /** The HTTP status. `undefined` when no response arrived, so there is no status to blame. */
  readonly status: number | undefined;

  constructor(reason: DeckFetchFailure, status: number | undefined, message: string) {
    super(message);
    this.name = "DeckFetchError";
    this.reason = reason;
    this.status = status;
  }
}

/**
 * R1, R3, A9: a fresh deck from the endpoint, every time it is asked.
 *
 * The behaviour this whole file used to be, unchanged apart from F10's timeout. Every call is a new
 * GET and a new 52 cards, which is what a round played against the sandbox endpoint has always done.
 *
 * `timeoutMs` is a constructor parameter and not a decorator, which is the one place the
 * decorator-over-an-interface story does not reach. A retry composes because it is made of whole
 * calls: wrap a source, call it again. A timeout is not — it has to reach *inside* the call, to the
 * `fetch` that is holding the socket, and the only way to hand a `RetryingDeckSource` that reach
 * would be to put an `AbortSignal` in `DeckSource`'s signature, where the other implementations have
 * nothing to do with one. So the part that composes is composed and the part that belongs to whoever
 * makes the request stays with it.
 */
export class HttpDeckSource implements DeckSource {
  #url: string;
  #timeoutMs: number;

  /** `timeoutMs` of `NO_TIMEOUT` waits as long as the host does — Node's default, and A9's cost. */
  constructor(url: string, timeoutMs: number = NO_TIMEOUT) {
    this.#url = url;
    this.#timeoutMs = timeoutMs;
  }

  async nextDeck(): Promise<readonly Card[]> {
    const response = await this.#request();

    if (!response.ok) {
      throw new DeckFetchError(
        "unexpected-status",
        response.status,
        `GET ${this.#url} returned HTTP ${response.status}`,
      );
    }

    return parseDeck(await this.#decodeJsonBody(response));
  }

  /** The request itself, with a failure to reach the host named rather than left as `fetch failed`. */
  async #request(): Promise<Response> {
    try {
      // `return await`, not `return`: without the `await` the promise is handed to the caller
      // unresolved and its rejection lands outside this `try`, so the `catch` below never runs.
      return await fetch(this.#url, { signal: this.#deadline() });
    } catch (caught) {
      // F10: a timeout is a `DOMException` named `TimeoutError`, and it is worth telling apart from
      // a refused connection. Both mean no deck arrived; only one of them is the program's own
      // patience running out, and only that one is explained by a number in this file.
      if (caught instanceof Error && caught.name === "TimeoutError") {
        throw new DeckFetchError(
          "timed-out",
          undefined,
          `GET ${this.#url} did not answer within ${this.#timeoutMs}ms`,
        );
      }
      throw new DeckFetchError(
        "request-failed",
        undefined,
        `could not GET ${this.#url}: ${describeFailure(caught)}`,
      );
    }
  }

  /**
   * F10: the signal that gives up, or none.
   *
   * `AbortSignal.timeout` rather than an `AbortController` and a `setTimeout` of this file's own:
   * the platform's version cancels its own timer when the request settles, so a fast response does
   * not leave a pending timer holding the event loop open. That mattered here — a CLI that exits
   * when the event loop drains would otherwise sit for the length of the timeout after printing.
   */
  #deadline(): AbortSignal | undefined {
    return this.#timeoutMs === NO_TIMEOUT ? undefined : AbortSignal.timeout(this.#timeoutMs);
  }

  /**
   * The body, decoded.
   *
   * Returns `unknown` because `Response.json()` returns `any`, and this is the method that contains
   * it — the value goes straight into `parseDeck`, which accepts `unknown` and hands back `Card[]`.
   */
  async #decodeJsonBody(response: Response): Promise<unknown> {
    try {
      return await response.json();
    } catch (caught) {
      throw new DeckFetchError(
        "malformed-json",
        response.status,
        `GET ${this.#url} returned a body that is not JSON: ${describeFailure(caught)}`,
      );
    }
  }
}

/**
 * The same cards every time, and no network at all.
 *
 * What makes a run of this program reproducible: with a fixed deck and answers piped into stdin, the
 * output is a function of the command line and nothing else. Until X5 there was no way to see the
 * same round twice, because the endpoint reshuffles on every call.
 *
 * The same cards *every* round, not just every run: a session that plays three rounds off this source
 * deals the identical hand three times, because each round asks for a deck and gets this one from the
 * top. That is the honest consequence of a fixed deck and a fresh deck per round, and it is what F9's
 * shoe would change.
 */
export class FixedDeckSource implements DeckSource {
  #cards: readonly Card[];

  constructor(cards: readonly Card[]) {
    this.#cards = cards;
  }

  async nextDeck(): Promise<readonly Card[]> {
    return this.#cards;
  }
}

/** The command-line prefix that means "these are the cards" rather than "this is where they live". */
const FIXED_DECK_PREFIX = "deck:";

/**
 * The cards written into the deck argument, if that is what it is.
 *
 * `undefined` rather than a throw when the argument is an ordinary URL, because "not a fixed deck"
 * is the normal case and not a failure. A malformed fixed deck *is* a failure, and it fails as a
 * `DeckParseError` — the same error, and for a bad card the same message, that a malformed deck from
 * the endpoint produces.
 *
 * The cards are written as the JSON the endpoint sends, which is why this function is four lines and
 * has no card parser in it. A shorter form — `SA,H10,DK`, the notation `formatCard` prints — was the
 * obvious thing to want and was turned down: it needs the inverse of `card.ts`'s `SUIT_LETTERS`,
 * which is R4's suits written down a second place, and it would be a second card format that has to
 * be kept in step with the first. Passing the endpoint's own JSON keeps `parseDeck` the only thing
 * in the program that decides what a card is. The cost is a long command line, and it is a command
 * line typed by whoever is debugging rather than by a player.
 */
export function fixedDeckIn(deckArgument: string): readonly Card[] | undefined {
  if (!deckArgument.startsWith(FIXED_DECK_PREFIX)) {
    return undefined;
  }
  return parseDeck(decodeJson(deckArgument.slice(FIXED_DECK_PREFIX.length)));
}

/**
 * The written-out deck, decoded — or a failure that says which deck it was talking about.
 *
 * `JSON.parse` throws a `SyntaxError` reading *"Unexpected token 'o'"*, which A9 would print without
 * the word "deck" anywhere in it. The two ways a fixed deck can be wrong — not JSON, and not a deck —
 * are the same mistake to whoever typed it, so they get told the same way. `not-an-array` is the
 * closest of `DeckParseError`'s reasons and it is not a stretch: text that is not JSON is certainly
 * not a list of cards.
 */
function decodeJson(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch (caught) {
    throw new DeckParseError(
      "not-an-array",
      undefined,
      `the ${FIXED_DECK_PREFIX} argument is not JSON: ${describeFailure(caught)}`,
    );
  }
}

/**
 * F10: another source, asked again when it is worth asking again.
 *
 * A decorator: it *is* a `DeckSource` and it *has* a `DeckSource`, so it can stand anywhere one
 * stands and the source it wraps never learns it has been wrapped. That is the shape worth having
 * over the alternative the backlog described — "an `AbortSignal.timeout()` and a small retry loop"
 * added to `fetchDeck` — because the retry is then a thing with a name and a test surface of its
 * own, rather than two more branches in the function that also does the parsing.
 *
 * What is *not* retried is the more interesting half. A `DeckParseError` means the deck arrived and
 * was not a deck, and a second identical request will produce a second identical mess; retrying it
 * would turn one clear failure into three slow ones. The same goes for a 404 and for a body that is
 * not JSON. Only the failures that a moment's patience can plausibly fix are asked again.
 */
export class RetryingDeckSource implements DeckSource {
  #source: DeckSource;
  #attempts: number;
  #delayMs: number;

  /** `attempts` counts the first try, so `1` is no retry at all and `3` is one try and two more. */
  constructor(source: DeckSource, attempts: number, delayMs: number) {
    this.#source = source;
    this.#attempts = attempts;
    this.#delayMs = delayMs;
  }

  async nextDeck(): Promise<readonly Card[]> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        // `return await` for the reason `HttpDeckSource.#request` gives: without it the rejection
        // lands outside this `try` and the retry never happens.
        return await this.#source.nextDeck();
      } catch (caught) {
        if (attempt >= this.#attempts || !isWorthRetrying(caught)) {
          throw caught;
        }
        // A fixed pause rather than an exponential backoff. Backoff is what protects a service from
        // a fleet of clients; this is one CLI making at most a handful of requests, and the number
        // of attempts is the bound that matters. Doubling would only make the failure slower.
        await delay(this.#delayMs);
      }
    }
  }
}

/**
 * Whether the same request is worth making twice.
 *
 * A `switch` with no `default`, which is the same device `applyPlayerAction` uses in `game.ts`: a new
 * `DeckFetchFailure` leaves a path returning `undefined` against a declared `boolean`, so adding one
 * fails to compile here until somebody decides whether it is retryable. The decision is the sort
 * that gets made once and then quietly goes stale; this is the compiler holding it open.
 */
function isWorthRetrying(caught: unknown): boolean {
  if (!(caught instanceof DeckFetchError)) {
    return false;
  }
  switch (caught.reason) {
    case "request-failed":
    case "timed-out":
      return true;
    case "unexpected-status":
      // 5xx is the server saying it failed, 429 is it saying "not so fast". Everything else in the
      // 4xx range is a statement about the request, and the request will be identical next time.
      return caught.status === 429 || (caught.status !== undefined && caught.status >= 500);
    case "malformed-json":
      return false;
  }
}

/**
 * What actually went wrong, as a sentence.
 *
 * Not cosmetic: Node's `fetch` rejects with a bare `TypeError: fetch failed`, and the part a human
 * can act on — `connect ECONNREFUSED 127.0.0.1:40621`, `getaddrinfo ENOTFOUND …` — is only on its
 * `cause`. A9 puts this text on stderr, so unwrapping it is the difference between a message that
 * explains the failure and one that restates it.
 */
function describeFailure(caught: unknown): string {
  if (caught instanceof Error) {
    return caught.cause instanceof Error ? caught.cause.message : caught.message;
  }
  return String(caught);
}
