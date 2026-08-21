// The one network call in the program.
//
// R1: GET the deck URL and turn the response into cards. Everything that can go wrong between
// "here is a URL" and "here are cards" is caught here and named (A9), so `main.ts` has one thing to
// print and the game rules never see a failure at all.
//
// The HTTP boundary and the schema boundary are the same line, so this function returns cards
// rather than a decoded body: `Response.json()` is typed `any`, and handing it straight to
// `parseDeck(input: unknown)` is what stops that `any` travelling any further.

import { parseDeck, type Card } from "./card.ts";

/** Which part of fetching the deck went wrong. */
export type DeckFetchFailure =
  | "request-failed"
  | "unexpected-status"
  | "malformed-json";

/**
 * A9: the deck could not be fetched.
 *
 * Mirrors `DeckParseError`: a `reason` from a small union so tests can tell the failures apart
 * without matching on message prose, and a message specific enough for a human reading stderr.
 *
 * The two are deliberately separate types rather than one. This one means the deck never arrived;
 * `DeckParseError` means it arrived and was not a deck. `main.ts` prints both the same way, but a
 * reader of the message should not have to work out which happened.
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
 * R1, R3, A9: GET the deck at `url` and return its cards.
 *
 * Throws `DeckFetchError` when the deck did not arrive, and `DeckParseError` — unchanged, straight
 * from `parseDeck` — when it arrived but was not a deck. No retries and no timeout; both are
 * [F10](../docs/BACKLOG.md).
 */
export async function fetchDeck(url: string): Promise<readonly Card[]> {
  const response = await requestDeck(url);

  if (!response.ok) {
    throw new DeckFetchError(
      "unexpected-status",
      response.status,
      `GET ${url} returned HTTP ${response.status}`,
    );
  }

  return parseDeck(await decodeJsonBody(response, url));
}

/** The request itself, with a failure to reach the host named rather than left as `fetch failed`. */
async function requestDeck(url: string): Promise<Response> {
  try {
    // `return await`, not `return`: without the `await` the promise is handed to the caller
    // unresolved and its rejection lands outside this `try`, so the `catch` below never runs.
    return await fetch(url);
  } catch (caught) {
    throw new DeckFetchError(
      "request-failed",
      undefined,
      `could not GET ${url}: ${describeFailure(caught)}`,
    );
  }
}

/**
 * The body, decoded.
 *
 * Returns `unknown` because `Response.json()` returns `any`, and this is the function that contains
 * it — the value goes straight into `parseDeck`, which accepts `unknown` and hands back `Card[]`.
 */
async function decodeJsonBody(response: Response, url: string): Promise<unknown> {
  try {
    return await response.json();
  } catch (caught) {
    throw new DeckFetchError(
      "malformed-json",
      response.status,
      `GET ${url} returned a body that is not JSON: ${describeFailure(caught)}`,
    );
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
