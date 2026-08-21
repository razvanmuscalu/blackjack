# Tasks — TypeScript exploration

The work planned for `backlog-exploration`, split so each task is one session and one commit. This
file replaces the MVP task list of the same name, which is on `main` and covers **T1–T6**.

IDs (R*, A*) refer to [`REQUIREMENTS.md`](REQUIREMENTS.md); deferred items (F*) to
[`BACKLOG.md`](BACKLOG.md); modules to [`DESIGN.md`](DESIGN.md). The branch's ground rules are in
**This branch** in [`CLAUDE.md`](../CLAUDE.md) and are assumed below rather than repeated.

## What these tasks are for

`main` is a literal build of the brief, written in deliberately plain TypeScript because the author
has ~10 years of commercial Java, Scala and Go and **no commercial TypeScript**. That constraint was
right for a graded submission and is the wrong one for practice, so this branch relaxes it: language
features are on the table where they carry their weight.

The selection principle, and the thing every task below is measured by:

> **`src/` is full of comments asserting invariants the compiler could be asserting instead.** Each
> one is a concept-shaped hole. A construct that turns prose into a compile error has earned its
> place; one that only demonstrates the construct has not.

So each task names the comments it is expected to retire. **A session that adds a construct without
deleting a comment has probably not earned it** — that is the honest finding to report, not a
failure to hide. A reversal is a result.

Four backlog items get picked up on the way (F7, F9, F10, F11), because a concept introduced with a
functional excuse is easier to defend than one introduced to be shown.

## Conditions of done, every task

There are no tests on this branch, so the gate is the compiler plus running the program:

```bash
npm run typecheck                       # must pass with zero errors
printf 'stand\nn\n' | node src/main.ts  # one complete round, non-interactive
printf 'stand\ny\nstand\nn\n' | node src/main.ts                 # two rounds (F6)
node src/main.ts https://sandbox.getunleash.io/blackjack/shuffle Ivar Astrid Bjorn   # three seats (F8)
node src/main.ts http://127.0.0.1:1/nope                         # A9: stderr, exit 1
```

Plus, in every session: **re-read the diff for comments the change has made untrue, and for comments
the change has made unnecessary.** Both are part of the task, not tidying afterwards.

Line numbers are avoided below because they drift; comments are quoted instead, so they can be
found with `grep`.

## Order and dependencies

```
X0 ── X1 ── X2 ── X3 ── X4 ── X5 ── X6
 ✅    ✅    ✅    └─ model ─┘  edges  survey
```

Strictly linear, and the order is load-bearing twice: X1's `readonly` is what makes X4's `Hand` a
class about *derived data* rather than a second immutability argument, and X3's `assertNever` has to
land before X6 can argue against replacing that switch with a lookup table. X6 is the short one and
can be pulled forward if a small session is wanted.

---

## X0 — Clear the ground ✅ landed

**Scope.** Repository layout and documentation. No `src/` behaviour.

- Deleted `scratchpad/` — the state-machine fork imported `Card`, `DeckCursor`, `score`, `fetchDeck`
  and `renderPlayerTurn` from `src/`, so every task below would have broken it first and loudest.
  The git history keeps it.
- Deleted the empty `e2e/`; `tsconfig.json` now includes `src/**/*.ts` only.
- `package.json` is down to one script, `typecheck`.
- Repaired the three comments that argued a point *through* the fork — the sharing paragraph on
  `DeckCursor`, the `let` in `startRound`, and `LiveTable`'s rationale in `render.ts`.
- Documentation caught up with the branch: a banner and accurate Running/Commands sections in
  `README.md`, a **This branch** section in `CLAUDE.md`, a not-in-force note on `DESIGN.md`'s
  testing strategy, and the audit pointer in `REQUIREMENTS.md`.

**Left alone deliberately.** `.github/workflows/ci.yml` is `main`'s gate and is not wired to this
branch; a pull request from here would fail on the missing `npm test`, which is the correct signal.

---

## X1 — `readonly`, and the immutability discipline made real ✅ landed

**Concept.** `readonly T[]`, `Readonly<T>`, `readonly` properties. Shallow versus deep guarantees,
and why `readonly` is a compile-time-only claim.

**Scope.** All of `src/`. No behaviour changed — the four acceptance runs print what they printed
before.

**What landed.**

- `readonly` on every field of `Participant`, `RoundResult`, `PlayerTurn`, `SettledRound`, `Seat`,
  `CommandLine` and `DeckCursor`'s `#deck`; `readonly T[]` on every array crossing a signature, from
  `parseDeck`'s return through `hand.ts`, `game.ts`, `table.ts` and `render.ts` to `main.ts`.
