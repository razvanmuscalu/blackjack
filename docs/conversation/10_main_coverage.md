# 10 — Covering `main.ts` offline, and overruling a decision I had recorded

**Date:** 2026-08-10
**Session:** a bonus round, outside [T1–T6](../TASKS.md) — `src/main.test.ts`.

Output of this session: `src/main.test.ts`, revisions to [`DESIGN.md`](../DESIGN.md) and
[`AUDIT.md`](../AUDIT.md), one paragraph in [`README.md`](../../README.md), this transcript and its
index line.

Covers no new R and no new A. It closes gaps in **A8**, **A9** and **A10** — three rows in
`AUDIT.md` that read as covered and, at process level, were not. `src/main.ts` itself is unchanged.

---

## 1. The ask

> **User:** investigate adding unit tests for main.ts too in order to have full coverage. at the
> moment, we only rely on E2Es to execute main application and i believe there's some gaps.

The suspicion was right, and it is worth being precise about *which* gaps, because "no test file"
was not one of them — `AUDIT.md` says plainly that `main.ts` has no unit test and gives a reason.
The question is whether that reason still holds. Four findings:

1. **No gating CI check ran `main.ts` at all.** The only tests that execute it live in
   `e2e/blackjack.test.ts`, and [`ci.yml`](../../.github/workflows/ci.yml) runs that job with
   `continue-on-error: true` — a decision made last session, for good reasons. The consequence,
   unnoticed at the time: a broken entry point could not turn the build red.
2. **A8 had never reached the program's catch block, in any tier.** `AUDIT.md` cited the E2E test
   *"one round on a real deck finishes without exhausting it"*, which proves exhaustion does not
   happen — not that it is handled when it does.
3. **A9 was proven at process level for one failure mode.** An unresolvable host. A body that
   arrived and was not a deck, and an HTTP error status, never reached stderr in any test.
4. **A10's single trailing newline needed the internet.** The `console.log`-would-double-it bug that
   `main.ts` warns about in its own comment was caught by the E2E regex and nowhere else.

## 2. The decision I had written down, and why it only half survived

`AUDIT.md` said a unit test of `main.ts` *"would have to fake `process`, and would then prove that
the fake was called"*. `DESIGN.md` handed the entry point to the E2E tier. `TASKS.md` T5 scoped its
tests to "the first two" modules deliberately.

> **User:** we are basically evolving the decisions so what is documented can be overruled. explain
> the two options for question 1 a bit more clear for me.

Two options were on the table.

**Refactor for injection** — export `run(argv, stdout, stderr)` from `main.ts` and call it in
process with string sinks. Fast, fine-grained, and wrong twice over: it changes production code to
suit a test, and it does not close the gap. The module-scope shim —
`process.exitCode = await run(process.argv.slice(2), process.stdout, process.stderr)` — stays
untested, and that shim is exactly where the interesting bugs live: `.slice(1)`, the streams
transposed, the exit code never assigned.

**Spawn the real program** — a `node:http` server on loopback serves a deck the test wrote, and the
test runs `node src/main.ts` against it. `main.ts` untouched.

> **User:** [chose] Spawn the real program

The argument I had recorded turns out to be right about faking and wrong about what follows from
it. **Spawning is not faking**: the argv is a real argv, the exit code a real exit code, the bytes
asserted are the bytes a user sees. The only substitution is where the deck comes from. And once the
deck comes from `127.0.0.1`, the tier boundary this repo actually defines — *network egress, not
test style* — puts the file in `npm test`, beside `deck-source.test.ts`, which has been standing up
a loopback server since T5.

That reframing is the whole session. The old conclusion was not wrong reasoning; it was reasoning
that stopped at the first alternative it rejected.

A second question, since the ask said "full coverage":

> **User:** [chose] Close the gaps only

No coverage tool. `09_ci.md` declined a coverage gate on the grounds that a threshold *"measures
nothing that reading `AUDIT.md` does not measure better"*, and this session is the evidence for it:
every gap closed here was found by reading that table, and a line-coverage number would have called
`main.ts` covered the moment the first spawned test ran.

## 3. What the file does

Five spawns, ~200ms each.

- **The golden test.** The spec's own deck, `D2,H2,S7,S10,C6,H9,CJ`, through the real program,
  asserted as exact bytes against the example transcribed from the brief.
- **The default name**, with only a URL on the command line — a real `process.argv`, which
  `cli.test.ts` cannot claim.
- **Three failures**, one per error class that can reach the catch block: `DeckExhaustedError` from
  a three-card deck, `DeckParseError` from a body that is not a deck, `DeckFetchError` from a 404.
  Each asserts A9 in full — non-zero exit, empty stdout, the `blackjack: ` prefix on stderr.

The one place this overrules a *design* decision rather than an audit one is the golden test.
`render.test.ts` deliberately refuses to play a round, because a render test that did would fail
identically whether the scoring or the formatting broke. That argument is about isolating a fault
inside one module and it still holds — `render.test.ts` is unchanged. The process-level version
makes a different claim, and its localisation argument runs the other way: with every module beneath
it independently proven, this test going red while they stay green means the *wiring* is wrong,
which is the one fault nothing else can see.

## 4. Verification

`npm run typecheck` clean. `npm test` at 134 passing in 1.1s, up from 129 in 0.3s — the second is
the price of five process spawns and is the point of them. `npm run test:e2e` unchanged at 7. The
offline claim re-checked the way `AUDIT.md` requires: `npm test` inside a network namespace with
only loopback up, 134 passing.

Then the check that matters, since a new test file that cannot fail is worse than no file. Four
mutations of `main.ts`, each reverted after:

| Mutation | Result |
|---|---|
| `process.stdout.write` → `console.log` | 2 failures — both successful-round tests, on the doubled newline |
| `playRound(deck, playerName)` → `playRound(deck, deckUrl)` | 2 failures — the player's name is a URL |
| `process.exitCode = 1` deleted | 3 failures — every failure test, on the exit code |
| `process.argv.slice(2)` → `.slice(1)` | 5 failures — nothing can fetch a deck |

Every one of those passed `npm test` before this session. That table is the answer to "were there
really gaps".

---

**No commit made** — per the standing convention, commits happen when I ask.
