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

**X6 ended that game by clearing the board.** The comments are gone from `src/` — all of them, not
the ones a construct had earned — so the tally below is a record of five sessions rather than a
scoreboard anything can still be added to. The test itself survives with its wording changed: a
construct now earns its place by turning a paragraph of `DESIGN.md` into a check the compiler makes.
One indirection further away, and the same question.

Backlog items get picked up on the way (F9, F10), because a concept introduced with a functional
excuse is easier to defend than one introduced to be shown. **X3 and X4 are the exceptions that
qualify that rule.** X3 was planned with F11 riding along, F11 was built and then reverted, and the
type work it was meant to justify turned out to justify itself. X4 was offered F7's double-down on
the same terms and declined it before building it, for the same reason. **X5 is the third, and the
expensive one**: F10 landed as the interface it was planned to land as, and everything else the task
built — F9's shoe, a bot seat, and the second interface those were reaching for — was built, seen to
work, and taken back out. What each one found is recorded where it belongs, F9's against F9 in
`BACKLOG.md`. So no task on this branch ended up carrying a backlog item it needed: a concept needs a
reason, it does not need a feature, and X5 is the session that had to build the features to be sure.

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
X0 ── X1 ── X2 ── X3 ── X4 ── X5 ── X6 ── X7
 ✅    ✅    ✅    ✅    ✅    ✅    ✅    ✅