- `Card` became `Readonly<z.infer<typeof CardSchema>>` — the deep half, which was not in the plan and
  turned out to be the sharper half of the lesson. `readonly Card[]` rejects `hand[0] = other` and
  accepts `hand[0].value = "A"`; closing that at the declaration costs one wrapper instead of a
  `Readonly<>` at every use.
- Where an array is built with `push` — the deal's hands in `startRound`, the dealer's in
  `dealerPlays` — the local stays mutable and widens on the way out, with one comment on the
  contrast. `parseDeck` does the same thing at the schema boundary and says so.

**Comments retired.** The three copy-defence paragraphs in `settleBets`, `hit` and `dealerPlays` are
a sentence each and now cite the compiler rather than a discipline; `withOutcome`'s is a statement
about what does not compile; and `DeckCursor`'s docstring hands its immutability argument up to the
module header, keeping only what is particular to a cursor — that `draw` returns the position taking
a card produced, which no `readonly` field can express.

**Added in exchange.** One paragraph in `game.ts`'s header stating the rule once for the module, and
saying the two things `readonly` is not: it is erased, so it constrains this codebase and not a
JavaScript caller, and `Object.freeze` is deliberately not used. Net, `src/` lost prose.

**What it cost.** One annotation. `dealerPlays` writes `const dealerHand: Card[] = [...]` because
assignability runs one way — a `Card[]` is a `readonly Card[]`, never the reverse — so a `readonly`
hand cannot be adopted and pushed onto. The copy was already there for correctness; what changed is
that it is compulsory rather than remembered. Nothing else needed a cast, a `!`, or a shape change.

**Verified rather than asserted.** Each mutation these comments claim is now impossible was compiled
in a scratch file and confirmed to fail: `push` and element assignment on a `readonly Card[]`,
`card.value = "A"` through the array, `participant.outcome = "win"`, and `seat.chips += 10`.

**Depends on.** X0.

---

## X2 — `NonEmptyArray<T>` and `noUncheckedIndexedAccess` ✅ landed

**Concept.** The first honest generic; tuple-with-rest types; and turning on the strictness flag that
`strict` leaves off.

**Scope.** `tsconfig.json`, and every module except `deck-source.ts`. A new `src/non-empty.ts`.

**What landed.**

- `noUncheckedIndexedAccess` is on, with the reason on the flag itself.
- `type NonEmptyArray<T> = readonly [T, ...T[]]` and `mapNonEmpty<T, U>` in `src/non-empty.ts`,
  applied along `parseArgs` → `openTable` → `settleBets` → `tableIsOpen`.
- `game.ts` gains `activePlayer(playerTurn)`, the one place `PlayerTurn.active` is spent. `hit` and
  `main.ts` call it instead of indexing `players` themselves.
- `LiveTable.active` is a `Participant`, as the plan recommended.
- `startRound` no longer builds `playerHands` as a parallel array read back by seat index; each hand
  is carried with the name it belongs to.

**Comments retired.** `CommandLine.playerNames`'s *"Never empty: no names means one player"*;
`parseArgs`'s paragraph on using `.at()` because the flag *"is not part of `strict` and is not on"*,
and the length test it went with; and `renderPlayerTurn`'s four-line apology ending in *"a narrower
parameter cannot enforce it, and the wider one could not either"*.

`PlayerTurn.active`'s *"Always a valid index into `players`"* **stays**, and that is the honest
result of this session (see below). It is now the docstring of one function rather than a promise
made to every reader of the field.

**The reversal, which is the finding.** The plan put `NonEmptyArray` on `PlayerTurn.players`. It does
not belong there, and trying it is what showed why: **a non-empty type says the list has *a* element,
never that it has the one you are about to ask for.** `players[active]` is `Participant | undefined`
for a computed `active` whatever the list type promises. The invariant on that field was never about
emptiness — it was about an index — so no version of this task's headline type could have retired it.

The version that *would* have retired it was built and then reverted: hold the active `Participant`
and the seats either side of it, so no index exists to be wrong about. It works, and it costs one
field becoming three plus rewrites of `hit`, `stand` and `advance`, to close a hole nothing has ever
fallen into. Reverted deliberately, and worth being clear about which argument won — not *"the
compiler was wrong"* but *"this invariant is cheap to keep and expensive to encode, and X3 rewrites
this type anyway"*. `activePlayer` is what came out instead: the index is spent once, in the module
that guarantees it, rather than separately at each of three read sites. That is a smaller win than
deleting it and a real one.

