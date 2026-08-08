# 05 — Game rules (T3)

**Date:** 2026-08-08
**Session:** [T3](../TASKS.md) — `src/game.ts` and `src/game.test.ts`.

Output of this session: `src/game.ts`, `src/game.test.ts`, three new entries in
[`DESIGN.md`](../DESIGN.md), this transcript and its index line.

Covers **R6, R7, R8, R9, R10, R11, R12, R13, A2, A4, A5, A8, A13**.

---

## 1. Picking up the task

> **User:** let's now implement task T3 in TASKS.md
> (tasks T1 and T2 are implemented)

The planning docs were re-read first — `TASKS.md`, `DESIGN.md`, `REQUIREMENTS.md`, `SPEC.md` — along
with the four files T1 and T2 left behind, so the new module would match the house style rather than
invent a second one.

This is the task the other two exist to serve. `card.ts` says what a card is worth and `hand.ts` what
a hand totals; `game.ts` is where the brief's gameplay bullets become code, and it is the file a
reviewer will read first.

## 2. The one thing worth asking about

Planning surfaced a single question I could not answer from the brief, so it was put to me before
anything was written. R13 gives the dealer two ways to stop — *"until he has a higher score than you
or goes bust"* — and only one of them can ever fire.

The reasoning: the dealer plays only when the player has **not** busted (R12), so by the time the
dealer's loop runs, the player's score is at most 21. If the dealer ends up over 21, they are
automatically over the player too. Player stands on 18, dealer holds 15 and draws a king for 25 —
that card made them bust *and* strictly ahead in the same instant. There is no deck, and no player
score, where one happens without the other.

So the choice was:

- **A** — one condition, `while (dealerScore <= playerScore)`, with the invariant in a comment.
- **B** — both clauses, `&& !isBust(dealerHand)`, mirroring the brief's wording.

Behaviour is identical. No deck distinguishes them, so no test can either — which is the whole point:
option B contains a branch that cannot be covered.

> **User:** i don't fully understand the two options and the implications.

The implications, laid out and then chosen from:

| | A — one condition | B — both clauses |
|---|---|---|
| Behaviour | identical | identical |
| In review | "where is the bust check?" → the invariant | "when does that clause fire?" → never |
| Traceability | needs the comment to carry R13's wording | reads word for word like the brief |
| Future edits | depends on the player-bust return three lines above | survives someone deleting it |

I chose **A**. The honest argument for B is that it is fail-safe against a later edit — delete the
player-bust return and A would keep drawing for the dealer until the deck ran out, where B would stop
at 22. That is a defensive check against an edit three lines away, paid for with a branch no test can
reach, and *"this clause is unreachable, and here is the invariant that makes it so"* is the better
answer to give out loud.

The invariant is written at the loop, where the next reader will be standing, and the rejected
alternative is recorded in `DESIGN.md` — the tradeoff is only visible if both halves of it are
written down.

## 3. `game.ts`

`playRound(deck, playerName)` is a pure function of the deck: no I/O, no clock, no randomness. The
deck arrives already shuffled, so the one source of non-determinism a card game normally has is
someone else's problem — and every winner branch below is reachable from a plain array.

The body follows the spec's own ordering, so it can be read side by side with `SPEC.md`:

1. **Deal** — two to the player, then two to the dealer (R6). Not alternating. On a fixed deck that
   changes which cards each side gets, and so the outcome; [F5](../BACKLOG.md) records the real rule
   precisely because it is the kind of thing that gets "fixed" by reflex.
2. **Blackjack** (R7, R8, A4) — resolved before any further drawing, and the winner is one
   expression: `dealerHasBlackjack ? DEALER_NAME : playerName`. R8 (both have it → Dealer) and A4
   (one side alone wins) collapse into the same rule — the dealer's blackjack wins, whatever the
   player holds.
3. **The player draws** (R10) while below 17.
4. **A bust player loses** (R11) and the dealer never plays (R12, A7), so the dealer's line still
   shows the two cards from the initial deal.