```

Strictly linear, and the order is load-bearing three times: X1's `readonly` is what makes X4's `Hand`
a class about *derived data* rather than a second immutability argument, X3's `assertNever` has to
land before X6 can argue against replacing that switch with a lookup table, and X7 needs both X3's
settled/live split (there is nothing to keep as a union without it) and X4's `Hand` (the third class,
following an arc two classes had already established). X6 is the short one and can be pulled forward
if a small session is wanted.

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

## X3 — The settled/live split ✅ landed

**Concept.** Intersection types; user-defined type predicates and `in`-narrowing; `assertNever` and
the `never` type.

**Scope.** `game.ts`, `table.ts`, `render.ts`. No new module, and no behaviour change — the four
acceptance runs print what they printed before.

**What landed.**

- `Participant` is the *common* part — name, hand, score — and `SettledPlayer = Participant &
  { outcome }` is what a round produces. `RoundResult.players` is the second; `PlayerTurn.players` is
  still the first, and a live seat now has no `outcome` field to set at all.
- `payout` takes an `Outcome` rather than an `Outcome | undefined`, and closes on
  `default: return assertNever(outcome)`.
- `render.ts` narrows with an `isSettled` predicate whose body is the `in` check.

**Comments retired.** Five, which is the most of any task so far and the reason for picking this one:

- `Participant.outcome`'s paragraph — *"a settled player and a live player are now the same type, told
  apart by whether a field happens to be set"* — and the field with it.
- `payout`'s `case undefined` and the paragraph explaining that it *"can never be taken"*.
- `formatParticipant`'s failure-mode note, that a rules bug prints as *"a missing column rather than as
  a wrong value or a compile error"*.
- `RoundResult.players`'s concession that what makes these the settled seats is *"a fact about how they
  were built rather than one the type records"*.
- `PlayerTurn.players`'s restatement of the same thing from the live side.

**The reversal, stated where it happened.** This partly undoes a decision `game.ts` argued for on
purpose, so the argument is rebuilt rather than replaced. The alternative rejected back then was a
*wrapper*, `PlayerResult = { player, outcome }`, objected to as *"a type whose only job was to say and
how it ended"*. That objection still stands and an intersection is not that type: it adds a field
rather than boxing a value, so a `SettledPlayer` **is** a `Participant` and passes to
`formatParticipant` with no unwrapping anywhere. What the original merge bought was one type and no
unwrapping; what it cost was the compiler knowing which kind it held. The intersection keeps the first
and refunds the second — so the honest verdict is not *"that decision was wrong"* but *"that decision
priced a wrapper against an optional field, and the third option was not on the table"*.

**F11 was built, verified, and reverted — the session's real finding.** X3 was planned with F11
riding along as *"the functional excuse"*: a `PlayerState` on a `LivePlayer = Participant & { state }`,
`advance` finding the next `"playing"` seat rather than stepping to the next index, a natural never
asked. It was built and it worked. It came out for two reasons, and the first is the one that
generalises:

- **The type work did not need an excuse.** `SettledPlayer` closes two functional problems of its own
  — `payout`'s unreachable branch and `formatParticipant`'s missing column. Attaching a second backlog
  item to a change that already justifies itself is not an excuse, it is scope. The branch's rule is
  that a concept needs a reason; it does not follow that every concept needs a *feature*.
- **It was where the reading cost was concentrated.** `advance` went from `players.at(next) ===
  undefined` to `findIndex((player, index) => index >= from && player.state === "playing")`; `stand`
  stopped being the function that copies nothing; and a third state existed that only one call site
  could tell apart from the second. Three real costs for one rule, and the type lesson survives
  without them.

Details, and the two facts the spike established, are recorded against F11 in `BACKLOG.md`. Worth
carrying forward: F11 has an unstated prerequisite on **F1**, because no two-card hand can bust only
once soft aces demote `A,A` from 22 to 12.

**`assertNever`, and the honest limit of it.** It does **not** buy exhaustiveness in `payout`. Without
it, a fourth `Outcome` already fails to compile — a switch that falls through returns `undefined`, and
the declared return type is `number`. Verified both ways: without the `default`, `tsc` reports
*"Function lacks ending return statement and return type does not include 'undefined'"* at the
signature; with it, `Argument of type '"surrender"' is not assignable to parameter of type 'never'` at
the `assertNever` call. Two real gains, and they are what the comment claims: the error names the
member nobody handled instead of pointing at the signature, and the impossible branch throws instead
of returning an implicit `undefined` into `seat.chips + …`, which would not crash — it would quietly
make every later bankroll `NaN`.

Used **once**, and deliberately not added to `applyPlayerAction`. That switch already fails to compile
on a third `PlayerAction`, for the same duller reason, and its result is not arithmetic — a call there
would be ceremony. Kept local to `table.ts`; if a second case appears it moves to a module.

**Predicate over `in`, and what that costs.** Both were written. `if ("outcome" in participant)` narrows
the union perfectly well — the union does not collapse under subtype reduction, which was worth
checking before relying on it. The predicate won on two counts: it names the domain question rather
than the mechanism, and it puts the link between *has an outcome* and *is settled* in one place. The
cost is the teachable half: `in` is a check the compiler performs, a predicate is a claim the compiler
*believes*. `return true` would compile and would be a lie. The body is the `in` check and nothing
else, which is the only thing keeping that trust cheap.

It is also where the whole task admits what it is. An intersection has no runtime existence — it is a
compile-time claim over a plain object — so the only way to tell a settled seat from a live one at
runtime is to ask whether a property is there. Coming from sealed hierarchies in Java or Scala, that
gap is the disorienting part, and `isSettled` is the one line where TypeScript says so out loud.

**A union that widens nothing.** `formatParticipant(participant: Participant | SettledPlayer)` accepts
exactly what `Participant` alone accepted, because `SettledPlayer` is assignable to `Participant`. The
union is not there to let more things in; it is there so the body has two cases to narrow between.
Worth stating because the two readings are easy to confuse.

**What it cost.**

- `settleBets` still pairs seats to players by index, and the `undefined` branch X2 left behind is still
  there. X2 predicted *"X3 removes the optional outcome and this branch closes with it"*, and that was
  half right: there were two absences, not one, and only the outcome was avoidable. The missing player is
  a pairing the compiler cannot check, so the branch moved out of `payout` — where it was a claim about
  what an outcome is worth — and into `settleBets`, where it is a claim about the invariant that actually
  failed.
- **The prose bill: 139 comment lines added against 44 removed.** Roughly 95 lines of prose on about 40
  of code, which is still the worst ratio on this branch even after F11 came out (it was 225/75 with
  F11 in). Most of it is the reversal: refuting a decision costs more page than making one, because both
  the original argument and its defeat have to be legible. A second slice is `assertNever` explaining
  what it does *not* buy, which is longer than explaining what it does. One trim pass was made on the
  places the same argument appeared twice; the rest was left, because each paragraph answers a question
  an interviewer would ask. Whether that is the right call is arguable, and **X6 is the place to revisit
  it with the whole branch in view.**

**Verified rather than asserted.** Six type-level claims compiled in a scratch file and confirmed to
fail: `Participant` used as `SettledPlayer`, a `RoundResult` whose player has no outcome, and reading
`.outcome` off a `PlayerTurn`'s player, among them. The two that should compile — `SettledPlayer` used
as a `Participant`, and `isSettled` narrowing — do. All four acceptance runs print correct rounds, one
of them landing on a `push`, and fixed-deck runs against a local HTTP server confirm that busting still
advances the seat and that a surviving hit re-asks the same one.

**Depends on.** X2.

---

## X4 — A `Hand` class ✅ landed

**Concept.** A second class after `DeckCursor`, following the same arc: private `#` fields, an
immutable `add` returning a new instance, methods replacing free functions, nominal typing for free.

**Scope.** `hand.ts` (became the class), `game.ts`, `render.ts`, plus comment repairs in `card.ts`
and `table.ts`. No behaviour change — the runs below print what they printed before, byte for byte.

**What landed.**

- `Hand` in `hand.ts`: `#cards`, a `readonly score` computed in the constructor, a `cards` getter,
  `add(card): Hand`, `isBust()`, `isBlackjack()`. `score` stayed a module-private free function the
  constructor calls — F1's soft-ace loop moved unchanged, `Razvan comment:` and all — and is no
  longer exported, which is the half that matters: there is nothing left that can score a hand
  outside the hand.