The same test decides where `NonEmptyArray` *did* earn its place. Not "would this list be odd if it
were empty", but "would an empty list be **wrong**":

- `tableIsOpen([])` is `true`, because `every` on an empty array is. A session with nobody at it would
  deal rounds nobody plays for as long as the answers held out. That is a real bug, `parseArgs` is
  what prevents it, and the type is what carries the guarantee the four calls in between.
- `startRound(deck, [])` settles correctly — `advance` finds nobody at seat 0 and the dealer plays. So
  `startRound` still takes `readonly string[]`. Threading the type through it would have been
  decoration, and the whole point of the branch is to tell the two apart.

**The three frictions.**

1. As planned, and it turned out to be a shape worth reusing. `DeckCursor.draw` compared `#drawn`
   against `#deck.length` and then indexed; TypeScript connects nothing across that, so the bounds
   test read as a dead branch. Taking the card with `.at()` and testing *it* is one check instead of
   two. `advance` now does the same thing — `players.at(next) === undefined` *is* "every seat has
   played, so the dealer does". Both replace *check the bound, then index* with *index, then check
   what came back*, and in both the `undefined` branch was a case the code already had a name for.
2. `mapNonEmpty` was written, and is a real generic rather than a demonstration: two type parameters,
   no constraints, and it never looks at an element. Two call sites (`openTable`, `settleBets`), and
   without it the guarantee would be lost at the first `map` — one call short of `tableIsOpen`, the
   function that needs it. A third `map` was deleted instead of converted, in `startRound`.
3. As recommended, with one correction. The plan had `renderPlayerTurn`'s caller in `main.ts` doing
   the lookup — but the flag rejects that lookup wherever it happens, so there is nowhere to move it
   *to*. It moved into `game.ts` instead, which is the only module that can justify it.

**`Record` was unaffected, as predicted.** `RANK_VALUES[card.value]` and `SUIT_LETTERS[card.suit]` are
still `number` and `string`. `Record<Rank, number>` over a union of literals is a mapped type with
named keys, not an index signature, and the flag targets index signatures.

**What it cost.**

- One unreachable branch, in `activePlayer`. Written out rather than silenced with a `!`, and it
  follows a convention `card.ts` already set — `parseDeck` checks for a Zod issue that always exists,
  under the comment *"Handled rather than asserted"*. Whether one such branch is a better price than
  the three fields that would have removed it is the judgement this session made, and it is arguable
  in both directions.
- `settleBets` pairs seats to players by index, and that pairing was always a caller-side invariant
  the comment admitted the compiler did not keep. `.at()` makes it visible: the missing player is
  handed to `payout`, which already accepts `undefined` and pays nothing. X3 closes both when
  `outcome` stops being optional.
- `src/` gained prose rather than losing it. Three comments went and the flag's own rationale,
  `non-empty.ts`'s two docstrings and `activePlayer`'s came in. X1's test — *"a session that adds a
  construct without deleting a comment has probably not earned it"* — is passed on the letter and
  roughly level on the balance.

**Verified rather than asserted.** Each claim above was compiled in a scratch file and confirmed:
`openTable([])`, `tableIsOpen([])` and `openTable(aPlainStringArray)` all fail; `xs[0]` is a `string`
while `xs[i]` is `string | undefined`; `xs.map(...)` does not satisfy `NonEmptyArray` while
`mapNonEmpty(xs, ...)` does; and `xs.pop` does not exist. All four acceptance runs print correct
rounds, with seat order and the bust-advances-the-seat rule intact.

**Left for X3.** `PlayerTurn` is rewritten there anyway, for F11's per-seat state. The index question
is worth reopening once a seat records *how* it finished — if `advance` has to skip seats that are not
`"playing"`, walking the table rather than indexing it may pay for itself on its own terms.

**Depends on.** X1 (the `readonly` in `NonEmptyArray<T>` presumes it).

---

## X3 — A player's state as a sum type (lands **F11**)

**Concept.** Discriminated unions beyond `Round`; intersection types; `in`-narrowing and
user-defined type predicates; `assertNever` and the `never` type.

**Scope.** `game.ts`, `table.ts`, `render.ts`, `docs/BACKLOG.md`.

**Why.** This is the branch's one acknowledged modelling compromise, and `Participant.outcome`
argues both sides of it at length: the field is optional because a `Participant` is also the dealer,
who can never have an outcome, and also a mid-round player, who does not have one yet — so *"a
settled player and a live player are now the same type, told apart by whether a field happens to be
set"*. The bill arrives twice. `payout` in `table.ts` carries a `case undefined` branch described as
*"this branch exists and can never be taken"*, and `formatParticipant` in `render.ts` notes that a
rules bug would print as *"a missing column rather than as a wrong value or a compile error"*.

