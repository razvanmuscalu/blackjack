import { parseDeck, type Card } from "./card.ts";

export type DeckFetchFailure =
  | "request-failed"
  | "unexpected-status"
  | "malformed-json";

export class DeckFetchError extends Error {
  readonly reason: DeckFetchFailure;
  readonly status: number | undefined;

  constructor(reason: DeckFetchFailure, status: number | undefined, message: string) {
    super(message);
    this.name = "DeckFetchError";
    this.reason = reason;
    this.status = status;
  }
}

export async function fetchDeck(url: string): Promise<Card[]> {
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

async function requestDeck(url: string): Promise<Response> {
  try {
    return await fetch(url);
  } catch (caught) {
    throw new DeckFetchError(
      "request-failed",
      undefined,
      `could not GET ${url}: ${describeFailure(caught)}`,
    );
  }
}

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

function describeFailure(caught: unknown): string {
  if (caught instanceof Error) {
    return caught.cause instanceof Error ? caught.cause.message : caught.message;
  }
  return String(caught);
}
