# Requirements and assumptions

Derived from [`SPEC.md`](SPEC.md). **Requirements (R)** come from the brief and are quoted.
**Assumptions (A)** are gaps the brief leaves open, each with the decision taken and why.

Every branch of the implementation should trace back to an R or an A. Commit messages and test
names cite these IDs.

## Governing principle

**Build the spec, literally.** Where real blackjack and the written brief disagree, the brief wins.
Departures I was tempted to make are recorded in [`BACKLOG.md`](BACKLOG.md) rather than implemented,
so the submission stays verifiable against whatever reference implementation they grade with.

---

## Requirements

| ID | Requirement | From the spec |
|---|---|---|
| **R1** | Accept a deck URL as a command-line argument and GET it. | *"Your application should accept an URL on the command line. You should do a GET against this URL."* |
| **R2** | With no URL given, default to `https://sandbox.getunleash.io/blackjack/shuffle`. | *"If no URL is given on the command line, you should default to GET…"* |
| **R3** | The response is a JSON list of card objects `{"suit":…,"value":…}`. | *"The response will contain a json list of Card objects: `{"suit":"HEARTS","value":"5"}`"* |
| **R4** | Suit is one of `HEARTS`, `CLUBS`, `SPADES`, `DIAMONDS`; value one of `2`–`10`, `J`, `Q`, `K`, `A`. | *"where suit is one of … and value is one of the set 2,3,4,5,6,7,8,9,10,J,Q,K,A"* |
| **R5** | J, Q, K score 10; A scores 11; number cards score their number. | *"Face cards (J, Q, K) has value 10, Aces (A) have value 11, number cards have the value their number states"* |
| **R6** | The player draws two cards, **then** the dealer draws two. Not alternating. | *"You'll draw two cards first. Dealer then draws two cards."* |
| **R7** | Blackjack is 21 from exactly the initial two cards, and only then. | *"Blackjack only happens after initial draw. You only get blackjack if you get 21 with 2 cards in hand."* |
| **R8** | If both have blackjack, the **Dealer** wins. | *"If both players have Blackjack, Dealer wins"* |
| **R9** | If neither has blackjack, play continues. | *"If neither player has Blackjack (21) after the initial draw, go to rest of game"* |
| **R10** | The player draws until reaching 17 or higher. | *"You'll draw cards until you have 17 or higher"* |
| **R11** | A player score above 21 is a bust, and the player loses regardless of the dealer. | *"If player is bust, player loses, no matter what happens to dealer"* |
| **R12** | The dealer plays only if the player has not busted. | *"Once you're done drawing, if you haven't busted, it's the Dealer's turn."* |
| **R13** | The dealer draws until strictly higher than the player, or busts (above 21). | *"Dealer will draw until he has a higher score than you or goes bust (ends up with a score over 21)"* |
| **R14** | Render suits as `H`, `S`, `C`, `D`, and the value as the string received. A 7 of spades is `S7`. | *"Represent the suites with H \| S \| C \| D and the value with the same string you received from the shuffle endpoint."* |
| **R15** | Output: `Winner: <name>`, a newline, the dealer's `name \| score \| hand`, then the player's. | *"Print who won the game prefixed with Winner:"* … *"Dealer's name, score and hand separated with '\|'"* |

### The example output, which R14 and R15 must reproduce exactly

```
Winner: Ivar

Dealer | 27 | S7,S10,CJ
Ivar | 19 | D2,H2,C6,H9
```

Checks out arithmetically: `S7,S10,CJ` = 7 + 10 + 10 = 27 (bust), and `D2,H2,C6,H9` = 2 + 2 + 6 + 9
= 19. The dealer busting is what makes Ivar the winner.

---

## Non-functional requirements

R1–R15 above are **functional**: each describes behaviour the program must exhibit, each is
verifiable against a specific input, and each is claimed by the task that implements it. The brief
also asks for things that are not like that. They are recorded here without IDs, deliberately —
an ID invites a task to "cover" it, and neither of these is one task's job.

**Testing.** *"We'd like to see tests for your logic."*

Every task ships tests for what it builds, at whichever tier fits (see the three tiers in
[`DESIGN.md`](DESIGN.md)). This is a condition of done, not a deliverable to be discharged at the
end — a task with untested behaviour is unfinished, regardless of what else it satisfies. It is
therefore never listed under a task's **Covers** line.

Where each ID below is proven was recorded in `AUDIT.md`, one row per requirement and assumption.
That file and the tests it indexes are on `main`; this branch has neither (see **This branch** in
`CLAUDE.md`), so the paragraph above describes the submission rather than the code here.

---

## Assumptions

### A1 — An Ace is always worth 11

**Gap.** R5 gives the Ace a value of 11 and never mentions 1. Real blackjack demotes an Ace to 1
when the hand would otherwise bust.

**Decision.** Implement R5 literally. An Ace is 11, always.

**Why.** The brief states one value and only one. Deviating would produce different results from
their reference implementation on any ace-heavy deck, and being *unverifiably more correct* is
worse here than being verifiably faithful.