**Recommended shape.** An intersection rather than the `PlayerResult = { player, outcome }` wrapper
that `game.ts` rejected — so the original objection, *"a type whose only job was to say and how it
ended"*, does not simply return:

```ts
type Participant   = { readonly name: string; readonly hand: readonly Card[]; readonly score: number };
type SettledPlayer = Participant & { readonly outcome: Outcome };
type RoundResult   = { readonly dealer: Participant; readonly players: readonly SettledPlayer[] };
```

**What changes.**

- `payout(outcome: Outcome)` loses its unreachable branch; close the `switch` with `assertNever` so
  a new `Outcome` fails to compile here.
- `render.ts` narrows with `"outcome" in participant` or with an `isSettled(p): p is SettledPlayer`
  predicate. Write both, keep whichever reads better, and record why in the comment — the choice
  between structural narrowing and a named predicate is the teachable part.
- **F11 rides along**, and is the functional excuse. `PlayerTurn.players` gains a state
  (`"playing" | "natural" | "done"`), `advance` skips any seat not `"playing"`, and a player dealt
  21 is never asked hit-or-stand. `BACKLOG.md`'s F11 entry already predicts this shape; mark it
  landed there.

**Judgement call, in-session.** `decideOutcome`'s clause order is load-bearing and its comment
explains each position. Once a seat records *how* it finished, that function could read `state`
instead of re-deriving `isBust`/`isBlackjack`. Decide it deliberately; do not let it happen by
accident.

**Be honest about the reversal.** This partly undoes a decision `game.ts` argued for on purpose. The
comment should say what the merge bought, where the bill came due, and what changed — that is
stronger than either decision defended alone.

**Size warning.** The largest of the three type-level tasks. If it runs long, land the settled/live
split first and take F11's state field as a second commit.

**Depends on.** X2.

---

## X4 — A `Hand` class

**Concept.** A second class after `DeckCursor`, following the same arc: private `#` fields, an
immutable `add` returning a new instance, methods replacing free functions, nominal typing for free.

**Scope.** `hand.ts` (becomes the class), `game.ts`, `render.ts`, `docs/BACKLOG.md`.

**Why.** `Participant` carries `score` alongside the hand it derives from, and the comment explains
that *"two modules scoring the same hand independently is how a printed total and a decided winner
drift apart"*. That describes a rule every construction site has to remember. A class makes it
unrepresentable.

```ts
class Hand {
  #cards: readonly Card[];
  readonly score: number;          // computed once, in the constructor
  get cards(): readonly Card[]
  add(card: Card): Hand            // a new Hand, exactly like DeckCursor.draw
  isBust(): boolean
  isBlackjack(): boolean
}
```

**What changes.**

- `Participant` becomes `{ name, hand: Hand }`. The derived field disappears rather than being kept
  in step by hand.
- `hand.ts`'s three free functions become methods. `score`'s soft-ace loop (F1) moves unchanged,
  including its note about the `for` loop being closer to the author's Go experience.
- `render.ts` reads `hand.cards` to format.

**The tension worth writing down.** Exposing `cards` partly defeats encapsulation. The defence: the
class exists to stop the score and the cards disagreeing, not to hide the cards — a blackjack hand
is public information at the table. If that defence does not convince in-session, say so.

**What it unlocks.** F7's split stops being invasive — a player holding *hands* rather than *a hand*
is a list of `Hand`, once `Hand` is the unit. Record that against F7 in `BACKLOG.md` rather than
building it. If the session runs short, **double-down** is the cheaper half of F7 and is available:
one extra card, a doubled stake, no new hand list — and it is the first rule that reads a chip
count, which `table.ts`'s header comment has been waiting for since F6.

**Depends on.** X3 (build `Hand` against the settled/live split, not before it).

---

## X5 — Interfaces at the edges (lands **F9** and **F10**)

**Concept.** `interface` plus implementation classes; dependency inversion; the decorator pattern
over an interface; structural versus nominal typing, and why a TypeScript `interface` is not Java's.

**Scope.** `deck-source.ts`, `main.ts`, `docs/BACKLOG.md`.

The largest task, and the one closest to the author's existing Go and Java vocabulary. **Split it
into two commits if it runs long: `DeckSource` first, `Actor` second.**

**Seam 1 — `DeckSource`.** Today `fetchDeck` is a function that performs one GET.

