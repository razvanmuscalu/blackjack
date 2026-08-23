import { formatCard, type Card } from "./card.ts";
import { type Participant, type RoundResult } from "./game.ts";

const FIELD_SEPARATOR = " | ";

const CARD_SEPARATOR = ",";

function formatHand(hand: Card[]): string {
  return hand.map((card) => formatCard(card)).join(CARD_SEPARATOR);
}

function formatParticipant(participant: Participant): string {
  return [participant.name, String(participant.score), formatHand(participant.hand)].join(
    FIELD_SEPARATOR,
  );
}

export function renderResult(result: RoundResult): string {
  const lines = [
    `Winner: ${result.winner}`,
    "",
    formatParticipant(result.dealer),
    formatParticipant(result.player),
  ];

  return `${lines.join("\n")}\n`;
}