5. **The dealer draws** (R13) until strictly ahead — the loop from section 2.
6. **The winner** — `isBust(dealerHand) ? playerName : DEALER_NAME`. Those are the loop's only two
   exits, which is A5: a tie is not a state these rules can produce, so there is nothing to represent
   one.

Both loops test **before** drawing (A13). This is not defensive coding: under A1 an Ace is always 11,
so `A,A` is 22 from the deal. A player at 22 already satisfies R10's "17 or higher" and must stand;
a dealer at 22 is already bust. Written as do-while, each would draw a card the rules never gave
them.

Drawing goes through a `draw()` closure over a `drawn` index rather than shifting the array, as
`DESIGN.md` called for: the caller's deck is never touched, so a fixture can be reused across cases,
and A8's exhaustion check is one bounds test in one place.

Two smaller decisions, both now in `DESIGN.md`:

- **`Participant` and `RoundResult` are declared here**, not in a shared `types.ts`. They live with
  the function that constructs them; `render.ts` and `main.ts` will import them, which is the honest
  direction of the dependency.
- **`DeckExhaustedError` carries no `reason` union**, deliberately unlike `DeckParseError` one module
  over. `parseDeck` needs a discriminator because four shapes of bad input reach it. There is exactly
  one way to run out of cards.

`DEALER_NAME` stays module-private (A12). The tests assert the literal string `"Dealer"`, so they
check the requirement rather than agreeing with a constant.

## 4. `game.test.ts`

Thirty-four tests, each named for the R or A it proves, so a failure names the rule it broke. Every
fixture is a plain array — no mocks, no network, no clock. A `deckOf(...ranks)` helper mirrors
`handOf` from `hand.test.ts`; suits rotate and are irrelevant here, because nothing in `game.ts`
reads one.

The cases that matter most:

- **Every winner branch**: both blackjack → Dealer (R8), each one-sided blackjack (A4), player bust
  (R11), dealer bust, dealer strictly ahead (R13).
- **Level is not ahead** — dealer 15 draws a 2 to *match* the player's 17, then must draw again. This
  is the off-by-one that `<` instead of `<=` would introduce, and the test exists to catch exactly
  it.
- **A busted player loses with two kings still on top of the deck** — cards that would have busted
  the dealer. R11 says that does not matter, and the dealer's hand stays at two cards (R12, A7).
- **Blackjack stops the drawing** — in both one-sided cases the *other* side holds 16 and would
  otherwise draw. Asserting their hand is still two cards is what proves the resolution order.
- **The A13 pair** — `A,A` for each side. Each of those decks holds exactly four cards, so a fifth
  draw would raise A8's error rather than quietly returning a different result. The deck size is part
  of the assertion.
- **Exhaustion (A8)** — too short to deal, empty, and running dry mid-draw.

`npm run typecheck` clean, `npm test` 94 tests passing (60 from T1 and T2, 34 new).

## 5. Checking the tests actually test something

A green suite proves the tests pass, not that they would fail. Four rules were broken on a throwaway
copy of `src/` to see what the suite caught:

| Mutation | Failures |
|---|---|
| Dealer stops when level (`<=` → `<`) | 2 |
| Alternating deal (F5 applied by mistake) | 23 |
| Dealer plays on after a player bust (R11/R12 return deleted) | 5 |
| Player draws before testing (A13 broken, `while` → `do-while`) | 11 |

Every one caught, and the mutation that a careless edit would most plausibly introduce — the dealer
stopping at level — is caught by the test written for it by name. The copy was thrown away; nothing
in the repo changed.

---

**Not done, deliberately:** `playRound` still cannot be run end to end — `render.ts` (T4) and the CLI
(T5) do not exist yet, so there is nothing to print a result with. The byte-for-byte check against
the spec's published example is T4's acceptance criterion and is built on this function.

**No commit made** — per the standing convention, commits happen when I ask.
