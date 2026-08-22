import { formatCard } from "./card.ts";
import { type DealerUpcard } from "./dealer.ts";
import { type Hand } from "./hand.ts";
import { type Participant, type RoundResult, type SettledPlayer } from "./round.ts";
import { type Seat } from "./table.ts";

const FIELD_SEPARATOR = " | ";
const CARD_SEPARATOR = ",";

function formatHand(hand: Hand): string {
  return hand.cards.map((card) => formatCard(card)).join(CARD_SEPARATOR);
}

function formatParticipant(participant: Participant | SettledPlayer): string {
  const fields = [participant.name, String(participant.hand.score), formatHand(participant.hand)];
  if (isSettled(participant)) {
    fields.push(participant.outcome);
  }
  return fields.join(FIELD_SEPARATOR);
}

function isSettled(participant: Participant | SettledPlayer): participant is SettledPlayer {
  return "outcome" in participant;
}

const ACTION_PROMPT = "hit or stand? ";
const HIDDEN_CARD = "??";
const HIDDEN_SCORE = "?";

function formatDealerUpcard(dealer: DealerUpcard): string {
  const cards = [
    ...dealer.shown.map((card) => formatCard(card)),
    ...Array.from({ length: dealer.hidden }, () => HIDDEN_CARD),
  ];

  return [dealer.name, HIDDEN_SCORE, cards.join(CARD_SEPARATOR)].join(FIELD_SEPARATOR);
}

type LiveTable = {
  readonly dealerUpcard: DealerUpcard;
  readonly players: readonly Participant[];
  readonly active: Participant;
};

export function renderLiveRound(table: LiveTable): string {
  const lines = [
    formatDealerUpcard(table.dealerUpcard),
    ...table.players.map((player) => formatParticipant(player)),
  ];

  return `${lines.join("\n")}\n${table.active.name}, ${ACTION_PROMPT}`;
}

export function renderResult(result: RoundResult): string {
  const lines = [
    formatParticipant(result.dealer),
    ...result.players.map((player) => formatParticipant(player)),
  ];

  return `${lines.join("\n")}\n`;
}

export function renderStandings(seats: readonly Seat[]): string {
  const lines = seats.map((seat) => [seat.name, String(seat.chips)].join(FIELD_SEPARATOR));
  return `\n${lines.join("\n")}\n`;
}
