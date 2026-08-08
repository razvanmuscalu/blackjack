# 03 — Test harness and the card model (T1)

**Date:** 2026-08-08
**Session:** [T1](../TASKS.md) — the first code in the repo. `src/card.ts`, `src/card.test.ts`, and a
working `npm test`.

Output of this session: `src/card.ts`, `src/card.test.ts`, the `test` script in `package.json`, one
`tsconfig.json` flag, plus [`DESIGN.md`](../DESIGN.md) and `CLAUDE.md` updates.

Covers **R3, R4, R5, R14, A1, A9, A11**.

---

## 1. Picking up the task

> **User:** let's continue with the exercise and pick up task T1 from tasks.md

Planning first. The brief was re-read alongside `REQUIREMENTS.md`, `DESIGN.md` and `TASKS.md`, and
the repo state inspected: `src/` did not exist, `npm run typecheck` was failing with
`TS18003: No inputs were found`, and there was no `test` script at all.

Two toolchain facts fell out of that inspection, both of which had to be settled before a single
test could run:

- **`npm test` must be scoped.** `node --test "src/**/*.test.ts"`, not bare `node --test`, because
  T6 adds an E2E tier under `e2e/` that hits the live endpoint. `npm test` staying hermetic — green
  offline — is a property worth protecting from the first commit rather than retrofitting.
- **Imports have to name the `.ts` file.** Node strips types but does not rewrite import
  specifiers, so `./card.js` would resolve to nothing at runtime. TypeScript rejects a `.ts`
  specifier unless `allowImportingTsExtensions` is enabled, so that flag went into
  `tsconfig.json`. This is now recorded in `CLAUDE.md` next to the other toolchain gotchas.

## 2. The one decision that needed me

Two questions were put to me. The first — whether the assistant drafts this transcript or I do — I
answered: it drafts it at the end of the session.

The second was a design choice I did not have the background to call:

> **User:** i am not a JS/TS expert so i don't know the answer to second q. give me some high-level
> overview of the two choices.

The choice was how `parseDeck` should reject bad input. **Option A:** a plain `Error` per failure,
told apart by its message. **Option B:** a `DeckParseError` class carrying structured fields.

What made it decidable was the explanation of what is actually different in TypeScript, rather than
the syntax:

- There are no typed `catch` clauses. You cannot write `catch (DeckParseError e)` as you would in
  Java — there is one `catch (error)`, and under `strict` its type is `unknown`, so you narrow by
  hand either way.
- So the only thing the class buys is structured data and a programmatic type check:
  `error.reason === "unknown-suit"` instead of digging that fact back out of a sentence.
- The assistant's recommendation was **A**, on the grounds that no caller distinguishes these
  failures — under A9 they all become a stderr line and a non-zero exit — so a type that exists
  only to be caught is unused structure.

I disagreed, and said why:

> **User:** i don't like option A. it feels too brittle to rely on string matching. so i believe we
> do need a typed error class but i want to keep it simple with option B.

That reason turned out to be the stronger one, and it survives into `DESIGN.md` as the recorded
justification. The argument for A was about *callers*, and it is true that no caller branches on the
failure. But the **tests** do need to tell the failures apart, and asserting on message substrings
couples the suite to prose — rewording an error message for clarity would break tests that have
nothing to do with the wording. A union member is a fact about the code; a sentence fragment is not.

One refinement was folded in on top: a class alone does not remove the string matching, because
tests would still be asking *which* rule was broken. So `DeckParseError` carries a `reason` from a
small union — `not-an-array`, `not-an-object`, `missing-field`, `unknown-suit`, `unknown-value` —
alongside the index of the offending card. String unions are already the idiom here (`Suit`,
`Rank`).

The messages stay specific anyway (`card at index 3: unknown suit "SPADE"`), because a human reads
them on stderr under A9. Nothing has to *match* on them.

The fields are assigned longhand in the constructor rather than as TypeScript parameter properties
(`constructor(readonly index: number)`), because `erasableSyntaxOnly` forbids those — Node cannot
strip them.

## 3. The card model

`src/card.ts` came out at three small pieces:

- `Suit`, `Rank`, `Card` — string unions exactly as `DESIGN.md` specified.
- Two lookup tables, `RANK_VALUES` and `SUIT_LETTERS`, typed `Record<Rank, number>` and
  `Record<Suit, string>`. The typing is the point: the compiler rejects either object if a member of
  the union is missing, so adding a rank forces a value to be chosen for it.
- `parseDeck`, and `isRank`/`isSuit` testing membership **in those same two tables** rather than in
  a second list of valid values.

That last coupling is deliberate, and reads as *the suits it accepts are exactly the suits it can
print*. The alternative — an array of valid suits alongside a map of suit letters — is two lists to
keep in step, and only one of them would be checked for completeness. Recorded in `DESIGN.md`.

`parseDeck([])` returns `[]` and is not an error. Deck exhaustion is A8, and it belongs to the game
rules in T3, not to this boundary. There is a test saying so, because the absence of a check is
otherwise indistinguishable from an oversight.

## 4. Proving the harness rather than trusting it

40 tests, all passing, and `npm run typecheck` clean. But a green suite on the first run proves
less than it appears to — a glob that matches nothing also exits 0. Three deliberate checks were
run, each reverted immediately:

| Check | Result |
|---|---|
| The runner is finding tests | 40 tests reported, not "0 passed" |
| `tsc` catches what Node does not | `const x: number = "hello"` in `card.ts` → **typecheck fails, all 40 tests still pass** |
| A broken assertion fails the build | `A: 11` changed to `A: 1` → 2 failures; `node --test` exits 1 |

