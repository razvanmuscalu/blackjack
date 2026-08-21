# Backlog — deferred work

Everything considered during planning and **consciously left out** of the MVP. Fast-follows, in the
sense that the MVP ships first and these are the next candidates.

The reason this file exists: the brief asks me to justify design tradeoffs. A tradeoff is only
visible if both sides of it are written down. Most items below are places where **real blackjack and
the written brief disagree** — the brief wins in the MVP (see the governing principle in
[`REQUIREMENTS.md`](REQUIREMENTS.md)), and the divergence is recorded here rather than silently
implemented.

Ordered roughly by value. IDs (R*, A*) refer to [`REQUIREMENTS.md`](REQUIREMENTS.md); modules to
[`DESIGN.md`](DESIGN.md).

---

### F1 — Soft aces

An Ace counts 11, dropping to 1 while the hand would otherwise bust. The real rule, and the single
most likely thing to be challenged on.

**Why deferred.** R5 says an Ace is 11 and never mentions 1 (A1). Implementing the real rule would
produce different results from their reference implementation on any ace-heavy deck. Faithful beats
unverifiably-better.

**What it changes.** `score()` in `src/hand.ts`, and nothing else: count the aces, total with each
worth 11, then subtract 10 per ace while the total exceeds 21 and aces remain. Roughly four lines.
Removes the `A,A` = 22 instant-bust anomaly that A1 creates.

---

### F2 — Player agency (hit / stand)

The brief hardcodes the player's strategy as *"draw until 17 or higher"* (R10). A real player
chooses each time.

**Why deferred.** Not asked for, and it is the one item that would compromise the core design:
`playRound` is currently pure, and taking live input makes it not so.

**What it changes.** A strategy seam — `playRound` taking a decision function rather than an
inlined rule — plus an input channel in `main.ts`. The seam keeps the core pure by making the
*caller* supply the impurity; the current fixed rule becomes one implementation of it, and the
existing tests keep working by passing a scripted strategy. Worth thinking hardest about, because
done carelessly it drags I/O into `game.ts`.

---

### F3 — Dealer stands on 17

Real casinos have the dealer draw to 16 and stand on 17, regardless of the player's score. The
brief instead has the dealer draw until *strictly ahead of the player* (R13), which is a materially
different game — this dealer knows the player's total and plays to beat it.

**Why deferred.** R13 is explicit and unambiguous. This is a rules change, not a fix.

**What it changes.** The dealer loop in `src/game.ts`. Small on its own, but it makes ties reachable
for the first time, so it must land together with F4.

---

### F4 — Push / tie handling

A hand that ends level currently cannot happen (A5) — R13's strict inequality means the dealer loop
only exits ahead or bust.

**Why deferred.** There is no code path to write. Adding tie handling today would be dead code.

**What it changes.** `RoundResult.winner` would stop being a plain name and become something that
can express "nobody", plus a rendering rule for it (R15 does not define one). **Prerequisite: F3** —
this is unreachable until the dealer's stopping condition changes.

---

### F5 — Alternating deal

Real blackjack deals player, dealer, player, dealer. The brief deals two to the player and then two
to the dealer (R6).

**Why deferred.** R6 is explicit, and this is not cosmetic: on a fixed deck it changes *which cards
each side receives*, and therefore the outcome. Cheap to implement and easy to do by reflex, which
is exactly why it is written down — it must never be changed silently.

**What it changes.** The dealing lines in `playRound`. Two lines, and every game fixture in
`game.test.ts`.

---

### F6 — Multiple rounds and betting

Chips, wagers, a bankroll carried across rounds, and a reason to keep playing.

**Why deferred.** The brief describes exactly *"one round of the game"*.

**What it changes.** A layer above `playRound` holding state between rounds, plus deck management
(see F9 — several rounds will exhaust one deck). `playRound` itself stays as it is, which is the
point of it being a pure function.

---

### F7 — Split, double down, insurance

The standard player actions the brief omits entirely.

**Why deferred.** Not mentioned, and the largest item here by some distance.

**What it changes.** The most invasive of these: a player would stop having *a hand* and start
having *hands*, so `Participant`, `RoundResult`, the rendering format and every game test change
together. Depends on F2, since these are choices and there is currently no way to make one.

**X4 made the split cheaper, which is worth recording where the estimate is.** A hand is now a
`Hand` — a class in `hand.ts` that owns its cards and its total — so a player holding *hands* is a
`readonly Hand[]` and nothing else has to change shape. Before X4 that same sentence meant a
`readonly Card[][]` beside a `number[]` of totals, kept in step by whoever built them; the phrase
*"the most invasive of these"* was measuring that, not the rule. What is left is genuinely about the
rules: which hand the round is waiting on (a second index beside `PlayerTurn.active`), one stake per
hand rather than per seat, and a rendering format for a seat that occupies two lines.

