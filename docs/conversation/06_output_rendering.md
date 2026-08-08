# 06 — Output rendering (T4)

**Date:** 2026-08-08
**Session:** [T4](../TASKS.md) — `src/render.ts` and `src/render.test.ts`.

Output of this session: `src/render.ts`, `src/render.test.ts`, an amended T4 acceptance line in
[`TASKS.md`](../TASKS.md), two new entries in [`DESIGN.md`](../DESIGN.md), this transcript and its
index line.

Covers **R14, R15, A6, A10, A12**.

---

## 1. Picking up the task

> **User:** let's now implement task T4 in TASKS.md
> (tasks T1, T2 and T3 are implemented)

The planning docs were re-read first, along with the six files T1–T3 left behind. T4 is the last pure
module: the core can decide a round but has no way to say so.

## 2. The question the task asked of itself

Planning surfaced a contradiction inside T4's own entry in `TASKS.md`. Its **Acceptance** line said
the golden test should *"construct the deck that produces the spec's published example"*. Its
**Depends on** line said T4 is *"independent of T2 and T3"*. Constructing a deck means calling
`playRound`, which is T3.

The deck does exist. Working it backwards from the brief's example:

```
Winner: Ivar

Dealer | 27 | S7,S10,CJ
Ivar | 19 | D2,H2,C6,H9
```

`[D2, H2, S7, S10, C6, H9, CJ]` — the player takes D2,H2 (4); the dealer takes S7,S10 (17); neither
has blackjack; the player draws C6 then H9 to reach 19 and stands; the dealer is at 17, not strictly
ahead, so draws CJ for 27 and busts. Ivar wins. That is the brief's example exactly, computed rather
than asserted.

So the question was real, and it was put to me before anything was written.

### The first attempt at asking it did not land

> **User:** i don't understand the 3 options

Fair — the options had been framed as three test *strategies* without first saying what the actual
fork was. Re-stated plainly: `renderResult` takes a `RoundResult`, and there are exactly two ways for
a test to get one.

- **Way 1** — write the object by hand. Tests only the formatter; a failure can only be a formatting
  bug. But the `27` and the `19` were typed by me, so nothing proves the game would ever produce
  them.
- **Way 2** — build a deck and let `playRound` produce the object. Proves the rules and the formatter
  together reproduce the brief's example byte-for-byte, every number computed. But a failure could be
  either module.

### The decision

> **User:** we need only way 1 - writing the object by hand. with way 2, we end up using main code in
> test code but tests should be isolated only to the systems under test. your way 2 is more of an E2E
> test and we have E2E test covered in a future task.

Way 1 only. `render.test.ts` imports the `RoundResult` and `Participant` *types* from `game.ts` and
no runtime value from it, so a failure in that file can only mean a formatting bug. The end-to-end
version of the assertion is a different claim at a different tier, and T6 owns that tier.

The cost is stated rather than buried, in `DESIGN.md` and here: nothing in `render.test.ts` proves
the printed `27` is a total the rules would ever reach. `hand.test.ts` already asserts both of the
example's sums independently, which is where that belongs.

`TASKS.md` and `DESIGN.md` were amended to match, rather than left describing a test that was not
written. The deck above is recorded in the amended acceptance line so the option is not lost.

## 3. `render.ts`

One export, two private helpers, two named separator constants, no new dependencies.

`renderResult(result)` assembles four lines — `Winner: <name>`, blank, dealer, player — joins them
with `\n` and appends one more. The dealer's line comes first whichever side won: R15 states the
order unconditionally, and A7 keeps both lines present even when the dealer never played.

The decisions inside it:

- **No arithmetic.** The scores printed are the ones `RoundResult` carries, computed once in
  `game.ts`. Recomputing here would create a second opinion about what a hand is worth, and a printed
  total disagreeing with the decided winner is precisely the bug that arrangement exists to prevent.
  A6 falls out for free — a busted 27 prints as 27 because nothing is looking at it.
- **The trailing newline belongs to this module.** A10 makes exactly one trailing newline part of the
  format, so the module that owns the format emits it. Appended explicitly rather than added as a
  fifth, empty array element — same bytes, but the intent is legible. The consequence for T5 is now
  in `DESIGN.md`: `main.ts` must use `process.stdout.write`, since `console.log` would append a
  second.
- **`hand.map((card) => formatCard(card))`**, not point-free `hand.map(formatCard)`. `map` passes the
  index and the array as further arguments, which `formatCard` happens to ignore. Relying on that
  makes a reader check an arity to know the line is correct.
- **Both separators are named constants.** `" | "` carries a comment saying why: R15 says only
  *"separated with '|'"*, and the spaces come from the example, which is the more precise of the two
  statements (A10).

## 4. `render.test.ts`

Eleven tests. The golden test asserts the brief's example byte-for-byte from a `RoundResult` literal.
The remaining ten pin the individual rules separately — a single equality failure says only *"the
bytes differ"*, whereas these say which rule broke: line order, exactly one trailing newline, the
blank line, `Winner: Dealer` (A12), the name carried from the result rather than baked in (A3), an
uncapped busted score (A6), all four suit letters (R14, A11).

The cards are written out as named constants rather than through a rotating `handOf` helper. In
`hand.test.ts` and `game.test.ts` the suits rotate because nothing under test reads one; here the
suit is half of what is being tested.

One test asserts on a state `playRound` cannot produce — a `Participant` whose `score` disagrees with
its cards, which must still print the carried value. It is included deliberately: it is the one test
that fails the moment someone adds `score(hand)` inside `render.ts`, which is the drift `RoundResult`
carrying a finished score exists to prevent.

### A slip worth recording

Three fixtures in the first draft had scores that did not match their cards — `S10,CJ` labelled 21
rather than 20, and similar. `renderResult` does not care, which is why the suite stayed green, but a
reviewer checking the arithmetic would, and it blurred the deliberate mismatch above into just
another sloppy one.

Fixed: every fixture now describes a round `playRound` could actually produce, and the helper's
docstring says so and names the single exception. The mutation in the next section is what surfaced
it — three tests failed where only one should have.

`npm run typecheck` clean, `npm test` 105 tests passing (94 from T1–T3, 11 new).

## 5. Checking the tests actually test something

Same discipline as session 05. Six rules broken in turn on a backed-up copy of `render.ts`, restored
after each:

| Mutation | Failures |
|---|---|
| Trailing newline dropped (A10) | 4 |
| Dealer and player lines swapped (R15) | 5 |
| Separator `" \| "` → `"\|"` (A10) | 7 |
| Blank line after `Winner:` removed (R15) | 5 |
| Card separator `","` → `", "` (A10) | 7 |
| Score recomputed as `score(participant.hand)` | 1 |

Every one caught. The last is the interesting row: after the fixtures were corrected it fails
**exactly one** test — the guard written for it by name — which is what a targeted test should look
like. Before the correction it failed three, and that discrepancy is what exposed the bad fixtures.

Nothing in the repo changed; `render.ts` was byte-identical to its backup afterwards, and the full
suite was re-run to confirm.

---

**Not done, deliberately:** the program still cannot be run. `render.ts` performs no I/O — writing to
stdout is T5's job, alongside `parseArgs` and `fetchDeck`. After T5 the pipeline in `DESIGN.md` is
complete end to end for the first time.
