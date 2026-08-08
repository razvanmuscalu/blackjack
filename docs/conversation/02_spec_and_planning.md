# 02 — Spec and planning

**Date:** 2026-08-08
**Session:** Reading the brief, resolving its gaps, planning the build. **No code written.**

Output of this session: [`SPEC.md`](../SPEC.md), [`REQUIREMENTS.md`](../REQUIREMENTS.md),
[`DESIGN.md`](../DESIGN.md), [`TASKS.md`](../TASKS.md), [`BACKLOG.md`](../BACKLOG.md), plus
`CLAUDE.md` and `AI_CONVERSATION.md` updates.

Transcript convention from here on: verbatim, lightly trimmed — my messages and the assistant's
replies as written, with tool-call plumbing and long command output removed.

---

## 1. Initialising the repo, before the spec arrived

> **User:** ok let's begin the blackjack take-home challenge. this is a take-home challenge for an
> Engineering Team Lead position at getunleash.io. […] i have 10y experience in software
> engineering as IC. in Java, Scala, Golang. and 3y experience in team lead (managing to stay
> hands-on with code for another 1-1.5y in Golang). so you can assume i have no commercial
> experience with node.js and typescript. i plan to do this take-home challenge AI native so a very
> important consideration from their instructions is: "We want this submission to show us your
> engineering abilities, and we'll expect you to be able to justify your decisions and explain any
> design tradeoffs". for this reason, keep the code simple/vanilla, but making sure it is correct,
> clean and tested.
>
> as you see we need to maintain full conversation history as well. i plan to work in small
> incremental commits. each commit will contain some further functionality/progress and the
> conversation from that respective claude code session under a new entry under docs folder.
>
> you can initialise this repo with these initial instructions. then, next i will upload the spec /
> requirements i've been given for the blackjack exercise.

Four decisions were put to me before anything was written:

| Question | Chosen |
|---|---|
| How `AI_CONVERSATION.md` relates to `docs/` | Root file is an index; per-session transcripts in `docs/` |
| Transcript fidelity | Verbatim, lightly trimmed |
| Scope of the init commit | Context and conventions only — defer stack choices until the spec is read |
| Committing | **Not automatically** — I commit when I'm ready |

Three files were written: `CLAUDE.md` (challenge constraints, my background, code-style rules,
toolchain gotchas carried forward from session 01), `AI_CONVERSATION.md` (the index), and a real
`README.md` replacing the one-line stub.

Two things worth recording about how they were written:

- **`CLAUDE.md` encodes the interview constraint, not just style.** The rule is not "write good
  TypeScript" — it is that anything in this repo has to be explainable cold by someone with no
  commercial Node/TS experience. That is what justifies "no clever type-level programming, no
  decorators, no DI frameworks" and the one-line-justification rule for dependencies.
- **`AI_CONVERSATION.md` states the fidelity gap rather than hiding it.** Session 01 is condensed
  and its original transcript is gone, so the preamble says so. A reviewer comparing 01 against the
  rest will notice; better that it is already acknowledged.

The recruiter's email and Unleash's interview process were deliberately **not** pasted into the
repo — constraints are recorded in my own words.

Verified: `npm run typecheck` passed, the scaffold server still answered `/ping` and `/health`, no
orphaned node process left on port 3000.

---

## 2. Getting the spec readable

> **User:** /mnt/c/Users/razva/OneDrive/Desktop/blackjack-getunleash.pdf
>
> first just a test. can you read this file? only check you can read it, nothing else.

**No.** The file was reachable across the WSL→Windows mount (118 KB), but nothing on the box could
extract its contents:

```
pdftotext  MISSING
pdftoppm   MISSING
mutool     MISSING
qpdf       MISSING
python3    present   (but no pypdf, no pymupdf)
```

Claude Code renders PDFs via `pdftoppm`, so `Read` failed at page 1. Suggested fix was
`sudo apt-get install -y poppler-utils`.

> **User:** "…Screenshot 2026-08-08 100418.png" "…Screenshot 2026-08-08 100423.png"
>
> how about these images? can you read those?

Yes — both pages read cleanly. Screenshots turned out to be the faster path than installing
anything.

**The spec's headline surprise:** it is a **command-line program, not a web server**. *"Your
application should accept an URL on the command line"*, and the output is printed text. The only
HTTP is *outbound*, to fetch the deck. Session 01's `src/server.ts` with `/ping` and `/health` is
not the shape of this at all.

---

## 3. Resolving the gaps

> **User:** save the RAW spec (exactly as-is / as-given) somewhere in the repo so you can refer back
> to it as we will build the exercise. […] the steps i want to address in this session are:
> - clarify and finalise the requirements. we will make documented assumptions where there's any gaps.
> - formulate a high-level plan / high-level component design of the system, and have it documented.
> - arrive at a few reasonable tasks that can be done independently in future separate sessions.
>
> this session is not about writing any code, only a "meta" plan for the rest of sessions.