- `Participant` is `{ name, hand: Hand }`. The derived `score` field is gone.
- `startRound` deals into `Hand`s rather than into `Card[]`s. There is no array of cards anywhere in
  `game.ts` now except inside `DeckCursor`; a hand is a `Hand` from the moment it is empty.
- `hit` is `active.hand.add(card)`; `dealerPlays` reassigns `let dealerHand` and copies nothing.
- `render.ts` reads `hand.cards` to format and `hand.score` to print.

**Comments retired.** Four, and the first one is the whole reason for the task:

- `Participant.score`'s paragraph — *"derivable from `hand`, and carried anyway ... two modules
  scoring the same hand independently is how a printed total and a decided winner drift apart"*.
  A rule every construction site had to remember, and now a state that cannot be constructed.
- `dealerPlays`'s five-line copy note — *"it has to start as a copy rather than adopt the hand it was
  given, because the assignment only runs one way ... compulsory rather than remembered"*.
- `hit`'s *"a new array rather than a `push`, which `readonly Card[]` now enforces instead of asking
  for"*.
- `render.ts`'s four-line module header — *"the scores printed are the ones `RoundResult` carries,
  computed once in `game.ts` ... recomputing them here would create a second opinion"*.

Plus five shortened where the change made half of them redundant: `startRound`'s
mutable-arrays-widen paragraph, `turn`'s *"scored once rather than once per turn"*,
`PlayerTurn.dealer`'s *"a scored `Participant`"*, `PlayerTurn.players`' *"the score is still computed
in exactly one module"*, and `game.ts`'s header claim that `readonly` is what stops `hit` pushing
onto a hand — a hand has no in-place operation to reach for at all now.

**The `cards` getter, which was the question this task was told to answer in-session.** X4 was
planned with the warning that exposing `cards` *"partly defeats encapsulation"* and the instruction
to say so if the defence did not convince. It convinces, but not for the reason the plan gave.

The plan's defence was *"a blackjack hand is public information at the table"*, which is true and is
an argument about the domain, not about the type. The load-bearing half is narrower: the getter hands
back a `readonly Card[]` of a deeply `readonly Card`, so there is no way through it to change what
the score was computed from. The invariant the class exists for survives the getter completely
intact. What is given up is only the ability to change how cards are stored later — a constraint that
is real and, in a program where a hand is at most eleven cards, entirely theoretical. So: encapsulation
of the *representation* is partly given up, encapsulation of the *invariant* is not, and it is only the
second one the class was ever defending.

**What it cost.**

- **`add` recomputes.** Adding a card re-scores the whole hand, so dealing two cards scores a hand
  three times instead of once. The alternative — carry a running total and an ace count so `add` is
  O(1) — would put F1's demotion rule in two places, one an incremental restatement of the other,
  which is precisely the class of bug `Hand` was built to remove. Recorded next to `add` rather than
  fixed.
- **The deal reassigns.** `player.hand = player.hand.add(card)` and `let dealerHand`, because a loop
  cannot grow an immutable value without rebinding. Exactly the bill `let cursor` has been paying
  since `DeckCursor` became immutable, and it reads the same way, which is the point: two immutable
  values in one loop now behave identically instead of one being pushed onto and one reassigned.
- **The prose bill: 170 comment lines added against 68 removed, on 58 lines of code added against
  37.** About 102 net lines of prose on 21 net lines of code — a worse ratio than X3's, and for a
  duller reason: X3's bill was a reversal to argue, while most of this one is simply that a new type
  needs its argument written once, and `Hand`'s docstrings account for roughly sixty of those lines.
  Comparable in density to `DeckCursor`, which is the class it is modelled on. One trim pass was made
  where the same point appeared in two places. **X6 is still the place to look at the branch's total
  prose with the whole thing in view.**

**Double-down was declined, and that is a decision rather than a shortfall.** X4 offered it as the
cheaper half of F7 if the session ran short. The session did not run short, and the argument against
building it anyway is X3's about F11, applied to a task that had earned its own reason: `Hand` closes
a real problem, so it needs no functional excuse, and attaching one is scope rather than
justification. The thing double-down would genuinely have bought — the first rule in the game that
reads a chip count, and therefore the first real test of `table.ts`'s *"no rule of blackjack reads a
chip count"* — is recorded against F7 in `BACKLOG.md` and is a session's worth of design on its own.

**Also recorded against F7.** `Hand` makes the split materially cheaper: a player holding *hands* is
a `readonly Hand[]` once `Hand` is the unit, where before it meant a `readonly Card[][]` beside a
list of totals kept in step by whoever built them. What is left of F7 is about the rules rather than
about the shapes.

**Verified rather than asserted.** Eight type-level claims compiled in a scratch file and confirmed
to fail: `{ cards: [], score: 0 }` used as a `Hand` (the error names the missing `#cards`, which is
the nominal typing being nominal), `push` and element assignment through `hand.cards`,
`hand.cards[0].value = "2"`, `hand.score = 21`, `hand.push(card)`, a `Participant` literal carrying a
`score`, and importing `score` from `hand.ts`. The four that should compile do, including
`SettledPlayer` still being assignable to `Participant`.

