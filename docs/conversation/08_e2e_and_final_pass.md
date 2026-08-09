# 08 — End-to-end tests, documentation, and the final pass (T6)

**Date:** 2026-08-09
**Session:** [T6](../TASKS.md) — the E2E tier, the README, the coverage audit, and the review pass.

Output of this session: `e2e/blackjack.test.ts`, [`docs/AUDIT.md`](../AUDIT.md), a `test:e2e` script
in `package.json`, an extended `include` in `tsconfig.json`, a rewritten
[`README.md`](../../README.md), an expanded E2E section in [`DESIGN.md`](../DESIGN.md), a note on T6
in [`TASKS.md`](../TASKS.md), a whitespace tidy in `src/hand.ts`, this transcript and its index line.

Covers the live-endpoint verification of **R4**, the deliverables listed in
[`REQUIREMENTS.md`](../REQUIREMENTS.md), and the coverage audit for everything else.

No new game logic. This is the session that checks what the previous five built against reality, and
then closes the documentation.

---

## 1. Picking up the task

> **User:** let's implement task T6. tasks T1-T5 are implemented.

The starting state: 129 tests passing offline, `npm run typecheck` clean, and `node src/main.ts`
playing a real round. Three gaps, which is what T6 exists to close.

1. **Nothing ran the program as a program.** `src/main.ts` has no test file and nothing imports it —
   deliberately, per its own header comment, which hands its coverage to "the end-to-end tier, which
   runs the built program for real". That tier did not exist, so `main.ts` was the one untested
   module in the repo.
2. **Every fixture in the suite was one I wrote.** `card.test.ts` proves `parseDeck` matches *my
   reading* of R4. Nothing proved R4 matches what the sandbox endpoint actually sends. `DESIGN.md`
   calls that "the highest-value assertion in the repo" and it was missing.
3. **The deliverables were incomplete.** `README.md` still said `npm run test:e2e` "arrives with the
   task that introduces it", and there was no single place a reviewer could check that every R and A
   is proven by something.

## 2. Three questions before the plan

### Where the coverage audit lives

The options offered were an appendix table in `REQUIREMENTS.md` or a section in `DESIGN.md`'s
testing strategy — both chosen to respect `CLAUDE.md`'s standing instruction not to start a fourth
overlapping document.

> **User:** in a new AUDIT.md file.

Taken, and it is the better call. The instruction it bends is about *decisions* — assumptions,
tradeoffs, deferrals — and an audit is not one of those. It answers a different question: not "what
was decided and why" but "where is this proven". It is also the artefact a reviewer is most likely
to open on its own, which an appendix buried at the end of a longer document is not.

### How the E2E tier is split across files

I recommended two files — one for the endpoint's contract, one for the CLI — on the grounds that
they are two distinct claims.

> **User:** one file should be fine as E2Es are supposed to cross over more of the overall
> functionality, so they don't match 1:1 with the main code files. the test descriptions/assertions/
> cases/etc. should be clear and well written though.

Overruled, and the reasoning is sharper than mine. Every other test file in this repo sits beside the
module it covers, because it covers one module. An end-to-end test covers the seams *between*
modules and has nothing to sit beside — splitting it would mean inventing a taxonomy for the one
tier that exists precisely to ignore module boundaries. Two `describe` blocks carry the structure
instead, and the condition attached to the answer — that the names and assertions have to be clear —
is where the clarity had to go.

### How strict the live assertions should be

Whether to assert exactly 52 distinct cards, or only that the response parses and is non-empty. The
endpoint was checked first: three calls, 52 cards each, 52 distinct each.

> **User:** Assert 52 distinct cards

Taken. `parseDeck` accepts *any* list of well-formed cards, so "is this a deck" is a claim about the
list rather than about its members, and this is the only place in the repo that makes it.

## 3. The tier

`e2e/blackjack.test.ts`, seven tests in two blocks, run by a new `test:e2e` script. Three decisions
inside it are worth stating.

**The program is spawned, not imported.** `main.ts` does its work at module scope and communicates
through `process.exitCode`, stdout and stderr, so importing it would prove nothing about the three
things worth proving. `spawn` rather than `execFile`, because a non-zero exit is *data* in one of
these tests and `execFile` reports it by rejecting with an error whose `code` is typed as both a
string and a number; `close` gives `number | null` and needs no unpicking.

