# Fork 1 (a) — the round as a state machine

A second implementation of the same game, kept beside the submission rather than instead of it. It
exists to answer one question out loud: *how would this code have to change to become a real
blackjack game?* — player choices, multiple rounds, replay.

It is not the submission. `src/` is.

## Shape

The round is data. `RoundState` is a discriminated union on `phase` — `dealing`, `player-turn`,
`dealer-turn`, `settled` — and `step` is a total function from one state to the next. `advance` runs
the machine to the next point where a human is needed, or to the end.

Each phase carries the shared context — the deck cursor, the players, the dealer — plus whatever extra
datum that phase has, which after F8 is one field in one place: `player-turn` knows whose turn it is
(`active`). The other three carry nothing extra. `settled` used to hold the outcome too, first as
`winner` and then as `results`; the outcome now rides on the participants themselves, as an optional
`Participant.outcome`, so a settled state is the context and a tag.

## What it buys

- **Every intermediate state is a value** you can construct, assert on, or print. A transition can be
  tested without playing a round.
- **Player agency (F2) is one optional parameter** — `step(state, action)` — and no new phase.
  `"player-turn"` already existed as the moment between the deal and the dealer; all F2 changed is
  who decides what happens next in it.
- **`dealing` and `dealer-turn` stay observable.** In `src/game.ts` they are unobservable internals
  of `startRound` and `stand`; here they are states, which is what makes `states()` — the tracer —
  free.
- **More than two players (F8) added no phase** — `player-turn` gained an `active` index and the
  context's `player` became `players`. The union absorbed it the same way it absorbed F2: the new field
  exists only in the state that has an answer for it.
- **Multi-round (F6) is a fold** over rounds of the same machine.

## What it costs

- **The spec-ordered read is gone.** `src/game.ts` can be laid beside `SPEC.md` line for line; here
  the deal, the player's decision and the dealer's rule live in three functions joined by a phase
  tag, and you reconstruct the order in your head.
- **The deal is now the fork's worst line item, and F8 is what did it.** Through F5 this was a narrow
  loss: the four cards were an immutable cursor threaded through four `const`s in `stepDealing`, which
  read perfectly well — `step` cannot close over a `draw()` the way a single `playRound` can, and that
  was the whole of the cost. Two hands is the largest table that shape fits. `2 × (n + 1)` draws need a
  loop, an immutable cursor cannot be advanced by a loop without reassignment, and so `stepDealing` now
  keeps a `let cursor` and pushes into arrays — local mutation, in the one transition this design used to
  hold up as proof it needed none.

  `src/` paid nothing for the same change *at the time*: its cursor was mutable by design, so its deal
  went from four `draw` calls to a loop of `draw` calls and stopped there. The fork's advantage here was
  real at two hands and gone at four.

  That line no longer holds, and the correction is worth more than the original claim. Once the cursor
  became immutable in both designs, `startRound` grew the same `let` and the same destructure-push-
  reassign that `stepDealing` has. So the deal was never a cost of the state machine — it was a cost of
  **immutability**, which `src/` had simply declined to pay by mutating. One of the three items on this
  list turns out to have been measuring the wrong thing.

  The version that would have kept it: `"dealing"` as a self-transition, one card per `step`, with a
  counter for how many have gone out — the shape `"dealer-turn"` already has. No `let`, every draw still
  a value, and the tracer would finally *show* F5's alternation instead of skipping past it. Declined as
  a larger change to what this fork is than F8 asked for, but that is the answer if the deal is ever the
  thing under discussion.
- **The termination argument leaves the code that terminates.** The dealer's `while` loop becomes a
  self-transition, so there is no loop to read — only a driver that trusts `step` to make progress.
- **F2 added a fixed point.** A `"player-turn"` stepped without an action returns itself, so "made no
  progress" and "needs a decision from a human" are the same observation. Exactly one function is
  allowed to know the difference — `advance` — and it says so in its return type.