Behaviour was pinned before the change and diffed after: seven scripted sessions against a fixed deck
on loopback — dealer natural, three seats hitting into busts, `A,A` scoring 12 and `A,J,K` scoring 21
(F1), a push, two rounds (F6), a bad answer costing no card, and a hit that re-asks the same seat —
byte-identical, plus A9's stderr and exit 1. All four of the acceptance runs below were then run
against the live endpoint.

**Depends on.** X3 (built against the settled/live split, not before it).

---

## X5 — `DeckSource`, an interface at the one outward edge (landed **F10**) ✅ landed

**Concept.** `interface` plus implementation classes; dependency inversion; the decorator pattern
over an interface; structural versus nominal typing, and why a TypeScript `interface` is not Java's.

**Scope as planned.** `deck-source.ts`, `main.ts`, `docs/BACKLOG.md`, and *two* seams. **Scope as
built.** Those files, and one seam. Three things were built, demonstrated working, and then taken
back out; each is recorded below rather than quietly dropped, because what they cost to find is the
part worth keeping.

**What landed.**

- `interface DeckSource { nextDeck(): Promise<readonly Card[]> }`. One method, no arguments: a round
  needs a deck, and where it came from is the caller's business.
- `HttpDeckSource` — the old `fetchDeck`, method-for-function, plus F10's `AbortSignal.timeout()`.
- `FixedDeckSource` — an array. Selected from the command line by a `deck:` prefix on the URL
  argument, whose payload is the endpoint's own JSON so that `parseDeck` stays the only thing in the
  program that decides what a card is. A short `SA,H10` form was turned down: it needs the inverse of
  `SUIT_LETTERS`, which is R4's suits written down twice.
- `RetryingDeckSource` — a decorator. Three attempts, 250ms apart, over the failures a second
  request can plausibly fix.
- `deckSourceFor` in `main.ts`, which is where the composition is visible, and one line in
  `playRound`: `deckSource.nextDeck()` where `fetchDeck(deckUrl)` used to be. The session did not
  otherwise change.

**Built and removed — three of them, and the removals are the result.**

- **F9's `ShoeDeckSource`**, a fourth implementation spending one deck across rounds. It worked — ten
  rounds against a local server cost two deck requests rather than ten — and came out as scope. What
  it found is recorded against F9 in `BACKLOG.md`: the leftover cards belong in `main.ts`'s session
  loop rather than in the shoe, the item needs `SettledRound` to carry the cursor it finished on, and
  it wants a cut card as well as a recovery. `game.ts` is back at HEAD to the byte.
- **A `bot:` seat prefix**, with a `PlayerKind` union in `cli.ts` — the only way to reach a
  `BotActor`. A command-line feature the brief does not describe and nobody asked for. `cli.ts` is
  back at HEAD apart from one comment repair.
- **The whole `Actor` seam**: the interface, `HumanActor`, and the `playOut` loop that took one. With
  the bot gone it had a single implementation, and the two candidates for a second were both
  unavailable for stated reasons — `ScriptedActor` because `printf 'stand\nn\n' |` is one the shell
  already provides, `BotActor` because reaching it needed the feature above. **An interface over one
  implementation is a diagram, not a design**, and the honest version of the plan's *"say the weakness
  out loud"* instruction turned out to be deleting the thing rather than annotating it. `main.ts` is
  back to `askUntilSettled` with the prompt loop inline, which is where it reads best while a terminal
  is the only thing that can answer.

**Comments retired.** One:

- `fetchDeck`'s *"No retries and no timeout; both are F10."*

**So the honest finding: an interface does not retire a comment.** The measure this branch set — *a
construct that turns prose into a compile error has earned its place* — is not what justifies this
task, and pretending otherwise would be the easy write-up. `DeckSource` earns its place on a
different axis: a backlog item landed as composition instead of as branches, and a program that can
now be run the same way twice. The one thing X5 did move into the compiler is the exhaustive `switch`
on `DeckFetchFailure` in `isWorthRetrying`, so a new failure mode cannot be added without someone
deciding whether it is retryable.

**On this branch's own measure X5 is the weakest of the five so far**, and the reason is worth
carrying into X6: the comments `src/` has left are mostly about *values* — what is derived from what,
what cannot be empty, which states exist — and an interface is a statement about *modules*. There was
never much here for one to retire. The second lesson is the three removals: two of the four things
this task built were features nobody asked for, wearing a concept as their excuse. **X3 and X4 both
declined a backlog item before building it; X5 is the session that had to build one to find out.**

**What it cost.**

- **The prose bill: 175 comment lines added against 18 removed, on 136 lines of code added against
  28.** Roughly 1.5 net lines of prose per net line of code, against X4's 4.9 — the lowest on the
  branch, and structural rather than virtuous: this task added *code* in bulk where X4 mostly moved
  existing code behind one new type. Almost all of it is `deck-source.ts`'s: three classes, an
  interface, and the argument for each.