**One live fetch for the endpoint block, shared by its three assertions.** A fresh shuffle per test
would cost three more requests against someone else's sandbox to learn nothing extra — the questions
are about any deck it serves, not a particular one. `node:test` runs tests within a file
sequentially, which is what makes the shared `before` hook safe; the integration tier already leans
on the same property for its shared server.

**Every constant is restated locally rather than imported** — the sandbox URL, the default player
name, and the rank values. `cli.test.ts` had already set this convention and given the reason:
comparing against the exported constant asserts that a value equals itself. It binds harder here.
This tier exists to check the program against the brief, so importing the program's own answer would
make the test agree by construction.

The output format is asserted as one anchored regular expression, assembled from a card pattern and
a hand pattern, so R14 and A10 live in the pattern rather than in prose. `$` in JavaScript matches
only at the very end of the input — unlike Perl or Python it does not also match before a final
newline — which is what makes `\n$` an assertion that there is exactly one.

## 4. Two assertions the task outline did not anticipate

Both came out of writing the audit rather than out of `TASKS.md`.

**The deck is 52 cards with none repeated.** The strictness question above, and the only check that
would catch a joker, a duplicate, or a truncated response — all of which pass a schema that
validates cards one at a time.

**The printed score equals the total of the printed hand.** This is the claim `DESIGN.md` explicitly
*defers* to this tier. `render.test.ts` proves the formatter against a hand-built `RoundResult`;
`hand.test.ts` proves the arithmetic against hand-built hands; neither proves the number printed on
a line is the total of the cards printed beside it, on a round nobody arranged. Scoring the printed
hand needed a second, independent statement of R5 in the test file — using `cardValue` would have
compared the program's arithmetic with itself, which is the one check that cannot fail.

## 5. The audit

[`AUDIT.md`](../AUDIT.md): one row per requirement and assumption, naming the tests that prove it,
plus the non-functional asks and what is deliberately not covered. Building it *was* the audit — the
useful form of the question is "which row is empty?", and a row that could not be filled was a gap to
close rather than a note to leave behind.

Every row filled. Three entries are honest about not being ordinary test coverage:

- **R13's second exit is unreachable by invariant.** The dealer draws until strictly ahead *or*
  bust, and the code tests only the first. The second is not untested — it is not a separate branch:
  the dealer only plays when the player has not busted, so the player is at most 21 and any dealer
  total above 21 is already strictly higher. No deck can produce one without the other.
- **A5's no-tie is structural as well as tested.** `RoundResult.winner` is a name, with no way to
  express "nobody", so a tie cannot be represented, let alone returned.
- **Granting the seven reviewers access is manual and outside the repo.** Nothing in here can verify
  it. It is listed anyway, because a deliverable nobody wrote down is a deliverable that gets
  forgotten.

## 6. The review pass, and the README

`README.md` gained a **Running it** section with the real arguments and a real example, all three
commands with the network split explained, and a link to the audit. Two accuracy fixes: the line
promising `test:e2e` "with the task that introduces it" is gone, and `nvm install --lts` became
`nvm install 24` — `--lts` moves, and the prerequisite is a specific version.

The whole tree was read as a reviewer would read it. One thing found and fixed: trailing whitespace
on two lines of `src/hand.ts`. The first-person note it sits inside was left exactly as it is — it
was added deliberately in [session 04](04_hand_scoring.md), and it belongs where a reviewer will be
standing when the question occurs to them. `git ls-files` was walked end to end with nothing
unaccounted for, and `AI_CONVERSATION.md` checked against the contents of this directory.

## 7. Proving the tier fails when it should

Same discipline as the previous four sessions: a green suite proves nothing until it has been made
to go red on purpose.

| Mutation | Result |
|---|---|
| `render.ts`'s field separator `" \| "` → `"\|"` | 3 of the 4 CLI tests fail; the endpoint block still passes |
| The E2E URL pointed at `/blackjack/nope` | the whole endpoint block fails, and the CLI test that passes the URL through fails with `HTTP 400` on stderr |

And the rest of the verification:

- `npm run typecheck` clean, now covering `e2e/` — `tsconfig.json`'s `include` had to be extended,
  or the new tier would have been the one piece of TypeScript in the repo that nothing checks.