Four questions were put to me:

| Question | Recommended | Chosen |
|---|---|---|
| Ace value | Always 11, per spec | **Soft ace** → *later reversed, see below* |
| Player name | CLI arg defaulting to `Razvan` | Same |
| Raw spec storage | PDF + screenshots + transcription | **Transcription only** |
| Interface | CLI only; delete `server.ts` | Same |

### The Ace decision, and reversing it

The spec says *"Aces (A) have value 11"* and never mentions 1. Real blackjack demotes an Ace to 1
to avoid a bust. The recommendation was to follow the spec literally, with one consequence flagged:
taken literally, a hand of `A,A` scores **22 and busts on the initial deal** — impossible in real
blackjack.

I first chose soft aces. The response was to accept it but document it as a deliberate deviation
with the risk stated, kept inside one function so it could be reversed cheaply.

Then I changed my mind:

> **User:** revert the soft Ace decision and go as per their spec. instead document as a follow-up
> requirement that could be done as a "fast-follow after release of MVP" sort of requirement. add
> the rest of the gaps we've been through also as follow-up requirements.

This is the better call, and it produced the principle the whole plan now hangs on:

> **Build the spec, literally. Record every departure I was tempted to make as a follow-up.**

The reasoning: their grader almost certainly has a reference implementation. Being *unverifiably
more correct* is worse than being verifiably faithful. And the deferral is itself the evidence that
the gap was seen — a backlog item explaining what the real rule is and why it was not implemented
demonstrates more than quietly implementing it would.

That turned every remaining ambiguity into a decision with a home:

- **Needed to build the MVP** → an assumption, `REQUIREMENTS.md` (A1–A13)
- **Deliberately not built** → a backlog item, `BACKLOG.md` (F1–F10)

> **User:** all good except for F2 in backlog. remove F2 from backlog.

F2 was "play over HTTP" — carried over from my session-01 idea of playing via a URL. Dropped; the
spec asks for a CLI and there is no reason to keep the idea alive even as a deferral. Renumbered
F3–F11 down to F2–F10.

---

## 4. What came out of it

### Two findings worth keeping

**A tie is unreachable by construction (A5).** The dealer draws until *strictly* higher than the
player, so the loop can only exit with the dealer ahead or bust. Equal scores are not a terminal
state the rules can produce — this is a property of the spec, not an omission in it. If the dealer
rule ever changed to the real "stands on 17", ties become reachable immediately, which is why F3
and F4 are paired in the backlog.

**A hand can already be bust after the initial deal (A13).** Reachable only as `A,A` = 22 under the
literal ace rule. It forces both draw loops to test their condition *before* drawing: a player at 22
is "17 or higher" so stands and loses; a dealer at 22 is bust before drawing anything. Written as a
`do…while`, both would draw a card they should not. A real bug, found on paper rather than in a
debugger.

### The design

The organising idea is that **the whole game is a pure function of the deck** —
`playRound(deck, playerName)` with no I/O, no randomness, no clock. The deck arrives already
shuffled from the endpoint, so the one source of non-determinism a card game normally has is
someone else's problem. Five of seven modules are pure; only `deck-source.ts` (one `fetch`) and
`main.ts` (stdout, stderr, exit codes) are not.

That is the direct answer to their *"we'd like to see tests for your logic"*: testing a winner
branch needs no mocks, no fixtures and no network — construct an array, call the function, assert.

Zero dependencies. Node 24 ships both `fetch` and `node:test`, so there is nothing to justify
installing.

### The plan

Six tasks, one per session (`TASKS.md`). T1 fixes the shared types; after that T4 (rendering) and
T5 (CLI, fetch, wiring) are independent of T2 and T3 (scoring and rules).

The test called out as mattering most: a **golden test reproducing the spec's example output
byte-for-byte**. Asserting "the output contains the winner" passes against a dozen wrong formats.

---

## Final state

```
blackjack/
├── AI_CONVERSATION.md      index of sessions
├── CLAUDE.md               constraints, style rules, pointers to the docs below
├── README.md
├── package.json            `start` and `dev` removed; only `typecheck` remains
├── tsconfig.json           unchanged
├── src/                    empty — the scaffold was deleted, T1 lands the first source file
└── docs/
    ├── SPEC.md             the brief, verbatim
    ├── REQUIREMENTS.md     R1–R15, A1–A13, plus unnumbered NFRs
    ├── DESIGN.md           modules, types, testing strategy
    ├── TASKS.md            T1–T6
    ├── BACKLOG.md          F1–F10
    └── conversation/
        ├── 01_setup.md
        └── 02_spec_and_planning.md
```

