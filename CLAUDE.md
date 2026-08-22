# Project context

## What this is

A take-home exercise for a **Team Lead Engineering** position at Unleash. Turnaround is 48–72
hours on weekdays.

**A command-line program** It takes a deck URL as an argument, GETs a
pre-shuffled deck, plays one round of blackjack between the player and the Dealer, and prints a
fixed text format. The only HTTP is *outbound*, to fetch the deck.

## Spec and planning docs

Read these before writing code. They are the contract for every session.

| Doc | What it holds |
|---|---|
| [`docs/SPEC.md`](docs/SPEC.md) | The brief, transcribed verbatim. Quoted, never interpreted. |
| [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) | Functional requirements **R1–R15** from the spec; assumptions **A1–A13** for its gaps; non-functional requirements, unnumbered. |
| [`docs/DESIGN.md`](docs/DESIGN.md) | Module layout, types, testing strategy, decisions worth defending. |
| [`docs/BACKLOG.md`](docs/BACKLOG.md) | Deferred work **F1–F11** — considered and consciously left out. F1–F6, F8 and F10 have since landed on this branch. |
| [`docs/TASKS.md`](docs/TASKS.md) | This branch's work as tasks **X0–X7**, one per session, in order. Each names the TypeScript concept it introduces and the comments it should retire — the comments through X6, and a `DESIGN.md` paragraph thereafter. |

**Start a session by reading `TASKS.md` and finding the first task not marked landed.** It is the
map; nothing else says what comes next. `main`'s version of that file is the MVP breakdown
(**T1–T6**) and does not apply here, and `docs/AUDIT.md` — which test proves which requirement —
was deleted with the tests. See **This branch** below.

**Governing principle: build the spec, literally.** Where real blackjack and the written brief
disagree, the brief wins — it is what their reference implementation will be graded against.
Departures worth making get recorded in `BACKLOG.md`, not implemented. The clearest case is A1:
an Ace is always 11, so `A,A` scores 22 and busts on the initial deal. That is correct per spec,
and deliberate.

Every non-obvious branch of code should trace to an R or an A. Cite the IDs in commit messages and
test names. Non-functional requirements — test coverage, the submission deliverables — are recorded
without IDs on purpose: an ID invites a single task to "cover" them, and test coverage in particular
is a condition of done for *every* task.

## The bar

The two lines from the brief that drive every decision in this repo:

- Clarity and testability are the stated **minimum** expectation.
- Every decision and design tradeoff must be defensible out loud in a follow-up technical
  interview.

The second is the sharper constraint. Code that works but that I cannot explain cold is worse
than simpler code that does less.

## Author context

~10 years commercial backend as an IC in **Java, Scala and Go**, plus ~3 years leading (staying
hands-on in Go). **No commercial Node/JavaScript/TypeScript experience.**

This is not trivia — it is the reason for the style rules below. AI-assisted TypeScript drifts
toward idioms I would not be able to justify in an interview. The guard against that is to keep
the code boring.

## Code style

- **Explicit TypeScript over clever TypeScript.** The language is on the table — classes,
  interfaces, generics, utility types, discriminated unions — where the feature carries its weight.
  The test is not "is it vanilla" but two questions: *can I explain this cold in an interview*, and
  *does it replace a comment or a convention with a check the compiler makes*. A feature that turns
  prose in a docstring into a compile error has earned its place; one that only demonstrates the
  feature has not.

  Still out, on both counts: type-level programming for its own sake (conditional and mapped-type
  gymnastics, template-literal type tricks), decorators, dependency-injection frameworks,
  metaprogramming.

  On the `backlog-exploration` branch, learning a concept is itself a legitimate reason to reach for
  it — but the justification written next to it has to be the real one, including "this cost more
  than it bought" when that is the honest answer.
- **Standard library first.** Every third-party dependency needs a one-line justification, dev-only
  ones included. If it cannot be justified, it does not go in. There is exactly one runtime
  dependency — `zod`, validating the deck at the boundary so the card types and the checks that
  enforce them are the same artefact. Its full justification, and the hand-written version it
  replaced, are in `DESIGN.md`.
- **Pure functions for game rules; I/O at the edges.** The network call and stdout stay at the
  boundary so the core is trivially testable. Same instinct as Java/Go, expressed in TS.
  Note there is no randomness to isolate — the deck arrives pre-shuffled from the endpoint, which
  is precisely why the whole game can be a pure function of it.