- **Exposure is the other side of encapsulation.** Everything the "buys" list gains by making all
  four moments values, it loses in what a caller can now get wrong: `step(dealingState, "hit")`
  compiles and silently drops the action, and a settled round still carries a deck cursor nobody will
  ever draw from. `src/` cannot be misused that way, because the moments it does not expose do not
  exist.

  F8 made this the deciding argument twice over, and the second time it lost. The settled state first
  held `results: PlayerResult[]` rather than an `outcomes: Outcome[]` keyed positionally to `players`,
  because hand-constructing states is the point of this design: a fixture with two players and one
  outcome type-checks, and with `noUncheckedIndexedAccess` off the missing one reaches `render.ts` as an
  `Outcome` that is `undefined` and prints as the word.

  Then `PlayerResult` was merged into `Participant` as an optional `outcome`, on the argument that one
  type beats two. That removed the parallel array *and* the settled-only field — a settled state is now
  just the context — and it moved the same hazard somewhere quieter: a hand-built settled state whose
  seats have no outcomes type-checks, and `render.ts` prints each of them a column short instead of
  printing a wrong value. The phase no longer witnesses that the outcomes exist; two transitions putting
  them there is a convention checked by nobody. That is the honest ledger — the merge bought a type and
  spent a guarantee, and this design is where the guarantee was worth most.

## The interview sentence

> F2 pushed `src/game.ts` into a two-member union — `PlayerTurn | SettledRound` — so it reached part
> of this shape from the other direction, under pressure, and the convergence is the honest headline.
> Once the player has agency, the state machine stops being a different architecture and becomes a
> question of **how much of the round you expose as data**. `src/` exposes the minimum its caller
> needs: two of the round's four moments are values, and the deal and the dealer's loop stay inside
> `startRound` and `stand` where nobody can hold them or get them wrong. This fork exposes all four,
> which is what buys the tracer — and you want that the moment something has to observe the moments
> in between: replay, a `--verbose` round, multiple rounds. Everything else between the two files —
> flat context or nested, a `switch` on phase or four returns, mutating the cursor or threading it —
> is taste. I would still not have *started* here. I would have arrived here, which is roughly what
> happened.

F8 is the first item that answered back. Widening the table cost the fork a `let` in `stepDealing` and
cost `src/` a loop, so on the one item that touched both files hardest, **exposing more of the round as
data made the code worse rather than better** — and `decideOutcome` came out byte-identical in both, which
says the difference was never in the rules. The fork is still the right shape the moment something has to
watch the moments in between. It is not the right shape because it is more principled.

## The files

```
scratchpad/
  game.ts   RoundState, step, advance, toResult, states
  main.ts   the terminal loop — the only module here that touches `process`
```

Two files, because the fork disagrees with the submission about the shape of a round and about
nothing else. Everything that is not the round is imported from `src/` unchanged:

| From `src/` | What the fork uses |
| --- | --- |
| `cli.ts` | `parseArgs`, `parsePlayerAction` |
| `deck-source.ts` | `fetchDeck` |
| `render.ts` | `renderResult`, `renderPlayerTurn` |
| `card.ts`, `hand.ts` | `Card`, `score`, `isBust`, `isBlackjack` |
| `game.ts` | `Participant`, `Outcome`, `RoundResult`, `PlayerAction`, `DeckExhaustedError`, `DeckCursor` |

What is duplicated rather than imported is three private constants — `DEALER_NAME`, `DEALER_STANDS_AT`
and `CARDS_PER_HAND` — because `src/game.ts` keeps them private, and exporting them to suit a proposal
would be the proposal changing the submission. F8 improved that list without shortening it: `PUSH` left
it (a push is an `Outcome` now, so no piece of *user-visible output* is duplicated any more) and
`CARDS_PER_HAND` took its place. All three that remain are rules, and a rule drifting means the two
forks stop playing the same game.

The cursor is the interesting borrow, and it stayed one — but it left and came back first, and the
round trip is the most useful thing on this branch.

It was borrowed with its reason discarded. It exists in `src/` because drawing advanced it in place —
JavaScript gives a callee no way to advance a caller's number, so a position in the deck had to become
an object there. This fork never mutated one, so it took the shape and left the reason behind, and that
it still fitted was the point.

**Making it a class broke the sharing.** A record is a shape; a class is a shape **plus a policy**. The
two designs disagreed about the policy — `src/`'s `draw` advanced the receiver and returned a card, this
fork's returned a card *and a new cursor* — and there is no version serving both, since a class offering
`draw()` and `next()` together has no invariant, which is the whole of what a class is for. So it split
in two. Encapsulation bought locality by spending reuse.

