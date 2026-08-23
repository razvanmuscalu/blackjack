# Tasks — design repair

The work planned next for `backlog-exploration`, split so each task is one session and one commit.
This file replaces the X-series plan of the same name (**X0–X7**, all landed), which is why the
history matters: the full write-ups of those eight sessions are in git at
`git show 3dbeafe:docs/TASKS.md`, and nothing below repeats them.

IDs (R*, A*) refer to [`REQUIREMENTS.md`](REQUIREMENTS.md); deferred items (F*) to
[`BACKLOG.md`](BACKLOG.md); modules to [`DESIGN.md`](DESIGN.md); the class diagram to
[`CLASS-DIAGRAM.md`](CLASS-DIAGRAM.md). The branch's ground rules are in **This branch** in
[`CLAUDE.md`](../CLAUDE.md) and are assumed below rather than repeated.

## What came before

**X0–X7 landed.** In order: clearing the ground, `readonly` throughout, `NonEmptyArray<T>` under
`noUncheckedIndexedAccess`, the settled/live split, a `Hand` class, the `DeckSource` interface
(F10), `satisfies`/`as const` and the removal of every comment in `src/`, and two classes for the
round plus a `Table` for the seats (F8, F6). Eight sessions, each introducing one TypeScript
concept with a functional excuse from the backlog where one existed.

## What these tasks are for, and how they differ

The X-series was driven by a **selection test**: a construct earns its place if it turns prose into
a check the compiler makes. It worked, and it ran out — X7's third pass already bought a design
correction rather than a compiler check, and said so.

These tasks are driven by something else: an **audit of the class design**, done by reading
`CLASS-DIAGRAM.md` back and asking where the shapes are wrong rather than where the types are thin.
Six findings came out of it, and they are the whole content of Y1–Y3. So the test changes again:

> **The audit named a defect. Close it with the smallest change that closes it — and when the honest
> answer is that no construct is needed, only a decision written down, that is a result and not a
> shortfall.**

Two of the six are unarguable and small. Two are unarguable and structural. Two are *questions* —
the audit said "either promote these or accept them deliberately" and "either name the coupling in
the type or let the source report it" without saying which. Those two are where the sessions should
spend their time, and both are explicitly allowed to land on "we looked, and the current shape is
right, and here is why" — provided the why is written into `DESIGN.md`.

**The six findings, and where each lands:**

| # | Finding | Task |
|---|---|---|
| 1 | `Table.settle` pairs seats to players **by array index**, and pays zero on a miss | **Y2** — closed |
| 2 | `game.ts` carries four responsibilities and has grown to 216 lines | **Y1** — closed |
| 3 | `Participant`/`RoundResult` are bags acted on by free functions — promote, or accept as DTOs? | **Y1** — closed, as records |
| 4 | `LiveRound.deal` mutates `player.hand` in a local loop | **Y1** — closed |
| 5 | `RetryingDeckSource` inspects `DeckFetchError`, so it is not generic over `DeckSource` | **Y3** — closed |
| 6 | `Hand.score` is a field while `isBust()` is a method; `DeckExhaustedError` lives away from its kin | **Y1** — second half closed; **Y3** — closed |

## Conditions of done, every task

Unchanged from the X-series. There are no tests on this branch, so the gate is the compiler plus
running the program:

```bash
npm run typecheck                       # must pass with zero errors
printf 'stand\nn\n' | node src/main.ts  # one complete round, non-interactive
printf 'stand\ny\nstand\nn\n' | node src/main.ts                 # two rounds (F6)
node src/main.ts https://sandbox.getunleash.io/blackjack/shuffle Ivar Astrid Bjorn   # three seats (F8)
node src/main.ts http://127.0.0.1:1/nope                         # A9: stderr, exit 1
```

Plus, in every session:

- **Pin behaviour before the change and diff it after.** X5's `deck:` fixed decks make this offline
  and byte-exact; X7 ran eleven scripted sessions this way and that set is the floor, not the
  target. stdout, stderr and exit code compared separately.
- **Type-level claims are compiled, not asserted.** A scratch file of things that must *fail* to
  compile, and the positive cases beside them.
- **No comments in `src/`** (X6). Reasoning goes to `DESIGN.md`.
- **Update `CLASS-DIAGRAM.md`.** It is now a document the audit is measured against; a task that
  changes the shapes and leaves the diagram stale has not finished.

## Order and dependencies

```
Y1 ── Y2 ── Y3
```

