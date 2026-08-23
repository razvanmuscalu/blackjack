import { setTimeout as delay } from "node:timers/promises";

import { DeckParseError, parseDeck, type Card } from "./card.ts";

const NO_TIMEOUT = 0;

export interface DeckSource {
  nextDeck(): Promise<readonly Card[]>;
}

export type DeckFetchFailure =
  | "request-failed"
  | "timed-out"
  | "unexpected-status"
  | "malformed-json";

export class DeckFetchError extends Error {
  readonly reason: DeckFetchFailure;
  readonly status: number | undefined;
  readonly transient: boolean;

  constructor(reason: DeckFetchFailure, status: number | undefined, message: string) {
    super(message);
    this.name = "DeckFetchError";
    this.reason = reason;
    this.status = status;
    this.transient = transientFor(reason, status);
  }
}

function transientFor(reason: DeckFetchFailure, status: number | undefined): boolean {
  switch (reason) {
    case "request-failed":
    case "timed-out":
      return true;
    case "unexpected-status":
      return status === 429 || (status !== undefined && status >= 500);
    case "malformed-json":
      return false;
  }
}

export class HttpDeckSource implements DeckSource {
  #url: string;
  #timeoutMs: number;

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

  async #request(): Promise<Response> {
    try {
      return await fetch(this.#url, { signal: this.#deadline() });
    } catch (caught) {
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

  #deadline(): AbortSignal | undefined {
    return this.#timeoutMs === NO_TIMEOUT ? undefined : AbortSignal.timeout(this.#timeoutMs);
  }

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

export class FixedDeckSource implements DeckSource {
  #cards: readonly Card[];

  constructor(cards: readonly Card[]) {
    this.#cards = cards;
  }

  async nextDeck(): Promise<readonly Card[]> {
    return this.#cards;
  }
}

const FIXED_DECK_PREFIX = "deck:";

export function fixedDeckIn(deckArgument: string): readonly Card[] | undefined {
  if (!deckArgument.startsWith(FIXED_DECK_PREFIX)) {
    return undefined;
  }
  return parseDeck(decodeJson(deckArgument.slice(FIXED_DECK_PREFIX.length)));
}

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

export class RetryingDeckSource implements DeckSource {
  #source: DeckSource;
  #attempts: number;
  #delayMs: number;

  constructor(source: DeckSource, attempts: number, delayMs: number) {
    this.#source = source;
    this.#attempts = attempts;
    this.#delayMs = delayMs;
  }

  async nextDeck(): Promise<readonly Card[]> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.#source.nextDeck();
      } catch (caught) {
        if (attempt >= this.#attempts || !isTransient(caught)) {
          throw caught;
        }

        await delay(this.#delayMs);
      }
    }
  }
}

function isTransient(caught: unknown): boolean {
  return caught instanceof Error && "transient" in caught && caught.transient === true;
}

function describeFailure(caught: unknown): string {
  if (caught instanceof Error) {
    return caught.cause instanceof Error ? caught.cause.message : caught.message;
  }
  return String(caught);
}
