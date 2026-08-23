import { fetchDeck } from "./deck-source.ts";
import { playRound } from "./game.ts";
import { parseArgs } from "./cli.ts";
import { renderResult } from "./render.ts";

async function main(): Promise<void> {
  const { deckUrl, playerName } = parseArgs(process.argv.slice(2));
  const deck = await fetchDeck(deckUrl);
  const result = playRound(deck, playerName);

  process.stdout.write(renderResult(result));
}

try {
  await main();
} catch (caught) {
  const explanation = caught instanceof Error ? caught.message : String(caught);
  process.stderr.write(`blackjack: ${explanation}\n`);

  process.exitCode = 1;
}