- **Three classes where there was one function.** `deck-source.ts` went from 109 lines to 343. For a
  program that fetches one deck and prints one round that is a real cost, and the defence is that one
  of the three is a backlog item the file already wanted and another is what makes a run repeatable —
  not that the file got better by being longer.
- **`main.ts` grew by 49 lines**, all of it `deckSourceFor` and the three F10 constants. The round
  loop is untouched.

**Verified by running it.** The five acceptance runs above, plus: a server that 503s twice then
serves a deck, played through in three requests (F10); a server that never answers, failing after
three attempts and 15.6s with *"did not answer within 5000ms"*, and the process exiting immediately
rather than waiting out the abandoned timer; a 404, fetched exactly once and not retried; a fixed
deck run twice, byte-identical, with no network at all; and both halves of a malformed `deck:`
argument — a bad suit and text that is not JSON — each naming the deck rather than the parser.

**The deterministic run, which the plan asked to be demonstrated.** No network, no round trip, and
the same bytes every time — the deck from the command line, the decisions from stdin:

```bash
printf 'stand\nn\n' | node src/main.ts 'deck:[{"suit":"SPADES","value":"7"},
  {"suit":"DIAMONDS","value":"6"},{"suit":"CLUBS","value":"8"},{"suit":"HEARTS","value":"10"},
  {"suit":"HEARTS","value":"4"},{"suit":"CLUBS","value":"5"}]' Ivar
```

**Depends on.** X4.

---

## X6 — `satisfies`, `as const`, and the end of the comments ✅ landed

**Concept.** The `satisfies` operator, `as const`, and why an annotation and a satisfaction differ.
Plus the survey of utility types this codebase does and does not want, which was the other half of
the plan, and the prose reckoning X3 and X4 both deferred to *"the place to look at the branch's
total prose with the whole thing in view"*.

**Scope as planned.** `card.ts`, and comments in `render.ts` and `table.ts`. **Scope as built.**
`card.ts`, every other file in `src/`, and four documents. The task asked a question about prose and
got an answer bigger than the task.

### What landed, in the code

Two lines, and neither is the line the plan wrote:

```ts
const RANK_VALUES = { … } as const satisfies Record<Rank, number>;
const SUIT_LETTERS = { … } as const satisfies Record<Suit, string>;
```

**The plan's premise was false, and compiling it is how that was found.** X6 was written around this
comparison, quoted from its own task description:

```ts
const RANK_VALUES: Record<Rank, number> = { … }           // exhaustive; A is `number`
const RANK_VALUES = { … } satisfies Record<Rank, number>  // exhaustive; A is `11`
```

The second line does not do that. `satisfies` supplies a **contextual type** to the literal it is
checking, and a contextual `number` widens `11` to `number` exactly as an annotation does. Plain
`satisfies` changes *nothing* here — same keys, same value types, same errors — which would have
been a change made for a reason that was not true. **Annotation versus satisfaction was billed as
the whole lesson; the real lesson is that satisfaction alone does not buy what it is famous for.**

`as const satisfies` is the combination that works, and `as const` is doing all the work: it fixes
the literal as written, so the properties keep their literal types **and become `readonly`**.

**What actually earned the change was the `readonly`, not the literals.** `RANK_VALUES.A = 1`
compiled before this session and does not now. Two module-level lookup tables were the last mutable
state in `src/` — the one corner X1's immutability sweep never reached, because X1 went through the
types that flow between modules and these two are neither passed nor returned. So X6 does pass the
branch's own test after all, and on a hole nobody had noticed rather than on the one it went looking
for. The literal types themselves are free and unspendable: `cardValue` returns `number` and
`formatCard` builds a `string`, so `11` and `"H"` are discarded a line after they are recovered.

**`as const` on the schema arrays: named, not used.** The suits and ranks stay written inline into
`z.enum(...)`. Hoisting them to a plain `const` makes them `string[]` and collapses `Suit` to
`string`; `as const` fixes that and typechecks identically to the inline form. It stays inline
because nothing else in the program reads a suits array. Recorded in `DESIGN.md` rather than built.

### What landed, in the documents

- **The utility-type survey**, in `DESIGN.md` under *Types* — three in use, six turned down with a
  reason each, including the two this task was told to decline. `Pick<PlayerTurn, …>` for
  `LiveTable` would re-establish the coupling `render.ts` deliberately cut, and `Record<Outcome,
  number>` for `payout` is strictly worse than the switch X3 closed with `assertNever`.
- **A requirement map**, in `DESIGN.md` under *Modules* — which code answers which R, A or F. This
  is new, and it is the bill for the strip: `docs/AUDIT.md` did the job on `main` and went with the
  tests, and the `// R7`-style tags in the code were the last link left. It was rebuilt by
  extracting every ID from the comments before they were deleted, not from memory.
- **Three decisions absorbed** into *Decisions worth defending*: the no-comments convention itself
  with its costs, the *handled rather than asserted* convention and both branches it covers, and the
  author's `for`-loop-over-`reduce` note from `hand.ts`, kept verbatim because it is in his voice
  rather than the repo's.