Linear, and the first edge is load-bearing: **Y2 cannot choose how a seat is identified until Y1
has decided what `Participant` is.** If Y1 promotes it to a class, identity is a field on that
class; if Y1 keeps it a DTO, identity is a field in a type — different work, same seam. Y3 is
independent of both and is last only because it is the smallest.

---

## Y1 — Break up `game.ts`, and settle what `Participant` is — **landed**

**What it decided.** All four seams taken: `deck.ts`, `outcome.ts`, `dealer.ts`, and `game.ts`
renamed `round.ts`. `Participant`, `SettledPlayer` and `RoundResult` stay **records**, with
`participant`/`withOutcome` as their only constructors — the argument is in `DESIGN.md` under
*`Participant` is a record, and that is a decision rather than an omission*, and turns on a fact
worth knowing cold: a TypeScript class is structurally typed too unless it has a `#` field, so
promoting buys no nominal identity. `decideOutcome` narrowed to `(player: Hand, dealer: Hand)`.

**Two deviations from the plan below, both recorded rather than quiet.** `outcome.ts` did *not* take
the settling helpers — they build a `SettledPlayer`, so it would have put a cycle in the module
graph `CLASS-DIAGRAM.md` §2 claims does not exist. And the dealer got a **class**, not the module
this task guessed at: `Dealer` holds `#hand`, publishes only `upcard`, and has one exit — `playOut`,
which is the dealer's turn. That is the same test `Participant` failed, answered the other way, and
the pair is the session's result: *what earns a class is something to defend.*

**Evidence.** Sixteen scripted scenarios pinned before the change and diffed byte-for-byte after —
stdout, stderr and exit code separately, all identical. A scratch file of seven `@ts-expect-error`
claims (private constructor, no accessor for the dealer's hand, `decideOutcome` refusing
participants, a `Dealer` not being a `Participant`) compiled with the positives beside them. One of
the eight claims first written was **false** — `upcard.shown[1]` is a legal expression that yields
`undefined` rather than a type error — and was rewritten to the claim that actually holds: the hole
card leaves as a count, never as a card. That is what compiling the claims is for.

**The finding.** `game.ts` holds four responsibilities: the initial deal, turn order, dealer play,
and outcome decision — plus the deck cursor and its error, which belong to none of them. Inside it,
`Hand` is a real class while `Participant`, `SettledPlayer` and `RoundResult` are bags acted on by
four free functions (`decideOutcome`, `withOutcome`, `allLose`, `participant`). And `LiveRound.deal`
mutates `player.hand` in a loop, the one lapse in an otherwise total immutability discipline.

**Concept.** Module boundaries as a design tool, and the question a class has to answer before it
earns a constructor: *what invariant would a caller be able to break without it?*

### The split

The recommended seams, strongest first:

1. **`deck.ts` — `DeckCursor` and `DeckExhaustedError`.** Mechanical and unarguable. A cursor over a
   deck is not a rule of the round; it sits between `card.ts` and the round exactly where
   `deck-source.ts` sits beside it. This also fixes finding 6's second half: each error then lives in
   the module that throws it, which is already true of `DeckParseError` and `DeckFetchError`.
2. **`outcome.ts` — `Outcome`, `decideOutcome`, and the settling helpers.** The rule-dense part, and
   the part someone auditing R7–R11 wants to read alone. **Take the chance to narrow the signature:
   `decideOutcome` needs two hands, not two participants** (`(player: Hand, dealer: Hand): Outcome`).
   The comparison rules then have no opinion about names at all, which is the real gain — the
   argument is not "smaller file", it is "these rules were reading a field they do not use".
3. **`dealer.ts` — the draw-to-17 loop, `DEALER_STANDS_AT`, `DEALER_NAME` and the upcard.** The one
   to argue about rather than assume. It is a genuine seam — `dealerUpcard` currently lives on
   `LiveRound` and knows the dealer shows exactly one card, which is a dealer fact leaking into the
   round — but whether it wants a `Dealer` *class* or two functions in a module depends on whether
   anything about the dealer needs defending. Decide in-session against the test above; the honest
   answer may be a module.

What remains is `LiveRound`, `SettledRound`, `Round`, `Participant` and `RoundResult` — a file about
turn order and nothing else. **Rename it `round.ts` if so**, and say in `DESIGN.md` that `game.ts`
was a name for "everything not yet placed".

