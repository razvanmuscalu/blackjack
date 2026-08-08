# 04 — Hand scoring (T2)

**Date:** 2026-08-08
**Session:** [T2](../TASKS.md) — `src/hand.ts` and `src/hand.test.ts`.

Output of this session: `src/hand.ts`, `src/hand.test.ts`. No other file changed.

Covers **R5, R7, R11, A1**.

---

## 1. Picking up the task

> **User:** let's continue with the exercise and pick up task T2 from tasks.md
> (task T1 has already been implemented)

The planning docs were re-read first — `TASKS.md`, `DESIGN.md`, `REQUIREMENTS.md` — along with
`card.ts` and `card.test.ts`, so the new module would match what was already there rather than
inventing a second house style.

The first session with no toolchain work in it. `npm test`, the `.ts` import specifiers and
`allowImportingTsExtensions` were all settled in T1, so nothing had to be learned about Node before
a rule could be written. This session is only about blackjack.

## 2. The three functions

`src/hand.ts` is small, which is the point:

- **`score`** — a sum. One line's worth of work, because A1 fixes every card at a single value: an
  Ace is 11 whether or not that busts the hand, so there is no second pass to reconsider. Real
  blackjack's soft-ace rule is [F1](../BACKLOG.md), and it would land in this function and nowhere
  else.
- **`isBlackjack`** — `hand.length === 2 && score(hand) === 21`. The card **count** is the whole of
  R7, not a detail attached to it: *"you only get blackjack if you get 21 with 2 cards in hand"*.
  Three cards totalling 21 is a perfectly good hand and not a blackjack.
- **`isBust`** — strictly above 21. 21 itself is the best hand in the game, not the first losing one.

`DESIGN.md` already argued why this deserves its own module when `score` is a one-liner: it is the
seam F1 would be implemented behind, and naming a seam before it is needed costs one file, while
extracting it afterwards costs a refactor across every call site. That reasoning is now in the file's
own header comment as well, so a reader who never opens `DESIGN.md` still finds it.

## 3. The boundary cases that are the actual test

22 tests, names citing the R or A they cover, matching the convention `card.test.ts` set. T2's
acceptance criteria name three cases specifically, and each is there for a reason worth stating:

| Case | Why it is the one that matters |
|---|---|
| `A,A` scores **22** and is bust | Unreachable in real blackjack, where it is 12. It falls straight out of A1, so a test asserting it is the difference between a deliberate rule and a bug. |
| 21 from three cards is **not** blackjack | The only case that distinguishes R7 from "score equals 21". Without it, dropping the length check passes the suite. |
| Bust asserted at exactly **21** and exactly **22** | Both sides of the boundary, not somewhere comfortable either side. An off-by-one — `>=` for `>` — survives a test at 18 and 25, and dies here. |

A fourth followed from A1 rather than from the acceptance list: `A,10,5` scores 26. Real blackjack
scores it 16 by demoting the ace. That is the case where the literal reading is most visibly *wrong*
as blackjack and most visibly *right* as an implementation of the brief, so it is written down.

Two judgement calls in the test file:

- **A `handOf(...ranks)` helper**, building a hand from ranks alone and rotating the suits so no hand
  holds the same physical card twice. Nothing in `hand.ts` depends on suit, and `card.test.ts`
  already proves that separately — spelling four suits out at every call site would bury the ranks,
  which are the part under test.
- **Two tests reproducing the spec example's arithmetic** — `S7,S10,CJ` = 27 and `D2,H2,C6,H9` = 19.
  There is a mild overlap with T4's golden test, but that one asserts *formatting*; these assert the
  totals, and they are the only sums in the brief stated as numbers. They are the one thing a reader
  can check without trusting the implementation.

`npm run typecheck` clean, 60 tests passing across the two modules.

## 4. The detour: declarative versus imperative

The substance of the session, and the reason it is worth a transcript at all.

> **User:** just one question from me. as my last years of commercial experience are in Go which is
> imperative, i am a bit rusty on more declarative programming (e.g. reduce)
>
> refresh me, briefly and high-level, on the main declarative functions.
>
> and i'm thinking to have a method at hand (for when i'm in the interview) for score which uses
> imperative programming, using good old plain loops.

The refresher, kept here because it is the reusable part. Every one of these is a `for` loop with an
accumulator, which is also how to describe them out loud:

| Method | What it does | Go equivalent |
|---|---|---|
| `map` | transform each element; same length out | loop, `append` transformed |
| `filter` | keep elements matching a predicate | loop, `append` if cond |
| `reduce` | fold the array into one value | loop with an accumulator |
| `find` / `findIndex` | first match, else `undefined` / `-1` | loop with an early `return` |
| `some` / `every` | "any?" / "all?" | loop with an early `return true`/`false` |
| `flatMap` | `map`, then flatten one level | nested loop appending |
| `sort` | **mutates in place**, returns the same array | `sort.Slice` |

Three traps that catch someone arriving from Go:

- **`reduce` with no seed throws on an empty array.** `[].reduce((a, b) => a + b)` is a `TypeError`.
  The seed is what makes `score([])` return `0`.
- **`sort` mutates and compares as strings by default.** `[10, 9, 2].sort()` gives `[10, 2, 9]`.
- **Callbacks receive `(value, index, array)`, not just the value.** So `["1","2","3"].map(parseInt)`
  returns `[1, NaN, NaN]` — `parseInt` reads the index as its radix. Point-free style is riskier here
  than it looks.

### The decision

`score` had been written as `hand.reduce((total, card) => total + cardValue(card), 0)`. It was
rewritten as a plain `for...of` loop, and the recommendation to do so was not about `reduce` being
worse. It is about which bar this repo is held to: `CLAUDE.md` says *boring, explicit TypeScript*,
and that code I cannot explain cold is worse than simpler code that does less. `reduce` saved one
line and added a concept — seed, callback arity, the empty-array trap above — that would have to be
defended. The loop is `for _, v := range` and needs no defence.

The behaviour is identical, including `score([]) === 0`. The whole test file was untouched by the
change and stayed green, which is the evidence: 60 tests before, 60 tests after, none edited.

Two things deliberately left alone. The `.map` calls in `hand.test.ts` and `card.test.ts` stay —
`map` reads as a loop on sight and is far less likely to be probed than `reduce`. And the doc comment
above `score` needed no edit: "a plain sum" and the F1 seam note describe the loop exactly as well as
they described the `reduce`.

I added my own note above the function afterwards, saying the swap was for interview reasons and that
declarative style is not a problem in the job. That belongs in the file rather than only in this
transcript — it is the place a reviewer will actually be standing when the question occurs to them.

---

**Not done, deliberately:** no `DESIGN.md` entry for the loop-versus-`reduce` call. It is a code style
choice already governed by `CLAUDE.md`'s "boring, explicit" rule, not a design tradeoff with a
rejected alternative worth recording. "Decisions worth defending" currently holds substantive calls —
the `zod` dependency, validation at the boundary, the `hand.ts` split — and an entry about loop syntax
would dilute it.

**No commit made** — per the standing convention, commits happen when I ask.
