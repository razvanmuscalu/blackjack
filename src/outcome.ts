import { type Hand } from "./hand.ts";

export type Outcome = "win" | "lose" | "push";

export function decideOutcome(player: Hand, dealer: Hand): Outcome {
  if (player.isBust()) {
    return "lose";
  }
  if (player.isBlackjack()) {
    return "win";
  }
  if (dealer.isBust()) {
    return "win";
  }

  if (player.score > dealer.score) {
    return "win";
  }
  if (player.score < dealer.score) {
    return "lose";
  }
  return "push";
}