**The risk to state out loud:** four files out of one, for 216 lines, is a plausible over-split. The
check is per file — *can this be read alone and understood as one rule?* — and a seam that fails it
should be reported as declined, not quietly taken anyway.

### The `Participant` question

The audit said "promote or accept deliberately", and the session has to pick. The options, with what
each actually costs:

- **Promote to a class.** `Participant` gains `withCard`, `isBust`, `settle(outcome)`. The trouble is
  that all three delegate to `Hand`, and a class whose every method forwards is a pass-through layer.
  It buys nominal typing against an object-literal bug this program does not have.
- **Accept as DTOs, and say so.** Concretely this is *not* "change nothing": it means (a) the
  constructor functions (`participant`, `withOutcome`) are the only way these are built and move to
  live beside their type, (b) `DESIGN.md` gains an entry stating that behaviour lives on `Hand` and
  these types carry it between layers, and (c) the split above stops being blocked, because
  `decideOutcome` taking two `Hand`s is only coherent if `Participant` is admitted to be a label
  around a hand.
- **A third answer, if the session finds it:** perhaps one of the two *does* hold an invariant.
  `RoundResult`'s is "every player has an outcome", which the type already states. `Participant`'s
  is nothing. Report that plainly if that is what it is.

**Recommendation, to be argued with rather than followed:** accept them as DTOs. The Go instinct
here is the right one and the author has it — a struct plus package-level functions is a design, not
an absence of one — and this branch has already spent a session (X4) proving that the thing worth
wrapping in a class is a *derived value that could drift*. `Participant` has none.

### The mutable deal

`deal` builds `readonly { name, hand: Hand }[]` and reassigns `player.hand` per card. Rewrite it so
nothing is assigned after construction — a fold over the two dealing rounds, or building each hand
from a slice of the drawn cards. Watch the draw *order*: R3's cards go round the table one at a
time, player-player-…-dealer, twice, and any rewrite that changes the order changes which card
lands where. This is the finding most likely to break behaviour, so it is the one the pinned runs
are for.

**Scope.** `src/game.ts` → `src/round.ts`, `src/deck.ts`, `src/outcome.ts`, possibly
`src/dealer.ts`; import repairs in `main.ts`, `render.ts`, `table.ts`. No behaviour change.

---

## Y2 — Identity instead of index at the round/table seam — **landed**

**What it decided.** Option 2, with option 3's throw as the residue. `Table.open` mints a `Symbol`
per seat; `LiveRound.deal` takes `Identity`s rather than names; every `Player` carries the id;
`settle` looks the outcome up by it. Three declarations in `round.ts` (`PlayerId`, `Identity`,
`Player = Identity & { hand }`), two throws in `table.ts`, one word in `main.ts`, and `render.ts`
untouched by the identity work — which is this task's own test that the identity landed in the right
place. A second pass then reshaped `RoundResult` and did touch it; see the fourth deviation.

**The finding was worse than the audit stated, and that is what settled the option.** An index is
silent on a miss — the half the audit named — but it is also *blind to a reordering*, and a player
moves between `#remaining` and `#acted` mid-round, so seat order held by an argument rather than by a
check. A permutation would have paid the right amounts to the wrong people. That rules out option 3
on its own: a length check cannot see a permutation.

**Three sub-decisions, each with a question behind it worth answering out loud.**

- **`symbol`, not a `#`-field class.** Both were written out and compiled side by side. A class buys
  exactly one thing — an object literal cannot be annotated as one, where any symbol satisfies
  `symbol` — and collecting on it needs a *second* identity type for the first to be confused with.
  Both are equally unforgeable at runtime, because unforgeability is a *runtime* property and a `#`
  field is the only **nominal** thing in the language. That distinction corrects a sentence Y1 left
  in `DESIGN.md`, and the sentence is left in place with the correction beside it.
- **A brand was reopened and re-declined.** The X-series turned branded primitives down because they
  "would guard against a bug this program does not have"; the audit found the bug, so the premise was
  gone and the conclusion had to be re-argued rather than inherited. It survives for a new reason: a
  brand is castable, so a forged value can be made *equal* to a real one, which defeats a lookup
  rather than failing it. A fresh `Symbol()` can only miss.
- **Option 1 was declined, and `REQUIREMENTS.md` is unchanged as the proof.** Matching by name is
  cheaper and touches one file, but it needs `Table.open` to reject duplicates — a new assumption and
  a new user-visible rejection, invented so that an implementation detail could work. No A-number was
  added, and two seats named `Ivar` still play and are still paid separately.

