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

  `src/` paid nothing for the same change: its cursor is mutable *by design*, so its deal went from four
  `draw` calls to a loop of `draw` calls and stopped there. The fork's advantage here was real at two
  hands and is gone at four.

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
  game.ts   RoundState, step, advance, toResult, toPlayerTurn, states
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
| `game.ts` | `DeckCursor`, `Participant`, `Outcome`, `RoundResult`, `PlayerAction`, `PlayerTurn`, `DeckExhaustedError` |

What is duplicated rather than imported is three private constants — `DEALER_NAME`, `DEALER_STANDS_AT`
and `CARDS_PER_HAND` — because `src/game.ts` keeps them private, and exporting them to suit a proposal
would be the proposal changing the submission. F8 improved that list without shortening it: `PUSH` left
it (a push is an `Outcome` now, so no piece of *user-visible output* is duplicated any more) and
`CARDS_PER_HAND` took its place. All three that remain are rules, and a rule drifting means the two
forks stop playing the same game.

`DeckCursor` is the interesting borrow. It exists in `src/` *because* `draw` advances it in place —
JavaScript gives a callee no way to advance a caller's number, so a position in the deck had to
become an object there. This fork never mutates one, so it takes the name and the shape and leaves
the reason behind. That it still fits is the point: "how far into the deck we are" is a concept both
designs have, and only one of them needed an object to express it. The one place the mismatch costs
anything is `toPlayerTurn`, which copies the cursor rather than sharing it — `src/` declares those
fields writable and states the rule that goes with that, *never shared*.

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
Sharing `DeckCursor` with `src/` softened this a little — two of the fixture's fields arrive as one named
thing — but softened is not solved. F2 pushed the other way: the context now has to survive being handed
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

## One coupling this fork exposes

`renderPlayerTurn` takes a whole `PlayerTurn` when it only ever reads the dealer, the seats and the
active index, so this fork needs `toPlayerTurn` to render its own live table. Widening that signature
would decouple the formatter from any particular round shape, and it was the change I would have made
first if this design were adopted.

F8 undercut it. Pre-F8 the widening was `(dealer, player)` — two arguments, obviously better than an
object that named a round shape. It is now `(dealer, players, active)`, and a three-argument signature
where two of the three have to agree about an index is not obviously better than the object at all. The
coupling became more defensible by accident, which is worth knowing: it is the one place where widening
the table argued *for* `src/`'s shape rather than against it. Still not changed here — `src/` is the
submission, and a proposal that edits the thing it proposes an alternative to is no longer a comparison.