- `HttpDeckSource` — today's behaviour, unchanged.
- `FixedDeckSource` — an array, so the program can be run deterministically from the command line.
- `RetryingDeckSource` — **wraps another `DeckSource`**, adding `AbortSignal.timeout()` and a
  bounded retry. This is **F10**, as composition rather than as branches inside `fetchDeck`, and it
  is the demonstration worth having.
- `ShoeDeckSource` — fetches a fresh deck when the current one runs out. This is **F9**. Today
  `playRound` in `main.ts` re-fetches per round *because* deck management was deferred; a shoe makes
  `DeckExhaustedError` recoverable in the one component that owns multi-round state.

**Seam 2 — `Actor`**, who answers hit-or-stand: `HumanActor` over `readline`, `BotActor` playing a
fixed rule, `ScriptedActor` replaying a list.

> **This lives in `main.ts`, not `game.ts`.** The round stays a resumable value and stays pure. The
> obvious alternative — passing a decision callback into `startRound` — is the design `game.ts`'s
> header comment already argued itself out of (*"the rules depend on a callback whose behaviour they
> cannot see"*). Reversing that by accident is this task's failure mode.

**Say the weakness out loud.** The strongest argument for both interfaces is testability, and this
branch has no tests. `FixedDeckSource` and `ScriptedActor` earn their place by making a
deterministic command-line run possible; the testability argument is on credit, and the comment
should admit it.

**Extra acceptance.** A deterministic run — same input, byte-identical output, no network — is
available from the command line for the first time. Demonstrate it.

**Depends on.** X4.

---

## X6 — Utility types: `satisfies`, `as const`, and two declined

**Concept.** The `satisfies` operator, `as const`, and why an annotation and a satisfaction differ.
Plus a short survey of the utility types this codebase does and does not want.

**Scope.** `card.ts`, and comments in `render.ts` and `table.ts`.

**Why.** `Record` is already here twice, with the reasoning written out: annotating `RANK_VALUES:
Record<Rank, number>` means *"the compiler then rejects this object if a rank is missing, so adding a
rank to RankSchema forces a value to be chosen for it"*. That exhaustiveness costs the literal types
— `RANK_VALUES.A` is `number`, not `11`.

```ts
const RANK_VALUES: Record<Rank, number> = { ... }           // exhaustive; A is `number`
const RANK_VALUES = { ... } satisfies Record<Rank, number>  // exhaustive; A is `11`
```

Same utility type either way. **Annotation versus satisfaction is the whole lesson**, and it is
worth applying to both `RANK_VALUES` and `SUIT_LETTERS` so the comparison is visible in one diff.

**Also.** `as const` is the other half of a story `card.ts` already half-tells — the suit and rank
arrays are written inline into `z.enum(...)` because *"`z.enum(someStringArray)` would infer `string`
rather than the union"*. The comment should end up naming both mechanisms.

**Declined, and recorded as such** — this half of the task matters as much as the edits:

- `LiveTable` in `render.ts` is exactly `Pick<PlayerTurn, ...>`, and should not be. Its comment
  spends a paragraph explaining that the formatter deliberately does not depend on a round; `Pick`
  would re-establish that coupling in one line. *"I know `Pick` and chose against it here"* is the
  better answer.
- `payout` in `table.ts` could be `Record<Outcome, number>` instead of a `switch`. After X3 closes
  that switch with `assertNever`, the lookup table is strictly worse: it loses the place where each
  outcome's reasoning is written down.

**Depends on.** X3 for the `payout` argument. Otherwise independent, and can be pulled forward.

---

## Considered and left out

**`Result<T, E>` at the parse boundary.** A generic discriminated union — Go's `(value, err)`,
Scala's `Either` — replacing the throws in `parseDeck` and the deck source. Dropped rather than
deferred: `main.ts`'s single `try`/`catch` already handles `DeckFetchError`, `DeckParseError` and
`DeckExhaustedError` uniformly and cheaply, and converting one boundary to a `Result` would mean
unwrapping at each call site to reach the same stderr line. The concept is also well covered by the
author's Scala background, and these tasks are meant to buy TypeScript that has *not* been written
before.

**Branded primitives** (`Chips`, `Score`, `SeatIndex` as `number & { __brand }`). The honest version
of nominal typing is already in the codebase — `DeckCursor`'s `#` field — with a real justification
behind it. Branding numbers here would guard against a bug this program does not have.

**Template-literal types, conditional types, mapped-type gymnastics.** No problem in this codebase
needs them, and reaching for one is exactly the failure mode the author-context section of
`CLAUDE.md` exists to prevent.