Housekeeping at the end of the session flattened `docs/spec/SPEC.md` to `docs/SPEC.md` and moved
the session transcripts into `docs/conversation/`, so `docs/` now holds the five reference documents
at the top level and the running narrative beneath them.

## 5. Clearing out the server

> **User:** i see some references to HTTP and references to starting a server. since this is CLI, is
> this stale from the commit i made yesterday around having a test node.js server with the ping and
> health endpoints?

Yes. `README.md` had been written earlier in this session, *before* the spec was read — it claimed
the project was "served over HTTP by Node" and documented a server on port 3000. `CLAUDE.md` carried
two toolchain gotchas (`node --watch` hot-reloading, orphaned `node` children holding port 3000)
that only mean anything for a process that stays up; a CLI runs and exits.

A full sweep separated three categories, which is the part worth recording — most matches for
"server" and "http" in this repo are **correct**:

- **Stale** — the `README.md` lines, the two `CLAUDE.md` gotchas, the `start`/`dev` scripts, and
  `src/server.ts` itself.
- **Correct** — the sandbox URL in `SPEC.md` and `REQUIREMENTS.md` (verbatim spec text, never
  edited), and `CLAUDE.md`'s own "a command-line program, not a web server" correction.
- **History** — `docs/conversation/01_setup.md`, which is entirely about building that scaffold.
  Left untouched: it is the verbatim conversation history the brief asks for, and editing it to
  hide the pivot would falsify the deliverable. The pivot is the interesting part.

The scaffold was deleted rather than left to T1 — cleaning the docs while leaving the thing they
described is half the job. `src/` is now empty, so `npm run typecheck` reports
`TS18003: No inputs were found` until T1 lands `card.ts`. Recorded in `TASKS.md` rather than papered
over with a placeholder file.

### Testing became three tiers

> **User:** actually both options are relevant. i understand the HTTP dependency but it is ok to add
> a dependency to fake the network, for an integration-level test. and we should also have E2E-level
> tests against the actual API.

This replaced the original plan of testing `fetchDeck` against a throwaway `node:http` server on an
ephemeral port — an approach chosen only to avoid a dependency, which is the wrong reason to pick a
testing strategy.

| Tier | Location | Command | Network |
|---|---|---|---|
| Unit | `src/*.test.ts` | `npm test` | none |
| Integration | `src/*.test.ts` | `npm test` | faked |
| E2E | `e2e/*.test.ts` | `npm run test:e2e` | real |

`undici` goes in as a dev dependency for the integration tier. It is the library Node's own `fetch`
is built on, so `MockAgent` intercepts beneath a genuine `fetch` call rather than substituting a
stub for it. The rejected alternative — injecting a `fetchImpl` parameter — needs no dependency but
tests something that is not HTTP, and a seam existing purely for tests has to be justified too.

E2E is a separate command so `npm test` stays hermetic and a network outage never looks like a
broken game. The assertion that earns the tier: **`parseDeck` accepting the real endpoint
response.** Every other test in the repo runs against fixtures I wrote myself; this is the only one
that checks those fixtures resemble reality — jokers, lowercase suits, or numeric values would all
slip past a suite that only ever sees my own idea of a card.

## 6. Dropping R16

> **User:** R16 should not be listed as an explicit requirement. the other requirements R1-R15 are
> fine as they are functional requirements. R16 is a non-functional requirement and every task, when
> building any requirement, needs to have corresponding test coverage.

R16 read *"Provide tests for the game logic, and build/run instructions in the repo."* — sitting in
the same table as R1–R15 and cited as something T6 would "cover".

That is a category error, and it had already leaked into the plan: listing tests as a requirement
one task discharges implies the other five tasks might not have to. R1–R15 are functional — each
describes behaviour, each is verifiable against a specific input, each is genuinely claimed by the
task that implements it. R16 was neither, and it bundled two unrelated things:

- **test coverage** — cross-cutting, a condition of done for every task;
- **build/run instructions** — a submission deliverable, alongside `AI_CONVERSATION.md` and granting
  repo access to the seven named reviewers.

Both moved to an unnumbered **Non-functional requirements** section in `REQUIREMENTS.md`. Unnumbered
on purpose: an ID invites a task to claim it. `TASKS.md` gained a standing rule in its preamble —
every task ships tests for what it builds, so coverage never appears under a **Covers** line, which
now lists only functional requirements and assumptions.

R16 was last in the sequence, so R1–R15 needed no renumbering.

## Next

**T1** — test harness (`node --test`) and `src/card.ts`, the first real source file. The scaffold is
already gone, so from here everything in the repo is part of the solution.