- `npm test` still 129 tests, still passing, and re-run inside a network namespace with only
  loopback up to prove the new tier did not leak into the offline suite.
- `npm run test:e2e` run five times unmodified across the session, on top of the two deliberately
  broken runs above. The deck is reshuffled per call, so one green run does not prove the assertions
  are outcome-independent.
- By hand: a default run, a run with a URL and a name, and `node src/main.ts bad-url > out.txt`,
  which exits 1, explains itself on stderr, and leaves `out.txt` empty at zero bytes.
- **The README acceptance test.** The tracked files were copied to a clean directory with no
  `node_modules`, and the README followed top to bottom with nothing else: `npm install`,
  `npm test`, `npm run typecheck`, `npm run test:e2e`, and the documented run command. All green.

## 8. Pressing on the two new assertions

The session had been summarised as adding two assertions the task outline did not ask for. That
summary did not survive being questioned, which is the useful part of this section.

> **User:** i don't fully understand what you mean with those two assertions the task outline didn't
> ask for

**The 52-distinct-cards one stands.** `parseDeck` validates cards *one at a time*, so it accepts an
empty list, a single card, or the same card fifty-two times — `card.test.ts` has a test asserting an
empty deck is valid, deliberately, because running out of cards is A8's problem and not the parser's.
Nothing in the repo made any claim about the deck *as a whole* until this test:

```ts
assert.equal(deck.length, 52);
const distinct = new Set(deck.map((card) => `${card.suit}${card.value}`));
assert.equal(distinct.size, 52, "the deck contained a duplicate card");
```

If the endpoint started sending forty cards, or a joker, or the same card twice, every other test in
the repo would still pass.

**The printed-score one was oversold, and the correction is worth recording.** The claim made for it
was that nothing until this tier proves the number printed on a line is the total of the cards
printed beside it. That is not true, and `game.test.ts` is why:

```ts
function assertScoresMatchHands(result: RoundResult): void {
  assert.equal(result.player.score, score(result.player.hand));
  assert.equal(result.dealer.score, score(result.dealer.hand));
}
```

That runs over every winner branch, and `render.test.ts` separately pins that the renderer prints the
score it was handed rather than deriving one. Between them the property is already proven —
transitively, across two files. What the E2E version actually adds is narrower: it is the only place
the check runs on a real deck, through `main.ts`, against the bytes on stdout, scored from a rank
table that does not come from `card.ts`. Redundancy on real data, not a hole being filled.

I offered to reword the overclaim where it had been committed — the comment in
`e2e/blackjack.test.ts` and the new paragraph in `DESIGN.md`.

> **User:** i think it's all fine.
>
> on point 1, it's good as it's the e2e test's job to fail when the dependency (i.e. the shuffle
> endpoint) starts misbehaving. in a commercial setup, we'd have contract testing (e.g. using pact)
> to assert on the API not drifting and not having to rely on calling a real API in an E2E test.
> although i personally see a lot of value in E2E tests.
>
> on point 2. there will always be some overlap between E2E and unit test assertions. and that's
> fine. the E2Es need to assert on something anyway and it's ok to be more strict (i.e. assert on
> more things) in E2Es then less strict.

Both points are the right way round, and the first is the one a reviewer is most likely to raise:
*why is there a test that makes a real HTTP call?* The commercial answer is a consumer-driven
contract — Pact or equivalent — verified against the provider in their CI, which catches drift
without either side calling the other at test time. It is not available here for a plain reason: I do
not own the provider and cannot publish a pact for `sandbox.getunleash.io` for them to verify. So
hitting it for real is the only way to make the claim at all, which is exactly why it is a separate
command that a network outage cannot turn into a broken build.

I offered to record that as an "alternative considered and rejected" in `DESIGN.md`, alongside the
`undici` and `fetchImpl` entries.

> **User:** it's ok. reasoning will live in the AI conversation.

So it does, here. The line being drawn is worth naming: `DESIGN.md` holds decisions that shaped the
code, and no code changed on account of Pact — the tier would look identical either way. A rejected
alternative that leaves no fingerprint on the repo is context for the conversation, not a design
record. Same for the overclaim: the wording in the code comment stayed, and this section is where
the more careful version of it lives.

---

**No commit made** — per the standing convention, commits happen when I ask.