- **`CLAUDE.md`** gains a fourth suspended convention, so the next session does not dutifully
  re-comment everything, and **`README.md`**'s banner and testing note say what changed.

### The strip, and its numbers

Every comment in every `src/*.ts` file. **2176 lines became 799**, and nearly all of the 1377 lines
that went were prose. `game.ts` went from 659 lines to 205, `render.ts` from 254 to 64, `deck-source.ts` from 343
to 167. Not a trim pass — a removal, asked for in exactly those terms.

**What it costs is locality**, and that is the whole of the cost worth arguing about. An argument
standing next to the code it governs is read by whoever is standing there; the same argument in
`DESIGN.md` is read by whoever goes looking. No amount of cross-referencing quite repairs that. The
requirement map is the part that was cheapest to rebuild and the only part rebuilt.

**What it buys is that the code is visible.** The whole of the round — deal, turn, dealer, settle —
now fits on two screens of `game.ts`. A fair share of the deleted paragraphs were arguing for
constructs whose *point* was that the compiler had taken the claim over, which made the paragraph
the second copy of something the code already said. X3 billed 139 comment lines against 44 removed
and X4 billed 170 against 68; both deferred the reckoning here, and the reckoning is that the
running total was never going to come down one trim pass at a time.

**It is a branch decision, not a general one**, and the distinction is the defensible part. `main`
is a graded artefact read once by somebody with no context and still carries every comment.
`backlog-exploration` is a workshop read repeatedly by the person who wrote it. Only one of them is
being submitted.

### What it cost

- **The prose bill, inverted.** Every earlier session added net prose to `src/`. This one removed
  1377 lines from it and added about 280 to `docs/`, `README.md` and `CLAUDE.md`. That is the first negative ratio on the branch
  and it is not a virtue — it is a different filing system.
- **`DESIGN.md` is now load-bearing in a way it was not.** It was a document you could skip; the
  requirement map means it is the only place the R-to-code link exists on this branch. A stale entry
  there is now a worse failure than a stale comment was, and nothing checks it. `main` has
  `AUDIT.md` and a suite; this branch has a table and a habit.
- **Two `X6 is where this gets revisited` promises came due at once**, and were answered by deleting
  the thing rather than by judging it paragraph by paragraph. Worth being honest that this is a
  blunter answer than X3 and X4 were expecting when they deferred it.

### Verified rather than asserted

- **Eight type-level claims compiled in a scratch file**, and they are what redirected the task:
  `PLAIN.A` is `number` under plain `satisfies` (fails as `11`), `CONSTED.A` is `11` under `as const
  satisfies`, a missing rank fails, an unknown key fails, `ANNOTATED.A = 1` and `PLAIN.A = 1` both
  compile while `CONSTED.A = 1` does not, a computed `TABLE[someRank]` is still a `number`, and
  `z.enum` collapses a hoisted array to `string` without `as const` but not with it.
- **Thirteen scripted sessions, byte-identical before and after.** Pinned against HEAD first, using
  X5's `deck:` fixed decks so nothing touches the network: a plain stand, three seats, `A,A` scoring
  12 (F1), a hit into a bust, a push, two rounds (F6), a dealer natural, a bad answer costing no
  card, a bad suit, a `deck:` argument that is not JSON, a missing field, an empty deck (A8), and an
  unreachable endpoint (A9, stderr and exit 1). stdout, stderr and exit code compared for each.
- **`npm run typecheck` clean** at every step, and the strip's diff audited mechanically: outside
  `card.ts`, `src/` shows deletions only.
- The comments were removed with the TypeScript parser rather than a regex — the first attempt used
  the scanner, which derails at the first template literal with a substitution and silently stops
  finding comments. It stripped `card.ts` down to `formatCard` and then quietly gave up, which is
  the sort of failure that passes a typecheck and would have been found by nothing else here.

**Depends on.** X3, for the `payout` argument.

---

## X7 — Two classes for the round, and a `Table` for the seats ✅ landed

**Concept.** Classes as the *shape of a state machine* rather than as a home for derived data:
private constructors, static factories, `#` private methods, and `instanceof` as a discriminator in
place of a literal tag field — plus, arriving late and turning out to be the load-bearing one, a
tuple type (`NonEmptyArray`) holding a state's invariant so that no constructor has to. The first task since X6, and the first measured by X6's restated test —
turning a paragraph of `DESIGN.md` into a check the compiler makes.

**Scope.** `src/game.ts`, `src/table.ts`, `src/main.ts`. `src/render.ts` was expected to need a
change and did not, which is itself a result — see below. No behaviour changed; eleven scripted runs
print the same bytes.

**Three passes, and only the first was designed.** The classes went in as planned. The second pass —
`PlayerTurn` losing its seat index — and the third — `Table` losing its house rules — both came out
of the code being questioned afterwards, and neither was foreseen. That is the honest shape of the
session and it is worth recording as such: the plan produced a working design, and reading it aloud
produced a better one twice.

