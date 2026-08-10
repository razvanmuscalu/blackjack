# Coverage audit

Every requirement and assumption in [`REQUIREMENTS.md`](REQUIREMENTS.md), and the test that proves
it. Anything not proven by a test is listed anyway, with the reason.

This is the last thing T6 does, and it is written as a table because the useful form of the question
is *"which row is empty?"* rather than *"do I feel covered?"*. Filling it in was the audit: a row
that could not be filled was a gap to close in that session, not a note to leave here.

Test names are quoted as they appear in the suite, so a row can be found with a search. Three tiers,
described in [`DESIGN.md`](DESIGN.md):

| Tier | Files | Command |
|---|---|---|
| Unit | `src/*.test.ts` | `npm test` |
| Integration | `src/deck-source.test.ts`, `src/main.test.ts` | `npm test` |
| E2E | `e2e/blackjack.test.ts` | `npm run test:e2e` |

---

## Requirements

| ID | Proven by |
|---|---|
| **R1** — accept a URL on the command line and GET it | `cli.test.ts` "a URL is taken from the command line", "both arguments are taken from the command line" · `deck-source.test.ts` "the URL it is given is the URL it requests" · `main.test.ts` both successful runs, which fetch from a loopback URL given on a real command line · `e2e` "the URL and the name are taken from the command line" |
| **R2** — default to the sandbox URL | `cli.test.ts` "no arguments give the sandbox default and the default name" · `e2e` "with no arguments it plays the sandbox deck and prints R15's exact shape" |
| **R3** — the response is a JSON list of card objects | `card.test.ts` "accepts the card object the spec prints" · `deck-source.test.ts` "a 200 carrying a deck returns the parsed cards" · `e2e` "the live response is a deck this program can parse" |
| **R4** — four suits, thirteen values | `card.test.ts` "the table below covers all thirteen ranks", "the table below covers all four suits", and the twelve rejection cases · `e2e` "the deck is a full 52 cards, with no card repeated" |
| **R5** — J/Q/K are 10, A is 11, numbers are their number | `card.test.ts` one test per rank · `hand.test.ts` "number cards sum", "face cards are 10 each", and both spec-example hands · `e2e` "the printed scores agree with the printed hands" |
| **R6** — the player draws two, then the dealer draws two | `game.test.ts` "the player takes the first two cards, the dealer the next two" |
| **R7** — blackjack is 21 from exactly two cards | `hand.test.ts` the six `isBlackjack` cases · `game.test.ts` "21 reached from three cards is not blackjack — the round plays out normally" |
| **R8** — both blackjack, the Dealer wins | `game.test.ts` "when both have blackjack, the Dealer wins" |
| **R9** — no blackjack, play continues | `game.test.ts` "21 reached from three cards is not blackjack — the round plays out normally", and every test in the R10 and R13 blocks, each of which is a round that got past the blackjack check |
| **R10** — the player draws until 17 or higher | `game.test.ts` "a player dealt 17 or higher draws nothing", "a player below 17 draws until reaching it", "17 exactly is enough to stand" |
| **R11** — a bust player loses regardless of the dealer | `hand.test.ts` the `isBust` boundary at 21 and 22 · `game.test.ts` "the player busts, loses, and the dealer never plays" · `e2e` "the printed scores agree with the printed hands", which asserts a player over 21 never wins |
| **R12** — the dealer plays only if the player has not busted | `game.test.ts` "the player busts, loses, and the dealer never plays" |
| **R13** — the dealer draws until strictly ahead, or busts | `game.test.ts` "the dealer draws until strictly ahead, and then wins", "level is not ahead — a dealer who matches the player draws again", "the dealer busts and the player wins", "a dealer already ahead after the deal draws nothing" — **see the note below on the second exit** |
| **R14** — `H`/`S`/`C`/`D` and the value string as received | `card.test.ts` the four suit cases plus `S7`, `CJ`, `H10` · `render.test.ts` "all four suits print as H, S, C and D" · `main.test.ts` "the spec's deck through the real program prints the spec's example, byte for byte" · `e2e` the card pattern inside the output regex |
| **R15** — `Winner:`, blank line, dealer's line, player's line | `render.test.ts` "reproduces the example byte-for-byte" (the golden test) and the four shape tests · `main.test.ts` the same bytes again, from the real process's stdout rather than from a constructed `RoundResult` · `e2e` the anchored output regex, against a round nobody arranged |