**Then the split argued back.** `src/`'s mutable class needed a `copy()` method whose only job was to
let callers hand-maintain the "never shared" rule. That is not encapsulation — `copy()` and `draw()` had
to appear together at every site, and a rule that can be forgotten is a convention wearing a method
signature. Fusing the copy into the draw retires it, and that fusion *is* immutability. The allocation
is the same either way; only one of the two can be forgotten. `src/` adopted the immutable `draw` this
fork already had, the policies stopped differing, and the class merged back.

The lesson is not "classes force splits". It is that **a class makes a policy explicit enough to be
argued about**, and this policy lost the argument. What came back is better than what left: a class that
enforces its invariant, where the record documented one in a comment.

Three things worth reading off the trip rather than arguing in the abstract:

- **The direction was not a coin flip.** Immutability is a *hard* requirement here and a *soft
  preference* there. `states()` collects every intermediate state, and one shared mutable cursor would
  make every state in the trace report the final position. `src/` only ever got a tidier deal loop out
  of mutating. When they merged, the hard requirement won.
- **The copy discipline scales with exposure.** This fork could have been mutable-with-copies too — at
  a copy per transition, against two sites in `src/`. How expensive shared mutable state is depends on
  how much of the round you expose as data, which is this fork's entire thesis arriving in one field.
- **`DeckExhaustedError` never split**, and is still imported. Running out of cards is the same failure
  under either design. An error carries no policy to disagree about.

The visible cost landed, briefly, on `toPlayerTurn`, and then not at all. That adapter used to copy the
cursor because `src/` declared its fields writable; during the split it would have had to *construct* a
`MutableDeckCursor`, an object of a foreign class, for a field `renderPlayerTurn` never reads. Instead
the formatter was narrowed to the three fields it uses and the adapter was deleted — see the section on
that coupling below. **The split's only real cost was paid by removing a function rather than adding
one.**


There is deliberately **no scripted driver** (`playRound(deck, playerName, actions)`). It existed
while this was one standalone file, and it was an artefact of that: tests drive `step` directly,
which is the entire point of the design, and `main.ts` drives it interactively. A wrapper over both
would have been a third way to play one round.

## Running it

```sh
node scratchpad/main.ts                                   # R2, A3: the default deck, one default player
node scratchpad/main.ts <deck-url> Alice Bob Carol        # F8: every argument after the URL is a seat
printf 'hit\nstand\n' | node scratchpad/main.ts           # piped decisions play exactly as typed ones do
```

Prompts and the live table go to **stderr**; stdout carries exactly the result — a dealer line and one
`name | score | cards | outcome` line per seat — so `node scratchpad/main.ts 2>/dev/null` prints that and
nothing else. R15's `Winner:` line is gone as of F8, in both this fork and `src/`: with several players
there is no single winner to name.

`scratchpad/**/*.ts` is included in `tsconfig.json`, for the reason that file already gives for
`e2e/`: Node erases types without checking them, so runnable TypeScript left out of the build is
code nothing ever type-checks. The consequence is intended — this fork cannot silently rot as `src/`
evolves, at the cost of `npm run typecheck` failing when it drifts.

## What the tests look like — the real difference

Against `src/`, proving *"a player who busts hands over to the next seat"* (R11 + R12 + A7 + F8) means
building a deck whose cards force that ending, driving the round through `startRound` and
`applyPlayerAction`, and asserting on what comes back. The test depends on dealing, on blackjack
detection and on the dealer never being reached, none of which it is about.

Here it is one call, with a deck of exactly the one card the rule turns on:

```ts
test("F8/R11: busting ends the seat, not the round", () => {
  const state: PlayerTurnState = {
    phase: "player-turn",
    active: 0,
    players: [
      { name: "Alice", hand: [HK, HQ], score: 20 },
      { name: "Bob", hand: [S9, S8], score: 17 },
    ],
    dealer: { name: "Dealer", hand: [S2, S3], score: 5 },
    cursor: { deck: [H5], drawn: 6 },
  };

  const next = step(state, "hit");

  assert.equal(next.phase, "player-turn");
  assert.equal(next.phase === "player-turn" && next.active, 1);  // F8: Bob is asked next
  assert.deepEqual(next.dealer.hand, [S2, S3]);                  // R12 + A7: the dealer has not played
});
```