**What landed.**

- `PlayerTurn` and `SettledRound` are classes; `Round` stays the union of the two and is still the
  sealing. `startRound` → `PlayerTurn.deal`, `applyPlayerAction` → `turn.apply`, and `hit`, `stand`,
  `advance`, `dealerPlays` and `activePlayer` went private — the first two as `#` instance methods,
  the next two as `static #`. `settle` and `turn` folded into constructor calls.
- The `status` fields are gone. `main.ts` narrows with `round instanceof SettledRound` in both
  places it used to compare a string.
- **`PlayerTurn` holds no index at all**, which is the edit the task is really for, and it took two
  attempts. `#advance` already tested `players.at(seat)` for `undefined` and threw the value away;
  the first shape handed that value to the constructor as an `active` field, which deleted
  `activePlayer` and its unreachable branch. The second shape deleted the index too: the class holds
  `#acted: readonly Participant[]` and `#remaining: NonEmptyArray<Participant>`, `active` is
  `#remaining[0]`, and `players` is a getter concatenating the two. No `#seat`, no
  `players.with(index, …)`, no arithmetic. A bust moves a player from the head of `#remaining` to
  the end of `#acted`, which reads as what F8 actually says.
- **The bounds check in `#advance` became compulsory.** It is no longer a branch chosen over a `!`;
  it is the only way to get a `NonEmptyArray<Participant>` out of a possibly-empty one, so deleting
  it fails to compile. That is the difference between the two shapes and the point of the second.
- Both constructors are `private`, and after the second shape `PlayerTurn`'s rests on one invariant
  rather than two: `#cursor` must sit past every card already dealt, which no type states and which
  `DeckCursor`'s public constructor leaves reachable. `Table`'s is the weaker of the pair, as before.
- `Table` replaces `openTable`/`settleBets`/`tableIsOpen` over a `NonEmptyArray<Seat>` it owns.
  `Table.names` routes through `mapNonEmpty`, closing the one place — `seats.map(seat => seat.name)`
  in `main.ts` — where X2's guarantee was being dropped one call short of the deal.
- `main.ts` lost `showTable` and four imports (`activePlayer`, `type Seat`, `type NonEmptyArray`, and
  the two round functions). `src/` is 145 lines added against 154 removed, net −9.

**What became a compiler check.** Three `DESIGN.md` paragraphs, which is the measure this branch now
uses:

1. **Unreachable branches are handled, not asserted** lost a third of its subject. The entry named
   `activePlayer` as one of three; X7 deleted the branch rather than improving it, and the entry now
   says why — an unreachable branch is often the signal that a value was reduced to an index upstream
   and has to be looked back up.
2. **"No rule of blackjack reads a chip count, so `game.ts` does not learn about money"** — a comment
   X6 deleted, surviving only as a quotation in `BACKLOG.md`'s F7 and this file's X4. It is now the
   one-way import between `table.ts` and `game.ts`, and it finally has an entry of its own in
   *Decisions worth defending* rather than a home in two documents that were only citing it.
3. **The `NonEmptyArray<Seat>` invariant** stopped being a type re-threaded through every signature
   between `parseArgs` and `tableIsOpen`, and became something a private constructor holds.
4. **`non-empty.ts`'s own entry got its third importer, and its best argument.** In `cli.ts` and
   `table.ts`, `NonEmptyArray` records a fact about the command line. In `game.ts` it holds the
   active player as the head of `#remaining`, which makes *there is always someone whose turn it is*
   a property of the type — and makes the handover to the dealer the only way to stop having one.

**`render.ts` did not change, and that is the finding about structural typing.** `PlayerTurn` exposes
`players`, `dealer` and `active` as public readonly members, so an instance satisfies `LiveTable`
structurally and `renderPlayerTurn(turn)` compiles untouched — the private `#seat` and `#cursor` do
not block assignment *to* a plain object type, only *from* one. `LiveTable` was kept rather than
replaced by `PlayerTurn`: the renderer needs three fields, not a round, and coming from Java the
reflex would have been to extract an interface and implement it. TypeScript already had the answer
and required no declaration at all.

**What it cost.**

- **The first shape was wrong and the review caught it, which is the session's real finding.**
  Trading a failed lookup for two fields that must agree is not progress — `seat: 1, active: Bjorn`
  typechecks and plays the wrong person's cards. The private constructor contains that (one caller,
  same class) without eliminating it, and this branch's test is explicit that a compiler check beats
  a careful caller. What fixed it was not a better constructor but a better *type*: `NonEmptyArray`
  now carries what the index was carrying. Worth recording that the smell was legible in the
  constructor signature — five parameters, two of them redundant — and that a private constructor is
  good at hiding exactly that kind of smell.
- **`PlayerTurn.deal` can return a `SettledRound`.** A union type alias cannot hold a static, so
  there is no `Round.start`, and the factory has to land on one arm. The naming is worse than
  `startRound` was. It is the price of the private constructor, which is class-scoped in TypeScript
  rather than module-scoped — a free function beside the class could not have called `new`.