**The consequence, stated rather than discovered.** A hand of `A,A` scores **22 and is bust from
the initial deal** — impossible in real blackjack, where it would be 12. This falls straight out of
the literal rule; see A13 for how the draw loops must handle it.

The real rule is [F1](BACKLOG.md) in the backlog. It lives entirely inside `score()` in
`src/hand.ts`, so reversing this decision is a contained change to one function.

### A2 — Cards are drawn from the front of the list, in order

**Gap.** The spec calls the deck *"a json list of Card objects"* but never says which end is the top.

**Decision.** Index 0 is the top of the deck; draws proceed forwards.

**Why.** The response is already shuffled, so the list order *is* the deal order. Reading it in any
other direction would be inventing a rule.

### A3 — The player's name comes from the command line, defaulting to `Razvan`

**Gap.** R15 says *"your name"* and the example uses `Ivar`, which is theirs, not mine.

**Decision.** An optional second command-line argument sets the name; it defaults to `Razvan`.

**Why.** Keeps the name out of the game logic, and lets the rendering test reproduce the spec's
literal `Ivar` example rather than a near-miss of it.

### A4 — If exactly one side has blackjack, that side wins

**Gap.** R8 covers both-have-blackjack and R9 covers neither. The one-sided case is never stated.

**Decision.** The side holding blackjack wins immediately; no further cards are drawn.

**Why.** It is the only reading consistent with R8 needing to exist at all — if a single blackjack
did not win, the both-blackjack tie-break would be pointless. It is also how the game works.

### A5 — A tie is unreachable, by construction

**Gap.** No push/draw outcome is described. Is one missing?

**Decision.** No tie handling. The result is always exactly one winner.

**Why.** Not an omission — a property of R13. The dealer draws until *strictly* higher than the
player, so the loop can only exit with the dealer ahead (dealer wins) or the dealer bust (player
wins). Equal scores are not a terminal state the rules can produce. Should R13 ever change to the
real "dealer stands on 17" rule, ties become reachable immediately — which is why
[F3 and F4](BACKLOG.md) are paired in the backlog.

### A6 — Busted scores are printed raw, not capped

**Gap.** R15 says to print the score but not what a busted score shows.

**Decision.** Print the actual total, however far over 21.

**Why.** Their own example does exactly this: `Dealer | 27`.

### A7 — A busted player still gets a full output, and the dealer's hand stays at two cards

**Gap.** R12 stops the dealer playing when the player busts, but R15 still requires a dealer line.

**Decision.** Print both lines as normal. The dealer's line shows the two cards from the initial
deal and their score.

**Why.** R15 describes the output unconditionally. Suppressing a line would be inventing a second
output format.

### A8 — Running out of cards is an error

**Gap.** The deck is finite. Nothing says what happens if it is exhausted mid-round.

**Decision.** Fail loudly with a clear message and a non-zero exit code. No reshuffling, no
wrapping around.

**Why.** With a 52-card deck it is unreachable in one round, so any occurrence means the deck
source returned something unexpected — exactly the case where silence is harmful. Graceful handling
is [F9](BACKLOG.md).

### A9 — Deck-source failures exit non-zero with a message on stderr

**Gap.** Nothing covers an unreachable URL, a non-200 response, malformed JSON, or a card with an
unrecognised suit or value.

**Decision.** Write a human-readable explanation to stderr and exit non-zero. Do not fall back to
the default URL, and do not play a partial game.

**Why.** Standard command-line behaviour: stdout carries the game result and nothing else, so it
stays pipeable. Silently substituting a different deck would make a wrong result look like a right
one. Timeouts and retries are [F10](BACKLOG.md).

### A10 — Exact output punctuation

**Gap.** R15 says fields are *"separated with '|'"*; the example shows surrounding spaces.

**Decision.** The separator is `" | "` — space, pipe, space. Cards within a hand join with `,` and
no space. One trailing newline at the end of the output.

**Why.** Taken from the example, which is the more precise of the two statements.

### A11 — Suit-to-letter mapping

**Gap.** R14 gives the letters `H | S | C | D` but never maps them to the four suit names.

**Decision.** `HEARTS`→`H`, `SPADES`→`S`, `CLUBS`→`C`, `DIAMONDS`→`D`.

**Why.** First letters, unambiguous across the four, and consistent with `S7` being the seven of
spades.

### A12 — The dealer is named `Dealer`

**Gap.** R15 refers to *"Dealer's name"* without saying what it is.

**Decision.** The literal string `Dealer`, in both the participant line and as a winner name
(`Winner: Dealer`).

**Why.** It is what the example prints. Not configurable — nothing suggests it should be.

### A13 — A hand may already be bust after the initial deal

**Gap.** R10 and R13 describe drawing loops that implicitly assume a playable starting hand.

**Decision.** Both draw loops test their condition *before* drawing, so a hand that is already bust
draws no further cards.

**Why.** Under A1 this is reachable: `A,A` = 22. The player at 22 satisfies R10's "17 or higher" and
so stands, then loses under R11. A dealer at 22 is already bust under R13 and loses without drawing.
Written as a do-while, both cases would draw a card they should not — a genuine bug, and the reason
this is written down rather than left to the implementation.