### R13's second exit is unreachable, by invariant

R13 gives the dealer two ways to stop — strictly ahead, or bust — and the code tests only the first.
The second is not untested; it is *not a separate branch*. The dealer plays only when the player has
not busted (R12), so the player's score is at most 21 and any dealer total above 21 is already
strictly higher. Bust and ahead become true on the same card, always. `game.test.ts` "the dealer
busts and the player wins" covers the outcome; no test can cover it as a distinct loop exit because
no deck can produce one. The reasoning, and the rejected alternative of writing the clause anyway,
are in [`DESIGN.md`](DESIGN.md).

---

## Assumptions

| ID | Proven by |
|---|---|
| **A1** — an Ace is always 11 | `card.test.ts` "an Ace is 11 even when it busts the hand — two of them total 22" · `hand.test.ts` "A,A scores 22 — an Ace is never demoted to 1", "an Ace stays 11 even when the hand could be saved by demoting it" |
| **A2** — cards are drawn from the front, in order | `card.test.ts` "preserves the order the deck arrived in" · `game.test.ts` "the player takes the first two cards, the dealer the next two", which fails on any other reading of the list |
| **A3** — the player's name comes from the command line, defaulting to `Razvan` | `cli.test.ts` all four argument rows · `game.test.ts` "the player is named from the argument" · `render.test.ts` "the player's name comes from the result, not from this module" · `main.test.ts` "with only a URL, the name is the default", against a real `process.argv`, and the golden test for the supplied name · `e2e` both successful runs, one taking the default and one the argument |
| **A4** — a one-sided blackjack wins | `game.test.ts` "the player's blackjack alone wins, and neither side draws again", "the dealer's blackjack alone wins, and neither side draws again" |
| **A5** — a tie is unreachable | `game.test.ts` "produces exactly one winner, named", run over every winner branch · `e2e` `parseOutput`, which rejects a winner that is neither participant. **Structural, not only tested**: `RoundResult.winner` is a name, with nothing that could express "nobody" — so a tie has no way to be represented, let alone returned |
| **A6** — busted scores print raw | `game.test.ts` "a busted score is carried raw, not capped at 21" · `render.test.ts` "a busted score prints raw, not capped at 21" · `main.test.ts` the golden test, whose dealer busts and prints `27` · `e2e` "the printed scores agree with the printed hands", which does not cap |
| **A7** — a busted player still gets a full output, dealer at two cards | `game.test.ts` "the player busts, loses, and the dealer never plays", which asserts the dealer's hand is still two cards · `render.test.ts` "the dealer's line comes first even when the dealer lost" |
| **A8** — running out of cards is an error | `game.test.ts` "a deck too short for the initial deal raises", "an empty deck raises", "running out mid-draw raises rather than returning a wrong result", "the message says what went wrong" · `main.test.ts` "a deck too short to deal exits non-zero, and says how short" — the *program's* half of the claim, and the row that was empty until this file existed · `e2e` "one round on a real deck finishes without exhausting it", the other half — that 52 real cards never reach it |
| **A9** — deck-source failures exit non-zero with a message on stderr | `card.test.ts` the twelve `parseDeck` rejection cases · `deck-source.test.ts` four HTTP statuses, a non-JSON body, an unreachable host, a URL that is not a URL, and both message assertions · `main.test.ts` one test per error class that can reach the catch block — `DeckExhaustedError`, `DeckParseError` and a `DeckFetchError` from a 404 — each asserting a non-zero exit, an empty stdout and the `blackjack: ` prefix · `e2e` "a deck it cannot fetch fails loudly, and prints nothing to stdout", the fourth case: a host that does not resolve, which a loopback server cannot stage |
| **A10** — space-pipe-space, comma, and one trailing newline | `render.test.ts` "the output ends in exactly one newline", "cards join with a comma and no space", "a two-card hand has one separator and no trailing comma", and the golden test · `main.test.ts` the golden test, asserting the process's stdout as exact bytes — the only offline check that `main.ts` writes the string rather than `console.log`-ing it · `e2e` the anchored regex, whose `$` matches only at end of input |
| **A11** — `HEARTS`→`H`, `SPADES`→`S`, `CLUBS`→`C`, `DIAMONDS`→`D` | `card.test.ts` one test per suit · `render.test.ts` "all four suits print as H, S, C and D" |
| **A12** — the dealer is named `Dealer` | `game.test.ts` "the dealer is always `Dealer`" · `render.test.ts` "the dealer winning prints `Winner: Dealer`" · `e2e` the output regex, which spells `Dealer` literally |
| **A13** — a hand may already be bust after the initial deal | `game.test.ts` "a player dealt A,A stands at 22 and loses", "a dealer dealt A,A is bust at 22 and loses without drawing" |