- **`instanceof` ties narrowing to prototype identity.** No serialisation boundary exists here, so
  nothing pays for it today; if F9 ever parks a round between rounds, the tag has to come back. Named
  in `DESIGN.md` rather than left to be discovered.
- **`Table.settle` still pairs seats to players by array index**, and still carries the `undefined`
  branch X2 left there. A class around the seats does not touch that argument: closing it means
  threading `NonEmptyArray` through `game.ts`, which X2 considered and declined on the record. Worth
  stating plainly — the session did not fix it and was never going to.
- **`table.ts` grew**, 45 lines to 59, mostly indentation from `settle`'s `mapNonEmpty` moving inside
  a method. `game.ts` and `main.ts` both shrank.
- **The third pass bought a design correction, not a compiler check, and should not be dressed as
  one.** The branch's test is that a construct earns its place by turning a `DESIGN.md` paragraph
  into a check the compiler makes; `House` does not do that. It earns its place differently — by
  making a paragraph *true* that had been overstated. `Table` was documented as owning the seats
  while quietly also owning what a seat costs, and a class whose name claims more than it delivers
  is a documentation bug with a compiler-shaped hiding place. The one structural gain is real but
  small: because the house is stored at `open` and carried through `settle`, no call site can change
  the stake mid-session, which the alternative shape (`settle(result, house)`) would have permitted.
- The first version of the `STAKE` argument was also wrong, and in an instructive way. It asked
  *where should the constant live* — module const, or `static readonly Table.STAKE`? — and answered
  correctly that a class holding a constant is a namespace, not a check. Right answer, wrong
  question. The problem was not placement, it was that the constant was policy the class never
  declared.

**Verified rather than asserted.**

- **`private constructor` under `erasableSyntaxOnly` was checked before the shape was committed to**,
  since `CLAUDE.md` records the flag rejecting parameter properties and says nothing either way about
  the modifier on a constructor. It compiles: `private constructor` is a type-level modifier that
  erases, where `constructor(private x: T)` is a runtime assignment TypeScript would have to
  synthesise. Same probe confirmed `#` fields, `#` methods and `static #` methods.
- **Nine type-level claims compiled in a scratch file and confirmed to fail**: `new PlayerTurn(...)`
  and `new Table(...)` from outside (TS2673 on both), `round.result` without narrowing, `turn.active`
  and `table.seats` assignment (readonly), `Table.open([])`, `turn.apply("double")`, `turn.seat`
  (the `#` field is not reachable), a plain object annotated as a `PlayerTurn` — the error names the
  missing `#seat`, `#cursor`, `apply`, `#hit` and `#stand`, which is the nominal typing being nominal
  — and `const t: PlayerTurn = PlayerTurn.deal(...)`, which is the compiler insisting the settled
  case be handled. The positive case in the same file compiled: `instanceof SettledRound` narrows,
  and its `else` branch is a `PlayerTurn` with `apply` on it.
- **Three tuple-typing claims the second shape rests on**, confirmed rather than assumed: `xs[0]` on
  `readonly [T, ...T[]]` is `T` and not `T | undefined` (a *literal* tuple index is exempt from
  `noUncheckedIndexedAccess`, where a computed one is not), `const [head, ...tail] = xs` gives
  `head: T` and `tail: T[]`, and `[head, ...tail]` contextually typed against a `NonEmptyArray<T>`
  parameter is accepted while a plain `T[]` is rejected.
- **The `#advance` guard was deleted to prove it is compulsory.** Without
  `if (active === undefined)`, `tsc` rejects the constructor call — *"Type `Participant | undefined`
  is not assignable to type `Participant`"*. In the first shape the equivalent check compiled
  perfectly well without its branch, which is what made it a convention rather than a check.
- **A non-default house was run, not asserted.** `Table.open(["Ivar"], { stake: 25, startingChips:
  50 })` starts at 50, moves by 25 a round, and `isOpen` goes false at 0 while staying true at
  exactly 25 — all three of the numbers follow the injected house rather than anything left in
  `table.ts`. Five negative claims alongside it: the house is not optional (`Expected 2 arguments`),
  a partial house is rejected, an unknown field is rejected, `table.house` is unreachable, and
  `House`'s fields are readonly.
- **Eleven scripted sessions, byte-identical before and after**, pinned against HEAD first using X5's
  `deck:` fixed decks so nothing touches the network: a plain stand, a hit into a bust, three seats,
  a dealer natural settling at the deal (never entering the input loop), a player natural, two rounds
  (F6), a push, an unparsed answer costing no card, a short deck (A8), and — added for the second
  shape, since a bust now moves a player between two lists rather than incrementing an index — a
  three-seat round where the *first* player busts and the others still act, and one where the
  *middle* player does. Both confirm seat order survives the move. stdout, stderr and exit code
  compared separately for each.
- **`npm run typecheck` clean.**

**Depends on.** X6, and — see *Order and dependencies* — X3 and X4 for the union and the arc.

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