**Four deviations from the plan below, all recorded rather than quiet.** The task proposed
`Table.names` be replaced by a narrowed getter; it was **deleted** instead — a `Seat` satisfies
`Identity` structurally, so `main.ts` passes `table.seats`, the same trick `render.ts` plays with
`LiveTable`. The count check runs *after* the per-seat pass rather than before it: placed first it
catches a dropped player and reports it as the opposite failure. And a `SettlementError` class with a
reason union was built and then **taken back out** — it contradicted this task's own rejection of the
branded primitive, since nothing reads the reason and a union nothing consumes is documentation
rather than a mechanism. Two plain `Error`s remain, beside `assertNever`'s. A reversal is a result.

**The fourth deviation is the largest, and it came from reading the result back.** `RoundResult.dealer`
was typed `Participant` — the same shape as a seated player, id and all — while the dealer was a
`Dealer` class everywhere else. A12 makes the dealer's name a constant, so that record carried one
field that varies and one that cannot; it became **`dealerHand: Hand`**, and `render.ts` builds the
line from `DEALER_NAME`, which it takes from `dealer.ts` rather than through the round. Four things
fell out: the `Dealer`/`Participant` conflation went, `const DEALER` went, the dealer stopped carrying
an id it never used, and `Participant` — left with no non-player consumer — was renamed. The three
types are now named after the states they mark rather than roles to memorise: `Identity` (seated, no
cards), `Player` (dealt), `SettledPlayer` (finished), with `withHand` beside `withOutcome` as the two
transitions. Same count, less to hold in your head.

**This crossed the task's own scope line, and the distinction is worth keeping.** Y2 said `render.ts`
should not need to change, *"and if it does, the identity has been put in the wrong place."* It
changed — but not for that reason: the identity work left it untouched, which eighteen byte-identical
runs proved before the second pass began. What changed it was a later decision to reshape
`RoundResult`. A scope line that gets quietly redefined when it fails is not a test.

**Evidence.** Eighteen scripted scenarios pinned before the change and diffed byte-for-byte after —
stdout, stderr and exit code separately, all identical — including one with two seats both named
`Ivar` taking different outcomes, which is the run option 1 would have had to reject. Both throws were
**run, not argued**: `#dealerPlays` was temporarily made to drop a player and then to settle each one
twice, and each produced its own message on stderr with exit 1 and an empty stdout, where the old code
paid zero and printed a standings table. Eight `@ts-expect-error` claims compiled with the positives
beside them, including that a `Seat` satisfies `readonly Identity[]` and that `mapNonEmpty` no longer
offers a position to pair by. A second scratch file compiled the declined `#`-field class next to the
`symbol`, which is what turned that rejection from a preference into a measurement. The ninth claim is recorded as **absent by design**:
`table.settle(someoneElsesRound)` type-checks, and compiling that is what proves the throw is
load-bearing rather than defensive. The second pass re-ran all of it — eighteen scenarios identical
again, both throws re-exercised, and one claim added: `result.dealer` no longer exists, so nothing can
mistake the dealer for a seated player.

**The finding.** `Table.settle` walks its own seats and reaches into `result.players` **by position**.
Two files agree on ordering by convention; nothing checks it. An unmatched index pays zero and says
nothing. X7 named this and declined to fix it — *"the session did not fix it and was never going
to"* — so this task is that debt, deliberately picked up.

**Concept.** Making a cross-module correlation something the compiler or a throw can see, and — the
part worth an interview answer — deciding *what a player's identity is* in a program where the only
thing distinguishing two seats today is a string the user typed.

**The options, and what each breaks:**

1. **Match by name.** `seats.find(seat => seat.name === player.name)`. Cheapest, and wrong as it
   stands: `parseArgs` happily accepts `Ivar Ivar`, so the name is not a key. Choosing this means
   `Table.open` must reject duplicates, which is a new assumption (an A-number in
   `REQUIREMENTS.md`) and a user-visible error. Defensible, but note that it *invents* a rule to
   make an implementation detail work.
2. **A seat identity carried through the round.** `Table` mints an id per seat; `LiveRound.deal`
   takes identities rather than bare names; `RoundResult` carries them back; `settle` looks up by
   id and throws on a miss. This keeps X7's *"no rule of blackjack reads a chip count"* intact —
   `game.ts` learns an opaque identity, not a seat — and it is the shape that makes the wrong
   pairing unconstructible rather than merely detected.
