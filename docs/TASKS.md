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
 ✅   └─ freeze ─┘   └─ model ─┘  edges  survey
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

## X2 — `NonEmptyArray<T>` and `noUncheckedIndexedAccess`

**Concept.** The first honest generic; tuple-with-rest types; and turning on the strictness flag
that `strict` leaves off.

**Scope.** `tsconfig.json`, `cli.ts`, `game.ts`, `render.ts`, `table.ts`, `card.ts`. Possibly a new
`src/types.ts`.

**Why.** Three comments assert that an index is safe. `CommandLine.playerNames` says *"Never empty:
no names means one player"*; `PlayerTurn.active` says *"Always a valid index into `players`"*; and
`renderPlayerTurn` spends four lines explaining why `table.players[table.active]` cannot be
`undefined`, ending with the concession that *"a narrower parameter cannot enforce it, and the wider
one could not either"*. `parseArgs` already documents that `noUncheckedIndexedAccess` *"is not part
of `strict` and is not on"* and works around it with `.at()`.

**What changes.**

- `type NonEmptyArray<T> = readonly [T, ...T[]]`, applied to `CommandLine.playerNames` and
  `PlayerTurn.players`. Put it in a new `src/types.ts` only if a second module needs it; `cli.ts` is
  fine while it is sole owner.
- Turn on `noUncheckedIndexedAccess` in `tsconfig.json` and fix the fallout **honestly** — no `!`,
  no casts.

**The three frictions, which are the point of the session.**

1. `DeckCursor.draw` checks the bound and then indexes; TypeScript does not narrow across that. The
   fix is better code rather than a cast: read with `.at()`, and throw `DeckExhaustedError` when it
   comes back `undefined`. One check instead of two.
2. `.map()` over a `NonEmptyArray` returns a plain array, so non-emptiness is lost at
   `openTable(playerNames)` and at `playerNames.map(() => [])`. Either accept that at the boundary
   and say why, or write `mapNonEmpty<T, U>(xs: NonEmptyArray<T>, f: (t: T) => U): NonEmptyArray<U>`
   — a second generic, and a real one.
3. `render.ts`'s active-player index. **Recommended:** `LiveTable` carries `active: Participant`
   rather than `active: number`. The index goes, the invariant goes, and the four-line comment goes
   with them. `renderPlayerTurn`'s caller in `main.ts` does the lookup instead, where the round is.

**Watch for.** `Record<Rank, number>` lookups are unaffected — the flag targets index signatures,
not exhaustive key maps. Note it, or a reviewer will ask.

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
