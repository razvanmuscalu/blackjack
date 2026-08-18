# Fork 1 (a) — the round as a state machine

A second implementation of the same game, kept beside the submission rather than instead of it. It
exists to answer one question out loud: *how would this code have to change to become a real
blackjack game?* — player choices, multiple rounds, replay.

It is not the submission. `src/` is.

## Shape

The round is data. `RoundState` is a discriminated union on `phase` — `dealing`, `player-turn`,
`dealer-turn`, `settled` — and `step` is a total function from one state to the next. `advance` runs
the machine to the next point where a human is needed, or to the end.

## What it buys

- **Every intermediate state is a value** you can construct, assert on, or print. A transition can be
  tested without playing a round.
- **Player agency (F2) is one optional parameter** — `step(state, action)` — and no new phase.
  `"player-turn"` already existed as the moment between the deal and the dealer; all F2 changed is
  who decides what happens next in it.
- **`dealing` and `dealer-turn` stay observable.** In `src/game.ts` they are unobservable internals
  of `startRound` and `stand`; here they are states, which is what makes `states()` — the tracer —
  free.
- **Multi-round (F6) is a fold** over rounds of the same machine.

## What it costs

- **The spec-ordered read is gone.** `src/game.ts` can be laid beside `SPEC.md` line for line; here
  the deal, the player's decision and the dealer's rule live in three functions joined by a phase
  tag, and you reconstruct the order in your head.
- **The deal gets worse to read.** What is two array literals and two pushes in `src/` — the shape F5's
  alternating deal forces on it — is an immutable cursor threaded through four `const`s in
  `stepDealing`, because `step` cannot close over a `draw()` the way a single `playRound` function can.
  The gap narrowed slightly with F5: `src/` no longer gets to write the deal as one expression either.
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
| `game.ts` | `DeckCursor`, `Participant`, `RoundResult`, `PlayerAction`, `PlayerTurn`, `DeckExhaustedError` |

The single duplicated line is `DEALER_NAME`, which `src/game.ts` keeps private — exporting it to
suit a proposal would be the proposal changing the submission.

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
node scratchpad/main.ts                          # R2, A3: the default deck and player name
node scratchpad/main.ts <deck-url> <player-name>
printf 'hit\nstand\n' | node scratchpad/main.ts  # piped decisions play exactly as typed ones do
```

Prompts and the live table go to **stderr**; stdout carries exactly R15's four lines, so
`node scratchpad/main.ts 2>/dev/null` prints the result and nothing else.

`scratchpad/**/*.ts` is included in `tsconfig.json`, for the reason that file already gives for
`e2e/`: Node erases types without checking them, so runnable TypeScript left out of the build is
code nothing ever type-checks. The consequence is intended — this fork cannot silently rot as `src/`
evolves, at the cost of `npm run typecheck` failing when it drifts.

## What the tests look like — the real difference

Against `src/`, proving *"a player who hits into a bust loses on the spot"* (R11 + R12 + A7) means
building a deck whose cards force that ending, driving the round through `startRound` and
`applyPlayerAction`, and asserting on the result. The test depends on dealing, on blackjack detection
and on the dealer never being reached, none of which it is about.

Here it is one call, with a deck of exactly the one card the rule turns on:

```ts
test("F2/R11: hitting into a bust settles for the dealer", () => {
  const state = {
    phase: "player-turn",
    player: { name: "Player", hand: [HK, HQ], score: 20 },
    dealer: { name: "Dealer", hand: [S2, S3], score: 5 },
    cursor: { deck: [H5], drawn: 4 },
  } as const;

  const next = step(state, "hit");

  assert.equal(next.phase, "settled");
  assert.equal(next.phase === "settled" && next.winner, "Dealer");
  assert.deepEqual(next.dealer.hand, [S2, S3]);   // R12 + A7: the dealer never played
});
```

That is a genuinely better test — it fails for exactly one reason, and the dealer assertion checks
the rule rather than checking that a loop it does not care about declined to run. The waiting fixed
point tests the same way: `step(state).phase === "player-turn"` with the hands unchanged, one call,
no deck needed at all.

The catch, and it is still the reason this shape was not chosen for the submission: the whole `dealer`
is in that fixture because the *type* demands it, not because the rule cares — only the cursor's deck
and the player's hand are load-bearing. Every transition test carries the whole context whether it
needs it or not, and a state machine's fixtures drift toward "construct the universe" as the context
grows. Sharing `DeckCursor` with `src/` softened this a little — two of the fixture's fields arrive as
one named thing — but softened is not solved. F2 pushed the other way: the context now has to survive
being handed to a human and handed back.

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

`renderPlayerTurn` takes a whole `PlayerTurn` when it only ever reads two `Participant`s, so this
fork needs `toPlayerTurn` to render its own live table. Widening that signature to
`(dealer, player)` would decouple the formatter from any particular round shape, and is the change I
would make first if this design were adopted. It is deliberately not made here: `src/` is the
submission, and a proposal that edits the thing it is proposing an alternative to is no longer a
comparison.