3. **Keep the index, lose the silence.** Check the lengths agree and throw on a miss, under
   `card.ts`'s phrase *"handled rather than asserted"*. Honest, three lines, and closes the silent
   half of the bug without closing the structural half.

**Recommendation:** option 2, with the smallest identity type that does the job, and option 3's
throw as the residue where the lookup can still fail. **This reopens a decision the X-series
recorded as closed** — *Considered and left out* rejected branded primitives (`number & { __brand }`)
on the grounds that they would guard against a bug this program does not have. The audit found the
bug. Reopening a rejection with new evidence is the interesting half of this task, and whichever way
it lands, the old entry should be updated rather than left contradicting the code.

Two things to check before committing to a brand: whether a plain `symbol` or a class instance is
the more honest identity in TypeScript, and whether the id can be made *unforgeable* from outside
`table.ts` — a brand that any caller can cast into is documentation, not a check.

**Scope.** `src/table.ts`, `src/round.ts` (Y1's rename), `src/main.ts`, and whichever module owns the
identity. `render.ts` prints names and should not need to change — if it does, the identity has been
put in the wrong place. *(It did change, in the second pass, and for a different reason. See the
fourth deviation above.)*

**Depends on.** Y1, for what `Participant` is.

---

## Y3 — Retryability in the contract, and one consistency pass — **landed**

**What it decided.** Option 1, without the interface it invites. `DeckFetchError` computes a
`transient` field in its constructor; `RetryingDeckSource` asks whatever it caught and names no error
class. Option 3 was built, compiled and **declined on the record** — `attempts` and `delayMs` are
injected because they vary, and a predicate with one caller does not. Options 2 and 4 were compiled
and declined, which was the expectation and is not the point: the point is that the decline is now a
measurement. On the consistency pass: **a property is a value you have, a method is a question you
ask or a transition you make.** That rule already explained every member of all five classes except
one, and `Table.isOpen` became `isOpen()`.

**A `TransientFailure` interface was the third option offered and it was turned down, which is the
session's own concept applied to itself.** It would have one implementer — the ground `DESIGN.md`
kills the `Actor` seam on — and, more to the point, it would have typed the *throw* end of a contract
whose *catch* end is `unknown` and always will be. TypeScript has no checked exceptions. Compiling it
proved the rest: `DeckFetchError` satisfies the interface **without declaring it**, so the declaration
adds nothing a structural type does not already give.

**One claim was written wrong, and compiling it is how that was found.** The scratch file predicted
that `class WrongSource implements DeckSource` with a bad `nextDeck` would report its error on the
class declaration line. It reports on the *member*: `implements` is checked member by member. The
rewritten claim is sharper than the one first written, which is the third session running that this
has happened.

**Three findings from the abstract-base comparison, all compiled rather than argued.** An abstract
class with no `#` field is still structurally typed — an object literal is assignable to it and so is
an unrelated class. Add one `#` field and both are rejected. So the only thing a base class offers
over the interface is nominal identity, it offers it via `#` rather than via `extends`, and nominal
identity was never the problem here. That is the same `#`-versus-structural distinction Y1 stated and
Y2 corrected, arriving a third time from a different direction.

**One deviation, and it is in the diagram rather than the code.** The task scoped `CLASS-DIAGRAM.md`
as maintenance. It needed more: getters were drawn with parentheses exactly like methods
(`+cards() Card[]`, `+upcard() DealerUpcard`), so the document the audit is measured against could not
express the rule this task had just decided. Getters are now drawn property-style and a third
convention at the top says so.

**The cost, stated rather than hidden.** The decorator now trusts any `Error` that claims transience:
`Object.assign(new Error(), { transient: true })` is retried three times, and the old shape would have
retried it once. That is what a runtime duck-check buys and costs, and no interface would have changed
it. The accessor rule has a cost too — it is a naming convention, not a compile error, so it replaces
a paragraph with a shorter paragraph. Both are recorded in `DESIGN.md`.

**Evidence.** Twenty-one scripted scenarios pinned before the change and diffed byte-for-byte after —
stdout, stderr and exit code as separate files, all sixty-three identical. Byte-identical output is
necessary and not sufficient for a retry policy, so a second harness drove `main.ts` against a
`node:http` server on an ephemeral port and counted **requests on the wire**: 200 → 1, 503-twice-then-a-deck
→ 3, 503-always → 3, 429 → 3, 404 → 1, a non-JSON body → 1, valid JSON that is not a deck → 1
(`DeckParseError` reaching stderr unrewrapped), and a bound-then-released port → 3. Identical before
and after, including the ~500ms of delay that separates a retried case from a fast one. Twelve throws
were then put through the decorator directly to check the predicate itself, including the forged
`{ transient: true }` object that is correctly *not* retried because `instanceof Error` gates the check
first. Eight groups of type-level claims compiled with the positives beside them, every
`@ts-expect-error` consumed — including the exhaustiveness claim, which had been prose in three
documents and is now a copy of the union with a fifth member that fails to compile.

**The finding.** `RetryingDeckSource` implements `DeckSource` and accepts any `DeckSource`, but its
`isWorthRetrying` only understands `DeckFetchError` — so it is a decorator for `HttpDeckSource`
wearing a general interface. Nothing breaks today (a `FixedDeckSource` never fails), which is luck
rather than design.

**Concept.** The one the author asked for directly: **what a hierarchy of interfaces buys in a
structurally typed language, and what it does not.** Coming from Java the reflex is an abstract base
class or an extended interface; TypeScript's answer is usually neither, and being able to say why —
out loud, with this codebase as the example — is worth more than the code change.

**The options, to be built or at least compiled and compared:**

1. **The error reports its own transience.** `DeckFetchError` gains a `transient` fact (a 429 or a
   5xx or a timeout *is* transient; whether to retry it is policy), and the decorator asks the error
   instead of switching on a type it happens to know. The decorator becomes genuinely generic.
2. **An extended interface.** `interface RetryableDeckSource extends DeckSource { … }`, with
   `RetryingDeckSource` demanding the narrower type. This is the literal hierarchy, and the session
   should note what it costs: `FixedDeckSource` would have to implement a method it has no opinion
   about — interface pollution, arriving on schedule.
3. **An injected policy.** `new RetryingDeckSource(source, { attempts, delayMs, isWorthRetrying })`.
   Truly generic, and moves the coupling to the one place that already knows both sides —
   `deckSourceFor` in `main.ts`.
4. **An abstract base class**, for comparison only. Worth ten minutes to confirm it buys nothing
   here: there is no shared implementation, and `implements` in TypeScript is a *check* rather than
   a contract of identity — a class that never says `implements DeckSource` still satisfies it.
   That last sentence is the interview answer, and it should be verified rather than believed.

**Recommendation:** 1 for the fact, plus 3 if the policy still needs a home after 1 lands. Expect to
decline 2 and 4 on the record.

### The consistency pass

Small, and it belongs here because Y3 is the light session:

- **`Hand.isBust()` and `isBlackjack()` are methods while `Table.isOpen` and `LiveRound.active` are
  getters.** Same kind of question, two shapes. Pick one rule, write it in `DESIGN.md`, apply it
  across the four classes. The codebase leans property-like for queries, so `Hand` is the outlier —
  but "no rule, just consistency within a class" is also a defensible answer if argued.

  Y1 added a fifth class and, deliberately, a fifth data point rather than a decision: `Dealer` has
  `get upcard` beside `isBlackjack()`. The getter is forced — `render.ts` matches `LiveRound`
  structurally as a `LiveTable`, so `dealerUpcard` cannot become a method — and `isBlackjack()`
  mirrors the `Hand` method it delegates to. Both defensible, inconsistent within one class, and
  left that way on purpose so this task decides it once for all five rather than Y1 deciding it
  quietly for one.
- **`Hand.score` is a `readonly` field while `cards` is a getter.** This one is probably already
  right — `score` is computed once in the constructor, `cards` on demand, and from outside both read
  identically, which is the point. Confirm and document rather than change.

**Scope.** `src/deck-source.ts`, `src/hand.ts`, and small surface edits wherever the accessor rule
lands. No behaviour change; the retry behaviour must stay byte-identical against a failing loopback
endpoint.

**Depends on.** Nothing, but scheduled last.

---

## Not in these tasks

**F7 (split, double down, insurance) and F9 (deck exhaustion).** Still deferred, still in
`BACKLOG.md`. Y1 makes F7 cheaper for the same reason X4 did, and that is the only claim being made
about it.

**Anything that adds a feature.** All three tasks are behaviour-preserving. The pinned runs are the
evidence, and a diff in those runs is a bug in the task, not a change of scope.

**A fourth task for the diagram.** `CLASS-DIAGRAM.md` is maintained by whichever task changes the
shapes, listed in *Conditions of done*. It does not get a session of its own.