---

## Non-functional requirements

The brief's asks that are not behaviour, from the unnumbered section of
[`REQUIREMENTS.md`](REQUIREMENTS.md).

| Ask | Status |
|---|---|
| *"We'd like to see tests for your logic."* | 134 tests offline (`npm test`), 7 against the live endpoint (`npm run test:e2e`). Every module has a test file, `main.ts` included — it is spawned rather than imported, which is why its file is the last one written |
| The offline suite must genuinely be offline | Verified by running `npm test` inside a network namespace with only loopback up: 134 passing |
| The suite must fail when the code is wrong | Verified by mutation in every session that added logic. In the E2E session: `render.ts`'s field separator changed to `\|` failed three E2E tests, and pointing the E2E tier at a 404 path failed the endpoint block. In the session that added `main.test.ts`, four mutations of `main.ts` — `console.log` for `process.stdout.write`, `playRound`'s arguments transposed, `process.exitCode = 1` deleted, `process.argv.slice(2)` sliced at 1 — each turned `npm test` red, and each had passed it before that file existed |
| Build and run instructions | [`README.md`](../README.md), verified by following it from a fresh clone rather than by reading it |
| Full AI conversation history in `AI_CONVERSATION.md` | [`AI_CONVERSATION.md`](../AI_CONVERSATION.md) indexes one transcript per session in [`conversation/`](conversation/); the index and the directory were checked against each other |
| A repo containing code, tests and instructions | This repository |
| Access granted to the seven named reviewers | **Manual, and outside the repo.** Nothing here can verify it — the accounts are listed in [`SPEC.md`](SPEC.md) and access has to be granted on the hosting side once the repo is pushed |

---

## What is deliberately not covered

- **The backlog.** [`BACKLOG.md`](BACKLOG.md)'s F1–F10 are behaviour consciously left out. They have
  no tests because they have no code, which is the intended state.
- **`src/main.ts` still has no *unit* test, and should not.** It is wiring: four calls into tested
  modules and three `process` interactions. A unit test would have to fake `process`, and would then
  prove that the fake was called. That argument stands. What changed is the conclusion once drawn
  from it — that the entry point therefore belonged to the E2E tier alone. It is now covered offline
  by `src/main.test.ts`, which spawns the real program against a loopback deck rather than faking
  anything, because leaving it to the live tier left three rows in the tables above thinner than
  they read: A8 had never reached the program's catch block in any tier, A9 was proven at process
  level for one failure mode out of four, and A10's trailing newline was proven only by a test that
  needs the internet, in the CI job that is allowed to fail. The reasoning is in
  [`DESIGN.md`](DESIGN.md).
- **No coverage tool, and no coverage threshold.** This table is the coverage contract instead. A
  percentage answers "how much of the code ran", which is not the question the brief asks; the
  question here is "which row is empty", and a line-coverage number cannot be empty in the way a row
  can. Recorded in [`conversation/09_ci.md`](conversation/09_ci.md) and unchanged by the session that
  added `main.test.ts` — the gaps that session closed were found by reading this table, which is the
  argument for keeping it.