**Double-down was declined in X4, and the reason is not that it is hard.** It is the cheaper half of
this item — one extra card, a doubled stake, the seat advances unconditionally — and X4 named it as
available if the session ran short. It did not, and the argument against building it anyway is the
one X3 reached about F11 below: `Hand` closes a problem of its own (a derived field kept in step by
convention), so it needed no functional excuse, and attaching a feature to a change that already
justifies itself is scope rather than justification. The thing double-down *would* have bought is
still true and still waiting: it is the first rule in the game that reads a chip count, which is the
moment `table.ts`'s *"no rule of blackjack reads a chip count, so `game.ts` does not learn about
money"* has to be re-argued rather than restated. That is a session's worth of design on its own.

---

### F8 — More than two players

The brief fixes the participants at *"You and the Dealer"*.

**What it changes.** `RoundResult` becomes a dealer plus a list of players; `render.ts` prints a
line each; the dealer's stopping rule needs redefining, since "higher than the player" has no
meaning against several players — which makes F3 an effective prerequisite.

---

### F9 — Deck exhaustion handling

Currently an error (A8): running out of cards raises rather than recovering.

**Why deferred.** Unreachable in a single round with a 52-card deck. Any occurrence today means the
deck source returned something unexpected, and failing loudly is the correct response to that.

**What it changes.** Fetching a fresh deck, or reshuffling the discards, in whatever component owns
multi-round state. Only becomes real alongside F6.

---

### F10 — Fetch resilience/cle

A timeout and a bounded retry on the deck GET. Today it fails fast (A9).

**Why deferred.** For a program that makes exactly one request and prints one line, a clear failure
is more useful than a slow recovery — and an unbounded default timeout is not something a user
notices in a one-shot CLI.

**What it changes.** `fetchDeck` in `src/deck-source.ts`: an `AbortSignal.timeout()` and a small
retry loop over retryable statuses. Self-contained, roughly a dozen lines.

---

### F11 — Naturals resolved at the deal

A player dealt blackjack is never asked hit-or-stand. Their hand is settled where it lands, which is
what a real table does — a natural is paid before anybody else acts, and there is no decision to make.

**Why deferred.** F8 needed *a* rule for player blackjacks the moment there was more than one player,
and picked the cheap one: a dealer's natural still ends the round for everybody (R8, A4), and a
player's natural is honoured at settlement by `decideOutcome`, where it beats a three-card dealer 21
rather than pushing it (R7). Two lines, no new state — against this, which needs some.

**What it changes.** `PlayerTurn` would have to say which seats are still playing, so `advance` can
skip the ones that are not: `players` becomes something like `{ participant, status: "playing" |
"blackjack" }[]`, and every function that rebuilds a player carries the status along. That state
exists for exactly one rule, which is the argument against it and the reason this is written down
rather than built.

**Built once, in X3, and taken back out.** The prediction above was accurate, which is most of why it
came out again. `PlayerState = "playing" | "natural" | "done"` on a `LivePlayer = Participant &
{ state }`; `advance` finding the next `"playing"` seat with `findIndex` instead of stepping to the
next index; `hit` and `stand` both recording the state of the seat that acted. It worked — a natural
was skipped, a table of all naturals settled with no prompt at all, and busting still advanced the
seat — and it was reverted anyway, for two reasons worth separating:

- **It was not needed to justify the work it was attached to.** X3 paired it with the settled/live
  type split as *"the functional excuse"*. The split turned out not to need one: `payout`'s
  unreachable `case undefined` and `formatParticipant`'s missing-column failure mode are functional
  problems of their own, and `SettledPlayer` closes both. An excuse borrowed for a type that already
  had its own is not an excuse, it is scope.
- **It was where the reading cost was.** `advance` went from `players.at(next) === undefined` to
  `findIndex((player, index) => index >= from && player.state === "playing")`, `stand` stopped being
  the function that copies nothing, and a third state existed that only one call site could tell apart
  from the second. Three real costs, for one rule.

**Two things the spike established, worth keeping.** Both are about *where* the rule can be enforced,
and neither was obvious before writing it:

- `"natural"` can only ever be set at the deal. R7's blackjack is 21 from *exactly* two cards, so a
  hand that has been hit can never become one — which means `hit` needs no blackjack check, and the
  state, if it returns, has exactly one writer.
- The deal needs no *bust* check either, because no two-card hand can bust — but **only because F1
  landed first**. Under A1 read literally, an Ace is always 11, `A,A` is 22, and a player busts on the
  initial deal; against that scoring rule this item would need a `"done"`-at-the-deal case too. F1 is
  an unstated prerequisite, and it is stated now.

**The visible cost of not having it.** A player dealt `CA,S10` is still asked, and can still hit. F1's
soft ace means they do not even bust for it — the Ace drops to 1 and 21 becomes 12. A round where
somebody threw away a natural is a round this program allows.
