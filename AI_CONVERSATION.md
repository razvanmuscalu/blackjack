# AI conversation history

This exercise was done AI-native, using Claude Code. The brief permits it and asks for the full
conversation history — this file is that record.

## How the work was organised

The work is split into sessions. Each session is one commit, and each commit contains the code
written in that session plus the session's transcript under `docs/`. The list below is the index;
read it top to bottom to follow how the solution was arrived at, including the decisions that were
reconsidered.

## A note on fidelity

From session 02 onward, transcripts are **verbatim but lightly trimmed**: my messages and the
assistant's replies appear as they were written, with only tool-call plumbing and long command
output removed. Nothing that carries reasoning or a decision is edited out.

**Session 01 is the one exception.** It predates this convention: my messages are verbatim but the
assistant's replies are condensed to their substance, and the original transcript no longer exists
to restore. The file carries its own note saying so. Flagging the gap here rather than quietly
leaving it.

## Sessions

Transcripts live in [`docs/conversation/`](docs/conversation/).

1. [Environment setup](docs/conversation/01_setup.md) — installing Node, a TypeScript scaffold, and
   tooling. No blackjack code.
2. [Spec and planning](docs/conversation/02_spec_and_planning.md) — reading the brief, resolving its
   gaps into numbered assumptions, and planning the build. No code; the output is
   [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md), [`docs/DESIGN.md`](docs/DESIGN.md),
   [`docs/TASKS.md`](docs/TASKS.md) and [`docs/BACKLOG.md`](docs/BACKLOG.md).
3. [Test harness and the card model](docs/conversation/03_card_model.md) — T1: the first code.
   `card.ts` with the card types, values and the `parseDeck` validation boundary, its tests, and a
   working `npm test`. Includes the one design decision I overruled the assistant on, and a detour
   that replaced the hand-written validation with `zod` — why erased types make it necessary at all,
   and why that dependency earns its place.
4. [Hand scoring](docs/conversation/04_hand_scoring.md) — T2: `hand.ts` — `score`, `isBlackjack` and
   `isBust` — with the cases the brief's literal reading makes reachable pinned down by test: `A,A`
   scoring 22 under A1, 21 from three cards not counting as blackjack under R7, and the bust
   boundary asserted at exactly 21 and 22. Includes a refresher on JavaScript's declarative array
   methods and the decision that came out of it — `score` started as a `reduce` and was rewritten as
   a plain loop, because it has to be defensible out loud.
5. [Game rules](docs/conversation/05_game_rules.md) — T3: `game.ts` — `playRound`, the pure function
   the whole design is built around, with a test per winner branch and no mocks anywhere. Includes
   the one question the brief could not answer: R13 gives the dealer two ways to stop drawing and
   only one of them can ever fire, so the loop tests one condition and states the invariant rather
   than carrying a branch no test could reach. Ends with four rules deliberately broken on a copy of
   the source, to check the suite fails when it should.
6. [Output rendering](docs/conversation/06_output_rendering.md) — T4: `render.ts` — the brief's exact
   output format, proven by a golden test asserting their published example byte-for-byte. Includes
   the contradiction inside T4's own task entry — its acceptance line wanted the golden test built
   from a deck, its dependency line said the task was independent of the game rules — and the
   decision to keep the render tests isolated to the formatter, with the deck-driven version left to
   the E2E tier. Ends with six format rules broken in turn, and the mutation that caught three bad
   test fixtures I had written.
7. [Command line, deck fetching, and wiring](docs/conversation/07_cli_and_deck_fetching.md) — T5:
   `cli.ts`, `deck-source.ts` and `main.ts` — the command line, the one outbound HTTP call, and the
   wiring that makes the program runnable. Mostly the story of reversing a decision this repo had
   already recorded: asking what the idiomatic way to test an HTTP client in Node actually is led to
   probing `undici`'s `MockAgent`, which on Node 24 does not intercept the global `fetch` at all —
   it silently lets the test hit the real network and pass. Replaced with a real `node:http` server
   on an ephemeral port, which costs no dependency. Also includes the discovery that
   `Response.json()` is typed `any` rather than `unknown`, which decided `fetchDeck`'s signature, and
   why the integration tier shares one `npm test` rather than earning its own script. Ends with the
   suite run inside a network namespace to prove it is genuinely hermetic.
8. [End-to-end tests, documentation, and the final pass](docs/conversation/08_e2e_and_final_pass.md)
   — T6: `e2e/blackjack.test.ts`, the tier that hits the live endpoint and runs the program as a
   process — which this session concluded was the only coverage `main.ts` has or should have, a
   claim session 10 takes apart. Includes two decisions I
   overruled the assistant on — the coverage audit gets its own [`AUDIT.md`](docs/AUDIT.md) rather
   than an appendix, and the tier is one file rather than one per module, because an end-to-end test
   covers the seams *between* modules and has nothing to sit beside. Two assertions came out of
   writing the audit rather than out of the task: that the endpoint serves 52 distinct cards, and
   that the printed score is the total of the printed hand. Ends with the format broken two ways to
   prove the tier goes red, the README followed from a clean copy with nothing else to hand, and one
   of those two assertions questioned and talked back down — the overlap with the unit tier was
   larger than I had claimed, which is where contract testing and why it is not an option here come
   in.
9. [Continuous integration](docs/conversation/09_ci.md) — a bonus round outside T1–T6:
   `.github/workflows/ci.yml` and the build badge. No game code. The decision it turns on is which of
   the three commands is allowed to fail the build — `npm run typecheck` and `npm test` are the gate
   and the badge, while the end-to-end tier runs beside them as a `continue-on-error` job, because a
   third party's uptime should not decide whether my build is green. Also records what was left out
   of the workflow and why — no version matrix, no `.nvmrc`, no linter, no coverage gate — and the
   decision not to backfill a `T7` into `TASKS.md` for work that was never in the plan.
10. [Covering `main.ts` offline](docs/conversation/10_main_coverage.md) — a second bonus round:
    `src/main.test.ts`, which spawns the real program against a loopback deck server. This one
    overrules a decision I had written into three documents — that the entry point belongs to the
    end-to-end tier alone. Half of that decision survives: a unit test faking `process` would still
    only prove the fake was called. What did not survive is the conclusion, because spawning is not
    faking, and leaving `main.ts` to the live tier had left A8 unproven at process level in *any*
    tier, A9 proven for one failure mode out of four, and A10's trailing newline depending on the CI
    job that is allowed to fail. `main.ts` itself is unchanged; the alternative of refactoring it to
    accept injected streams was rejected for relocating the gap rather than closing it. Ends with
    four mutations of `main.ts` that had all passed `npm test` before this session and none of which
    do now.