- **`strict` stays on**, and on this branch `noUncheckedIndexedAccess` with it (X2), so `xs[i]` is
  `T | undefined` and every bounds check has to be one the compiler can read. No `any`. No non-null
  assertion (`!`) — there are none, and the flag is the reason: a `!` would put the invariant back in
  prose, which is the opposite of what these tasks are for. Where an index genuinely cannot be out of
  range, the check is written out and the branch throws, under `card.ts`'s phrase *"handled rather
  than asserted"*.
- Prefer a longer, obvious name over a short, clever one.

## Toolchain gotchas

Learned the hard way in session 01 — do not re-learn these.

- **Node 24 erases types without checking them.** `const x: number = "hello"` runs happily.
  `npm run typecheck` is a required step, not a formality.
- **Node ships a built-in test runner** (`node --test`). No Jest or Vitest needed. `npm test` scopes
  it to `src/**/*.test.ts` so the E2E tier stays a separate command.
- **Imports name the `.ts` file, not a `.js` one.** Node strips types but does not rewrite import
  specifiers, so `import { cardValue } from "./card.ts"` is what actually resolves at runtime.
  TypeScript rejects a `.ts` specifier unless `allowImportingTsExtensions` is on — it is, in
  `tsconfig.json`, which is why the two agree.
- **`erasableSyntaxOnly` rules out two things classes usually reach for.** `enum` and parameter
  properties (`constructor(private deck: Card[])`) are syntax Node would have to *transform*, not
  erase, so `tsconfig.json` rejects both. Union-of-string-literals replaces the first; two explicit
  assignments replace the second (see `DeckCursor`). What it does *not* rule out, checked in X7
  before the shape was committed to: `private constructor` is a type-level modifier and erases
  cleanly, as do `#` fields, `#` methods and `static #` methods. The line is whether Node would have
  to *synthesise* code — `constructor(private x: T)` assigns, `private constructor()` does not.
- The globally installed `typescript` is 7.0.2 while this project pins 5.9.3. `npm run typecheck`
  uses the local one — trust it over editor squiggles if they ever disagree.

## This branch

`main` is the submission and is frozen. `backlog-exploration` is the workshop: it has taken `src/`
past the brief (F1–F6, F8, F10) and is now working through TypeScript concepts one session at a time,
each with a functional excuse from the backlog where one exists.

Four conventions from `main` are **suspended here**, deliberately rather than by neglect:

- **No tests.** `npm run typecheck` is the only gate; `npm test` and the E2E tier are gone, and so
  is `docs/AUDIT.md`. Several sessions are about moving a check *out* of a test and into the type
  system, so behaviour is verified by running the program (see the README's Running it section).
- **No session transcripts.** `AI_CONVERSATION.md` and `docs/conversation/` were deleted; commits
  carry code and doc changes only.
- **No requirement-to-test audit**, for the same reason: there is nothing left for it to point at.
- **No comments in `src/` (X6).** Every one was removed — 2176 lines of TypeScript became 799. Do
  not add them back, and do not treat a bare function as one that needs documenting. Reasoning goes
  to `docs/DESIGN.md`: decisions under *Decisions worth defending*, rule-to-code traceability under
  *Requirement map*, which is what replaces the `// R7` tags the code used to carry. The cost is
  locality and it is stated in `DESIGN.md` rather than hidden; `main` still carries every comment,
  and `main` is what gets submitted.

`docs/TASKS.md` is *not* suspended — it is rewritten. It now holds **X0–X7**, one TypeScript concept
per session, each with a functional excuse from the backlog where one exists. Mark a task landed
there as part of the commit that lands it.

What is *not* suspended: reasoning is still written down, with the same honesty about cost — in
`docs/` now rather than next to the code. A session that finds a construct cost more than it bought
says so; a reversal is a result, not a failure. The selection test survives X6 with its wording
changed: it used to be *a construct that deletes a comment has earned its place*, and it is now
*a construct that turns a paragraph of `DESIGN.md` into a check the compiler makes has earned its
place*. Same test, one indirection further away, and X6's own edit is the example — `as const` on
the two lookup tables closed the last mutable state in `src/`.

## Working conventions

- One session ≈ one commit. Commits are small and incremental; the git history is part of the
  submission.
- Design decisions and their tradeoffs get recorded as they are made — assumptions in
  `docs/REQUIREMENTS.md`, design tradeoffs in `docs/DESIGN.md`, deferrals in `docs/BACKLOG.md`.
  Keep them there rather than starting a fourth overlapping document.
- **Never commit automatically.** Commits are made when I ask for them.
