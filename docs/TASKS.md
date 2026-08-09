# Tasks — MVP

The work needed to satisfy the brief, split so each task is one session and one commit. IDs (R*, A*)
refer to [`REQUIREMENTS.md`](REQUIREMENTS.md); module names to [`DESIGN.md`](DESIGN.md).

Anything deliberately *not* in this list is in [`BACKLOG.md`](BACKLOG.md).

**Every task ships tests for what it builds.** Test coverage is a condition of done, not a
requirement one task discharges, so it never appears under a **Covers** line — that line lists only
the functional requirements and assumptions the task implements. What the tests must demonstrate is
stated per task under **Acceptance**.

## Order and dependencies

```
T1 ──┬── T2 ── T3 ──┐
     ├── T4 ────────┼── T6
     └── T5 ────────┘
```

T1 fixes the shared types. **After that, T4 and T5 are independent of T2 and T3** and of each other
— three separate sessions could run in any order. T6 needs everything.

---

## T1 — Test harness and the card model

**Scope.** `src/card.ts` and `src/card.test.ts`. Add a `test` script running `node --test` over
`src/**/*.test.ts`.

- `Suit`, `Rank`, `Card` types (R4)
- `cardValue(card): number` — J/Q/K = 10, A = 11, numbers face value (R5, A1)
- `formatCard(card): string` — `S7`, `CJ`, `H10` (R14, A11)
- `parseDeck(input: unknown): Card[]` — the sole validation boundary (R3, R4, A9)

**Acceptance.** `npm test` runs and passes. `npm run typecheck` passes. Every rank and every suit
has a test. `parseDeck` rejects a non-array, a missing field, an unknown suit and an unknown value,
each with a distinguishable error.

**Covers.** R3, R4, R5, R14, A1, A9, A11.

**Note.** `src/` is empty until this task lands — the session-01 scaffold (`src/server.ts` and its
`start`/`dev` scripts) was deleted once the spec confirmed a CLI. `npm run typecheck` therefore
reports `TS18003: No inputs were found` until `card.ts` exists; this task clears it.

---

## T2 — Hand scoring

**Scope.** `src/hand.ts`, `src/hand.test.ts`.

- `score(hand: Card[]): number` — sum of card values (R5, A1)
- `isBlackjack(hand: Card[]): boolean` — exactly 21 from exactly two cards (R7)
- `isBust(hand: Card[]): boolean` — above 21 (R11)

**Acceptance.** `A,A` scores 22 and is bust (A1). 21 from three cards is *not* blackjack (R7). The
bust boundary is tested at 21 (not bust) and 22 (bust), not just somewhere either side.

**Covers.** R5, R7, R11, A1.

**Depends on.** T1.

---

## T3 — Game rules

**Scope.** `src/game.ts`, `src/game.test.ts`. The heart of the exercise.

- `playRound(deck: Card[], playerName: string): RoundResult`
- Deal two to the player, then two to the dealer (R6 — **not** alternating)
- Resolve blackjack before any further drawing (R7, R8, A4)
- Player draws while below 17 (R10)
- Dealer plays only if the player has not busted (R12), drawing while not strictly ahead (R13)
- Both loops test before drawing (A13)
- Raise on deck exhaustion (A8)

**Acceptance.** A test per winner branch: both blackjack → `Dealer` (R8); player-only blackjack;
dealer-only blackjack (A4); player bust while the dealer would also have busted, player still loses
(R11); dealer bust → player wins; dealer strictly ahead → dealer wins (R13). Plus: a player dealt
17+ draws nothing (R10); after a player bust the dealer's hand still has two cards (R12, A7); `A,A`
for each side behaves per A13; an exhausted deck raises rather than returning a wrong result (A8).

No test in this file touches the network or the clock — if one needs to, the design is wrong.

**Covers.** R6, R7, R8, R9, R10, R11, R12, R13, A2, A4, A5, A8, A13.

**Depends on.** T1, T2.

---

## T4 — Output rendering

**Scope.** `src/render.ts`, `src/render.test.ts`.

- `renderResult(result: RoundResult): string`
- `Winner: <name>`, blank line, dealer line, player line (R15)
- `" | "` separators, hand joined with `,`, single trailing newline (A10)

**Acceptance.** **The golden test**: construct the `RoundResult` behind the spec's published example
and assert the output matches byte-for-byte, including the blank line and the trailing newline.
Plus a busted score printing uncapped as `27` (A6) and a dealer win printing `Winner: Dealer` (A12).