That is a genuinely better test — it fails for exactly one reason, and the dealer assertion checks
the rule rather than checking that a loop it does not care about declined to run. The waiting fixed
point tests the same way: `step(state).phase === "player-turn"` with the hands unchanged, one call,
no deck needed at all.

The catch, and it is still the reason this shape was not chosen for the submission: the whole `dealer`
is in that fixture because the *type* demands it, not because the rule cares — only the cursor's deck
and Alice's hand are load-bearing. Every transition test carries the whole context whether it needs it
or not, and a state machine's fixtures drift toward "construct the universe" as the context grows.
Having a cursor type at all softens this a little — two of the fixture's fields arrive as one named
thing — but softened is not solved, and the class version costs a `new` where a literal used to do. F2 pushed the other way: the context now has to survive being handed
to a human and handed back.

F8 pushed hardest of all, and this example is the evidence. Bob is in that fixture *only* so that seat 1
exists for the assertion to land on; his hand and score are noise the rule never reads. Seat a table of
five and the fixture grows five participants to prove something about one of them. `src/`'s equivalent
test grows too — it needs the deck to deal five hands — but it grows in cards, not in hand-written state
that can be internally inconsistent.

Moving the context from loose `Card[]`s to two `Participant`s pushed the other way again, and the cost
is worth naming because it lands on exactly this argument. `score` is **derived**, so those two `score:`
fields are the fixture asserting something it should be computing. Write `score: 19` next to `[HK, HQ]`
and nothing fails — not the compiler, which sees a well-typed `Participant`, and not the test, which
goes on to exercise a state the machine could never have produced. The `Card[]` version could not lie
that way: there was no total to get wrong.

The mitigation, if tests come back, is to export `participant()` so a fixture reads
`player: participant("Player", [HK, HQ])` and derives what should be derived. Deliberately not done
yet — nothing on this branch consumes it, and an export with no caller is a guess about a test that
does not exist. Worth knowing the answer is one line away.

## One coupling this fork exposed, and how it got closed

`renderPlayerTurn` used to take a whole `PlayerTurn` while reading three of its five fields — the
dealer, the seats and the active index — so this fork needed a `toPlayerTurn` adapter to print its own
live table. Widening that signature was the change this section said it would make first.

F8 undercut it, and the section then sat unresolved for three items. Pre-F8 the widening was
`(dealer, player)` — two arguments, obviously better than an object that named a round shape. It became
`(dealer, players, active)`, and a three-argument signature where two of the three have to agree about
an index is not obviously better than the object at all. So the coupling became more defensible by
accident, and stayed.

**The cursor becoming a class is what dislodged it**, which is the part worth telling. Under a record
the adapter's cost was one `{ ...cursor }` — a shallow copy, cheap enough to note and move on. Once
`src/` made its cursor a class with a policy this fork rejects, the same line became *construct an
object of a foreign class to satisfy a field the formatter never reads*, and that is not a thing you
shrug at. Encapsulation did not create the coupling. It repriced it.

The fix, once it was worth making, also answered F8's objection rather than accepting it.
`renderPlayerTurn` now takes a named object of exactly the three fields it reads. That is not three
arguments — the index stays beside the list it indexes — and it still refuses to ask for a round. The
objection had been to the *shape* of the fix, not to the fix.

Two things fell out. `toPlayerTurn` is gone rather than rewritten, so the fork borrows one less type
(`PlayerTurn`) and touches none of `src/`'s classes. And `main.ts` lost a difference: what was
DIFFERENCE 2 does not exist, because a `"player-turn"` state *is* what the formatter asks for. A state
machine's state satisfying a consumer's contract with no adapter is this design working rather than
being worked around — the one place in the ledger where the fork got straightforwardly better.

The rule that kept this closed for so long — *`src/` is the submission, and a proposal that edits the
thing it proposes an alternative to is no longer a comparison* — is still right, and this does not
break it. The narrowing stands on its own in `src/`: a formatter that demands a whole round to read
three fields is over-coupled whether or not a fork exists. The fork revealed it; it is not the reason
it changed.