The middle row is the `CLAUDE.md` gotcha demonstrated rather than believed: Node erases types
without checking them, so `npm run typecheck` is a required step and not a formality. Worth seeing
once with my own eyes.

## 5. Test coverage

Every rank and every suit has a test, as T1's acceptance requires, plus a guard asserting the tables
driving those loops still have 13 and 4 rows — otherwise deleting a row silently deletes its test.

Every rejection reason has a test, asserting the `reason` **and** the index. Each of those cases puts
the bad card *second* in a two-card deck, so a wrong index is caught rather than passing by
coincidence at 0.

## 6. The detour: why the validation was hand-written, and replacing it with Zod

With T1 green, I asked about something that had been bothering me while reading `parseDeck`:

> **User:** in "function parseDeck(input: unknown): Card[]" and subsequently in "parseCard(element:
> unknown, index: number): Card" why are passing "unknown" as input? it seems we're doing quite
> quite manual / low-level json unmarshalling explicitly?
>
> (this might be a dumb question since i'm js/ts novice. in go, for example, we can define structs
> with struct tags and the unmarshalling into typed objects is done automatically)

The answer is the thing I most needed to understand about this language, so it is recorded here in
full rather than summarised away:

- **TypeScript types are erased.** `type Card = { … }` compiles to *zero* JavaScript — that is
  exactly what Node's type stripping does. A Go binary carries its types at runtime and
  `encoding/json` reflects over them; TypeScript's do not survive to runtime, so there is nothing
  for a library to reflect over. `parseDeck` **is** the reflection, written by hand.
- **`unknown` is the type that forces the check.** It is Go's `interface{}`, except the compiler
  refuses to let you read a field off it until you have narrowed it. That refusal is the point —
  it makes the check impossible to forget.
- **Go gives less than it looks like, too.** `json.Unmarshal` into a struct checks the *shape*, but
  it will happily accept `{"suit":"SPADE"}` into a `Suit string` field. R4's real constraint — one
  of four suits — is hand-written in Go as well. Only about ten lines of `parseDeck` were doing work
  Go gets free.
- **The trap TypeScript offers.** `JSON.parse(body) as Card[]` compiles and checks *nothing* — `as`
  is an assertion, not a conversion, and emits no code. Unlike Go's `x.(Card)`, which genuinely
  checks and panics, this one is silent. Fed `{"suit":"HEARTS","value":"1"}` the program would reach
  `RANK_VALUES["1"]` → `undefined`, then `undefined + 11` → `NaN`, and print `Dealer | NaN | H1,S5`.
  A confident wrong answer, which is precisely what A9 exists to prevent.

The assistant's own recommendation, when it raised the option, was to keep the hand-written version:
a schema library would be the repo's only runtime dependency, for one schema.

> **User:** i am happy to take a small detour and accept a dependency, i would like to use zod if
> this is the idiomatic modern answer. even if it's just one endpoint, it's more idiomatic and it
> helps with me learning the language.

Deliberate reversal, and the justification in `DESIGN.md` is written to stand on its own rather than
lean on "I wanted to learn it": `zod` has **zero transitive dependencies**, it deleted more code than
it added, and it removes a real failure mode — the schema and the type are now the same artefact.

### The inversion worth understanding

Before, the union was the source of truth and the validator was written to match it. Now the schema
is the source and the type is read off it:

```ts
const RankSchema = z.enum(["2", "3", …, "K", "A"]);
type Rank = z.infer<typeof RankSchema>;
```

`RANK_VALUES` stayed typed `Record<Rank, number>`, so the property that made the original design
worth defending survives — it just has a better source. Proven rather than asserted: adding `"1"` to
`RankSchema` fails `npm run typecheck` with *"Property '1' is missing … but required in
`Record<"1" | "2" | … , number>`"*. Reverted immediately.

### What the errors do, and the question I got wrong

I was offered two ways to keep `DeckParseError`, differing only in whether `reason` could tell *"suit
is missing"* from *"suit is not one of the four"*. I chose the simpler one — four reasons, derived
from the failure's **path** rather than from Zod's issue codes — on the grounds that nothing consumes
the distinction. (The third option, exposing Zod's own error type, I rejected outright: an external
library's types should not spread through the codebase.)

Verifying against the real library before writing the mapping turned out to matter. Zod reports a
**missing** enum field and an **invalid** one identically — same code, same path, same message:

```
missing suit   code=invalid_value path=[1,"suit"] msg="Invalid option: expected one of "HEARTS"|…"
bad suit       code=invalid_value path=[1,"suit"] msg="Invalid option: expected one of "HEARTS"|…"
```

So the five-reason alternative was not merely more expensive, it could not have been built honestly
— and the claim made while explaining the options, that the *message* would still distinguish the
two cases, was wrong for enum fields. The four-reason mapping was the right call for a better reason
than either of us had at the time. That is recorded in `DESIGN.md` too, since "why is there no
`missing-field`?" is exactly the kind of thing worth having an answer to.

Zod stays behind the boundary: no Zod type appears in an exported signature, and the helper that
picks the reason takes `PropertyKey[]` — a TypeScript built-in — rather than a library type.

### Cost of the detour

41 tests (one added for the deck-level message), all passing; `npm run typecheck` clean. Of the 40
tests from before the change, **38 were untouched** — the two that moved were the missing-field cases
adopting their new reason. Swapping the validation engine while the tests barely noticed is the
strongest evidence available that the boundary was drawn in the right place.

`README.md` now says `npm install` is required to run and not just to test, which is the honest cost
of the dependency.

---

**Not done, deliberately:** wiring `typecheck` into `pretest`. Tempting given the gotcha above, but
`TASKS.md` states the two as separate acceptance commands. Flagged for T6.

**No commit made** — per the standing convention, commits happen when I ask.