The result is built as a literal rather than by running the deck that produces it through
`playRound`. That deck exists — `D2,H2,S7,S10,C6,H9,CJ` deals to the example exactly — but a render
test that called the game rules would fail identically for a scoring bug and a formatting bug.
`render.test.ts` therefore imports the `RoundResult` and `Participant` *types* from `game.ts` and no
runtime value from it; the end-to-end version of the assertion belongs to the E2E tier, which T6
owns.

**Covers.** R14, R15, A6, A10, A12.

**Depends on.** T1. Independent of T2 and T3.

---

## T5 — Command line, deck fetching, and wiring

**Scope.** `src/cli.ts`, `src/deck-source.ts`, `src/main.ts`, and tests for the first two. No new
dependencies.

- `parseArgs(argv): { deckUrl, playerName }` — URL from argv, else the sandbox default (R1, R2);
  name from argv, else `Razvan` (A3)
- `fetchDeck(url): Promise<Card[]>` — one `fetch`, then `parseDeck`; a failed request, a non-200 and
  a body that is not JSON each become a typed `DeckFetchError` (A9)
- `main.ts` — wire the pipeline, print to stdout, errors to stderr, non-zero exit on failure (A9)

**Acceptance.** `parseArgs` tested for every combination of present/absent URL and name that
positional arguments can express — which is three, not four, since a name cannot be given without a
URL; the fourth case pins what happens when someone tries (a lone argument is the URL).
`fetchDeck` tested at the integration tier against a `node:http` server on an ephemeral port —
success, non-200, a body that is not JSON, an unreachable host, and a well-formed body that is not a
deck (A9) — with `npm test` still passing offline. Running `node src/main.ts` with no arguments plays
a real round against the sandbox endpoint. A bad URL prints to stderr, prints nothing to stdout, and
exits non-zero.

**Note.** This task reversed the `undici` decision `DESIGN.md` had recorded: on Node 24 its
`MockAgent` does not intercept the global `fetch`, and the resulting test passes against the real
network instead of failing. The replacement needs no dependency at all. The reasoning is in
`DESIGN.md`.

**Covers.** R1, R2, A3, A9.

**Depends on.** T1. Independent of T2, T3, T4.

---

## T6 — End-to-end tests, documentation, and final pass

**Scope.** The E2E tier, plus the review pass. No new game logic.

- `e2e/*.test.ts` and a `test:e2e` script, hitting the live sandbox endpoint (R1, R2)
  - `parseDeck` accepts the real response — proves R4's card schema against reality rather than
    against my own fixtures
  - the CLI's real output matches R15's exact shape (`Winner:` line, blank line, two participant
    lines, trailing newline)
- README: what it is, prerequisites, build/run instructions, how to run both test tiers
- Read the whole diff as a reviewer would: dead code, stray comments, anything unjustifiable
- Confirm every R and A is covered by a test or explicitly noted as untestable
- Confirm `AI_CONVERSATION.md` indexes every session

**Acceptance.** A clone-and-run following only the README works. `npm test` and `npm run typecheck`
both pass from clean **and offline**; `npm run test:e2e` passes with network. No file in the repo is
unaccounted for.

**Covers.** The live-endpoint verification of R4, the deliverables listed in `REQUIREMENTS.md`, and
the coverage audit for everything else.

**Depends on.** All.

**Note.** Two things landed differently from the outline above.

The tier is **one file**, `e2e/blackjack.test.ts`, rather than several. Every other test file in the
repo sits beside the module it covers; an end-to-end test covers the seams between modules and has
nothing to sit beside, so splitting it would have meant inventing a taxonomy for the one tier that
exists to ignore module boundaries. Two `describe` blocks carry the structure. The reasoning, along
with the decisions to spawn the program rather than import it and to restate its constants rather
than import them, is in `DESIGN.md`.

The coverage audit got its own file, [`AUDIT.md`](AUDIT.md), rather than being folded into
`REQUIREMENTS.md`. It is a different kind of claim from the rest of that document — *where is this
proven* rather than *what was decided and why* — and it is the artefact a reviewer is most likely to
read on its own. Two assertions the outline did not anticipate came out of building it: the deck is
52 distinct cards, and the printed score equals the total of the printed hand, which is the check
`render.test.ts` explicitly defers to this tier.
